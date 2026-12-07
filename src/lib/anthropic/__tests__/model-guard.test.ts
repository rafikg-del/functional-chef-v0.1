import { afterEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
vi.mock('../client', async (orig) => {
  const actual = await orig<typeof import('../client')>();
  return { ...actual, getAnthropicClient: () => ({ messages: { create } }) };
});

import { MODELS, selectModel } from '../client';
import { composeDish } from '@/lib/reasoning/dish-composer';
import type { ComposerInput } from '@/lib/reasoning/types';

afterEach(() => {
  vi.unstubAllEnvs();
  create.mockReset();
});

describe('selectModel', () => {
  it('uses COMPLEX only when asked, unless ANTHROPIC_DISABLE_COMPLEX=true', () => {
    expect(selectModel({ complex: true })).toBe(MODELS.COMPLEX);
    expect(selectModel({ complex: false })).toBe(MODELS.PRIMARY);
    vi.stubEnv('ANTHROPIC_DISABLE_COMPLEX', 'true');
    expect(selectModel({ complex: true })).toBe(MODELS.PRIMARY);
  });
});

describe('composeDish allowComplex', () => {
  const triple = {
    classification: { scores: [{ triggered: true }, { triggered: true }, { triggered: true }] },
    patient: {},
    selected_levers: [],
    intent: 'x',
    meal_type: 'lunch',
  } as unknown as ComposerInput;

  async function modelUsed(opts?: { allowComplex?: boolean }) {
    create.mockResolvedValue({ content: [{ type: 'text', text: 'not json' }] });
    await composeDish(triple, opts).catch(() => undefined);
    return create.mock.calls[0][0].model;
  }

  it('defaults to COMPLEX on triple co-dominance (pro behaviour unchanged)', async () => {
    expect(await modelUsed()).toBe(MODELS.COMPLEX);
  });
  it('never uses COMPLEX when allowComplex=false', async () => {
    expect(await modelUsed({ allowComplex: false })).toBe(MODELS.PRIMARY);
  });
});
