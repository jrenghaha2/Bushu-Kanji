import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areStringListsEqual,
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
  STORAGE_KEY,
  toggleKnownId,
} from './bushuLogic.ts';
import type { BushuItem, FilterState } from '../types/bushu.ts';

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
    assert.equal(isTextInputTarget(mockEl('DIV', { contentEditable: true })), true);
    assert.equal(isTextInputTarget(mockEl('BUTTON')), false);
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

