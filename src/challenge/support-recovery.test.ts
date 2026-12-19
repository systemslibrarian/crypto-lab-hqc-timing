import { describe, expect, it } from 'vitest';
import {
  DIMENSION, QUERY_BUDGET, SAMPLES_PER_BIT, WEIGHT,
  createSupportRecoveryChallenge,
} from './support-recovery.ts';

async function meanSort(seed: number, constantTime: boolean) {
  const game = createSupportRecoveryChallenge({ seed, constantTime });
  const info = await game.oracles.info(undefined) as Record<string, unknown>;
  expect(info.dimension).toBe(DIMENSION);
  expect(info.weight).toBe(WEIGHT);
  const means: number[] = [];
  for (let i = 0; i < DIMENSION; i++) {
    let sum = 0;
    for (let t = 0; t < SAMPLES_PER_BIT; t++) {
      sum += await game.oracles.measure(i) as number;
    }
    means.push(sum / SAMPLES_PER_BIT);
  }
  const ranked = Array.from({ length: DIMENSION }, (_, i) => i)
    .sort((a, b) => means[a]! - means[b]!).slice(0, WEIGHT);
  const support = ranked.reduce((bits, position) => bits | (1 << position), 0);
  const answer = game.parseResult(new Uint8Array([support & 255, support >> 8]));
  return game.finish(answer);
}

describe('chosen-flip support recovery game', () => {
  it('recovers exact support in fresh vulnerable trials and stays near baseline under the control', async () => {
    const wins = [0, 0];
    for (let seed = 1; seed <= 200; seed++) {
      for (const mode of [false, true]) {
        const outcome = await meanSort(seed, mode);
        wins[Number(mode)] += Number(outcome.won);
        expect(outcome.queries.filter((query) => query.method === 'measure')).toHaveLength(QUERY_BUDGET);
      }
    }
    expect(wins[0]).toBeGreaterThanOrEqual(195);
    // Predeclared finite tolerance for the 1/1,820 null: at most 3 wins / 200.
    expect(wins[1]).toBeLessThanOrEqual(3);
  });

  it('rejects malformed returns, invalid indices and incomplete query plans', async () => {
    const game = createSupportRecoveryChallenge({ seed: 11 });
    expect(() => game.parseResult(new Uint8Array([0, 0]))).toThrow('exactly 4');
    expect(() => game.parseResult(new Uint8Array([15]))).toThrow('exactly 2');
    await expect(game.oracles.measure(DIMENSION)).rejects.toThrow('integer');

    const partial = createSupportRecoveryChallenge({ seed: 11 });
    await partial.oracles.info(undefined);
    const result = await partial.finish(partial.parseResult(new Uint8Array([15, 0])));
    expect(result.won).toBe(false);
    expect(result.record).toMatchObject({ complete_measurement_plan: false });
  });
});
