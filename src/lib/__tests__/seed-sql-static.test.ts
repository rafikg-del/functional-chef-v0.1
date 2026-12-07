import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SEED_DIR = resolve(__dirname, '../../../supabase/seed');
const seeds = readdirSync(SEED_DIR).filter((n) => n.endsWith('.sql'));

describe('seeds SQL (statique)', () => {
  it("aucune occurrence de \\' (échappement non standard, invalide sous Postgres)", () => {
    const bad = seeds.filter((n) => readFileSync(join(SEED_DIR, n), 'utf8').includes("\\'"));
    expect(bad).toEqual([]);
  });

  it('04_culinary_levers : pas de lever_id dupliqué', () => {
    const sql = readFileSync(join(SEED_DIR, '04_culinary_levers.sql'), 'utf8');
    const ids = [...sql.matchAll(/^\(\s*'(L_[A-Z0-9_]+)'/gm)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(100);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});
