import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

export const READING_DATA = {
  papers: {
    decoder: {
      doi: '10.3934/amc.2020126',
      cite: 'Wafo-Tapa et al., “A practicable timing attack against HQC and its countermeasure,” Advances in Mathematics of Communications (2020)',
      short: 'Wafo-Tapa et al. (2020)', library: 'CL9637', checkedUtc: '2026-12-14',
    },
    rejection: {
      doi: '10.46586/tches.v2022.i3.223-263',
      cite: 'Guo et al., “Don’t Reject This: Key-Recovery Timing Attacks Due to Rejection-Sampling in HQC and BIKE,” TCHES 2022',
      short: 'Guo et al. (2022)', library: 'CL1894', checkedUtc: '2026-12-14',
    },
    division: {
      url: 'https://www.usenix.org/conference/usenixsecurity24/presentation/schr%C3%B6der',
      cite: 'Schröder et al., “Divide and Surrender: Exploiting Variable Division Instruction Timing in HQC Key Recovery,” USENIX Security 2024',
      short: 'Schröder et al. (2024)', library: 'CL1670', checkedUtc: '2026-12-14',
    },
    compiler: {
      doi: '10.1007/978-3-032-35398-6_8',
      cite: 'Dong and Guo, “Breaking Optimized HQC,” CRYPTO 2026',
      short: 'Dong and Guo (2026)', library: 'CL1863', checkedUtc: '2026-12-14',
    },
    power: {
      url: 'https://eprint.iacr.org/2013/298',
      cite: 'Mather, Oswald, Bandenburg and Wójcik, “Does My Device Leak Information? An a priori Statistical Power Analysis of Leakage Detection Tests,” IACR ePrint 2013/298',
      short: 'Mather et al. (2013)', library: 'CL474', checkedUtc: '2026-12-14',
    },
  },
  exhibits: {
    'timing-model': [
      { paper: 'decoder', why: 'Documents the historical BCH decoder timing signal; this lab models the weight relationship with synthetic times.' },
    ],
    'evidence-lab': [
      { paper: 'power', why: 'Frames false alarms, missed detections and planned statistical power in leakage testing.' },
    ],
    'attack-history': [
      { paper: 'rejection', why: 'Shows a distinct rejection-sampling leak after decoder hardening.' },
      { paper: 'division', why: 'Shows the variable-division instruction leak in a specific optimized implementation.' },
      { paper: 'compiler', why: 'Shows why compiler output and target build matter for timing review.' },
    ],
    challenge: [
      { paper: 'decoder', why: 'Motivates the chosen-bit-flip, weight-dependent timing recovery game; the game is an abstract model, not an HQC implementation.' },
      { paper: 'power', why: 'Supports reporting sampled success with uncertainty and a separate constant-time control.' },
    ],
  },
  labels: {
    'timing-model': 'Weight-dependent timing model',
    'evidence-lab': 'Leakage testing and power',
    'attack-history': 'Distinct implementation leaks',
    challenge: 'Challenge',
  },
} as const satisfies ReadingData;

export function withReading(card: Omit<StudentExerciseCard, 'notes' | 'links'>): StudentExerciseCard {
  return withReadingNotes(READING_DATA, 'challenge', card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, {
    exhibitOrder: ['timing-model', 'evidence-lab', 'attack-history', 'challenge'],
  });
}
