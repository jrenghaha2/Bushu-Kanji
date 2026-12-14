export type TierKey =
  | 'ALL'
  | 'top10'
  | 'r11'
  | 'r26'
  | 'r51'
  | 'r101'
  | 'r151'
  | 'lain';

export type ItemTierKey = Exclude<TierKey, 'ALL'>;

export type ViewMode = 'catalog' | 'flashcard' | 'quiz';

export type ThemeMode = 'light' | 'dark';

/** Compact stroke tuple: [1 = radical stroke (highlighted), 0 = context stroke, SVG path d] */
export type StrokeTuple = [0 | 1, string];

export type WordSegment =
  | { t: 'x'; v: string }
  | { t: 'k'; c: string; s: StrokeTuple[] };

export interface BushuExample {
  word: string;
  meaning: string;
  segments: WordSegment[];
}

export interface BushuItem {
  id: string;
  rank: number;
  displayNo: string;
  tierKey: ItemTierKey;
  tierLabel: string;
  isHot: boolean;
  radical: string;
  reading: string;
  nameId?: string;
  description: string;
  examples: BushuExample[];
  totalCount: number;
}

export interface FilterState {
  tier: TierKey;
  search: string;
  onlyHot: boolean;
  onlyUnknown: boolean;
  shuffleSeed: number | null;
}

export interface PersistedAppState {
  version: number;
  theme: ThemeMode;
  viewMode: ViewMode;
  filters: FilterState;
  knownIds: string[];
  knownUpdatedAt: number;
  flashcardIndex: number;
  highlightRadical: boolean;
}
