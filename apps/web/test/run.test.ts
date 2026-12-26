import { describe, expect, it } from 'vitest';
import type { ChainMode } from '../src/api/types';
import { isSyntheticRun } from '../src/lib/run';

const run = (connectors: string[], chain: ChainMode) => isSyntheticRun({ connectors, chain, asOf: '' });

describe('the note "SYNTHETIC DATA"', () => {
  it('stands on a run with the synthetic pages and transfers only', () => {
    expect(run(['sandbox'], 'fixture')).toBe(true);
    expect(run(['sandbox'], 'off')).toBe(true);
  });

  it('is gone as soon as one live source or the live blockchains are used', () => {
    expect(run(['sandbox', 'github'], 'fixture')).toBe(false);
    expect(run(['github'], 'off')).toBe(false);
    expect(run(['sandbox'], 'live')).toBe(false);
  });
});
