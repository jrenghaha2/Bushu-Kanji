import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areStringListsEqual,
  buildSyncSignature,
  clampIndex,
  clampScrollY,
  computeProgress,
  computeTierCounts,
  createDefaultState,
  detectHorizontalSwipe,
  filterBushuItems,
  getAdjacentId,
  hasActiveFilters,
  isArrowHandledTarget,
  isInteractiveTarget,
  isTextInputTarget,
  mergeKnownIds,
  parsePersistedState,
  parseSavedScrollY,
  resolveInitialKnownSync,
  sanitizeKnownIds,
  SCROLL_STORAGE_KEY,
  seededShuffle,
  serializePersistedState,
  serializeSavedScrollY,
  shouldApplyLiveCloudUpdate,
  STORAGE_KEY,
  toggleKnownId,
} from './bushuLogic.ts';
import {
  buildQuizQuestions,
  computeQuizSummary,
  extractRadicalChars,
  hasNonGiveawayExample,
  isGiveawayExample,
  maskRadicalInDescription,
  pickExampleForQuiz,
} from './quizLogic.ts';
import {
  computeAdminMetrics,
  filterActivityLogs,
  filterAdminUsers,
  formatRelativeTimeId,
  isAdminRole,
  isSuperAdminEmail,
  mergeUsersWithRoles,
  resolveUserRole,
  SUPERADMIN_EMAIL,
} from './adminLogic.ts';
import { BUSHU_ITEMS } from '../data/bushuData.ts';
import type { ActivityLogRecord, BushuItem, FilterState, UserActivityRecord } from '../types/bushu.ts';

const SAMPLE_ITEMS: BushuItem[] = [
  {
    id: '口',
    rank: 1,
    displayNo: '#001',
    tierKey: 'top10',
    tierLabel: 'TOP 10',
    isHot: true,
    radical: '口',
    reading: 'kuchi',
    description: 'Berkaitan dengan mulut atau ucapan.',
    examples: [
      { word: '古い', meaning: 'Kuno, lama', segments: [] },
      { word: '名前', meaning: 'Nama', segments: [] },
    ],
    totalCount: 6,
  },
  {
    id: '水',
    rank: 2,
    displayNo: '#002',
    tierKey: 'top10',
    tierLabel: 'TOP 10',
    isHot: true,
    radical: '水/氵',
    reading: 'mizu / sanzui',
    description: 'Berkaitan dengan air atau cairan.',
    examples: [{ word: '泳ぐ', meaning: 'Berenang', segments: [] }],
    totalCount: 4,
  },
  {
    id: '木',
    rank: 11,
    displayNo: '#011',
    tierKey: 'r11',
    tierLabel: '11–25',
    isHot: false,
    radical: '木',
    reading: 'ki / kihen',
    description: 'Berkaitan dengan pohon dan kayu.',
    examples: [{ word: '森', meaning: 'Hutan lebat', segments: [] }],
    totalCount: 5,
  },
  {
    id: '瓜',
    rank: 211,
    displayNo: 'L-211',
    tierKey: 'lain',
    tierLabel: 'LAIN',
    isHot: false,
    radical: '瓜',
    reading: 'uri',
    description: 'Melon',
    examples: [{ word: '孤独', meaning: 'Kesepian', segments: [] }],
    totalCount: 2,
  },
];

const DEFAULT_FILTERS: FilterState = {
  tier: 'ALL',
  search: '',
  onlyHot: false,
  onlyUnknown: false,
  shuffleSeed: null,
};

describe('filterBushuItems', () => {
  it('returns all items with default filters', () => {
    const res = filterBushuItems(SAMPLE_ITEMS, DEFAULT_FILTERS, new Set());
    assert.equal(res.length, 4);
  });

  it('filters by tier', () => {
    const res = filterBushuItems(
      SAMPLE_ITEMS,
      { ...DEFAULT_FILTERS, tier: 'top10' },
      new Set(),
    );
    assert.deepEqual(
      res.map((r) => r.id),
      ['口', '水'],
    );
  });

  it('filters by Wajib (onlyHot) and Belum Hafal (onlyUnknown)', () => {
    const known = new Set(['口']);
    const res = filterBushuItems(
      SAMPLE_ITEMS,
      { ...DEFAULT_FILTERS, onlyHot: true, onlyUnknown: true },
      known,
    );
    assert.deepEqual(
      res.map((r) => r.id),
      ['水'],
    );
  });

  it('searches across radical, reading, Indonesian description, example word, and meaning', () => {
    assert.equal(
      filterBushuItems(SAMPLE_ITEMS, { ...DEFAULT_FILTERS, search: 'sanzui' }, new Set())[0]?.id,
      '水',
    );
    assert.equal(
      filterBushuItems(SAMPLE_ITEMS, { ...DEFAULT_FILTERS, search: 'HUTAN' }, new Set())[0]?.id,
      '木',
    );
    assert.equal(
      filterBushuItems(SAMPLE_ITEMS, { ...DEFAULT_FILTERS, search: '孤独' }, new Set())[0]?.id,
      '瓜',
    );
    assert.equal(
      filterBushuItems(SAMPLE_ITEMS, { ...DEFAULT_FILTERS, search: 'L-211' }, new Set())[0]?.id,
      '瓜',
    );
  });

  it('matches optional nameId and avoids noisy short-word substring hits in descriptions', () => {
    const itemsWithNameId: BushuItem[] = [
      {
        id: '丨',
        rank: 4,
        displayNo: '#004',
        tierKey: 'top10',
        tierLabel: 'TOP 10',
        isHot: false,
        radical: '丨',
        reading: 'tatebō',
        nameId: 'garis tegak',
        description: 'Biasanya membentuk banyak kanji vertikal.',
        examples: [{ word: '中', meaning: 'Tengah', segments: [] }],
        totalCount: 1,
      },
      {
        id: '矢',
        rank: 109,
        displayNo: '#109',
        tierKey: 'r101',
        tierLabel: '101–150',
        isHot: false,
        radical: '矢',
        reading: 'ya',
        description: 'Berarti anak panah.',
        examples: [{ word: '知', meaning: 'Tahu', segments: [] }],
        totalCount: 1,
      },
    ];

    assert.deepEqual(
      filterBushuItems(itemsWithNameId, { ...DEFAULT_FILTERS, search: 'garis tegak' }, new Set()).map(
        (r) => r.id,
      ),
      ['丨'],
    );
    assert.deepEqual(
      filterBushuItems(itemsWithNameId, { ...DEFAULT_FILTERS, search: 'ya' }, new Set()).map(
        (r) => r.id,
      ),
      ['矢'],
    );
  });

  it('produces deterministic order when shuffleSeed is provided', () => {
    const first = filterBushuItems(
      SAMPLE_ITEMS,
      { ...DEFAULT_FILTERS, shuffleSeed: 42 },
      new Set(),
    );
    const second = filterBushuItems(
      SAMPLE_ITEMS,
      { ...DEFAULT_FILTERS, shuffleSeed: 42 },
      new Set(),
    );
    assert.deepEqual(
      first.map((x) => x.id),
      second.map((x) => x.id),
    );
    assert.equal(first.length, SAMPLE_ITEMS.length);
  });
});

describe('seededShuffle & navigation helpers', () => {
  it('does not mutate input array', () => {
    const input = [1, 2, 3, 4, 5];
    const copy = input.slice();
    const shuffled = seededShuffle(input, 99);
    assert.deepEqual(input, copy);
    assert.deepEqual([...shuffled].sort((a, b) => a - b), copy);
  });

  it('computes adjacent ids safely at boundaries', () => {
    assert.equal(getAdjacentId(SAMPLE_ITEMS, '口', -1), null);
    assert.equal(getAdjacentId(SAMPLE_ITEMS, '口', 1), '水');
    assert.equal(getAdjacentId(SAMPLE_ITEMS, '瓜', 1), null);
    assert.equal(getAdjacentId(SAMPLE_ITEMS, '瓜', -1), '木');
    assert.equal(getAdjacentId(SAMPLE_ITEMS, 'missing', 1), null);
  });

  it('toggles known IDs cleanly', () => {
    assert.deepEqual(toggleKnownId([], '口'), ['口']);
    assert.deepEqual(toggleKnownId(['口', '水'], '口'), ['水']);
  });
});

describe('counts, progress, and clamping', () => {
  it('counts tiers accurately', () => {
    const counts = computeTierCounts(SAMPLE_ITEMS);
    assert.equal(counts.ALL, 4);
    assert.equal(counts.top10, 2);
    assert.equal(counts.r11, 1);
    assert.equal(counts.lain, 1);
    assert.equal(counts.r151, 0);
  });

  it('computes bounded progress percentages', () => {
    assert.deepEqual(computeProgress(211, 0), { known: 0, total: 211, percent: 0 });
    assert.deepEqual(computeProgress(211, 211), { known: 211, total: 211, percent: 100 });
    assert.deepEqual(computeProgress(10, 25), { known: 10, total: 10, percent: 100 });
    assert.deepEqual(computeProgress(0, 0), { known: 0, total: 0, percent: 0 });
  });

  it('clamps scrollY and indices safely', () => {
    assert.equal(clampScrollY(-40), 0);
    assert.equal(clampScrollY(1842.6), 1843);
    assert.equal(clampScrollY(5000, 2400), 2400);
    assert.equal(clampScrollY(Number.NaN), 0);
    assert.equal(clampIndex(12, 4), 3);
    assert.equal(clampIndex(-2, 4), 0);
    assert.equal(clampIndex(3, 0), 0);
  });

  it('detects active filters', () => {
    assert.equal(hasActiveFilters(DEFAULT_FILTERS), false);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, onlyHot: true }), true);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, shuffleSeed: 123 }), true);
  });
});

describe('state persistence serialization & hydration', () => {
  const validIds = new Set(SAMPLE_ITEMS.map((i) => i.id));

  it('round-trips valid state including knownUpdatedAt and filters', () => {
    const initial = createDefaultState(false);
    const modified = {
      ...initial,
      theme: 'dark' as const,
      viewMode: 'catalog' as const,
      filters: {
        tier: 'r11' as const,
        search: 'pohon',
        onlyHot: true,
        onlyUnknown: false,
        shuffleSeed: 777,
      },
      knownIds: ['口', '木'],
      knownUpdatedAt: 1734123456789,
      flashcardIndex: 3,
      highlightRadical: false,
    };

    const json = serializePersistedState(modified);
    const hydrated = parsePersistedState(json, validIds, false);
    assert.deepEqual(hydrated, modified);
  });

  it('remains backward compatible with v1 state lacking knownUpdatedAt and ignores legacy catalogScrollY', () => {
    const legacyV1 = JSON.stringify({
      version: 1,
      theme: 'dark',
      viewMode: 'catalog',
      filters: { tier: 'top10', search: '', onlyHot: false, onlyUnknown: false, shuffleSeed: null },
      knownIds: ['口'],
      catalogScrollY: 1850,
      flashcardIndex: 2,
      highlightRadical: true,
    });
    const hydrated = parsePersistedState(legacyV1, validIds, false);
    assert.equal(hydrated.version, 2);
    assert.equal(hydrated.knownUpdatedAt, 0);
    assert.deepEqual(hydrated.knownIds, ['口']);
    assert.equal('catalogScrollY' in hydrated, false);
  });

  it('sanitizes malformed JSON, invalid tier, unknown IDs, and negative timestamps', () => {
    const fallback = parsePersistedState('{broken json', validIds, true);
    assert.equal(fallback.theme, 'dark');
    assert.equal(fallback.knownUpdatedAt, 0);

    const messy = JSON.stringify({
      theme: 'rainbow',
      viewMode: 'unknown',
      filters: { tier: 'invalid-tier', search: 'ok', onlyHot: 'yes', shuffleSeed: 'nope' },
      knownIds: ['口', 'INVALID_ID', '口', 123],
      knownUpdatedAt: -999,
      flashcardIndex: -5,
    });
    const clean = parsePersistedState(messy, validIds, false);
    assert.equal(clean.theme, 'light');
    assert.equal(clean.viewMode, 'catalog');
    assert.equal(clean.filters.tier, 'ALL');
    assert.equal(clean.filters.search, 'ok');
    assert.equal(clean.filters.onlyHot, false);
    assert.equal(clean.filters.shuffleSeed, null);
    assert.deepEqual(clean.knownIds, ['口']);
    assert.equal(clean.knownUpdatedAt, 0);
    assert.equal(clean.flashcardIndex, 0);
  });

  it('stores scroll separately so serializePersistedState never touches or overwrites saved scroll', () => {
    assert.notEqual(STORAGE_KEY, SCROLL_STORAGE_KEY);
    const store = new Map<string, string>();
    store.set(SCROLL_STORAGE_KEY, serializeSavedScrollY(1640));

    const nextState = {
      ...createDefaultState(false),
      knownIds: ['口'],
      knownUpdatedAt: 1700000000000,
    };
    const serialized = serializePersistedState(nextState);
    store.set(STORAGE_KEY, serialized);

    assert.equal(serialized.includes('catalogScrollY'), false);
    assert.equal(parseSavedScrollY(store.get(SCROLL_STORAGE_KEY)), 1640);
    assert.equal(parseSavedScrollY(null), 0);
    assert.equal(parseSavedScrollY('-50'), 0);
    assert.equal(parseSavedScrollY('not-a-number'), 0);
  });
});

describe('cloud sync helpers (sanitizeKnownIds, mergeKnownIds, areStringListsEqual, resolveInitialKnownSync)', () => {
  const validIds = new Set(SAMPLE_ITEMS.map((i) => i.id));

  it('sanitizes invalid types, unknown IDs, and duplicates', () => {
    assert.deepEqual(
      sanitizeKnownIds(['口', 'INVALID', 42, '口', '木'], validIds),
      ['口', '木'],
    );
    assert.deepEqual(sanitizeKnownIds(null, validIds), []);
  });

  it('merges local offline progress with cloud progress without duplicates', () => {
    assert.deepEqual(
      mergeKnownIds(['口', '木'], ['水', '口'], validIds),
      ['水', '口', '木'],
    );
  });

  it('compares string arrays accurately for no-op write skipping', () => {
    assert.equal(areStringListsEqual(['口', '水'], ['口', '水']), true);
    assert.equal(areStringListsEqual(['口', '水'], ['水', '口']), false);
    assert.equal(areStringListsEqual(['口'], ['口', '水']), false);
  });

  it('resolves initial sync: cloud newer deletion does not resurrect unchecked item', () => {
    const res = resolveInitialKnownSync(
      { knownIds: ['口', '水'], knownUpdatedAt: 1000 },
      { knownIds: ['水'], knownUpdatedAt: 2000 },
      validIds,
      3000,
    );
    assert.deepEqual(res.knownIds, ['水']);
    assert.equal(res.knownUpdatedAt, 2000);
    assert.equal(res.shouldWriteToCloud, false);

    // Cloud reset to empty array also wins over stale local items
    const resetRes = resolveInitialKnownSync(
      { knownIds: ['口', '水'], knownUpdatedAt: 1000 },
      { knownIds: [], knownUpdatedAt: 2500 },
      validIds,
      3000,
    );
    assert.deepEqual(resetRes.knownIds, []);
    assert.equal(resetRes.knownUpdatedAt, 2500);
    assert.equal(resetRes.shouldWriteToCloud, false);
  });

  it('resolves initial sync: local newer wins and flags cloud write', () => {
    const res = resolveInitialKnownSync(
      { knownIds: ['木'], knownUpdatedAt: 4000 },
      { knownIds: ['口', '水'], knownUpdatedAt: 2000 },
      validIds,
      5000,
    );
    assert.deepEqual(res.knownIds, ['木']);
    assert.equal(res.knownUpdatedAt, 4000);
    assert.equal(res.shouldWriteToCloud, true);
  });

  it('resolves initial sync: migrates legacy data without timestamp via one-time union', () => {
    // Both sides lack timestamps (0) -> union & stamp with nowMs
    const bothLegacy = resolveInitialKnownSync(
      { knownIds: ['口'], knownUpdatedAt: 0 },
      { knownIds: ['水'], knownUpdatedAt: 0 },
      validIds,
      9000,
    );
    assert.deepEqual(bothLegacy.knownIds, ['水', '口']);
    assert.equal(bothLegacy.knownUpdatedAt, 9000);
    assert.equal(bothLegacy.shouldWriteToCloud, true);

    // Cloud lacks timestamp (legacy doc), local has timestamp -> union & write migrated timestamp
    const cloudLegacy = resolveInitialKnownSync(
      { knownIds: ['木'], knownUpdatedAt: 8000 },
      { knownIds: ['口'], knownUpdatedAt: 0 },
      validIds,
      9000,
    );
    assert.deepEqual(cloudLegacy.knownIds, ['口', '木']);
    assert.equal(cloudLegacy.knownUpdatedAt, 9000);
    assert.equal(cloudLegacy.shouldWriteToCloud, true);

    // Brand-new empty device (localTs = 0, []) adopts timestamped cloud cleanly without write
    const freshDevice = resolveInitialKnownSync(
      { knownIds: [], knownUpdatedAt: 0 },
      { knownIds: ['水'], knownUpdatedAt: 2000 },
      validIds,
      9000,
    );
    assert.deepEqual(freshDevice.knownIds, ['水']);
    assert.equal(freshDevice.knownUpdatedAt, 2000);
    assert.equal(freshDevice.shouldWriteToCloud, false);
  });

  it('resolves initial sync on first link on device without discarding guest or cloud progress', () => {
    // (a) First login on device, both sides non-empty -> union and write to cloud
    const bothNonEmpty = resolveInitialKnownSync(
      { knownIds: ['口', '木'], knownUpdatedAt: 5000 },
      { knownIds: ['水', '口'], knownUpdatedAt: 2000 },
      validIds,
      9000,
      true,
    );
    assert.deepEqual(bothNonEmpty.knownIds, ['水', '口', '木']);
    assert.equal(bothNonEmpty.knownUpdatedAt, 9000);
    assert.equal(bothNonEmpty.shouldWriteToCloud, true);

    // (b) First login on device, local empty -> adopt cloud without rewriting
    const localEmpty = resolveInitialKnownSync(
      { knownIds: [], knownUpdatedAt: 4000 },
      { knownIds: ['水'], knownUpdatedAt: 2000 },
      validIds,
      9000,
      true,
    );
    assert.deepEqual(localEmpty.knownIds, ['水']);
    assert.equal(localEmpty.knownUpdatedAt, 2000);
    assert.equal(localEmpty.shouldWriteToCloud, false);

    // (c) First login on device, cloud empty -> keep local and write to cloud
    const cloudEmpty = resolveInitialKnownSync(
      { knownIds: ['口'], knownUpdatedAt: 1000 },
      { knownIds: [], knownUpdatedAt: 4000 },
      validIds,
      9000,
      true,
    );
    assert.deepEqual(cloudEmpty.knownIds, ['口']);
    assert.equal(cloudEmpty.knownUpdatedAt, 9000);
    assert.equal(cloudEmpty.shouldWriteToCloud, true);

    // (d) Already linked device (isFirstLinkOnDevice = false) -> last-write-wins, deletion stays deleted
    const linkedDeletion = resolveInitialKnownSync(
      { knownIds: ['口', '水'], knownUpdatedAt: 1000 },
      { knownIds: ['水'], knownUpdatedAt: 3000 },
      validIds,
      9000,
      false,
    );
    assert.deepEqual(linkedDeletion.knownIds, ['水']);
    assert.equal(linkedDeletion.knownUpdatedAt, 3000);
    assert.equal(linkedDeletion.shouldWriteToCloud, false);

    // (e) Both sides timestamp 0 (empty and non-empty) remain safe on first link
    const bothZeroEmpty = resolveInitialKnownSync(
      { knownIds: [], knownUpdatedAt: 0 },
      { knownIds: [], knownUpdatedAt: 0 },
      validIds,
      9000,
      true,
    );
    assert.deepEqual(bothZeroEmpty.knownIds, []);
    assert.equal(bothZeroEmpty.knownUpdatedAt, 0);
    assert.equal(bothZeroEmpty.shouldWriteToCloud, false);

    const bothZeroData = resolveInitialKnownSync(
      { knownIds: ['口'], knownUpdatedAt: 0 },
      { knownIds: ['水'], knownUpdatedAt: 0 },
      validIds,
      9000,
      true,
    );
    assert.deepEqual(bothZeroData.knownIds, ['水', '口']);
    assert.equal(bothZeroData.knownUpdatedAt, 9000);
    assert.equal(bothZeroData.shouldWriteToCloud, true);
  });

  it('guards live cloud snapshots with shouldApplyLiveCloudUpdate', () => {
    const base = {
      knownIds: ['口'],
      knownUpdatedAt: 1000,
      theme: 'light' as const,
      highlightRadical: true,
    };
    const baseSig = buildSyncSignature(base);

    // (a) Unsaved local change (added 水): lagging server snapshot for 口 must NOT clobber local state
    const localWithUnsaved = { ...base, knownIds: ['口', '水'], knownUpdatedAt: 2000 };
    assert.equal(shouldApplyLiveCloudUpdate(localWithUnsaved, base, baseSig), false);

    // (b) No unsaved local changes, newer cloud snapshot from another device -> apply
    const newerCloud = { ...base, knownIds: ['口', '木'], knownUpdatedAt: 3000 };
    assert.equal(shouldApplyLiveCloudUpdate(base, newerCloud, baseSig), true);

    // Also allow preference-only cloud updates (equal knownUpdatedAt) when local has no unsaved edits
    const themeCloud = { ...base, theme: 'dark' as const };
    assert.equal(shouldApplyLiveCloudUpdate(base, themeCloud, baseSig), true);

    // (c) Stale cloud snapshot (older knownUpdatedAt than local) -> ignore
    const staleCloud = { ...base, knownIds: [], knownUpdatedAt: 500 };
    assert.equal(shouldApplyLiveCloudUpdate(base, staleCloud, baseSig), false);

    // (d) Identical echo snapshot -> returns false (no-op; caller refreshes signature without applyCloudSync)
    assert.equal(shouldApplyLiveCloudUpdate(base, { ...base }, baseSig), false);

    // (e) Unsaved local theme change must NOT be overwritten by incoming snapshot with old theme
    const localThemePending = { ...base, theme: 'dark' as const };
    assert.equal(shouldApplyLiveCloudUpdate(localThemePending, base, baseSig), false);
    assert.equal(shouldApplyLiveCloudUpdate(localThemePending, newerCloud, baseSig), false);
  });
});

describe('keyboard shortcut target guards', () => {
  const mockEl = (
    tagName: string,
    opts?: {
      role?: string;
      contentEditable?: boolean;
      contentEditableAttr?: string | null;
      closestMatch?: boolean;
    },
  ): EventTarget =>
    ({
      tagName,
      isContentEditable: opts?.contentEditable ?? false,
      getAttribute: (name: string) => {
        if (name === 'role') return opts?.role ?? null;
        if (name === 'contenteditable') return opts?.contentEditableAttr ?? null;
        return null;
      },
      closest: () => (opts?.closestMatch ? ({ tagName: 'BUTTON' } as unknown) : null),
    }) as unknown as EventTarget;

  it('identifies interactive targets for Space/Enter suppression', () => {
    assert.equal(isInteractiveTarget(null), false);
    assert.equal(isInteractiveTarget(mockEl('DIV')), false);
    assert.equal(isInteractiveTarget(mockEl('BUTTON')), true);
    assert.equal(isInteractiveTarget(mockEl('INPUT')), true);
    assert.equal(isInteractiveTarget(mockEl('TEXTAREA')), true);
    assert.equal(isInteractiveTarget(mockEl('SELECT')), true);
    assert.equal(isInteractiveTarget(mockEl('A')), true);
    assert.equal(isInteractiveTarget(mockEl('DIV', { contentEditable: true })), true);
    assert.equal(isInteractiveTarget(mockEl('DIV', { contentEditableAttr: 'true' })), true);
    assert.equal(isInteractiveTarget(mockEl('DIV', { role: 'button' })), true);
    assert.equal(isInteractiveTarget(mockEl('DIV', { role: 'slider' })), true);
    assert.equal(isInteractiveTarget(mockEl('SPAN', { closestMatch: true })), true);
  });

  it('identifies arrow-handling targets and text inputs separately from regular buttons', () => {
    assert.equal(isArrowHandledTarget(mockEl('INPUT')), true);
    assert.equal(isArrowHandledTarget(mockEl('DIV', { role: 'slider' })), true);
    assert.equal(isArrowHandledTarget(mockEl('TEXTAREA')), true);
    assert.equal(isArrowHandledTarget(mockEl('BUTTON')), false);
    assert.equal(isArrowHandledTarget(mockEl('DIV')), false);

    assert.equal(isTextInputTarget(mockEl('INPUT')), true);
    assert.equal(isTextInputTarget(mockEl('TEXTAREA')), true);
    assert.equal(isTextInputTarget(mockEl('SELECT')), true);
    assert.equal(isTextInputTarget(mockEl('DIV', { contentEditable: true })), true);
    assert.equal(isTextInputTarget(mockEl('DIV', { contentEditableAttr: 'true' })), true);
    assert.equal(isTextInputTarget(mockEl('BUTTON')), false);
    assert.equal(isTextInputTarget(mockEl('A')), false);
    assert.equal(isTextInputTarget(mockEl('DIV', { role: 'button' })), false);
  });

  it('allows "/" search shortcut on focused buttons while blocking it on text inputs', () => {
    const canTriggerSlashShortcut = (target: EventTarget | null) => !isTextInputTarget(target);

    assert.equal(canTriggerSlashShortcut(mockEl('BUTTON')), true);
    assert.equal(canTriggerSlashShortcut(mockEl('DIV', { role: 'button' })), true);
    assert.equal(canTriggerSlashShortcut(null), true);

    assert.equal(canTriggerSlashShortcut(mockEl('INPUT')), false);
    assert.equal(canTriggerSlashShortcut(mockEl('TEXTAREA')), false);
    assert.equal(canTriggerSlashShortcut(mockEl('SELECT')), false);
    assert.equal(canTriggerSlashShortcut(mockEl('DIV', { contentEditable: true })), false);
  });
});

describe('detectHorizontalSwipe', () => {
  it('detects clear left/right swipes and ignores vertical, diagonal, or short drags', () => {
    assert.equal(detectHorizontalSwipe(-80, 10), 1);
    assert.equal(detectHorizontalSwipe(80, -20), -1);
    assert.equal(detectHorizontalSwipe(-45, 0), 0);
    assert.equal(detectHorizontalSwipe(-60, 45), 0); // |dx| <= |dy| * 1.5
    assert.equal(detectHorizontalSwipe(10, -120), 0); // vertical scroll
    assert.equal(detectHorizontalSwipe(Number.NaN, 0), 0);
  });
});

describe('quizLogic (multiple-choice bushu quiz)', () => {
  const validIds = new Set(SAMPLE_ITEMS.map((i) => i.id));

  it('persists and hydrates viewMode="quiz" safely', () => {
    const raw = JSON.stringify({
      version: 2,
      viewMode: 'quiz',
      knownIds: ['口'],
      knownUpdatedAt: 1000,
    });
    const parsed = parsePersistedState(raw, validIds, false);
    assert.equal(parsed.viewMode, 'quiz');
  });

  it('masks single and multi-variant CJK radicals inside Indonesian descriptions', () => {
    assert.equal(
      maskRadicalInDescription('Setiap ada bushu "口" berarti mulut atau ucapan.', '口'),
      'Setiap ada bushu "？" berarti mulut atau ucapan.',
    );
    assert.equal(
      maskRadicalInDescription('Bentuk samping 氵 berasal dari 水 yang berarti air.', '水/氵'),
      'Bentuk samping ？ berasal dari ？ yang berarti air.',
    );
    assert.equal(
      maskRadicalInDescription('Berkaitan dengan pohon dan kayu.', '木'),
      'Berkaitan dengan pohon dan kayu.',
    );
    assert.equal(maskRadicalInDescription('', '木'), '');
  });

  it('prefers examples with KanjiVG stroke segments in pickExampleForQuiz', () => {
    const itemWithMixed: BushuItem = {
      ...SAMPLE_ITEMS[0]!,
      examples: [
        { word: 'plain', meaning: 'Tanpa SVG', segments: [{ t: 'x', v: 'plain' }] },
        {
          word: '古い',
          meaning: 'Kuno',
          segments: [{ t: 'k', c: '古', s: [[0, 'M0,0'], [1, 'M1,1']] }],
        },
      ],
    };
    const picked = pickExampleForQuiz(itemWithMixed, 0);
    assert.equal(picked?.word, '古い');
    assert.equal(pickExampleForQuiz({ ...itemWithMixed, examples: [] }, 0), null);
  });

  it('builds deterministic 4-option questions and pads distractors from fallbackPool for small decks', () => {
    const singleSource = [SAMPLE_ITEMS[0]!];
    const q1 = buildQuizQuestions(singleSource, SAMPLE_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 10,
      seed: 12345,
    });
    const q2 = buildQuizQuestions(singleSource, SAMPLE_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 10,
      seed: 12345,
    });

    assert.equal(q1.length, 1);
    assert.deepEqual(
      q1[0]?.options.map((o) => o.id),
      q2[0]?.options.map((o) => o.id),
    );
    assert.equal(q1[0]?.options.length, 4);
    assert.equal(q1[0]?.options.filter((o) => o.isCorrect).length, 1);
    assert.equal(new Set(q1[0]?.options.map((o) => o.id)).size, 4);
    assert.equal(new Set(q1[0]?.options.map((o) => o.item.radical)).size, 4);
  });

  it('respects requested question count and supports "all" option', () => {
    const two = buildQuizQuestions(SAMPLE_ITEMS, SAMPLE_ITEMS, {
      mode: 'bushu-ke-arti',
      count: 10,
      seed: 7,
    });
    assert.equal(two.length, 4);

    const all = buildQuizQuestions(SAMPLE_ITEMS, SAMPLE_ITEMS, {
      mode: 'arti-ke-bushu',
      count: 'all',
      seed: 7,
    });
    assert.equal(all.length, 4);
    assert.equal(buildQuizQuestions([], SAMPLE_ITEMS, { mode: 'kanji-ke-bushu', count: 10, seed: 1 }).length, 0);
  });

  it('computes accuracy, bestStreak, and deduplicated missedItems in computeQuizSummary', () => {
    const questions = buildQuizQuestions(SAMPLE_ITEMS, SAMPLE_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 'all',
      seed: 99,
    });
    const [q0, q1, q2, q3] = questions;
    assert.ok(q0 && q1 && q2 && q3);

    const summary = computeQuizSummary(questions, [
      { questionId: q0.id, targetId: q0.target.id, selectedId: q0.target.id, isCorrect: true },
      { questionId: q1.id, targetId: q1.target.id, selectedId: 'wrong', isCorrect: false },
      { questionId: q2.id, targetId: q2.target.id, selectedId: q2.target.id, isCorrect: true },
      { questionId: q3.id, targetId: q3.target.id, selectedId: q3.target.id, isCorrect: true },
    ]);

    assert.equal(summary.total, 4);
    assert.equal(summary.correct, 3);
    assert.equal(summary.wrong, 1);
    assert.equal(summary.accuracyPercent, 75);
    assert.equal(summary.bestStreak, 2);
    assert.deepEqual(
      summary.missedItems.map((m) => m.id),
      [q1.target.id],
    );
  });

  it('rejects atarimae (self-identical & 100%-radical-stroke) examples in kanji-ke-bushu', () => {
    const haItem = BUSHU_ITEMS.find((it) => it.id === '歯');
    const takaiItem = BUSHU_ITEMS.find((it) => it.id === '高');
    assert.ok(haItem && takaiItem);

    // 歯 has both giveaway "歯" and valid compound "年齢" -> must NEVER pick "歯"
    assert.equal(hasNonGiveawayExample(haItem), true);
    for (let s = 0; s < 20; s += 1) {
      const picked = pickExampleForQuiz(haItem, s);
      assert.ok(picked);
      assert.equal(isGiveawayExample(picked, haItem), false);
      assert.equal(picked.word, '年齢');
    }

    // 高 only has giveaway "高い" -> returns null and is excluded from kanji-ke-bushu when valid items exist
    assert.equal(hasNonGiveawayExample(takaiItem), false);
    assert.equal(pickExampleForQuiz(takaiItem, 0), null);

    const mixedQs = buildQuizQuestions([takaiItem, haItem], BUSHU_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 'all',
      seed: 1,
    });
    assert.equal(mixedQs.length, 1);
    assert.equal(mixedQs[0]?.target.id, '歯');

    // When user explicitly filters to only 高, promptExample is null so UI falls back to description prompt
    const onlyTakaiQs = buildQuizQuestions([takaiItem], BUSHU_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 'all',
      seed: 1,
    });
    assert.equal(onlyTakaiQs.length, 1);
    assert.equal(onlyTakaiQs[0]?.promptExample, null);
  });

  it('guarantees zero atarimae prompts and zero ambiguous distractors across all 211 real bushu items', () => {
    const kanjiQuestions = buildQuizQuestions(BUSHU_ITEMS, BUSHU_ITEMS, {
      mode: 'kanji-ke-bushu',
      count: 'all',
      seed: 2026,
    });
    assert.equal(kanjiQuestions.length, 198);

    for (const q of kanjiQuestions) {
      assert.ok(q.promptExample, `Expected non-null example for ${q.target.id}`);
      assert.equal(
        isGiveawayExample(q.promptExample, q.target),
        false,
        `Giveaway leaked for ${q.target.id}: ${q.promptExample.word}`,
      );
      assert.equal(q.options.length, 4);
      assert.equal(q.options.filter((o) => o.isCorrect).length, 1);

      // No distractor's radical glyph should appear verbatim in promptExample.word
      for (const opt of q.options) {
        if (opt.isCorrect) continue;
        for (const ch of extractRadicalChars(opt.item.radical)) {
          assert.equal(
            q.promptExample.word.includes(ch),
            false,
            `Distractor ${opt.item.id} appears verbatim in prompt ${q.promptExample.word} for ${q.target.id}`,
          );
        }
      }
    }

    const artiQuestions = buildQuizQuestions(BUSHU_ITEMS, BUSHU_ITEMS, {
      mode: 'arti-ke-bushu',
      count: 'all',
      seed: 2026,
    });
    assert.equal(artiQuestions.length, 211);
    for (const q of artiQuestions) {
      const descSet = new Set(q.options.map((o) => o.item.description.trim().toLowerCase()));
      assert.equal(descSet.size, 4, `Duplicate description option in arti-ke-bushu for ${q.target.id}`);
      for (const ch of extractRadicalChars(q.target.radical)) {
        assert.equal(
          q.maskedDescription.includes(ch),
          false,
          `Unmasked radical ${ch} in description for ${q.target.id}`,
        );
      }
    }

    const bushuQuestions = buildQuizQuestions(BUSHU_ITEMS, BUSHU_ITEMS, {
      mode: 'bushu-ke-arti',
      count: 'all',
      seed: 2026,
    });
    assert.equal(bushuQuestions.length, 211);
    for (const q of bushuQuestions) {
      const descSet = new Set(q.options.map((o) => o.item.description.trim().toLowerCase()));
      const readSet = new Set(q.options.map((o) => o.item.reading.trim().toLowerCase()));
      assert.equal(descSet.size, 4, `Duplicate description in bushu-ke-arti for ${q.target.id}`);
      assert.equal(readSet.size, 4, `Duplicate reading in bushu-ke-arti for ${q.target.id}`);
    }
  });
});

describe('adminLogic (superadmin RBAC, activity metrics, and filters)', () => {
  const NOW = 1_760_000_000_000;
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;

  const SAMPLE_USERS: UserActivityRecord[] = [
    {
      uid: 'uid_rasen',
      email: SUPERADMIN_EMAIL,
      displayName: 'Rasen',
      photoURL: '',
      knownCount: 120,
      quizCompletedCount: 6,
      totalQuizCorrect: 54,
      totalQuizQuestions: 60,
      lastViewMode: 'admin',
      createdAtMs: NOW - 10 * DAY,
      updatedAtMs: NOW - 2 * HOUR,
      lastActiveAtMs: NOW - 2 * HOUR,
    },
    {
      uid: 'uid_mod',
      email: 'moderator@example.com',
      displayName: 'Siti Moderator',
      photoURL: '',
      knownCount: 50,
      quizCompletedCount: 2,
      totalQuizCorrect: 14,
      totalQuizQuestions: 20,
      lastViewMode: 'quiz',
      createdAtMs: NOW - 5 * DAY,
      updatedAtMs: NOW - 3 * DAY,
      lastActiveAtMs: NOW - 3 * DAY,
    },
    {
      uid: 'uid_student',
      email: 'budi@example.com',
      displayName: 'Budi Santoso',
      photoURL: '',
      knownCount: 10,
      quizCompletedCount: 0,
      totalQuizCorrect: 0,
      totalQuizQuestions: 0,
      lastViewMode: 'catalog',
      createdAtMs: NOW - 20 * DAY,
      updatedAtMs: NOW - 15 * DAY,
      lastActiveAtMs: NOW - 15 * DAY,
    },
  ];

  const SAMPLE_LOGS: ActivityLogRecord[] = [
    {
      id: 'l1',
      uid: 'uid_rasen',
      email: SUPERADMIN_EMAIL,
      displayName: 'Rasen',
      action: 'role_change',
      detail: 'Memberikan akses Admin ke Siti Moderator',
      knownCount: 120,
      quizCorrect: 0,
      quizTotal: 0,
      createdAtMs: NOW - 30 * 60 * 1000,
    },
    {
      id: 'l2',
      uid: 'uid_mod',
      email: 'moderator@example.com',
      displayName: 'Siti Moderator',
      action: 'quiz_complete',
      detail: 'Kuis Kanji → Bushu: 8/10 (80%)',
      knownCount: 50,
      quizCorrect: 8,
      quizTotal: 10,
      createdAtMs: NOW - 2 * HOUR,
    },
    {
      id: 'l3',
      uid: 'uid_student',
      email: 'budi@example.com',
      displayName: 'Budi Santoso',
      action: 'login',
      detail: 'Masuk dengan akun Google',
      knownCount: 10,
      quizCorrect: 0,
      quizTotal: 0,
      createdAtMs: NOW - 4 * DAY,
    },
  ];

  it('strictly verifies superadmin email with emailVerified gate and resolves RBAC roles', () => {
    assert.equal(isSuperAdminEmail('jrenghaha2@gmail.com', true), true);
    assert.equal(isSuperAdminEmail('  JRENGHAHA2@GMAIL.COM ', true), true);
    assert.equal(isSuperAdminEmail('jrenghaha2@gmail.com', false), false);
    assert.equal(isSuperAdminEmail('other@gmail.com', true), false);
    assert.equal(isSuperAdminEmail(null, true), false);

    assert.equal(resolveUserRole('jrenghaha2@gmail.com', true, false), 'superadmin');
    assert.equal(resolveUserRole('jrenghaha2@gmail.com', false, true), 'user');
    assert.equal(resolveUserRole('mod@example.com', true, true), 'admin');
    assert.equal(resolveUserRole('mod@example.com', false, true), 'user');
    assert.equal(resolveUserRole('user@example.com', true, false), 'user');

    assert.equal(isAdminRole('superadmin'), true);
    assert.equal(isAdminRole('admin'), true);
    assert.equal(isAdminRole('user'), false);
  });

  it('merges users with delegated admin roles and computes dashboard KPI metrics', () => {
    const merged = mergeUsersWithRoles(SAMPLE_USERS, new Set(['uid_mod']), 211);
    assert.deepEqual(
      merged.map((u) => [u.uid, u.role, u.quizAccuracyPercent]),
      [
        ['uid_rasen', 'superadmin', 90],
        ['uid_mod', 'admin', 70],
        ['uid_student', 'user', null],
      ],
    );

    const metrics = computeAdminMetrics(SAMPLE_USERS, 211, NOW);
    assert.equal(metrics.totalUsers, 3);
    assert.equal(metrics.active24h, 1);
    assert.equal(metrics.active7d, 2);
    assert.equal(metrics.avgKnownCount, 60);
    assert.equal(metrics.avgKnownPercent, 28);
    assert.equal(metrics.totalQuizzes, 8);
    assert.equal(metrics.overallQuizAccuracy, 85);

    const emptyMetrics = computeAdminMetrics([], 211, NOW);
    assert.equal(emptyMetrics.totalUsers, 0);
    assert.equal(emptyMetrics.overallQuizAccuracy, null);
  });

  it('filters users by role and query, and logs by action and query', () => {
    const merged = mergeUsersWithRoles(SAMPLE_USERS, new Set(['uid_mod']), 211);
    assert.equal(filterAdminUsers(merged, '', 'superadmin').length, 1);
    assert.equal(filterAdminUsers(merged, '', 'admin').length, 1);
    assert.equal(filterAdminUsers(merged, 'budi', 'all')[0]?.uid, 'uid_student');
    assert.equal(filterAdminUsers(merged, 'budi', 'admin').length, 0);

    assert.equal(filterActivityLogs(SAMPLE_LOGS, 'quiz_complete', '').length, 1);
    assert.equal(filterActivityLogs(SAMPLE_LOGS, 'all', 'admin')[0]?.id, 'l1');
    assert.equal(filterActivityLogs(SAMPLE_LOGS, 'login', 'budi').length, 1);
  });

  it('formats Indonesian relative timestamps cleanly', () => {
    assert.equal(formatRelativeTimeId(0, NOW), 'Belum tercatat');
    assert.equal(formatRelativeTimeId(NOW - 20_000, NOW), 'Baru saja');
    assert.equal(formatRelativeTimeId(NOW - 5 * 60_000, NOW), '5 mnt lalu');
    assert.equal(formatRelativeTimeId(NOW - 3 * HOUR, NOW), '3 jam lalu');
    assert.equal(formatRelativeTimeId(NOW - 4 * DAY, NOW), '4 hari lalu');
  });

  it('does not hydrate persisted admin viewMode from localStorage so reloads default safely', () => {
    const validIds = new Set(SAMPLE_ITEMS.map((i) => i.id));
    const parsed = parsePersistedState(JSON.stringify({ version: 2, viewMode: 'admin' }), validIds);
    assert.equal(parsed.viewMode, 'catalog');
  });
});



