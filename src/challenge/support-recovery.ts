import {
  createBudgetedGame,
  readBytes,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';
import { createRng, decode, hammingWeight, makeSecret, randomSeed } from '../engine.ts';

export const DIMENSION = 16;
export const WEIGHT = 4;
export const NOISE = 8;
export const SAMPLES_PER_BIT = 16;
export const QUERY_BUDGET = DIMENSION * SAMPLES_PER_BIT;
export const BLIND_BASELINE = '1/1,820';

export interface TimingChallengeOptions {
  readonly constantTime?: boolean;
  readonly seed?: number;
}

/** The two output bytes encode positions 0–15, least significant bit first. */
export function encodeSupport(secret: Uint8Array): Uint8Array {
  if (secret.length !== DIMENSION) throw new Error('Wrong support dimension.');
  const out = new Uint8Array(2);
  for (let i = 0; i < DIMENSION; i++) out[i >> 3]! |= (secret[i]! & 1) << (i & 7);
  return out;
}

export function createSupportRecoveryChallenge(
  options: TimingChallengeOptions = {},
): StudentGame<Uint8Array> {
  const rng = createRng(options.seed ?? randomSeed());
  const secret = makeSecret(DIMENSION, WEIGHT, rng);
  const expected = encodeSupport(secret);
  const constantTime = options.constantTime ?? false;
  const counts = new Uint8Array(DIMENSION);
  let infoCalls = 0;
  const info = Object.freeze({
    dimension: DIMENSION,
    weight: WEIGHT,
    noise_sigma: NOISE,
    samples_per_bit: SAMPLES_PER_BIT,
    query_budget: QUERY_BUDGET,
    constant_time: constantTime,
    bit_order: 'little-endian',
  });
  return createBudgetedGame<Uint8Array>({
    budget: QUERY_BUDGET,
    publicLimit: 1,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          if (argument !== undefined && argument !== null && !(Array.isArray(argument) && argument.length === 0)) {
            throw new TypeError('Call oracle.info() without an argument.');
          }
          infoCalls++;
          return info as unknown as WireValue;
        },
      },
      measure: {
        counted: true,
        run(argument: unknown): WireValue {
          if (typeof argument !== 'number' || !Number.isInteger(argument) || argument < 0 || argument >= DIMENSION) {
            throw new TypeError(`oracle.measure(flip_index) needs an integer from 0 to ${DIMENSION - 1}.`);
          }
          if (counts[argument]! >= SAMPLES_PER_BIT) {
            throw new Error(`Position ${argument} already has ${SAMPLES_PER_BIT} samples.`);
          }
          counts[argument]++;
          const injected = new Uint8Array(DIMENSION);
          injected[argument] = 1;
          // The independent Gaussian draw and private support stay in this closure.
          return Math.round(decode(secret, injected, { n: DIMENSION, noise: NOISE, constantTime, rng }).time);
        },
      },
    },
    parseResult(raw: unknown): Uint8Array {
      const answer = readBytes(raw, 'recover(oracle) return value', { exact: 2 });
      const bits = new Uint8Array(DIMENSION);
      for (let i = 0; i < DIMENSION; i++) bits[i] = (answer[i >> 3]! >> (i & 7)) & 1;
      if (hammingWeight(bits) !== WEIGHT) {
        throw new Error(`Return a two-byte support bitset with exactly ${WEIGHT} set bits.`);
      }
      return answer;
    },
    judge(answer: Uint8Array) {
      const exact = answer.every((byte, index) => byte === expected[index]);
      const fullPlan = infoCalls === 1 && counts.every((count) => count === SAMPLES_PER_BIT);
      const won = exact && fullPlan;
      return {
        won,
        title: won ? 'Exact support recovered' : 'Support recovery failed',
        detail: won
          ? `All ${DIMENSION} support bits matched after ${QUERY_BUDGET} chosen-flip measurements.`
          : !fullPlan
            ? `Call info once and measure every position exactly ${SAMPLES_PER_BIT} times.`
            : 'The two-byte support bitset did not match the fresh private support.',
        record: {
          exact_support: exact,
          complete_measurement_plan: fullPlan,
          constant_time: constantTime,
          query_budget: QUERY_BUDGET,
          blind_baseline: BLIND_BASELINE,
        },
      };
    },
  });
}
