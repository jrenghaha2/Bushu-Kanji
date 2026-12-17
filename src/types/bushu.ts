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

export type ViewMode = 'catalog' | 'flashcard' | 'quiz' | 'admin';

export type ThemeMode = 'light' | 'dark';

export type UserRole = 'superadmin' | 'admin' | 'user';

export type ActivityAction =
  | 'login'
  | 'progress_sync'
  | 'quiz_complete'
  | 'progress_reset'
  | 'role_change';

export interface UserActivityRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  knownCount: number;
  quizCompletedCount: number;
  totalQuizCorrect: number;
  totalQuizQuestions: number;
  lastViewMode: ViewMode;
  createdAtMs: number;
  updatedAtMs: number;
  lastActiveAtMs: number;
}

export interface ActivityLogRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  action: ActivityAction;
  detail: string;
  knownCount: number;
  quizCorrect: number;
  quizTotal: number;
  createdAtMs: number;
}

export interface AdminRoleRecord {
  userId: string;
  email: string;
  displayName: string;
  role: 'admin';
  grantedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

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
