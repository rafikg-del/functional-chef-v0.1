import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extract } from '../../../scripts/validate-pmids.mjs';

const ROOT = resolve(__dirname, '../../..');
const SELF = resolve(__dirname, 'pmids-static.test.ts');

// PMIDs proven wrong/retracted by NCBI audit (docs/PMIDS_AUDIT.md) — must never come back.
const BLACKLIST = [
  '23432189', '19465743', '27259976', '28287520', '26370069', '24717358', '19655120',
  '29345063', '30122554', '38522468', '28335762', '18975959', '29610056',
];

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}
const seedDir = join(ROOT, 'supabase/seed');
const files = [
  ...walk(join(ROOT, 'src')),
  ...readdirSync(seedDir).filter((n) => n.endsWith('.sql')).map((n) => join(seedDir, n)),
].filter((f) => f !== SELF);

describe('PMIDs (statique, hors-ligne)', () => {
  it('tous les PMIDs extraits sont numériques (1-8 chiffres)', () => {
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const c of extract(f, text) as { pmid: string }[]) if (!/^\d{1,8}$/.test(c.pmid)) bad.push(`${f}: ${c.pmid}`);
      for (const m of text.matchAll(/\bpmid:\s*'([^']*)'/g)) if (!/^\d{1,8}$/.test(m[1])) bad.push(`${f}: pmid '${m[1]}'`);
      for (const m of text.matchAll(/\bpubmed_ids:\s*\[([^\]]*)\]/g))
        for (const x of m[1].matchAll(/'([^']*)'/g)) if (!/^\d{1,8}$/.test(x[1])) bad.push(`${f}: pubmed_ids '${x[1]}'`);
    }
    expect(bad).toEqual([]);
  });

  it('aucun PMID de la liste noire dans src/ ou supabase/seed/', () => {
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const id of BLACKLIST) if (new RegExp(`\\b${id}\\b`).test(text)) hits.push(`${f}: ${id}`);
    }
    expect(hits).toEqual([]);
  });
});
