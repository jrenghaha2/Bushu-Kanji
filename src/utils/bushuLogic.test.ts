import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  areStringListsEqual,
  clampIndex,
  clampScrollY,
  computeProgress,
  computeTierCounts,
  createDefaultState,
  filterBushuItems,
  getAdjacentId,
  hasActiveFilters,
  mergeKnownIds,
  parsePersistedState,
  sanitizeKnownIds,
  seededShuffle,
  serializePersistedState,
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

  it('round-trips valid state including scroll position and filters', () => {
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
      catalogScrollY: 1850,
      flashcardIndex: 3,
      highlightRadical: false,
    };

    const json = serializePersistedState(modified);
    const hydrated = parsePersistedState(json, validIds, false);
    assert.deepEqual(hydrated, modified);
  });

  it('sanitizes malformed JSON, invalid tier, unknown IDs, and negative scroll', () => {
    const fallback = parsePersistedState('{broken json', validIds, true);
    assert.equal(fallback.theme, 'dark');
    assert.equal(fallback.catalogScrollY, 0);

    const messy = JSON.stringify({
      theme: 'rainbow',
      viewMode: 'unknown',
      filters: { tier: 'invalid-tier', search: 'ok', onlyHot: 'yes', shuffleSeed: 'nope' },
      knownIds: ['口', 'INVALID_ID', '口', 123],
      catalogScrollY: -999,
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
    assert.equal(clean.catalogScrollY, 0);
    assert.equal(clean.flashcardIndex, 0);
  });
});

describe('cloud sync helpers (sanitizeKnownIds, mergeKnownIds, areStringListsEqual)', () => {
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
});
