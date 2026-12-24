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
  CHALLENGE_WORDS as words,
  DIMENSION,
  NOISE,
  QUERY_BUDGET,
  SAMPLES_PER_BIT,
  WEIGHT,
  createSupportRecoveryChallenge,
} from './challenge/support-recovery.ts';
import { TIME_PER_ERROR } from './engine.ts';
import { withReading } from './reading.ts';

export const PYTHON_STARTER = starter;
export const PYTHON_SOLUTION = solution;

export function exercise(constantTime: boolean): StudentExercise<Uint8Array> {
  return {
    id: constantTime ? words.exercises.constant_time : words.exercises.leaky,
    label: constantTime ? 'Try the constant-time control' : 'Recover the secret support',
    description: constantTime
      ? 'The same game, but the decoder now takes the same time for every flip. Only random noise is left. Run your program again and compare.'
      : 'The secret support is the set of four positions that hold a secret error. Flip one bit at a time, use the noisy decoding times, and find all four.',
    inputHint: `Return two bytes that mark your ${WEIGHT} positions: bit i is 1 for position i. In Python: sum(1 << i for i in positions).to_bytes(2, "little").`,
    apiHint: `Call info() once and measure(i) ${SAMPLES_PER_BIT} times for each position i from 0 to ${DIMENSION - 1}, then return two bytes.`,
    metric: {
      kind: 'recovery',
      explanation: constantTime
        ? `Success rate: the share of games in which your two bytes marked all four secret positions. Here the times do not depend on the secret, so any program that follows the rules wins with probability ${BLIND_BASELINE}, the same as a blind guess. Most batches show 0 wins.`
        : `Success rate: the share of games in which your two bytes marked all four secret positions. Every game has new secret positions and new noise. A blind guess wins with probability ${BLIND_BASELINE}, because there are 1,820 ways to choose 4 positions out of 16.`,
    },
    card: withReading({
      construction: constantTime
        ? `This lab’s decoder model with the defense switched on. ${DIMENSION} positions, ${WEIGHT} of them with a secret error. The ideal decoding time is the same for every flip. Each sample adds new Gaussian noise with standard deviation σ = ${NOISE} time units.`
        : `This lab’s decoder model, not a real HQC decoder. ${DIMENSION} positions, ${WEIGHT} of them with a secret error. The ideal decoding time grows by ${TIME_PER_ERROR} time units for every error the decoder has to correct. Each sample adds new Gaussian noise with standard deviation σ = ${NOISE} time units.`,
      game: 'Each oracle.measure(i) flips the bit at position i, runs the decoder once and returns the noisy time. If position i holds a secret error, the flip removes it. If not, the flip adds a new error. The oracle never tells you which one happened.',
      budget: `One free oracle.info() call and ${QUERY_BUDGET} measurements, ${SAMPLES_PER_BIT} for each position. Your program must use all of them. A wrong position, a 17th sample of one position, a second info() call or an answer in the wrong format ends the game as an error.`,
      predict: constantTime
        ? 'Every flip now takes the same ideal time. How often will your program be right, and does it help to average more samples?'
        : 'How many errors are left after a flip at a secret position, and how many after a flip at any other position? What does that do to the time, and what do 16 samples give you that one sample does not?',
    }),
    starter: 'async function recover(_oracle) { return new Uint8Array([15, 0]); }',
    python: {
      starter,
      apiHint: `recover(oracle) calls oracle.info() once (it returns the numbers of the game as a dict) and oracle.measure(i) ${SAMPLES_PER_BIT} times for each position i from 0 to ${DIMENSION - 1} (each call returns one time, an int), and returns two bytes.`,
    },
    worked: {
      source: 'async function recover(oracle) { /* average each position, then take the four lowest averages */ }',
      pythonSource: solution,
      title: 'Average the samples, then take the four lowest',
      prediction: constantTime
        ? `Wins with probability ${BLIND_BASELINE}, like a blind guess.`
        : 'Wins almost every game: it is expected to miss fewer than one game in a million.',
      explanation: constantTime
        ? 'Every flip has the same ideal time, so the four lowest averages are low only because of the noise. They say nothing about the secret. Averaging makes the noise smaller, but there is no difference left to find. This is a control in the model. It does not show that a real program runs in constant time.'
        : `A flip at a secret position removes an error: 3 errors are left and the ideal time is 44 units. A flip at any other position adds one: 5 errors and 60 units. One sample has noise of ${NOISE} units, so single samples often come in the wrong order: a program that uses one sample per position wins only about one game in four. The average of ${SAMPLES_PER_BIT} samples has noise of 2 units, so a gap of 16 units is easy to see. The constant-time control removes this gap.`,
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
    goal: 'Find four secret positions from nothing but decoding times.',
    intro: 'In the timing lab above, the page runs the attack for you. Here you write the program that finds the secret positions. Then you run the same program against a constant-time decoder and compare.',
    rules: `Every game has ${WEIGHT} new secret positions out of ${DIMENSION} and new timing noise. Your program calls oracle.info() once and oracle.measure(i) ${SAMPLES_PER_BIT} times for every position i, and returns two bytes with ${WEIGHT} bits set. You win when all ${QUERY_BUDGET} samples were taken and your bytes mark exactly the four secret positions. Three out of four is a loss. A broken rule, an error or a game longer than 4 seconds stops the batch, and it never counts as a win.`,
    runtimeHint: 'Every game runs your program again from the start, with new secret positions. Python runs in a separate worker on this page. A game that takes longer than 4 seconds is stopped, and the next Run starts clean.',
    traceHint: 'Your calls in the last game and what they returned. The secret positions are not shown.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Work out the number of errors after a flip at a secret position and after a flip at any other position. Which flip should be faster?',
        'Run the starter and look at the 16 times it prints for position 0. How far apart are they?',
        'Write the rule that turns the times into four positions, and run 20 games.',
        'Run the same program against the constant-time control. Compare both success rates with the blind guess.',
      ],
      handIn: 'Your Python program, the wins and the 95% interval for both exercises, and one sentence that explains why the constant-time result is a control in this model and not a proof about real HQC.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'hqc-timing-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'hqc-timing-support-recovery.json',
    onMount: (mounted) => {
      addNativeKitNotice(mounted);
      // The starter prints. The printed-text box and its section share one name, which axe
      // reports as two landmarks with the same name; the box gets a name of its own.
      const printed = mounted.querySelector('#student-output');
      printed?.removeAttribute('aria-labelledby');
      printed?.setAttribute('aria-label', 'Printed text of the last game');
    },
  });
}
