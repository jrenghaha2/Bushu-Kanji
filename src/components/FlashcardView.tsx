import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  RotateCw,
  Shuffle,
} from 'lucide-react';
import type { BushuItem } from '../types/bushu';
import {
  clampIndex,
  detectHorizontalSwipe,
  isArrowHandledTarget,
  isInteractiveTarget,
  isTextInputTarget,
} from '../utils/bushuLogic';
import { KanjiStrokeSvg } from './KanjiStrokeSvg';

interface FlashcardViewProps {
  items: readonly BushuItem[];
  currentIndex: number;
  knownSet: ReadonlySet<string>;
  highlightRadical: boolean;
  suspendShortcuts?: boolean;
  onChangeIndex: (index: number) => void;
  onToggleKnown: (id: string) => void;
  onReshuffle: () => void;
}

export function FlashcardView({
  items,
  currentIndex,
  knownSet,
  highlightRadical,
  suspendShortcuts = false,
  onChangeIndex,
  onToggleKnown,
  onReshuffle,
}: FlashcardViewProps) {
  const safeIndex = clampIndex(currentIndex, items.length);
  const current = items[safeIndex] ?? null;
  const [flipped, setFlipped] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setFlipped(false);
  }, [current?.id]);

  useEffect(() => {
    if (!current || suspendShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        if (isInteractiveTarget(e.target)) return;
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight' && safeIndex < items.length - 1) {
        if (isArrowHandledTarget(e.target)) return;
        e.preventDefault();
        onChangeIndex(safeIndex + 1);
      } else if (e.key === 'ArrowLeft' && safeIndex > 0) {
        if (isArrowHandledTarget(e.target)) return;
        e.preventDefault();
        onChangeIndex(safeIndex - 1);
      } else if (e.key === 'h' || e.key === 'H') {
        if (isTextInputTarget(e.target)) return;
        e.preventDefault();
        onToggleKnown(current.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, suspendShortcuts, safeIndex, items.length, onChangeIndex, onToggleKnown]);

  if (!current) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 text-center">
        <p className="font-[var(--font-display)] text-lg font-bold text-[#111A17] dark:text-[#EFF4F2]">
          Tidak ada kartu pada filter ini
        </p>
        <p className="mt-1.5 text-sm text-[#5A6D67] dark:text-[#90A49E]">
          Ubah filter atau kata kunci pencarian untuk memulai latihan flashcard.
        </p>
      </div>
    );
  }

  const isKnown = knownSet.has(current.id);
  const hasPrev = safeIndex > 0;
  const hasNext = safeIndex < items.length - 1;

  return (
    <section className="mx-auto max-w-2xl px-4 pt-3 pb-16 sm:px-6">
      {/* Deck Counter & Quick Shuffle */}
      <div className="mb-4 flex items-center justify-between text-xs text-[#5A6D67] dark:text-[#8EA19B]">
        <span className="font-[var(--font-mono)] font-semibold tabular-nums">
          Kartu {safeIndex + 1} / {items.length}
        </span>
        <button
          type="button"
          onClick={onReshuffle}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold text-[#0F766E] transition-colors hover:bg-[#0F766E]/10 dark:text-[#2DD4BF] dark:hover:bg-[#2DD4BF]/10"
        >
          <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Acak urutan</span>
        </button>
      </div>

      {/* 3D Flip Card */}
      <div
        className="fc-scene w-full"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          const end = e.changedTouches[0];
          touchStartRef.current = null;
          if (!start || !end) return;
          const direction = detectHorizontalSwipe(end.clientX - start.x, end.clientY - start.y);
          if (direction === 1 && hasNext) onChangeIndex(safeIndex + 1);
          if (direction === -1 && hasPrev) onChangeIndex(safeIndex - 1);
        }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label={flipped ? 'Lihat sisi depan kartu' : 'Balik kartu untuk melihat arti'}
          onClick={() => setFlipped((f) => !f)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.code === 'Space') {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
          className={`fc-card relative min-h-[310px] w-full cursor-pointer sm:min-h-[330px] ${
            flipped ? 'is-flipped' : ''
          }`}
        >
          {/* Front Face */}
          <div
            aria-hidden={flipped}
            inert={flipped || undefined}
            className="fc-face absolute inset-0 flex flex-col justify-between rounded-3xl border border-[#DCE4E0] bg-white p-6 shadow-md sm:p-8 dark:border-[#24332E] dark:bg-[#141C1A]"
          >
            <div className="flex items-center justify-between font-[var(--font-mono)] text-xs text-[#5E716B] tabular-nums dark:text-[#849993]">
              <span>
                {current.displayNo} · {current.tierLabel}
              </span>
              {current.isHot && (
                <span className="inline-flex items-center gap-1 font-sans font-bold text-[#D94826] uppercase dark:text-[#FB6D48]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  Wajib
                </span>
              )}
            </div>

            <div className="my-auto py-4 text-center">
              <div
                className={`font-[var(--font-jp)] leading-none font-bold text-[#111A17] dark:text-[#F2F7F5] ${
                  current.radical.length > 5 ? 'text-4xl sm:text-5xl' : 'text-7xl sm:text-8xl'
                }`}
                lang="ja"
              >
                {current.radical}
              </div>
              <p className="mt-6 text-xs font-medium text-[#6C8079] dark:text-[#849993]">
                Ketuk kartu atau tekan <kbd className="font-[var(--font-mono)]">Spasi</kbd> untuk
                membalik
              </p>
            </div>

            <div className="flex items-center justify-between text-xs text-[#647771] dark:text-[#849993]">
              <span>{current.totalCount} contoh kanji</span>
              <span className="font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                {isKnown ? 'Sudah hafal' : 'Belum hafal'}
              </span>
            </div>
          </div>

          {/* Back Face */}
          <div
            aria-hidden={!flipped}
            inert={!flipped || undefined}
            className="fc-face fc-face-back absolute inset-0 flex flex-col justify-between rounded-3xl border border-[#0F766E]/45 bg-[#F8FCFA] p-6 shadow-md sm:p-8 dark:border-[#2DD4BF]/40 dark:bg-[#12201D]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span
                    className="font-[var(--font-jp)] text-3xl font-bold text-[#111A17] dark:text-[#F2F7F5]"
                    lang="ja"
                  >
                    {current.radical}
                  </span>
                  <span className="font-[var(--font-display)] text-lg font-bold text-[#0F766E] dark:text-[#2DD4BF]">
                    {current.reading}
                  </span>
                </div>
                {current.nameId && (
                  <p className="mt-0.5 text-xs font-medium text-[#5A6D67] dark:text-[#8FA39D]">
                    {current.nameId}
                  </p>
                )}
                <p className="mt-2 text-sm leading-relaxed text-[#3B4E48] dark:text-[#A4B6B0]">
                  {current.description}
                </p>
              </div>
            </div>

            <div className="my-5 space-y-2.5 border-y border-[#E1EAE6] py-4 dark:border-[#21322D]">
              {current.examples.map((ex, idx) => (
                <div key={`${ex.word}-${idx}`} className="flex items-center justify-between gap-3">
                  <span
                    className="inline-flex items-center gap-1 font-[var(--font-jp)] text-lg font-medium text-[#111A17] dark:text-[#EFF4F2]"
                    lang="ja"
                  >
                    {ex.segments.map((seg, sIdx) =>
                      seg.t === 'k' ? (
                        <KanjiStrokeSvg
                          key={sIdx}
                          strokes={seg.s}
                          char={seg.c}
                          size={34}
                          highlightRadical={highlightRadical}
                        />
                      ) : (
                        <span key={sIdx}>{seg.v}</span>
                      ),
                    )}
                  </span>
                  <span className="text-right text-sm text-[#4D605A] dark:text-[#9CB0A9]">
                    {ex.meaning}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-[#647771] dark:text-[#849993]">
              <span>Ketuk lagi untuk kembali ke depan</span>
              <span className="font-[var(--font-mono)]">{current.displayNo}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={() => onChangeIndex(safeIndex - 1)}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#D4DFDA] bg-white px-4 text-sm font-semibold text-[#1E2C28] transition-colors hover:border-[#0F766E]/55 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263531] dark:bg-[#141C1A] dark:text-[#DCE6E3]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Sebelumnya</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#D4DFDA] bg-white px-4 text-sm font-semibold text-[#1E2C28] transition-colors hover:border-[#0F766E]/55 dark:border-[#263531] dark:bg-[#141C1A] dark:text-[#DCE6E3]"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            <span>Balik</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleKnown(current.id)}
            aria-pressed={isKnown}
            className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-colors ${
              isKnown
                ? 'bg-[#0F766E] text-white hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513]'
                : 'border border-[#0F766E]/50 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 dark:border-[#2DD4BF]/50 dark:bg-[#2DD4BF]/10 dark:text-[#2DD4BF]'
            }`}
          >
            <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            <span>{isKnown ? 'Hafal' : 'Tandai Hafal'}</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onChangeIndex(safeIndex + 1)}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#D4DFDA] bg-white px-4 text-sm font-semibold text-[#1E2C28] transition-colors hover:border-[#0F766E]/55 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263531] dark:bg-[#141C1A] dark:text-[#DCE6E3]"
        >
          <span>Berikutnya</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
