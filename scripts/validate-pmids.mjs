#!/usr/bin/env node
// Validates every PMID cited in src/**/*.ts(x) and supabase/seed/*.sql against NCBI esummary.
// Fails (exit 1) if a PMID is unknown, retracted, or if the PubMed 1st-author surname
// (first 5 letters, case/accent-insensitive) is absent from the associated citation text.
// Usage: node scripts/validate-pmids.mjs   (optional env NCBI_API_KEY). Needs network.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const ESUMMARY = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '.next') continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

const unq = (s) => s.replace(/''/g, "'").replace(/\\'/g, "'");

// Returns [{pmid, citation, file}]
export function extract(file, text) {
  const out = [];
  const add = (pmid, citation) => out.push({ pmid, citation: citation || '', file: relative(ROOT, file) });
  const lineOf = (i) => {
    const s = text.lastIndexOf('\n', i) + 1;
    const e = text.indexOf('\n', i);
    return text.slice(s, e < 0 ? undefined : e);
  };
  // "PMID 1234567" anywhere (citation = quoted text of the same line, else the line)
  for (const m of text.matchAll(/PMID[ :]*(\d{1,8})\b/g)) {
    const line = lineOf(m.index);
    const q = line.match(/'((?:[^']|'')*PMID[^']*)'/);
    add(m[1], q ? unq(q[1]) : line);
  }
  if (file.endsWith('.sql')) {
    // ref line immediately followed by the pubmed_ids ARRAY (04_culinary_levers shape)
    for (const m of text.matchAll(/\n\s*'((?:[^']|'')*)',\n\s*ARRAY\[([^\]]*)\]/g)) {
      const ids = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
      if (ids.length && ids.every((x) => /^\d+$/.test(x))) ids.forEach((id) => add(id, unq(m[1])));
    }
  } else {
    // pmid: '123' → nearest preceding citation/primary_reference after the last `id:`
    for (const m of text.matchAll(/\bpmid:\s*'(\d+)'/g)) add(m[1], nearestCitation(text, m.index));
    for (const m of text.matchAll(/\bpubmed_ids:\s*\[([^\]]*)\]/g)) {
      for (const id of m[1].matchAll(/'(\d+)'/g)) add(id[1], nearestCitation(text, m.index));
    }
  }
  return out;
}

function nearestCitation(text, idx) {
  let win = text.slice(Math.max(0, idx - 600), idx);
  const rel = win.length;
  const lastId = win.slice(0, rel).lastIndexOf('id:');
  if (lastId >= 0) win = win.slice(lastId);
  let best = '';
  for (const m of win.matchAll(/(?:citation|primary_reference):\s*(?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)) best = m[1] ?? m[2];
  return best.replace(/\\'/g, "'");
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function surname5(authorName) {
  // PubMed: "Salas-Salvadó J", "De Angelis M" → drop trailing initials token
  const parts = authorName.trim().split(/\s+/);
  const sn = parts.length > 1 ? parts.slice(0, -1).join('') : parts[0];
  return norm(sn).replace(/[^a-z]/g, '').slice(0, 5);
}

async function fetchBatch(ids) {
  const key = process.env.NCBI_API_KEY ? `&api_key=${process.env.NCBI_API_KEY}` : '';
  const url = `${ESUMMARY}?db=pubmed&retmode=json&id=${ids.join(',')}${key}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()).result ?? {};
    if (attempt === 4) throw new Error(`NCBI HTTP ${res.status}`);
    await sleep(1000 * attempt);
  }
}

async function main() {
  const files = [
    ...walk(join(ROOT, 'src')),
    ...readdirSync(join(ROOT, 'supabase/seed')).filter((n) => n.endsWith('.sql')).map((n) => join(ROOT, 'supabase/seed', n)),
  ];
  const seen = new Set();
  const cites = [];
  for (const f of files) {
    for (const c of extract(f, readFileSync(f, 'utf8'))) {
      const k = `${c.pmid}|${c.citation}`;
      if (!seen.has(k)) { seen.add(k); cites.push(c); }
    }
  }
  const ids = [...new Set(cites.map((c) => c.pmid))];
  console.log(`${cites.length} citations, ${ids.length} unique PMIDs`);

  const info = {};
  for (let i = 0; i < ids.length; i += 100) {
    if (i) await sleep(400);
    Object.assign(info, await fetchBatch(ids.slice(i, i + 100)));
  }

  const rows = [];
  let failed = 0;
  for (const c of cites) {
    const r = info[c.pmid];
    let status = 'OK', author = '', year = '';
    if (!r || r.error || !r.uid) status = 'FAIL introuvable';
    else {
      author = r.authors?.[0]?.name ?? '';
      year = (r.pubdate || '').slice(0, 4);
      if ((r.pubtype || []).includes('Retracted Publication')) status = 'FAIL rétracté';
      else if (!c.citation) status = 'OK (sans citation)';
      else if (!author || !norm(c.citation).replace(/[^a-z]/g, '').includes(surname5(author))) status = 'FAIL auteur ≠ citation';
    }
    if (status.startsWith('FAIL')) failed++;
    rows.push({ PMID: c.pmid, status, 'PubMed 1er auteur': `${author} ${year}`.trim(), citation: c.citation.slice(0, 60), file: c.file });
  }
  rows.sort((a, b) => Number(b.status.startsWith('FAIL')) - Number(a.status.startsWith('FAIL')));
  console.table(rows);
  console.log(failed ? `\n${failed} citation(s) en échec` : '\nTous les PMIDs sont valides');
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(2); });
