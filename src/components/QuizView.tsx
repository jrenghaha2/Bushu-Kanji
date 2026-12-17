import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  RotateCcw,
  Shuffle,
  Trophy,
  X,
} from 'lucide-react';
import type { BushuItem } from '../types/bushu';
import { isInteractiveTarget, isTextInputTarget } from '../utils/bushuLogic';
import {
  buildQuizQuestions,
  computeQuizSummary,
  type QuizAnswerRecord,
  type QuizLengthOption,
  type QuizMode,
} from '../utils/quizLogic';
import { KanjiStrokeSvg } from './KanjiStrokeSvg';

export interface QuizCompletionEvent {
  mode: QuizMode;
  modeLabel: string;
  correct: number;
  total: number;
  accuracyPercent: number;
}

interface QuizViewProps {
  items: readonly BushuItem[];
  allItems: readonly BushuItem[];
  filterKey: string;
  knownSet: ReadonlySet<string>;
  highlightRadical: boolean;
  suspendShortcuts?: boolean;
  onToggleKnown: (id: string) => void;
  onOpenDetail: (id: string, triggerEl: HTMLElement | null) => void;
  onResetFilters: () => void;
  onQuizCompleted?: (event: QuizCompletionEvent) => void;
}

const MODE_OPTIONS: readonly { key: QuizMode; label: string; hint: string }[] = [
  {
    key: 'kanji-ke-bushu',
    label: 'Kanji → Bushu',
    hint: 'Temukan radikal yang terkandung pada kanji contoh',
  },
  {
    key: 'arti-ke-bushu',
    label: 'Arti → Bushu',
    hint: 'Pilih bushu yang sesuai dengan makna Indonesianya',
  },
  {
    key: 'bushu-ke-arti',
    label: 'Bushu → Arti',
    hint: 'Pilih bacaan dan arti yang tepat untuk bushu',
  },
];

const LENGTH_OPTIONS: readonly { key: QuizLengthOption; label: string }[] = [
  { key: 10, label: '10 soal' },
  { key: 20, label: '20 soal' },
  { key: 'all', label: 'Semua' },
];

function createSeed(): number {
  return ((Date.now() ^ Math.floor(Math.random() * 1_000_000)) & 0x7fffffff) || 1;
}

export function QuizView({
  items,
  allItems,
  filterKey,
  knownSet,
  highlightRadical,
  suspendShortcuts = false,
  onToggleKnown,
  onOpenDetail,
  onResetFilters,
  onQuizCompleted,
}: QuizViewProps) {
  const [mode, setMode] = useState<QuizMode>('kanji-ke-bushu');
  const [lengthOption, setLengthOption] = useState<QuizLengthOption>(10);
  const [seed, setSeed] = useState<number>(() => createSeed());
  const [roundItems, setRoundItems] = useState<readonly BushuItem[]>(items);
  const [retrySubset, setRetrySubset] = useState<readonly BushuItem[] | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<QuizAnswerRecord[]>([]);
  const [finished, setFinished] = useState(false);

  // Refresh round pool only when catalog filters actually change (not when marking an item known mid-quiz)
  useEffect(() => {
    setRoundItems(items);
    setRetrySubset(null);
    setCurrentIndex(0);
    setSelectedOptionId(null);
    setAnswers([]);
    setFinished(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  const activeSource = retrySubset ?? roundItems;

  const questions = useMemo(
    () =>
      buildQuizQuestions(activeSource, allItems, {
        mode,
        count: retrySubset ? 'all' : lengthOption,
        seed,
      }),
    [activeSource, allItems, mode, lengthOption, retrySubset, seed],
  );

  const currentQuestion = questions[currentIndex] ?? null;
  const answered = selectedOptionId !== null;

  const startFreshRound = useCallback(
    (nextMode?: QuizMode, nextLength?: QuizLengthOption, nextSubset: readonly BushuItem[] | null = null) => {
      if (nextMode !== undefined) setMode(nextMode);
      if (nextLength !== undefined) setLengthOption(nextLength);
      if (nextSubset === null) {
        setRoundItems(items);
      }
      setRetrySubset(nextSubset);
      setSeed(createSeed());
      setCurrentIndex(0);
      setSelectedOptionId(null);
      setAnswers([]);
      setFinished(false);
    },
    [items],
  );

  const handleSelectOption = useCallback(
    (optionId: string) => {
      if (!currentQuestion || selectedOptionId !== null) return;
      const picked = currentQuestion.options.find((opt) => opt.id === optionId);
      if (!picked) return;

      setSelectedOptionId(optionId);
      setAnswers((prev) => [
        ...prev,
        {
          questionId: currentQuestion.id,
          targetId: currentQuestion.target.id,
          selectedId: optionId,
          isCorrect: picked.isCorrect,
        },
      ]);
    },
    [currentQuestion, selectedOptionId],
  );

  const handleNext = useCallback(() => {
    if (!currentQuestion || selectedOptionId === null) return;
    if (currentIndex + 1 >= questions.length) {
      const result = computeQuizSummary(questions, answers);
      const modeMeta = MODE_OPTIONS.find((m) => m.key === mode) ?? MODE_OPTIONS[0];
      setFinished(true);
      setSelectedOptionId(null);
      onQuizCompleted?.({
        mode,
        modeLabel: modeMeta?.label ?? mode,
        correct: result.correct,
        total: result.total,
        accuracyPercent: result.accuracyPercent,
      });
    } else {
      setCurrentIndex((idx) => idx + 1);
      setSelectedOptionId(null);
    }
  }, [currentQuestion, selectedOptionId, currentIndex, questions, answers, mode, onQuizCompleted]);

  // Keyboard shortcuts: 1-4 pick option, Enter/ArrowRight advance, H toggle known after answering
  useEffect(() => {
    if (suspendShortcuts || finished || !currentQuestion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTextInputTarget(e.target)) return;

      if (!answered && ['1', '2', '3', '4'].includes(e.key)) {
        const optIdx = Number(e.key) - 1;
        const opt = currentQuestion.options[optIdx];
        if (opt) {
          e.preventDefault();
          handleSelectOption(opt.id);
        }
        return;
      }

      if (answered && e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
        return;
      }

      if (answered && e.key === 'Enter' && !isInteractiveTarget(e.target)) {
        e.preventDefault();
        handleNext();
        return;
      }

      if (answered && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        onToggleKnown(currentQuestion.target.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [suspendShortcuts, finished, currentQuestion, answered, handleSelectOption, handleNext, onToggleKnown]);

  const liveStats = useMemo(() => {
    let correct = 0;
    let streak = 0;
    for (const ans of answers) {
      if (ans.isCorrect) {
        correct += 1;
        streak += 1;
      } else {
        streak = 0;
      }
    }
    return { correct, streak };
  }, [answers]);

  const summary = useMemo(
    () => (finished ? computeQuizSummary(questions, answers) : null),
    [finished, questions, answers],
  );

  if (activeSource.length === 0) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-14 text-center">
        <p className="font-[var(--font-display)] text-lg font-bold text-[#111A17] dark:text-[#EFF4F2]">
          Tidak ada bushu untuk kuis pada filter ini
        </p>
        <p className="mt-1.5 text-sm text-[#5A6D67] dark:text-[#90A49E]">
          Ubah filter atau tampilkan semua bushu untuk mulai latihan kuis pilihan ganda.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] dark:bg-[#2DD4BF] dark:text-[#071513]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Tampilkan semua bushu</span>
        </button>
      </section>
    );
  }

  const activeModeMeta = MODE_OPTIONS.find((m) => m.key === mode) ?? MODE_OPTIONS[0];

  return (
    <section
      aria-label="Kuis pilihan ganda bushu kanji"
      className="mx-auto max-w-3xl px-3 pt-2 pb-16 sm:px-6"
    >
      {/* Quiz Configuration Toolbar */}
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Pilih mode kuis"
          className="inline-flex w-full items-center gap-1 rounded-xl border border-[#DCE4E0] bg-white/85 p-1 sm:w-auto dark:border-[#24322E] dark:bg-[#141C1A]/90"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (opt.key !== mode) startFreshRound(opt.key, undefined, null);
                }}
                className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-3 ${
                  active
                    ? 'bg-[#0F766E] text-white shadow-xs dark:bg-[#14B8A6] dark:text-[#071513]'
                    : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <div
            role="group"
            aria-label="Jumlah soal kuis"
            className="inline-flex items-center gap-1 rounded-xl border border-[#DCE4E0] bg-white/85 p-1 dark:border-[#24322E] dark:bg-[#141C1A]/90"
          >
            {LENGTH_OPTIONS.map((opt) => {
              const active = !retrySubset && lengthOption === opt.key;
              return (
                <button
                  key={String(opt.key)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => startFreshRound(undefined, opt.key, null)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#111A17] text-white dark:bg-[#EFF4F2] dark:text-[#0B100F]'
                      : 'text-[#4B5D57] hover:text-[#111A17] dark:text-[#9CB0A9] dark:hover:text-[#EFF4F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => startFreshRound(undefined, undefined, null)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE4E0] bg-white px-3 text-xs font-semibold whitespace-nowrap text-[#0F766E] transition-colors hover:border-[#0F766E]/55 dark:border-[#24322E] dark:bg-[#141C1A] dark:text-[#2DD4BF]"
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Acak baru</span>
          </button>
        </div>
      </div>

      {/* Finished Summary Screen */}
      {finished && summary ? (
        <div className="rounded-3xl border border-[#DCE4E0] bg-white p-6 shadow-sm sm:p-8 dark:border-[#24332E] dark:bg-[#141C1A]">
          <div className="flex flex-col items-start justify-between gap-4 border-b border-[#E5ECE9] pb-6 sm:flex-row sm:items-center dark:border-[#21302B]">
            <div>
              <p className="font-[var(--font-mono)] text-xs font-semibold tracking-wider text-[#0F766E] uppercase dark:text-[#2DD4BF]">
                Ringkasan Kuis · {activeModeMeta?.label}
              </p>
              <h2 className="mt-1 font-[var(--font-display)] text-2xl font-extrabold text-[#111A17] sm:text-3xl dark:text-[#EFF4F2]">
                {summary.accuracyPercent >= 80
                  ? 'Mantap! Penguasaan bushu makin kuat'
                  : summary.accuracyPercent >= 50
                    ? 'Progres bagus, tinggal poles beberapa radikal'
                    : 'Latihan yang bagus — ulangi yang masih keliru'}
              </h2>
            </div>
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0F766E]/12 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
              aria-hidden="true"
            >
              <Trophy className="h-6 w-6" />
            </div>
          </div>

          {/* Metrics Row */}
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#E5ECE9] bg-[#F8FBFA] p-4 dark:border-[#21302B] dark:bg-[#101715]">
              <p className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">Benar</p>
              <p className="mt-1 font-[var(--font-mono)] text-2xl font-bold text-[#0F766E] tabular-nums dark:text-[#2DD4BF]">
                {summary.correct}
                <span className="text-sm font-normal text-[#6C8079] dark:text-[#7E928C]">
                  /{summary.total}
                </span>
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5ECE9] bg-[#F8FBFA] p-4 dark:border-[#21302B] dark:bg-[#101715]">
              <p className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">Akurasi</p>
              <p className="mt-1 font-[var(--font-mono)] text-2xl font-bold text-[#111A17] tabular-nums dark:text-[#EFF4F2]">
                {summary.accuracyPercent}%
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5ECE9] bg-[#F8FBFA] p-4 dark:border-[#21302B] dark:bg-[#101715]">
              <p className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">Beruntun</p>
              <p className="mt-1 font-[var(--font-mono)] text-2xl font-bold text-[#D94826] tabular-nums dark:text-[#FB6D48]">
                {summary.bestStreak}
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {summary.missedItems.length > 0 && (
              <button
                type="button"
                onClick={() => startFreshRound(undefined, undefined, summary.missedItems)}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#D94826] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#B83B1D] dark:bg-[#E04F2E] dark:hover:bg-[#FB6D48]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Latih Ulang {summary.missedItems.length} Soal Salah</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => startFreshRound(undefined, undefined, null)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] dark:bg-[#14B8A6] dark:text-[#071513] dark:hover:bg-[#2DD4BF]"
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              <span>Mulai Kuis Baru</span>
            </button>
          </div>

          {/* Missed Items Review List */}
          {summary.missedItems.length > 0 && (
            <div className="mt-7 border-t border-[#E5ECE9] pt-6 dark:border-[#21302B]">
              <h3 className="font-[var(--font-display)] text-base font-bold text-[#111A17] dark:text-[#EFF4F2]">
                Perlu Diingat Kembali ({summary.missedItems.length})
              </h3>
              <ul className="mt-3 divide-y divide-[#E8EFEC] dark:divide-[#1F2D29]">
                {summary.missedItems.map((item) => {
                  const isKnown = knownSet.has(item.id);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#DCE4E0] bg-[#F8FBFA] font-[var(--font-jp)] text-2xl font-bold text-[#111A17] dark:border-[#24332E] dark:bg-[#101715] dark:text-[#EFF4F2]"
                          lang="ja"
                        >
                          {item.radical}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-[var(--font-display)] text-sm font-bold text-[#0F766E] dark:text-[#2DD4BF]">
                              {item.reading}
                            </span>
                            {item.nameId && (
                              <span className="text-xs text-[#5A6D67] dark:text-[#8EA19B]">
                                · {item.nameId}
                              </span>
                            )}
                            <span className="font-[var(--font-mono)] text-xs text-[#6B7E78] dark:text-[#7E928C]">
                              {item.displayNo}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-[#4C5F59] dark:text-[#98ABA5]">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => onOpenDetail(item.id, e.currentTarget)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-2.5 text-xs font-semibold text-[#1E2C28] transition-colors hover:border-[#0F766E]/55 dark:border-[#263531] dark:bg-[#141C1A] dark:text-[#DCE6E3]"
                        >
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Detail</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleKnown(item.id)}
                          aria-pressed={isKnown}
                          className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                            isKnown
                              ? 'bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#071513]'
                              : 'border border-[#0F766E]/45 text-[#0F766E] hover:bg-[#0F766E]/10 dark:border-[#2DD4BF]/45 dark:text-[#2DD4BF]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isKnown ? 'Hafal' : 'Tandai'}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      ) : currentQuestion ? (
        /* Active Quiz Question Card */
        <div className="rounded-3xl border border-[#DCE4E0] bg-white p-4 shadow-sm sm:p-6 dark:border-[#24332E] dark:bg-[#141C1A]">
          {/* Progress Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6D67] dark:text-[#8EA19B]">
            <div className="flex items-center gap-2 font-[var(--font-mono)] font-semibold tabular-nums">
              <span>
                Soal {currentIndex + 1} / {questions.length}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#0F766E] dark:text-[#2DD4BF]">Benar {liveStats.correct}</span>
              {liveStats.streak >= 2 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#D94826] dark:text-[#FB6D48]">
                    Beruntun {liveStats.streak}
                  </span>
                </>
              )}
            </div>
            <span className="font-[var(--font-mono)] text-[11px] text-[#6B7E78] dark:text-[#7E928C]">
              {retrySubset ? 'Mode Ulangi Salah' : activeModeMeta?.label}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Progres sesi kuis"
            aria-valuenow={currentIndex + (answered ? 1 : 0)}
            aria-valuemin={0}
            aria-valuemax={questions.length}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E6EEEC] dark:bg-[#1D2A26]"
          >
            <div
              className="h-full rounded-full bg-[#0F766E] transition-all duration-300 dark:bg-[#2DD4BF]"
              style={{
                width: `${Math.round(((currentIndex + (answered ? 1 : 0)) / Math.max(1, questions.length)) * 100)}%`,
              }}
            />
          </div>

          {/* Question Prompt */}
          <div className="mt-4 text-center">
            {mode === 'kanji-ke-bushu' && currentQuestion.promptExample ? (
              <>
                <p className="text-xs font-semibold text-[#5A6D67] dark:text-[#8EA19B]">
                  Bushu apa yang terdapat pada kanji berikut?
                </p>
                <div
                  className="mt-3 flex flex-wrap items-center justify-center gap-1.5 font-[var(--font-jp)] text-3xl font-bold text-[#111A17] sm:text-4xl dark:text-[#F2F7F5]"
                  lang="ja"
                >
                  {currentQuestion.promptExample.segments.map((seg, sIdx) =>
                    seg.t === 'k' ? (
                      <KanjiStrokeSvg
                        key={sIdx}
                        strokes={seg.s}
                        char={seg.c}
                        size={64}
                        highlightRadical={answered}
                      />
                    ) : (
                      <span key={sIdx}>{seg.v}</span>
                    ),
                  )}
                </div>
                <p className="mt-2 text-sm font-medium text-[#4D605A] dark:text-[#9CB0A9]">
                  Arti kata: <span className="font-semibold">{currentQuestion.promptExample.meaning}</span>
                </p>
              </>
            ) : mode === 'arti-ke-bushu' || mode === 'kanji-ke-bushu' ? (
              <>
                <p className="text-xs font-semibold text-[#5A6D67] dark:text-[#8EA19B]">
                  Bushu mana yang memiliki arti atau penjelasan berikut?
                </p>
                <p className="mx-auto mt-3 max-w-xl font-[var(--font-display)] text-lg leading-relaxed font-bold text-[#111A17] sm:text-xl dark:text-[#F2F7F5]">
                  {currentQuestion.maskedDescription}
                </p>
                {currentQuestion.target.nameId && (
                  <p className="mt-1.5 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                    Istilah: {currentQuestion.target.nameId}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-xs font-semibold text-[#5A6D67] dark:text-[#8EA19B]">
                  Apa bacaan dan arti dari bushu berikut?
                </p>
                <div
                  className={`mt-3 font-[var(--font-jp)] leading-none font-bold text-[#111A17] dark:text-[#F2F7F5] ${
                    currentQuestion.target.radical.length > 5
                      ? 'text-4xl sm:text-5xl'
                      : 'text-5xl sm:text-6xl'
                  }`}
                  lang="ja"
                >
                  {currentQuestion.target.radical}
                </div>
              </>
            )}
          </div>

          {/* 4-Choice Answer Grid */}
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedOptionId === opt.id;
              const isCorrectChoice = opt.isCorrect;

              let cardClasses =
                'border-[#D9E3DF] bg-[#FAFDFC] text-[#111A17] hover:border-[#0F766E] hover:bg-[#F2F9F7] dark:border-[#263631] dark:bg-[#111917] dark:text-[#EFF4F2] dark:hover:border-[#2DD4BF] dark:hover:bg-[#162320]';

              if (answered) {
                if (isCorrectChoice) {
                  cardClasses =
                    'border-[#0F766E] bg-[#ECF8F5] text-[#0A4D47] dark:border-[#2DD4BF] dark:bg-[#0F2A26] dark:text-[#CCFBF1]';
                } else if (isSelected && !isCorrectChoice) {
                  cardClasses =
                    'border-[#D94826] bg-[#FDF1EE] text-[#8E2A14] dark:border-[#FB6D48] dark:bg-[#2C1612] dark:text-[#FED7CC]';
                } else {
                  cardClasses =
                    'border-[#E4ECE9] bg-[#F8FBFA] text-[#5A6D67] opacity-55 dark:border-[#1E2B27] dark:bg-[#101715] dark:text-[#7E928C]';
                }
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={answered}
                  onClick={() => handleSelectOption(opt.id)}
                  className={`group relative flex min-h-[62px] w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2.5 text-left transition-colors disabled:cursor-default ${cardClasses}`}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-current/20 font-[var(--font-mono)] text-xs font-bold tabular-nums opacity-80"
                    aria-hidden="true"
                  >
                    {idx + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    {mode === 'bushu-ke-arti' ? (
                      <>
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="font-[var(--font-display)] text-sm font-bold">
                            {opt.item.reading}
                          </span>
                          {opt.item.nameId && (
                            <span className="text-xs opacity-75">· {opt.item.nameId}</span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-snug opacity-85">
                          {opt.item.description}
                        </p>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-[var(--font-jp)] leading-tight font-bold ${
                            opt.item.radical.length > 5 ? 'text-xl' : 'text-3xl'
                          }`}
                          lang="ja"
                        >
                          {opt.item.radical}
                        </span>
                        {answered && (
                          <span className="truncate text-xs font-semibold opacity-80">
                            {opt.item.reading}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Dual-coded state indicator (icon + explicit text label) */}
                  {answered && isCorrectChoice && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#0F766E] dark:text-[#2DD4BF]">
                      <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                      <span>{isSelected ? 'Benar' : 'Jawaban'}</span>
                    </span>
                  )}
                  {answered && isSelected && !isCorrectChoice && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#D94826] dark:text-[#FB6D48]">
                      <X className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                      <span>Salah</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Post-Answer Explanation & Next Action */}
          {answered ? (
            <div className="mt-4 rounded-2xl border border-[#DCE4E0] bg-[#F7FAF9] p-3.5 sm:p-4 dark:border-[#22312C] dark:bg-[#101816]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span
                      className="font-[var(--font-jp)] text-2xl font-bold text-[#111A17] dark:text-[#EFF4F2]"
                      lang="ja"
                    >
                      {currentQuestion.target.radical}
                    </span>
                    <span className="font-[var(--font-display)] text-base font-bold text-[#0F766E] dark:text-[#2DD4BF]">
                      ({currentQuestion.target.reading})
                    </span>
                    {currentQuestion.target.nameId && (
                      <span className="text-xs font-medium text-[#5A6D67] dark:text-[#8EA19B]">
                        · {currentQuestion.target.nameId}
                      </span>
                    )}
                    <span className="font-[var(--font-mono)] text-xs text-[#6B7E78] dark:text-[#7E928C]">
                      {currentQuestion.target.displayNo}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#3B4E48] dark:text-[#A4B6B0]">
                    {currentQuestion.target.description}
                  </p>

                  {mode !== 'kanji-ke-bushu' && currentQuestion.promptExample && (
                    <div className="mt-3 flex items-center gap-2.5 text-xs text-[#4D605A] dark:text-[#9CB0A9]">
                      <span className="font-semibold">Contoh:</span>
                      <span
                        className="inline-flex items-center gap-0.5 font-[var(--font-jp)] text-base font-medium text-[#111A17] dark:text-[#EFF4F2]"
                        lang="ja"
                      >
                        {currentQuestion.promptExample.segments.map((seg, sIdx) =>
                          seg.t === 'k' ? (
                            <KanjiStrokeSvg
                              key={sIdx}
                              strokes={seg.s}
                              char={seg.c}
                              size={28}
                              highlightRadical={highlightRadical}
                            />
                          ) : (
                            <span key={sIdx}>{seg.v}</span>
                          ),
                        )}
                      </span>
                      <span>— {currentQuestion.promptExample.meaning}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E1EAE6] pt-3 dark:border-[#1E2C28]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleKnown(currentQuestion.target.id)}
                    aria-pressed={knownSet.has(currentQuestion.target.id)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                      knownSet.has(currentQuestion.target.id)
                        ? 'bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#071513]'
                        : 'border border-[#0F766E]/50 bg-white text-[#0F766E] hover:bg-[#0F766E]/10 dark:border-[#2DD4BF]/50 dark:bg-[#141C1A] dark:text-[#2DD4BF]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                    <span>
                      {knownSet.has(currentQuestion.target.id) ? 'Sudah Hafal' : 'Tandai Hafal'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => onOpenDetail(currentQuestion.target.id, e.currentTarget)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#D4DFDA] bg-white px-3.5 text-xs font-semibold text-[#1E2C28] transition-colors hover:border-[#0F766E]/55 dark:border-[#263531] dark:bg-[#141C1A] dark:text-[#DCE6E3]"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Detail Guratan</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] dark:bg-[#14B8A6] dark:text-[#071513] dark:hover:bg-[#2DD4BF]"
                >
                  <span>
                    {currentIndex + 1 >= questions.length ? 'Lihat Ringkasan' : 'Soal Berikutnya'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-5 text-center text-xs text-[#6B7E78] dark:text-[#7E928C]">
              Pilih salah satu jawaban atau tekan tombol angka{' '}
              <kbd className="font-[var(--font-mono)] font-semibold">1</kbd>–
              <kbd className="font-[var(--font-mono)] font-semibold">4</kbd>
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
