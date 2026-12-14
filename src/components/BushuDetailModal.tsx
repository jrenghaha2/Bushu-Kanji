import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { BushuItem, StrokeTuple } from '../types/bushu';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { isArrowHandledTarget, isTextInputTarget } from '../utils/bushuLogic';
import { KanjiStrokeSvg } from './KanjiStrokeSvg';

interface BushuDetailModalProps {
  item: BushuItem | null;
  currentIndex: number;
  totalInDeck: number;
  isKnown: boolean;
  highlightRadical: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleKnown: (id: string) => void;
  onToggleHighlight: () => void;
}

interface StrokeInspectorState {
  exampleIndex: number;
  segmentIndex: number;
  char: string;
  strokes: StrokeTuple[];
  step: number;
  playing: boolean;
}

export function BushuDetailModal({
  item,
  currentIndex,
  totalInDeck,
  isKnown,
  highlightRadical,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onToggleKnown,
  onToggleHighlight,
}: BushuDetailModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [inspector, setInspector] = useState<StrokeInspectorState | null>(null);

  // Reset stroke inspector when switching to another bushu
  useEffect(() => {
    setInspector(null);
  }, [item?.id]);

  // Focus close button without scrolling viewport when modal opens
  const isOpen = item !== null;
  useFocusTrap(dialogRef, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        if (isArrowHandledTarget(e.target)) return;
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        if (isArrowHandledTarget(e.target)) return;
        e.preventDefault();
        onNext();
      } else if ((e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (isTextInputTarget(e.target)) return;
        e.preventDefault();
        onToggleKnown(item.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, hasPrev, hasNext, onClose, onPrev, onNext, onToggleKnown]);

  // Stroke playback animation timer
  const isInspectorPlaying = Boolean(inspector?.playing);
  useEffect(() => {
    if (!isInspectorPlaying) return;
    const timer = window.setInterval(() => {
      setInspector((prev) => {
        if (!prev || !prev.playing) return prev;
        if (prev.step >= prev.strokes.length) {
          return { ...prev, playing: false };
        }
        return { ...prev, step: prev.step + 1 };
      });
    }, 420);
    return () => window.clearInterval(timer);
  }, [isInspectorPlaying]);

  if (!item) return null;

  const openInspector = (
    exampleIndex: number,
    segmentIndex: number,
    char: string,
    strokes: StrokeTuple[],
  ) => {
    setInspector((prev) => {
      if (prev && prev.exampleIndex === exampleIndex && prev.segmentIndex === segmentIndex) {
        return null;
      }
      return {
        exampleIndex,
        segmentIndex,
        char,
        strokes,
        step: 1,
        playing: false,
      };
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B100F]/60 p-0 sm:items-center sm:p-4 dark:bg-black/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bushu-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[#DCE4E0] bg-white shadow-2xl sm:rounded-3xl dark:border-[#24332E] dark:bg-[#121A18]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E6ECE9] px-5 py-4 sm:px-6 dark:border-[#1E2B27]">
          <div className="flex min-w-0 items-center gap-2 font-[var(--font-mono)] text-xs text-[#596C66] tabular-nums dark:text-[#899E98]">
            <span className="font-semibold text-[#111A17] dark:text-[#EFF4F2]">
              {item.displayNo}
            </span>
            <span aria-hidden="true">·</span>
            <span className="uppercase">{item.tierLabel}</span>
            {item.isHot && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-sans text-xs font-bold text-[#D94826] uppercase dark:text-[#FB6D48]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  Wajib
                </span>
              </>
            )}
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup detail bushu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE4E0] bg-[#F6F9F7] text-[#3B4C47] transition-colors hover:border-[#0F766E]/40 hover:text-[#111A17] dark:border-[#263531] dark:bg-[#192320] dark:text-[#B2C2BD] dark:hover:text-[#EFF4F2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6">
          {/* Radical Showcase */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div
              className="flex min-h-[5.5rem] min-w-[5.5rem] shrink-0 items-center justify-center rounded-2xl border border-[#DCE4E0] bg-[#F4F8F6] px-4 py-3 font-[var(--font-jp)] text-4xl font-bold text-[#111A17] sm:text-5xl dark:border-[#24332E] dark:bg-[#0D1412] dark:text-[#F2F7F5]"
              lang="ja"
            >
              {item.radical}
            </div>
            <div className="min-w-0 flex-1">
              <h2
                id="bushu-modal-title"
                className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-[#111A17] dark:text-[#EFF4F2]"
              >
                {item.reading || item.radical}
              </h2>
              {item.nameId && (
                <p className="mt-0.5 text-sm font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                  {item.nameId}
                </p>
              )}
              <p className="mt-2 text-sm leading-relaxed text-[#42554F] sm:text-base dark:text-[#A4B6B0]">
                {item.description}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onToggleKnown(item.id)}
                  aria-pressed={isKnown}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                    isKnown
                      ? 'bg-[#0F766E] text-white hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513] dark:hover:bg-[#14B8A6]'
                      : 'border border-[#CED9D4] bg-white text-[#1D2B27] hover:border-[#0F766E] hover:text-[#0F766E] dark:border-[#2B3B36] dark:bg-[#18221F] dark:text-[#DFE8E5] dark:hover:border-[#2DD4BF] dark:hover:text-[#2DD4BF]'
                  }`}
                >
                  <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                  <span>{isKnown ? 'Sudah hafal' : 'Tandai sudah hafal'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleHighlight}
                  aria-pressed={highlightRadical}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-[#F7FAF8] px-3.5 py-2 text-sm font-medium text-[#3F524C] transition-colors hover:border-[#0F766E]/45 hover:text-[#111A17] dark:border-[#263531] dark:bg-[#17211E] dark:text-[#A4B6B0] dark:hover:text-[#EFF4F2]"
                >
                  {highlightRadical ? (
                    <Eye className="h-4 w-4 text-[#D94826] dark:text-[#FB6D48]" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{highlightRadical ? 'Sorot radikal aktif' : 'Sorot radikal mati'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Kanji Examples & Stroke Inspector */}
          <div className="mt-6 border-t border-[#E6ECE9] pt-5 dark:border-[#1E2B27]">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-[var(--font-display)] text-sm font-bold tracking-wide text-[#111A17] uppercase dark:text-[#EFF4F2]">
                Contoh Kanji & Guratan Radikal
              </h3>
              <span className="text-xs text-[#647771] dark:text-[#849993]">
                Klik kanji untuk simulasi urutan guratan
              </span>
            </div>

            <div className="mt-3.5 space-y-3">
              {item.examples.map((ex, exIdx) => {
                const kanjiSegments = ex.segments
                  .map((seg, sIdx) => ({ seg, sIdx }))
                  .filter((entry) => entry.seg.t === 'k');

                const activeForThisExample =
                  inspector && inspector.exampleIndex === exIdx ? inspector : null;

                return (
                  <div
                    key={`${ex.word}-${exIdx}`}
                    className="rounded-2xl border border-[#E2EAE6] bg-[#F8FBF9] p-4 dark:border-[#22302C] dark:bg-[#17211E]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 font-[var(--font-jp)]" lang="ja">
                        {ex.segments.map((seg, sIdx) => {
                          if (seg.t === 'x') {
                            return (
                              <span
                                key={sIdx}
                                className="text-2xl font-medium text-[#111A17] dark:text-[#EFF4F2]"
                              >
                                {seg.v}
                              </span>
                            );
                          }
                          const isSelected =
                            inspector?.exampleIndex === exIdx &&
                            inspector?.segmentIndex === sIdx;
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => openInspector(exIdx, sIdx, seg.c, seg.s)}
                              aria-label={`Simulasi urutan guratan kanji ${seg.c}`}
                              className={`rounded-xl border p-1.5 transition-all ${
                                isSelected
                                  ? 'border-[#0F766E] bg-white shadow-xs ring-2 ring-[#0F766E]/20 dark:border-[#2DD4BF] dark:bg-[#0E1513] dark:ring-[#2DD4BF]/25'
                                  : 'border-[#DCE4E0] bg-white hover:border-[#0F766E]/55 dark:border-[#293934] dark:bg-[#101816] dark:hover:border-[#2DD4BF]/55'
                              }`}
                            >
                              <KanjiStrokeSvg
                                strokes={seg.s}
                                char={seg.c}
                                size={52}
                                highlightRadical={highlightRadical}
                                visibleStrokeCount={isSelected ? inspector.step : undefined}
                              />
                            </button>
                          );
                        })}
                      </div>

                      <div className="text-right">
                        <div className="text-base font-semibold text-[#111A17] dark:text-[#EFF4F2]">
                          {ex.meaning}
                        </div>
                        {(() => {
                          const firstKanji = kanjiSegments[0];
                          if (!firstKanji || firstKanji.seg.t !== 'k') return null;
                          return (
                            <div className="mt-0.5 font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
                              {firstKanji.seg.s.length} guratan ·{' '}
                              {firstKanji.seg.s.filter((st) => st[0] === 1).length} radikal
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Interactive Stroke Step Controller when clicked */}
                    {activeForThisExample && (
                      <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-[#E2EAE6] pt-3 dark:border-[#24332E]">
                        <button
                          type="button"
                          onClick={() =>
                            setInspector((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    playing: !prev.playing,
                                    step:
                                      !prev.playing && prev.step >= prev.strokes.length
                                        ? 1
                                        : prev.step,
                                  }
                                : null,
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513]"
                        >
                          {activeForThisExample.playing ? (
                            <>
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Jeda</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Putar</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setInspector((prev) =>
                              prev ? { ...prev, step: 1, playing: true } : null,
                            )
                          }
                          aria-label="Ulangi urutan guratan"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#D4DFDA] bg-white text-[#41534D] hover:text-[#111A17] dark:border-[#2A3A35] dark:bg-[#111917] dark:text-[#9DB0AA]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        <label className="flex flex-1 items-center gap-2.5 text-xs text-[#4C5F59] dark:text-[#98ABA5]">
                          <span className="shrink-0 font-medium">Guratan</span>
                          <input
                            type="range"
                            min={1}
                            max={activeForThisExample.strokes.length}
                            value={activeForThisExample.step}
                            onChange={(e) =>
                              setInspector((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      playing: false,
                                      step: Number(e.target.value),
                                    }
                                  : null,
                              )
                            }
                            aria-label={`Langkah guratan untuk kanji ${activeForThisExample.char}`}
                            className="h-1.5 w-full accent-[#0F766E] dark:accent-[#2DD4BF]"
                          />
                          <span className="shrink-0 font-[var(--font-mono)] font-semibold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
                            {activeForThisExample.step}/{activeForThisExample.strokes.length}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Modal Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[#E6ECE9] bg-[#F7FAF8] px-5 py-3.5 sm:px-6 dark:border-[#1E2B27] dark:bg-[#0F1614]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D4DFDA] bg-white px-3 py-2 text-sm font-semibold text-[#23322D] transition-colors hover:border-[#0F766E]/50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263531] dark:bg-[#16201D] dark:text-[#DCE6E3]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D4DFDA] bg-white px-3 py-2 text-sm font-semibold text-[#23322D] transition-colors hover:border-[#0F766E]/50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263531] dark:bg-[#16201D] dark:text-[#DCE6E3]"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <span className="font-[var(--font-mono)] text-xs text-[#647771] tabular-nums dark:text-[#849993]">
            {currentIndex + 1} / {totalInDeck}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#111A17] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#253530] dark:bg-[#EFF4F2] dark:text-[#0B100F] dark:hover:bg-[#D5E2DE]"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
