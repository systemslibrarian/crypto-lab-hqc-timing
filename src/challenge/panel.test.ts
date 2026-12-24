import { describe, expect, it } from 'vitest';
import pageHelpers from '../../node_modules/crypto-lab-hidden-bit/python/labkit/helpers.py?raw';
import kitHelpers from '../../python/labkit/helpers.py?raw';
import kitOracle from '../../python/oracle.py?raw';
import kitReadme from '../../python/README.md?raw';
import kitRunner from '../../python/run_game.py?raw';
import { PYTHON_SOLUTION, PYTHON_STARTER, exercise } from '../student-challenge.ts';
import { BLIND_BASELINE, DIMENSION, NOISE, QUERY_BUDGET, SAMPLES_PER_BIT, WEIGHT } from './support-recovery.ts';

describe('Challenge panel text', () => {
  it('asks a question instead of giving the answer', () => {
    for (const constantTime of [false, true]) {
      const { card } = exercise(constantTime);
      expect(card?.predict.trim().endsWith('?')).toBe(true);
      for (const text of [card?.game, card?.construction, card?.budget, card?.predict]) {
        expect(text).not.toMatch(/lowest|smallest|faster/i);
      }
    }
  });

  it('keeps the attack out of the starter, which takes every sample and guesses', () => {
    expect(PYTHON_STARTER).toContain('# TODO');
    expect(PYTHON_STARTER).toContain('# a guess');
    expect(PYTHON_STARTER).not.toMatch(/sorted|mean|average|min\(|lowest/);
    expect(PYTHON_SOLUTION).toContain('sorted(');
  });

  it('states the game numbers that the code uses', () => {
    for (const constantTime of [false, true]) {
      const item = exercise(constantTime);
      expect(item.metric.explanation).toContain(BLIND_BASELINE);
      expect(item.card?.budget).toContain(`${QUERY_BUDGET} measurements, ${SAMPLES_PER_BIT} for each position`);
      expect(item.card?.construction).toContain(`${DIMENSION} positions, ${WEIGHT} of them`);
      expect(item.card?.construction).toContain(`σ = ${NOISE}`);
    }
    for (const text of [BLIND_BASELINE, String(QUERY_BUDGET)]) expect(kitReadme).toContain(text);
  });
});

describe('take-home Python kit', () => {
  it('has the helpers, the numbers, the time limit and the words of the page', () => {
    expect(kitHelpers).toBe(pageHelpers);
    expect(kitRunner).toContain('TIME_LIMIT = 4.0 ');
    expect(kitOracle).toContain(`DIMENSION = ${DIMENSION} `);
    expect(kitOracle).toContain(`WEIGHT = ${WEIGHT} `);
    expect(kitOracle).toContain(`NOISE = ${NOISE} `);
    expect(kitOracle).toContain(`SAMPLES_PER_BIT = ${SAMPLES_PER_BIT} `);
    expect(kitOracle).toContain(`BLIND_BASELINE = "${BLIND_BASELINE}"`);
    expect(kitOracle).toContain('"fixtures" / "messages.json"');
  });
});
