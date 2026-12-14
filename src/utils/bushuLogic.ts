import type {
  BushuItem,
  FilterState,
  PersistedAppState,
  ThemeMode,
  TierKey,
  ViewMode,
} from '../types/bushu';

export const STORAGE_KEY = 'bushu_studio_state_v1';
export const STATE_VERSION = 1;

const VALID_TIERS = new Set<TierKey>([
  'ALL',
  'top10',
  'r11',
  'r26',
  'r51',
  'r101',
  'r151',
  'lain',
]);

const VALID_VIEW_MODES = new Set<ViewMode>(['catalog', 'flashcard']);
const VALID_THEMES = new Set<ThemeMode>(['light', 'dark']);

export function createDefaultState(prefersDark = false): PersistedAppState {
  return {
    version: STATE_VERSION,
    theme: prefersDark ? 'dark' : 'light',
    viewMode: 'catalog',
    filters: {
      tier: 'ALL',
      search: '',
      onlyHot: false,
      onlyUnknown: false,
      shuffleSeed: null,
    },
    knownIds: [],
    catalogScrollY: 0,
    flashcardIndex: 0,
    highlightRadical: true,
  };
}

/** Deterministic PRNG (Mulberry32) so shuffled deck order persists across reloads */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = items.slice();
  let state = seed >>> 0;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function matchesSearch(item: BushuItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  if (item.radical.toLowerCase().includes(normalizedQuery)) return true;
  if (item.reading.toLowerCase().includes(normalizedQuery)) return true;
  if (item.description.toLowerCase().includes(normalizedQuery)) return true;
  if (item.displayNo.toLowerCase().includes(normalizedQuery)) return true;
  if (item.tierLabel.toLowerCase().includes(normalizedQuery)) return true;
  for (const ex of item.examples) {
    if (ex.word.toLowerCase().includes(normalizedQuery)) return true;
    if (ex.meaning.toLowerCase().includes(normalizedQuery)) return true;
  }
  return false;
}

export function filterBushuItems(
  items: readonly BushuItem[],
  filters: FilterState,
  knownSet: ReadonlySet<string>,
): BushuItem[] {
  const q = normalizeQuery(filters.search);
  const filtered = items.filter((item) => {
    if (filters.tier !== 'ALL' && item.tierKey !== filters.tier) {
      return false;
    }
    if (filters.onlyHot && !item.isHot) {
      return false;
    }
    if (filters.onlyUnknown && knownSet.has(item.id)) {
      return false;
    }
    return matchesSearch(item, q);
  });

  if (filters.shuffleSeed !== null) {
    return seededShuffle(filtered, filters.shuffleSeed);
  }
  return filtered;
}

export function hasActiveFilters(filters: FilterState): boolean {
  return (
    filters.tier !== 'ALL' ||
    filters.search.trim().length > 0 ||
    filters.onlyHot ||
    filters.onlyUnknown ||
    filters.shuffleSeed !== null
  );
}

export function computeTierCounts(items: readonly BushuItem[]): Record<TierKey, number> {
  const counts: Record<TierKey, number> = {
    ALL: items.length,
    top10: 0,
    r11: 0,
    r26: 0,
    r51: 0,
    r101: 0,
    r151: 0,
    lain: 0,
  };
  for (const item of items) {
    counts[item.tierKey] = (counts[item.tierKey] || 0) + 1;
  }
  return counts;
}

export function computeProgress(total: number, knownCount: number): {
  known: number;
  total: number;
  percent: number;
} {
  const safeTotal = Math.max(0, total);
  const safeKnown = Math.min(Math.max(0, knownCount), safeTotal);
  const percent = safeTotal === 0 ? 0 : Math.round((safeKnown / safeTotal) * 100);
  return { known: safeKnown, total: safeTotal, percent };
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(0, Math.floor(index)), length - 1);
}

export function clampScrollY(scrollY: number, maxScrollY?: number): number {
  if (!Number.isFinite(scrollY) || scrollY < 0) return 0;
  const rounded = Math.round(scrollY);
  if (typeof maxScrollY === 'number' && Number.isFinite(maxScrollY)) {
    return Math.min(rounded, Math.max(0, Math.round(maxScrollY)));
  }
  return rounded;
}

export function getAdjacentId(
  items: readonly BushuItem[],
  currentId: string,
  direction: -1 | 1,
): string | null {
  if (items.length === 0) return null;
  const idx = items.findIndex((it) => it.id === currentId);
  if (idx === -1) return null;
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= items.length) return null;
  return items[nextIdx].id;
}

export function toggleKnownId(knownIds: readonly string[], id: string): string[] {
  if (knownIds.includes(id)) {
    return knownIds.filter((item) => item !== id);
  }
  return [...knownIds, id];
}

export const MAX_KNOWN_IDS = 211;
export const MAX_ID_LENGTH = 16;

export function sanitizeKnownIds(
  ids: unknown,
  validIds: ReadonlySet<string>,
): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of ids) {
    if (
      typeof raw === 'string' &&
      raw.length >= 1 &&
      raw.length <= MAX_ID_LENGTH &&
      validIds.has(raw) &&
      !seen.has(raw)
    ) {
      seen.add(raw);
      clean.push(raw);
      if (clean.length >= MAX_KNOWN_IDS) break;
    }
  }
  return clean;
}

export function mergeKnownIds(
  localIds: readonly string[],
  cloudIds: readonly string[],
  validIds: ReadonlySet<string>,
): string[] {
  return sanitizeKnownIds([...cloudIds, ...localIds], validIds);
}

export function areStringListsEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function parsePersistedState(
  raw: string | null | undefined,
  validIds: ReadonlySet<string>,
  prefersDark = false,
): PersistedAppState {
  const fallback = createDefaultState(prefersDark);
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const theme: ThemeMode =
      typeof parsed.theme === 'string' && VALID_THEMES.has(parsed.theme as ThemeMode)
        ? (parsed.theme as ThemeMode)
        : fallback.theme;

    const viewMode: ViewMode =
      typeof parsed.viewMode === 'string' && VALID_VIEW_MODES.has(parsed.viewMode as ViewMode)
        ? (parsed.viewMode as ViewMode)
        : fallback.viewMode;

    const rawFilters =
      parsed.filters && typeof parsed.filters === 'object'
        ? (parsed.filters as Record<string, unknown>)
        : {};

    const tier: TierKey =
      typeof rawFilters.tier === 'string' && VALID_TIERS.has(rawFilters.tier as TierKey)
        ? (rawFilters.tier as TierKey)
        : 'ALL';

    const search = typeof rawFilters.search === 'string' ? rawFilters.search.slice(0, 120) : '';
    const onlyHot = typeof rawFilters.onlyHot === 'boolean' ? rawFilters.onlyHot : false;
    const onlyUnknown =
      typeof rawFilters.onlyUnknown === 'boolean' ? rawFilters.onlyUnknown : false;
    const shuffleSeed =
      typeof rawFilters.shuffleSeed === 'number' && Number.isFinite(rawFilters.shuffleSeed)
        ? Math.floor(rawFilters.shuffleSeed)
        : null;

    const knownIdsRaw = Array.isArray(parsed.knownIds) ? parsed.knownIds : [];
    const knownSet = new Set<string>();
    for (const id of knownIdsRaw) {
      if (typeof id === 'string' && validIds.has(id)) {
        knownSet.add(id);
      }
    }

    const catalogScrollY =
      typeof parsed.catalogScrollY === 'number' ? clampScrollY(parsed.catalogScrollY) : 0;

    const flashcardIndex =
      typeof parsed.flashcardIndex === 'number' && Number.isFinite(parsed.flashcardIndex)
        ? Math.max(0, Math.floor(parsed.flashcardIndex))
        : 0;

    const highlightRadical =
      typeof parsed.highlightRadical === 'boolean' ? parsed.highlightRadical : true;

    return {
      version: STATE_VERSION,
      theme,
      viewMode,
      filters: {
        tier,
        search,
        onlyHot,
        onlyUnknown,
        shuffleSeed,
      },
      knownIds: Array.from(knownSet),
      catalogScrollY,
      flashcardIndex,
      highlightRadical,
    };
  } catch {
    return fallback;
  }
}

export function serializePersistedState(state: PersistedAppState): string {
  return JSON.stringify(state);
}
