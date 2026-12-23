import { addNativeKitNotice } from './native-kit-notice';
import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/mean_sort.py?raw';
import {
  BLIND_BASELINE,
  DIMENSION,
  QUERY_BUDGET,
  SAMPLES_PER_BIT,
  WEIGHT,
  createSupportRecoveryChallenge,
} from './challenge/support-recovery.ts';
import { withReading } from './reading.ts';

export const PYTHON_STARTER = starter;
export const PYTHON_SOLUTION = solution;

function exercise(constantTime: boolean): StudentExercise<Uint8Array> {
  return {
    id: constantTime ? 'hqc-timing-constant-time-control' : 'hqc-timing-support-recovery',
    label: constantTime ? 'Try the constant-time control' : 'Recover the secret support',
    description: constantTime
      ? 'Repeat the same chosen-flip attack after the modeled weight-dependent timing term is removed.'
      : 'Use chosen bit flips and noisy timing samples to identify every secret position.',
    inputHint: `Return exactly two bytes. Bit i of the little-endian bitset marks position i, with exactly ${WEIGHT} bits set.`,
    apiHint: `def recover(oracle) calls info() once and measure(flip_index) ${SAMPLES_PER_BIT} times for each of ${DIMENSION} positions.`,
    metric: {
      kind: 'recovery',
      explanation: constantTime
        ? `Exact support recovery over fresh independent trials should stay near the blind baseline ${BLIND_BASELINE}, because all ideal times are equal. The reported Wilson interval describes only the sampled synthetic trials.`
        : `Exact support recovery over fresh independent supports and Gaussian noise trials. A blind fixed-weight guess succeeds with probability ${BLIND_BASELINE}; the reported Wilson interval describes sampled synthetic trials.`,
    },
    card: withReading({
      construction: `A fresh, uniformly sampled ${WEIGHT}-of-${DIMENSION} secret support drives a synthetic decoder. A chosen flip either removes a secret bit or adds one. Each timing sample has an independent Gaussian noise draw with σ = 8 time units. The control removes the weight-dependent timing term.`,
      game: `Recover the exact support bitset. The private support is never returned by the oracle. ${constantTime ? 'This control has no support-dependent timing signal.' : 'Lower per-position mean timing indicates a support bit.'}`,
      budget: `One free info call and exactly ${QUERY_BUDGET} measurements: ${SAMPLES_PER_BIT} per position. Invalid indices, excess calls, malformed answers, wrong weight, exceptions and timeouts fail closed.`,
      predict: constantTime
        ? `A timing-only program should recover exact support near ${BLIND_BASELINE}, even after averaging.`
        : 'Sorting the measured means should recover almost every fresh support under these teaching parameters.',
    }),
    starter: 'async function recover(_oracle) { return new Uint8Array([0, 15]); }',
    python: {
      starter,
      apiHint: 'def recover(oracle) -> bytes. info() returns dimension, weight, noise_sigma, samples_per_bit, query_budget, constant_time and bit_order; measure(i) returns one number.',
    },
    worked: {
      source: 'async function recover(oracle) { /* average each position, select the lowest four means */ }',
      pythonSource: solution,
      title: 'Rank each chosen-flip mean',
      prediction: constantTime ? `Exact success near ${BLIND_BASELINE}.` : 'Near-certain exact recovery in the vulnerable model.',
      explanation: constantTime
        ? 'With equal ideal times, the rank order is independent of the private support; averaging reduces noise but cannot create a support signal.'
        : 'Flipping a true secret bit lowers modeled error weight and ideal time. The four smallest sample means identify the four support positions. The checker compares the complete two-byte bitset and requires the full measurement plan.',
    },
    createGame: () => createSupportRecoveryChallenge({ constantTime }),
  };
}

export function mountHqcChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [exercise(false), exercise(true)],
    kind: 'Recover',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover a fresh secret support from chosen-flip timing measurements.',
    intro: 'The guided model runs the attack for you. Here you write the recovery program and compare the leaky decoder model with the constant-time control.',
    rules: `Each trial samples a fresh ${WEIGHT}-of-${DIMENSION} support and fresh Gaussian timing noise. Call info once; measure each position ${SAMPLES_PER_BIT} times; return exactly two bytes with ${WEIGHT} bits set. The checker compares every bit, not a rounded accuracy score.`,
    runtimeHint: 'Each trial receives fresh private state in an isolated Python worker. An external deadline terminates a timed-out run.',
    traceHint: 'The transcript contains only public parameters and chosen-flip timing samples. It does not reveal the support before scoring.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict which positions will be faster after a chosen bit flip.',
        'Average the allowed samples and return a fixed-width support bitset.',
        'Run the same program against the constant-time control.',
        'Compare both sampled success intervals with the blind fixed-weight baseline.',
      ],
      handIn: 'Submit your Python program, completed run identifiers and success intervals for both modes, plus one sentence explaining why the constant-time result is a model control rather than a proof about real HQC.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'hqc-timing-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'hqc-timing-support-recovery.json',
    onMount: (mounted) => { addNativeKitNotice(mounted); },
  });
}
