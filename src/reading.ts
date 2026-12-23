import {
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly catalogId: string | null;
  readonly checkedUtc: string;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

const DECODER = '10.3934/amc.2020126';
const LEAKAGE_TESTING = 'https://eprint.iacr.org/2013/298';

/** The Challenge card also cites two Further reading entries from inside its own panel,
 * under the short names its links show. */
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [DECODER]: 'Wafo-Tapa et al. (2020)',
  [LEAKAGE_TESTING]: 'Mather et al. (2013)',
};

/** What the Challenge takes from each source; the same sentences close those entries' notes. */
export const CHALLENGE_NOTES = [
  { paper: DECODER, why: 'Motivates the chosen-bit-flip, weight-dependent timing recovery game; the game is an abstract model, not an HQC implementation.' },
  { paper: LEAKAGE_TESTING, why: 'Supports reporting sampled success with uncertainty and a separate constant-time control.' },
] as const;

const keyOf = (record: ReadingRecord): string => record.doi ?? record.officialSource ?? '';

export function recordFor(key: string): ReadingRecord {
  const record = READING_LIST.find((entry) => keyOf(entry) === key);
  if (!record) throw new Error(`The Challenge cites ${key}, which is not in src/reading.json.`);
  return record;
}

function paperFromList(key: string): ReadingPaper {
  const record = recordFor(key);
  const short = SHORT_NAMES[key];
  if (!short) throw new Error(`No short name for ${key}.`);
  return {
    ...(record.doi ? { doi: record.doi } : { url: record.officialSource }),
    cite: record.citation.replace(/\.$/, ''),
    short,
    library: record.catalogId ?? key,
    checkedUtc: record.checkedUtc,
  };
}

const CHALLENGE_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((key) => [key, paperFromList(key)])),
  exhibits: { challenge: CHALLENGE_NOTES },
  labels: { challenge: 'Challenge' },
};

export function withReading(card: Omit<StudentExerciseCard, 'notes' | 'links'>): StudentExerciseCard {
  return withReadingNotes(CHALLENGE_READING, 'challenge', card);
}
