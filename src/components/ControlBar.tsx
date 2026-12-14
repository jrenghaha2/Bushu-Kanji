import { useEffect, useRef } from 'react';
import {
  CircleDashed,
  Flame,
  Layers,
  LayoutGrid,
  RotateCcw,
  Search,
  Shuffle,
  Trophy,
  X,
} from 'lucide-react';
import { TIER_OPTIONS } from '../data/bushuData';
import type { FilterState, TierKey, ViewMode } from '../types/bushu';
import { hasActiveFilters } from '../utils/bushuLogic';

interface ControlBarProps {
  compact?: boolean;
  viewMode: ViewMode;
  onChangeView: (mode: ViewMode) => void;
  filters: FilterState;
  tierCounts: Record<TierKey, number>;
  visibleCount: number;
  totalCount: number;
  knownCount: number;
  progressPercent: number;
  onChangeTier: (tier: TierKey) => void;
  onChangeSearch: (query: string) => void;
  onToggleHot: () => void;
  onToggleUnknown: () => void;
  onToggleShuffle: () => void;
  onResetFilters: () => void;
}

export function ControlBar({
  compact = false,
  viewMode,
  onChangeView,
  filters,
  tierCounts,
  visibleCount,
  totalCount,
  knownCount,
  progressPercent,
  onChangeTier,
  onChangeSearch,
  onToggleHot,
  onToggleUnknown,
  onToggleShuffle,
  onResetFilters,
}: ControlBarProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filtered = hasActiveFilters(filters);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <section
      className={`mx-auto max-w-6xl px-3 sm:px-6 ${
        compact ? 'pt-3.5 pb-2' : 'pt-6 pb-4 sm:pt-9'
      }`}
    >
      {/* Compact Editorial Hero Row */}
      {!compact && (
        <div className="flex flex-col gap-5 pb-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="font-[var(--font-mono)] text-xs font-semibold tracking-wider text-[#0F766E] uppercase dark:text-[#2DD4BF]">
              部首 · Radikal Kanji Berdasarkan Frekuensi
            </p>
            <h1 className="mt-1.5 font-[var(--font-display)] text-3xl font-extrabold tracking-tight text-[#111A17] sm:text-4xl dark:text-[#EFF4F2]">
              Katalog Bushu Kanji
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#4C5F59] sm:text-base dark:text-[#98ABA5]">
              Pelajari 211 radikal pembentuk kanji dengan sorotan guratan merah. Progres hafalan,
              filter, dan posisi bacaanmu tersimpan otomatis di perangkat ini.
            </p>
          </div>

          {/* Mastery Progress Card */}
          <div className="w-full shrink-0 rounded-2xl border border-[#DCE4E0] bg-white/90 px-4 py-3.5 shadow-xs md:w-72 dark:border-[#24322E] dark:bg-[#141C1A]/90">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[#4C5F59] dark:text-[#98ABA5]">
                Progres Hafalan
              </span>
              <span className="font-[var(--font-mono)] text-sm font-semibold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
                {knownCount}
                <span className="text-[#6E807A] dark:text-[#738781]"> / {totalCount}</span>
                <span className="ml-2 text-[#0F766E] dark:text-[#2DD4BF]">{progressPercent}%</span>
              </span>
            </div>
            <div
              className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E6ECE9] dark:bg-[#222F2B]"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres hafalan bushu"
            >
              <div
                className="h-full rounded-full bg-[#0F766E] transition-all duration-300 dark:bg-[#2DD4BF]"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="rounded-2xl border border-[#DCE4E0] bg-white/92 p-3 shadow-xs sm:p-4 dark:border-[#24322E] dark:bg-[#141C1A]/92">
        {/* Section 1: Peringkat Frekuensi (All 8 tiers always visible, wrapped cleanly) */}
        <div className="pb-3">
          <p className="mb-2 text-[11px] font-bold tracking-[0.14em] text-[#596C66] uppercase dark:text-[#8AA09A]">
            Peringkat Frekuensi
          </p>
          <div
            className="flex flex-wrap items-center gap-1.5 sm:gap-2"
            role="tablist"
            aria-label="Filter peringkat frekuensi bushu"
          >
            {TIER_OPTIONS.map((opt) => {
              const active = filters.tier === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeTier(opt.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                    active
                      ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                      : 'border border-[#DCE4E0] bg-[#F5F8F6] text-[#3F514B] hover:border-[#B5C6C0] hover:bg-[#EAF1EE] hover:text-[#111A17] dark:border-[#25332F] dark:bg-[#1A2421] dark:text-[#9DB0AA] dark:hover:border-[#394E48] dark:hover:bg-[#23322E] dark:hover:text-[#EFF4F2]'
                  }`}
                >
                  {opt.key === 'top10' && (
                    <Trophy
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active
                          ? 'text-amber-200 dark:text-[#071513]'
                          : 'text-[#D97706] dark:text-[#FBBF24]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{opt.label}</span>
                  <span
                    className={`font-[var(--font-mono)] text-[11px] tabular-nums sm:text-xs ${
                      active
                        ? 'text-white/80 dark:text-[#071513]/75'
                        : 'text-[#6D8079] dark:text-[#748882]'
                    }`}
                  >
                    {tierCounts[opt.key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Search Input + Complete Mode & Filter Bar */}
        <div className="flex flex-col gap-2.5 border-t border-[#E8EEEC] pt-3 dark:border-[#202C29]">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B7E78] dark:text-[#7A8E88]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={filters.search}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Cari bushu, bacaan, arti, atau kanji contoh… (tekan /)"
              aria-label="Cari bushu, bacaan, arti, atau kanji contoh"
              className="h-10 w-full rounded-xl border border-[#D8E1DD] bg-[#F7FAF8] pr-9 pl-10 text-sm text-[#111A17] placeholder-[#6B7E78] transition-colors focus:border-[#0F766E] focus:bg-white focus:outline-none dark:border-[#263531] dark:bg-[#0F1614] dark:text-[#EFF4F2] dark:placeholder-[#738781] dark:focus:border-[#2DD4BF] dark:focus:bg-[#141C1A]"
            />
            {filters.search.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeSearch('')}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#6B7E78] hover:bg-[#E4ECE8] hover:text-[#111A17] dark:hover:bg-[#24322E] dark:hover:text-[#EFF4F2]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onChangeView('catalog')}
              aria-pressed={viewMode === 'catalog'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 sm:text-sm ${
                viewMode === 'catalog'
                  ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-xs dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#071513]'
                  : 'border-[#D8E1DD] bg-white text-[#41534D] hover:border-[#B6C5BF] hover:text-[#111A17] dark:border-[#263531] dark:bg-[#18221F] dark:text-[#A5B7B1] dark:hover:border-[#394E48] dark:hover:text-[#EFF4F2]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Daftar</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeView('flashcard')}
              aria-pressed={viewMode === 'flashcard'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 sm:text-sm ${
                viewMode === 'flashcard'
                  ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-xs dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#071513]'
                  : 'border-[#D8E1DD] bg-white text-[#41534D] hover:border-[#B6C5BF] hover:text-[#111A17] dark:border-[#263531] dark:bg-[#18221F] dark:text-[#A5B7B1] dark:hover:border-[#394E48] dark:hover:text-[#EFF4F2]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Flashcard</span>
            </button>

            <span
              className="mx-0.5 hidden h-5 w-px bg-[#DCE4E0] sm:inline-block dark:bg-[#263531]"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={onToggleHot}
              aria-pressed={filters.onlyHot}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 sm:text-sm ${
                filters.onlyHot
                  ? 'border-[#D94826] bg-[#D94826]/10 text-[#B8381A] dark:border-[#FB6D48] dark:bg-[#FB6D48]/15 dark:text-[#FF8C6E]'
                  : 'border-[#D8E1DD] bg-white text-[#41534D] hover:border-[#B6C5BF] hover:text-[#111A17] dark:border-[#263531] dark:bg-[#18221F] dark:text-[#A5B7B1] dark:hover:border-[#394E48] dark:hover:text-[#EFF4F2]'
              }`}
            >
              <Flame className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Wajib</span>
            </button>

            <button
              type="button"
              onClick={onToggleUnknown}
              aria-pressed={filters.onlyUnknown}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 sm:text-sm ${
                filters.onlyUnknown
                  ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#0B5D56] dark:border-[#2DD4BF] dark:bg-[#2DD4BF]/15 dark:text-[#5EEAD4]'
                  : 'border-[#D8E1DD] bg-white text-[#41534D] hover:border-[#B6C5BF] hover:text-[#111A17] dark:border-[#263531] dark:bg-[#18221F] dark:text-[#A5B7B1] dark:hover:border-[#394E48] dark:hover:text-[#EFF4F2]'
              }`}
            >
              <CircleDashed className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Belum hafal</span>
            </button>

            <button
              type="button"
              onClick={onToggleShuffle}
              aria-pressed={filters.shuffleSeed !== null}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 sm:text-sm ${
                filters.shuffleSeed !== null
                  ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#071513]'
                  : 'border-[#D8E1DD] bg-white text-[#41534D] hover:border-[#B6C5BF] hover:text-[#111A17] dark:border-[#263531] dark:bg-[#18221F] dark:text-[#A5B7B1] dark:hover:border-[#394E48] dark:hover:text-[#EFF4F2]'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>{filters.shuffleSeed !== null ? 'Diacak' : 'Acak'}</span>
            </button>

            {filtered && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[#5A6C66] transition-colors hover:bg-[#ECF2EF] hover:text-[#111A17] sm:h-10 sm:px-3 sm:text-sm dark:text-[#96AAA4] dark:hover:bg-[#202E2A] dark:hover:text-[#EFF4F2]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Subtle status line */}
      <div className="mt-3.5 flex items-center justify-between text-xs text-[#596B65] dark:text-[#899E98]">
        <span>
          Menampilkan{' '}
          <strong className="font-[var(--font-mono)] font-semibold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
            {visibleCount}
          </strong>{' '}
          dari {totalCount} bushu
        </span>
        <span className="hidden sm:inline">
          Klik kartu untuk detail guratan · Posisi scroll terjaga otomatis
        </span>
      </div>
    </section>
  );
}
