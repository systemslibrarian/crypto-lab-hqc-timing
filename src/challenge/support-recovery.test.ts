import type { StudentOutcome, WireValue } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it, vi } from 'vitest';
import decisions from '../../python/fixtures/decisions.json';
import fixture from '../../python/fixtures/support.json';
import { decode } from '../engine.ts';
import {
  BLIND_BASELINE, CHALLENGE_WORDS, DIMENSION, NOISE, QUERY_BUDGET, SAMPLES_PER_BIT, WEIGHT,
  createSupportRecoveryChallenge, encodeSupport, secureRandom, type TimingChallengeOptions,
} from './support-recovery.ts';

async function meanSort(seed: number | undefined, constantTime: boolean) {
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
  it('matches the shared noiseless model fixture for both timing classes', () => {
    const secret = new Uint8Array(fixture.dimension);
    for (const position of fixture.support) secret[position] = 1;
    const bits = new Uint8Array(2);
    for (const position of fixture.support) bits[position >> 3]! |= 1 << (position & 7);
    expect(Array.from(bits, (byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(fixture.bitset_hex);
    for (const row of fixture.measurements) {
      const injected = new Uint8Array(fixture.dimension);
      injected[row.flip_index] = 1;
      expect(decode(secret, injected, { n: fixture.dimension, noise: 0, constantTime: false }).time)
        .toBe(row.vulnerable_ideal_time);
      expect(decode(secret, injected, { n: fixture.dimension, noise: 0, constantTime: true }).time)
        .toBe(row.constant_time_ideal_time);
    }
  });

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

    const repeatedInfo = createSupportRecoveryChallenge({ seed: 13 });
    await repeatedInfo.oracles.info(undefined);
    await expect(repeatedInfo.oracles.info(undefined)).rejects.toThrow('at most 1');

    const repeatedPosition = createSupportRecoveryChallenge({ seed: 17 });
    await repeatedPosition.oracles.info(undefined);
    for (let i = 0; i < SAMPLES_PER_BIT; i++) await repeatedPosition.oracles.measure(0);
    await expect(repeatedPosition.oracles.measure(0)).rejects.toThrow('already has');
  });
});

interface DecisionCase {
  readonly name: string;
  readonly calls: readonly (readonly unknown[])[];
  readonly answer: unknown;
  readonly expect: { readonly result?: 'won' | 'plan' | 'support'; readonly refused?: string; readonly count?: number; readonly position?: number };
}

/** A JSON value from the fixture as the page's runner delivers it: bytes are written {"__bytes__": hex}. */
function revive(value: unknown): unknown {
  if (value && typeof value === 'object' && '__bytes__' in value) {
    return Uint8Array.from(String(value.__bytes__).match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  }
  return Array.isArray(value) ? value.map(revive) : value;
}

async function play(calls: DecisionCase['calls'], answer: unknown, options: TimingChallengeOptions): Promise<StudentOutcome> {
  const game = createSupportRecoveryChallenge(options);
  for (const [method, argument, times] of calls) {
    for (let k = 0; k < Number(times ?? 1); k++) {
      // oracle.f() without an argument reaches the page as an empty list.
      await game.oracles[String(method)]!((argument === undefined ? [] : revive(argument)) as WireValue);
    }
  }
  return game.finish(game.parseResult(revive(answer)));
}

const support = decisions.support;
const plan: DecisionCase['calls'] = [['info'], ...Array.from({ length: DIMENSION }, (_, i) => ['measure', i, SAMPLES_PER_BIT])];

describe('the decisions the page and the Python kit share', () => {
  it('has cases for every result and every refusal', () => {
    const cases = decisions.cases as readonly DecisionCase[];
    expect(new Set(cases.map((item) => item.expect.result).filter(Boolean))).toEqual(new Set(['won', 'plan', 'support']));
    const refusals = Object.keys(CHALLENGE_WORDS.errors).filter((key) => key !== 'shared_ended');
    expect(new Set(cases.map((item) => item.expect.refused).filter(Boolean))).toEqual(new Set(refusals));
  });

  it.each(decisions.cases as DecisionCase[])('$name', async ({ calls, answer, expect: expected }) => {
    if (expected.refused) {
      const text = CHALLENGE_WORDS.errors[expected.refused as keyof typeof CHALLENGE_WORDS.errors]
        .replace('{count}', String(expected.count)).replace('{position}', String(expected.position));
      const refusal = await play(calls, answer, { support }).then(() => 'not refused', (error: Error) => error.message);
      expect(refusal).toBe(text);
      return;
    }
    const outcome = await play(calls, answer, { support });
    const won = expected.result === 'won';
    expect(outcome.won).toBe(won);
    expect(outcome.title).toBe(CHALLENGE_WORDS.titles[won ? 'won' : 'lost']);
    expect(outcome.detail).toBe(CHALLENGE_WORDS.details[expected.result!]);
  });

  it('refuses every call and answer after a refusal and after the answer', async () => {
    const broken = createSupportRecoveryChallenge({ support });
    await expect(broken.oracles.measure!(DIMENSION)).rejects.toThrow('integer');
    await expect(broken.oracles.measure!(0)).rejects.toThrow(CHALLENGE_WORDS.errors.shared_ended);
    await expect(broken.finish(encodeSupport(new Uint8Array(DIMENSION)))).rejects.toThrow(CHALLENGE_WORDS.errors.shared_ended);
    const closed = createSupportRecoveryChallenge({ support });
    await closed.finish(closed.parseResult(new Uint8Array([15, 0])));
    await expect(closed.oracles.measure!(0)).rejects.toThrow(CHALLENGE_WORDS.errors.shared_ended);
  });
});

describe('what the program can see and how the game is drawn', () => {
  it('info holds the public numbers and nothing about the secret', async () => {
    for (const constantTime of [false, true]) {
      const game = createSupportRecoveryChallenge({ support, constantTime });
      expect(await game.oracles.info!([])).toEqual({ ...decisions.info, constant_time: constantTime });
    }
    expect(decisions.info.noise_sigma).toBe(NOISE);
  });

  it('records the result without the secret positions', async () => {
    const won = await play(plan, { __bytes__: '1222' }, { support });
    expect(won.record).toEqual({
      exact_support: true, complete_measurement_plan: true, constant_time: false, query_budget: QUERY_BUDGET, blind_baseline: BLIND_BASELINE,
    });
    expect(won.queries).toHaveLength(QUERY_BUDGET + 1);
    const lost = await play(plan, { __bytes__: '0f00' }, { support, constantTime: true });
    expect(lost.record).toEqual({
      exact_support: false, complete_measurement_plan: true, constant_time: true, query_budget: QUERY_BUDGET, blind_baseline: BLIND_BASELINE,
    });
  });

  it('states the blind baseline that 16 choose 4 gives', () => {
    let ways = 0;
    for (let bits = 0; bits < 2 ** DIMENSION; bits++) {
      ways += Number(bits.toString(2).replaceAll('0', '').length === WEIGHT);
    }
    expect(BLIND_BASELINE).toBe(`1/${ways.toLocaleString('en-US')}`);
  });

  it('draws the secret and every sample from the cryptographic generator', async () => {
    const drawn = vi.spyOn(crypto, 'getRandomValues');
    const plain = vi.spyOn(Math, 'random');
    try {
      const outcome = await meanSort(undefined, false);
      expect(outcome.won).toBe(true);
      // At least four draws for the positions and two for each Gaussian sample.
      expect(drawn.mock.calls.length).toBeGreaterThanOrEqual(WEIGHT + 2 * QUERY_BUDGET);
      expect(plain).not.toHaveBeenCalled();
    } finally {
      drawn.mockRestore();
      plain.mockRestore();
    }
  });

  it('secureRandom fills [0, 1) with 53-bit fractions', () => {
    const draw = (high: number, low: number): number => {
      const drawn = vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
        (array as Uint32Array).set([high, low]);
        return array;
      });
      try { return secureRandom(); } finally { drawn.mockRestore(); }
    };
    expect(draw(0, 0)).toBe(0);
    expect(draw(0xffffffff, 0xffffffff)).toBe(1 - 2 ** -53);
    expect(draw(0x80000000, 0)).toBe(0.5);
    expect(draw(0, 0x80000000)).toBe(2 ** -28);
  });

  it('gives every game new positions and new noise', async () => {
    const answers = new Set<string>();
    const samples = new Set<string>();
    for (let k = 0; k < 40; k++) {
      const game = createSupportRecoveryChallenge();
      await game.oracles.info!([]);
      const means: number[] = [];
      const seen: number[] = [];
      for (let i = 0; i < DIMENSION; i++) {
        const row: number[] = [];
        for (let t = 0; t < SAMPLES_PER_BIT; t++) row.push(await game.oracles.measure!(i) as number);
        seen.push(...row);
        means.push(row.reduce((a, b) => a + b, 0));
      }
      samples.add(seen.join());
      answers.add(means.map((_, i) => i).sort((a, b) => means[a]! - means[b]!).slice(0, WEIGHT).sort((a, b) => a - b).join());
    }
    expect(samples.size).toBe(40);
    // 40 draws out of 1,820 choices: 8 or more repeats have a probability of about three in a billion.
    expect(answers.size).toBeGreaterThanOrEqual(33);
  });

  it('gives samples with the stated noise around 44, 60 and 84 units', async () => {
    for (const [constantTime, position, ideal] of [[false, 1, 44], [false, 0, 60], [true, 1, 84], [true, 0, 84]] as const) {
      const samples: number[] = [];
      for (let seed = 1; seed <= 250; seed++) {
        const game = createSupportRecoveryChallenge({ seed, support, constantTime });
        for (let t = 0; t < SAMPLES_PER_BIT; t++) samples.push(await game.oracles.measure!(position) as number);
      }
      expect(samples.every(Number.isInteger)).toBe(true);
      const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
      const deviation = Math.sqrt(samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length);
      // 4,000 samples: the mean's standard error is 0.13 and the deviation's is 0.09.
      expect(Math.abs(mean - ideal)).toBeLessThan(0.7);
      expect(Math.abs(deviation - NOISE)).toBeLessThan(0.5);
    }
  });
});
