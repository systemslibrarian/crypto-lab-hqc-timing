import { describe, expect, it } from 'vitest';

import { CHALLENGE_NOTES, READING_LIST, recordFor, withReading } from './reading.ts';

/** Reading order: each entry's DOI, or its official source when it has none. */
const EXPECTED = [
  '10.1109/tit.2018.2804444',
  '10.1007/978-3-030-38471-5_22',
  '10.3934/amc.2020126',
  'https://eprint.iacr.org/2013/298',
  '10.46586/tches.v2022.i3.223-263',
  'https://www.usenix.org/conference/usenixsecurity24/presentation/schr%C3%B6der',
  '10.1007/978-3-032-35398-6_8',
] as const;

describe('HQC Timing Further reading data', () => {
  it('pins the reviewed seven-source list', () => {
    expect(READING_LIST.map((entry) => entry.doi ?? entry.officialSource)).toEqual(EXPECTED);
    for (const entry of READING_LIST) {
      if (entry.doi === null) expect(entry.noDoiReason?.trim()).toBeTruthy();
    }
  });

  it('closes each entry the Challenge cites with the Challenge sentence', () => {
    for (const { paper, why } of CHALLENGE_NOTES) expect(recordFor(paper).note.endsWith(`Challenge: ${why}`)).toBe(true);
  });

  it('gives the Challenge card the same notes and links as before the list moved to JSON', () => {
    const card = withReading({ construction: 'construction', game: 'game', budget: 'budget', predict: 'predict' });
    expect(card.notes).toEqual([
      'Read: Wafo-Tapa et al., “A practicable timing attack against HQC and its countermeasure,” Advances in Mathematics of Communications (2020). Motivates the chosen-bit-flip, weight-dependent timing recovery game; the game is an abstract model, not an HQC implementation.',
      'Read: Mather, Oswald, Bandenburg and Wójcik, “Does My Device Leak Information? An a priori Statistical Power Analysis of Leakage Detection Tests,” IACR ePrint 2013/298. Supports reporting sampled success with uncertainty and a separate constant-time control.',
    ]);
    expect(card.links).toEqual([
      { href: 'https://doi.org/10.3934/amc.2020126', label: 'Wafo-Tapa et al. (2020), via its DOI' },
      { href: 'https://eprint.iacr.org/2013/298', label: 'Mather et al. (2013), official source (no DOI)' },
    ]);
  });
});
