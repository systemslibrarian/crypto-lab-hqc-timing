/**
 * Student Challenge: find the four secret error positions from decoding times.
 * Every sample comes from the lab's own decoder model (decode in ../engine.ts).
 * The words the student sees are kept in python/fixtures/messages.json, which
 * the Python kit reads too.
 */
import {
  createBudgetedGame,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';
import words from '../../python/fixtures/messages.json';
import { createRng, decode, hammingWeight, makeSecret, type Rng } from '../engine.ts';

export const DIMENSION = 16;
export const WEIGHT = 4;
export const NOISE = 8;
export const SAMPLES_PER_BIT = 16;
export const QUERY_BUDGET = DIMENSION * SAMPLES_PER_BIT;
export const RESULT_BYTES = 2;
export const BLIND_BASELINE = '1/1,820';
export const CHALLENGE_WORDS = words;

export interface TimingChallengeOptions {
  readonly constantTime?: boolean;
  /** Tests only: a repeatable game. Without a seed every draw is cryptographic. */
  readonly seed?: number;
  /** Tests only: the four secret positions. */
  readonly support?: readonly number[];
}

/**
 * A number in [0, 1) with 53 random bits from the browser's cryptographic
 * generator. The page's exhibits use a small seeded generator so that a run can
 * be repeated. A Challenge game must not: its 256 returned samples are enough to
 * find a 32-bit seed by trying them all, and the seed gives away the secret.
 */
export const secureRandom: Rng = () => {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  return ((high! >>> 5) * 2 ** 26 + (low! >>> 6)) / 2 ** 53;
};

/** The two output bytes encode positions 0–15, least significant bit first. */
export function encodeSupport(secret: Uint8Array): Uint8Array {
  if (secret.length !== DIMENSION) throw new Error('Wrong support dimension.');
  const out = new Uint8Array(2);
  for (let i = 0; i < DIMENSION; i++) out[i >> 3]! |= (secret[i]! & 1) << (i & 7);
  return out;
}

function fixedSupport(positions: readonly number[]): Uint8Array {
  const secret = new Uint8Array(DIMENSION);
  for (const position of positions) secret[position] = 1;
  if (positions.length !== WEIGHT || hammingWeight(secret) !== WEIGHT) throw new Error('Wrong support.');
  return secret;
}

/** Two bytes, or a list of two byte values, with exactly four bits set. */
export function parseSupportAnswer(raw: unknown): Uint8Array {
  const isByte = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;
  if (!(raw instanceof Uint8Array) && !(Array.isArray(raw) && raw.every(isByte))) {
    throw new TypeError(words.errors.answer_type);
  }
  const answer = Uint8Array.from(raw);
  if (answer.length !== RESULT_BYTES) {
    throw new Error(words.errors.answer_length.replace('{count}', String(answer.length)));
  }
  const bits = new Uint8Array(DIMENSION);
  for (let i = 0; i < DIMENSION; i++) bits[i] = (answer[i >> 3]! >> (i & 7)) & 1;
  const marked = hammingWeight(bits);
  if (marked !== WEIGHT) {
    throw new Error(words.errors.answer_weight.replace('{count}', String(marked)));
  }
  return answer;
}

export function createSupportRecoveryChallenge(
  options: TimingChallengeOptions = {},
): StudentGame<Uint8Array> {
  const rng = options.seed === undefined ? secureRandom : createRng(options.seed);
  const secret = options.support ? fixedSupport(options.support) : makeSecret(DIMENSION, WEIGHT, rng);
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
            throw new TypeError(words.errors.info_argument);
          }
          infoCalls++;
          return info as unknown as WireValue;
        },
      },
      measure: {
        counted: true,
        run(argument: unknown): WireValue {
          if (typeof argument !== 'number' || !Number.isInteger(argument) || argument < 0 || argument >= DIMENSION) {
            throw new TypeError(words.errors.measure_input);
          }
          if (counts[argument]! >= SAMPLES_PER_BIT) {
            throw new Error(words.errors.position_full.replace('{position}', String(argument)));
          }
          counts[argument]++;
          const injected = new Uint8Array(DIMENSION);
          injected[argument] = 1;
          // The independent Gaussian draw and private support stay in this closure.
          return Math.round(decode(secret, injected, { n: DIMENSION, noise: NOISE, constantTime, rng }).time);
        },
      },
    },
    parseResult: parseSupportAnswer,
    judge(answer: Uint8Array) {
      const exact = answer.every((byte, index) => byte === expected[index]);
      const fullPlan = infoCalls === 1 && counts.every((count) => count === SAMPLES_PER_BIT);
      const won = exact && fullPlan;
      return {
        won,
        title: won ? words.titles.won : words.titles.lost,
        detail: won ? words.details.won : !fullPlan ? words.details.plan : words.details.support,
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
