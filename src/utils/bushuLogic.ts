import type {
  BushuItem,
  FilterState,
  PersistedAppState,
  ThemeMode,
  TierKey,
  ViewMode,
} from '../types/bushu';

export const STORAGE_KEY = 'bushu_studio_state_v1';
export const SCROLL_STORAGE_KEY = 'bushu_studio_scroll_v1';
export const LINKED_UID_STORAGE_KEY = 'bushu_studio_linked_uid_v1';
export const STATE_VERSION = 2;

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

const VALID_VIEW_MODES = new Set<ViewMode>(['catalog', 'flashcard', 'quiz']);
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
    knownUpdatedAt: 0,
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
    const swap = result[j];
    if (tmp !== undefined && swap !== undefined) {
      result[i] = swap;
      result[j] = tmp;
    }
  }
  return result;
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

const DESCRIPTION_STOPWORDS = new Set([
  'ya',
  'di',
  'ke',
  'dan',
  'ini',
  'itu',
  'ada',
  'yg',
  'yang',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWholeWord(text: string, normalizedQuery: string): boolean {
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedQuery)}(?=$|[^\\p{L}\\p{N}])`, 'u');
  return pattern.test(text);
}

function matchesProseField(
  rawText: string,
  normalizedQuery: string,
  allowShortStopword: boolean,
): boolean {
  const lower = rawText.toLowerCase();
  if (!allowShortStopword && DESCRIPTION_STOPWORDS.has(normalizedQuery)) {
    return false;
  }
  if (normalizedQuery.length <= 2 && /^[a-z0-9]+$/i.test(normalizedQuery)) {
    return matchesWholeWord(lower, normalizedQuery);
  }
  if (!allowShortStopword && normalizedQuery.length === 3 && /^[a-z0-9]+$/i.test(normalizedQuery)) {
    return matchesWholeWord(lower, normalizedQuery);
  }
  return lower.includes(normalizedQuery);
}

export function matchesSearch(item: BushuItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  if (item.radical.toLowerCase().includes(normalizedQuery)) return true;
  if (item.reading.toLowerCase().includes(normalizedQuery)) return true;
  if (item.nameId && item.nameId.toLowerCase().includes(normalizedQuery)) return true;
  if (item.displayNo.toLowerCase().includes(normalizedQuery)) return true;
  if (item.tierLabel.toLowerCase().includes(normalizedQuery)) return true;
  if (matchesProseField(item.description, normalizedQuery, false)) return true;
  for (const ex of item.examples) {
    if (ex.word.toLowerCase().includes(normalizedQuery)) return true;
    if (matchesProseField(ex.meaning, normalizedQuery, true)) return true;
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

export function parseSavedScrollY(raw: string | null | undefined): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  return clampScrollY(parsed);
}

export function serializeSavedScrollY(scrollY: number): string {
  return String(clampScrollY(scrollY));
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
  return items[nextIdx]?.id ?? null;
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

export interface KnownSyncResolution {
  knownIds: string[];
  knownUpdatedAt: number;
  shouldWriteToCloud: boolean;
}

function normalizeTimestamp(ts: number): number {
  return Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : 0;
}

/**
 * Resolves initial synchronization between local and cloud knownIds.
 * - On first login/link on this device (`isFirstLinkOnDevice === true`):
 *   - If both sides have non-empty progress, merges via union (`mergeKnownIds`),
 *     stamps `Math.max(localTs, cloudTs, nowMs)`, and writes to cloud.
 *   - If only one side has progress, preserves the non-empty side (writing to cloud
 *     if local was the non-empty side or if cloud lacked a timestamp).
 * - On subsequent syncs for an already-linked account (`isFirstLinkOnDevice === false`):
 *   - When both sides have valid timestamps (> 0): strict last-write-wins (cloud wins
 *     on tie), so unchecking or resetting on another device is never resurrected.
 *   - When either side is 0 (legacy data without timestamp): union is used once for
 *     migration, unless local is completely empty and cloud already has a timestamp.
 */
export function resolveInitialKnownSync(
  local: { knownIds: readonly string[]; knownUpdatedAt: number },
  cloud: { knownIds: readonly string[]; knownUpdatedAt: number },
  validIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
  isFirstLinkOnDevice = false,
): KnownSyncResolution {
  const localClean = sanitizeKnownIds(local.knownIds, validIds);
  const cloudClean = sanitizeKnownIds(cloud.knownIds, validIds);
  const localTs = normalizeTimestamp(local.knownUpdatedAt);
  const cloudTs = normalizeTimestamp(cloud.knownUpdatedAt);
  const safeNow = normalizeTimestamp(nowMs);

  if (isFirstLinkOnDevice) {
    const hasLocal = localClean.length > 0;
    const hasCloud = cloudClean.length > 0;

    if (hasLocal && hasCloud) {
      const merged = mergeKnownIds(localClean, cloudClean, validIds);
      return {
        knownIds: merged,
        knownUpdatedAt: Math.max(localTs, cloudTs, safeNow),
        shouldWriteToCloud: true,
      };
    }

    if (hasCloud && !hasLocal) {
      const nextTs = cloudTs > 0 ? cloudTs : safeNow;
      return {
        knownIds: cloudClean,
        knownUpdatedAt: nextTs,
        shouldWriteToCloud: cloudTs === 0 && nextTs > 0,
      };
    }

    if (hasLocal && !hasCloud) {
      return {
        knownIds: localClean,
        knownUpdatedAt: Math.max(localTs, cloudTs, safeNow),
        shouldWriteToCloud: true,
      };
    }

    // Both sides empty on first link
    return {
      knownIds: [],
      knownUpdatedAt: Math.max(localTs, cloudTs),
      shouldWriteToCloud: false,
    };
  }

  // Both sides carry real timestamps: strict last-write-wins (cloud wins ties)
  if (localTs > 0 && cloudTs > 0) {
    if (cloudTs >= localTs) {
      return {
        knownIds: cloudClean,
        knownUpdatedAt: cloudTs,
        shouldWriteToCloud: false,
      };
    }
    return {
      knownIds: localClean,
      knownUpdatedAt: localTs,
      shouldWriteToCloud: true,
    };
  }

  // Fresh device (localTs === 0 & empty) syncing from an existing timestamped cloud doc
  if (localTs === 0 && cloudTs > 0 && localClean.length === 0) {
    return {
      knownIds: cloudClean,
      knownUpdatedAt: cloudTs,
      shouldWriteToCloud: false,
    };
  }

  // One-time migration when either side lacks knownUpdatedAt (0)
  const merged = mergeKnownIds(localClean, cloudClean, validIds);
  const nextTs =
    cloudTs === 0 && localTs === 0 && merged.length === 0
      ? 0
      : Math.max(localTs, cloudTs, safeNow);
  const cloudMatchesMerged = areStringListsEqual(merged, cloudClean);
  const shouldWrite = !cloudMatchesMerged || (cloudTs === 0 && nextTs > 0);

  return {
    knownIds: merged,
    knownUpdatedAt: nextTs,
    shouldWriteToCloud: shouldWrite,
  };
}

export interface SyncableState {
  knownIds: readonly string[];
  knownUpdatedAt: number;
  theme: ThemeMode;
  highlightRadical: boolean;
}

export function buildSyncSignature(payload: SyncableState): string {
  return JSON.stringify({
    k: payload.knownIds,
    u: payload.knownUpdatedAt,
    t: payload.theme,
    h: payload.highlightRadical,
  });
}

/**
 * Decides whether a live Firestore snapshot (after initial sync) should be applied
 * to local React state.
 *
 * Rules:
 * - Returns `false` if local state has unsaved changes (local signature differs from
 *   `lastSyncedSignature`) so pending debounced local edits (knownIds, theme,
 *   highlightRadical) are never clobbered by lagging server echoes or concurrent writes.
 * - Returns `false` as a no-op if the snapshot is identical to local state (e.g. an
 *   echo of our own write); callers should still refresh `lastSyncedSignature` without
 *   invoking `applyCloudSync`.
 * - Otherwise applies only when `cloud.knownUpdatedAt >= local.knownUpdatedAt`; older
 *   snapshots are ignored.
 */
export function shouldApplyLiveCloudUpdate(
  local: SyncableState,
  cloud: SyncableState,
  lastSyncedSignature: string,
  buildSignature: (payload: SyncableState) => string = buildSyncSignature,
): boolean {
  const localSig = buildSignature(local);
  if (localSig !== lastSyncedSignature) {
    return false;
  }
  const cloudSig = buildSignature(cloud);
  if (cloudSig === localSig) {
    return false;
  }
  const localTs = normalizeTimestamp(local.knownUpdatedAt);
  const cloudTs = normalizeTimestamp(cloud.knownUpdatedAt);
  return cloudTs >= localTs;
}

interface ElementLike {
  tagName?: unknown;
  type?: unknown;
  isContentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => ElementLike | null;
}

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']);
const INTERACTIVE_ROLES = new Set(['button', 'slider']);
const INTERACTIVE_SELECTOR =
  'input, textarea, select, button, a, [contenteditable=""], [contenteditable="true"], [role="button"], [role="slider"]';

const TEXT_INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const ARROW_ROLES = new Set(['slider', 'spinbutton', 'combobox', 'listbox', 'radiogroup']);
const ARROW_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="listbox"], [role="radiogroup"]';

function isContentEditableNode(el: ElementLike): boolean {
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function') {
    const attr = el.getAttribute('contenteditable');
    if (attr !== null && attr.toLowerCase() !== 'false') return true;
  }
  return false;
}

/**
 * Returns true if the event target (or its ancestor) is an interactive control
 * whose native Space/Enter activation must not be hijacked by global shortcuts.
 */
export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ElementLike;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (INTERACTIVE_TAGS.has(tag)) return true;
  if (isContentEditableNode(el)) return true;
  if (typeof el.getAttribute === 'function') {
    const role = el.getAttribute('role')?.toLowerCase();
    if (role && INTERACTIVE_ROLES.has(role)) return true;
  }
  if (typeof el.closest === 'function') {
    return el.closest(INTERACTIVE_SELECTOR) !== null;
  }
  return false;
}

/**
 * Returns true if the target consumes Left/Right arrow keys natively
 * (e.g. range sliders, text inputs, selects, contenteditable, ARIA sliders).
 */
export function isArrowHandledTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ElementLike;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (TEXT_INPUT_TAGS.has(tag)) return true;
  if (isContentEditableNode(el)) return true;
  if (typeof el.getAttribute === 'function') {
    const role = el.getAttribute('role')?.toLowerCase();
    if (role && ARROW_ROLES.has(role)) return true;
  }
  if (typeof el.closest === 'function') {
    return el.closest(ARROW_SELECTOR) !== null;
  }
  return false;
}

/**
 * Returns true when typing single-character shortcuts (like H or /) should be
 * suppressed because the user is typing in an input, textarea, select, or contenteditable.
 */
export function isTextInputTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ElementLike;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (TEXT_INPUT_TAGS.has(tag)) return true;
  if (isContentEditableNode(el)) return true;
  if (typeof el.closest === 'function') {
    return el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null;
  }
  return false;
}

/**
 * Evaluates a touch gesture delta (dx, dy) and returns:
 *  1  for a clear horizontal swipe left (next card),
 * -1  for a clear horizontal swipe right (previous card),
 *  0  when movement is too short or predominantly vertical/diagonal.
 */
export function detectHorizontalSwipe(dx: number, dy: number): -1 | 0 | 1 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX > 50 && absX > absY * 1.5) {
    return dx < 0 ? 1 : -1;
  }
  return 0;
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

    const knownUpdatedAt =
      typeof parsed.knownUpdatedAt === 'number' &&
      Number.isFinite(parsed.knownUpdatedAt) &&
      parsed.knownUpdatedAt >= 0
        ? Math.floor(parsed.knownUpdatedAt)
        : 0;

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
      knownUpdatedAt,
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
