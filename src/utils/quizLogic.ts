import type { BushuExample, BushuItem } from '../types/bushu';
import { seededShuffle } from './bushuLogic';

export type QuizMode = 'kanji-ke-bushu' | 'arti-ke-bushu' | 'bushu-ke-arti';

export type QuizLengthOption = 10 | 20 | 'all';

export interface QuizOption {
  id: string;
  item: BushuItem;
  isCorrect: boolean;
}

export interface QuizQuestion {
  id: string;
  mode: QuizMode;
  target: BushuItem;
  promptExample: BushuExample | null;
  maskedDescription: string;
  options: QuizOption[];
}

export interface QuizAnswerRecord {
  questionId: string;
  targetId: string;
  selectedId: string;
  isCorrect: boolean;
}

export interface QuizSummary {
  total: number;
  correct: number;
  wrong: number;
  accuracyPercent: number;
  bestStreak: number;
  missedItems: BushuItem[];
}

const CJK_CHAR_RE = /[\u2E80-\u2FDF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u{20000}-\u{2FA1F}]/gu;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractRadicalChars(radical: string): Set<string> {
  const chars = new Set<string>();
  const matches = radical.match(CJK_CHAR_RE);
  if (matches) {
    for (const ch of matches) {
      chars.add(ch);
    }
  }
  return chars;
}

/**
 * Detects "atarimae" (giveaway) examples for `kanji-ke-bushu` mode where the example
 * literally displays the standalone radical glyph itself (e.g. `歯` for `歯`, `高い` for `高`,
 * `土地` for `土`, `魚` for `魚`) or where every stroke in every kanji segment belongs 100%
 * to the radical (e.g. `玉` for `王`).
 */
export function isGiveawayExample(example: BushuExample, item: BushuItem): boolean {
  const radChars = extractRadicalChars(item.radical);
  if (radChars.size === 0) return false;

  const wordChars = example.word.match(CJK_CHAR_RE) ?? [];
  if (wordChars.some((ch) => radChars.has(ch))) {
    return true;
  }

  const kanjiSegs = example.segments.filter((seg) => seg.t === 'k');
  if (kanjiSegs.some((seg) => radChars.has(seg.c))) {
    return true;
  }

  if (
    kanjiSegs.length > 0 &&
    kanjiSegs.every((seg) => seg.s.length > 0 && seg.s.every(([isRad]) => isRad === 1))
  ) {
    return true;
  }

  return false;
}

/**
 * Returns true if the bushu has at least one non-giveaway compound kanji example
 * suitable for `kanji-ke-bushu` mode.
 */
export function hasNonGiveawayExample(item: BushuItem): boolean {
  return item.examples.some((ex) => !isGiveawayExample(ex, item));
}

/**
 * Masks any radical character variant appearing inside the Indonesian description
 * (e.g. `Setiap ada bushu "口" berarti...` -> `Setiap ada bushu "？" berarti...`)
 * so `arti-ke-bushu` prompts never leak the answer glyph.
 */
export function maskRadicalInDescription(description: string, radical: string): string {
  if (!description) return '';
  const variants = extractRadicalChars(radical);
  if (variants.size === 0) return description;

  let masked = description;
  for (const ch of variants) {
    masked = masked.replace(new RegExp(escapeRegExp(ch), 'gu'), '？');
  }
  return masked;
}

/**
 * Picks a deterministic non-giveaway example word for quiz mode, preferring examples
 * that contain at least one KanjiVG stroke segment (`t === 'k'`).
 * Returns `null` if the item has no non-giveaway examples (preventing "atarimae" questions).
 */
export function pickExampleForQuiz(item: BushuItem, seed: number): BushuExample | null {
  const nonGiveaway = item.examples.filter((ex) => !isGiveawayExample(ex, item));
  if (nonGiveaway.length === 0) return null;

  const withKanji = nonGiveaway.filter((ex) => ex.segments.some((seg) => seg.t === 'k'));
  const pool = withKanji.length > 0 ? withKanji : nonGiveaway;
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx] ?? pool[0] ?? null;
}

/**
 * Picks any example (even standalone) purely for post-answer reference in non-Kanji modes.
 */
function pickReferenceExample(item: BushuItem, seed: number): BushuExample | null {
  const nonGiveaway = pickExampleForQuiz(item, seed);
  if (nonGiveaway) return nonGiveaway;
  if (item.examples.length === 0) return null;
  const idx = Math.abs(Math.floor(seed)) % item.examples.length;
  return item.examples[idx] ?? item.examples[0] ?? null;
}

/**
 * Builds a deterministic list of 4-choice quiz questions.
 * - In `kanji-ke-bushu` mode, filters out items that only have self-identical ("atarimae")
 *   examples whenever at least one valid compound-kanji item exists in `sourceItems`.
 * - Draws distractors from `sourceItems` first and pads from `fallbackPool` when needed.
 * - Avoids duplicate IDs, duplicate radicals, duplicate descriptions (in `arti-ke-bushu` and
 *   `bushu-ke-arti`), duplicate readings (in `bushu-ke-arti`), and ambiguous distractors
 *   whose radical appears directly in the prompt word or shares the same example kanji.
 */
export function buildQuizQuestions(
  sourceItems: readonly BushuItem[],
  fallbackPool: readonly BushuItem[],
  params: {
    mode: QuizMode;
    count: QuizLengthOption;
    seed: number;
  },
): QuizQuestion[] {
  if (sourceItems.length === 0) return [];

  const baseSeed = Number.isFinite(params.seed) ? Math.floor(params.seed) : 1;

  // For Kanji -> Bushu, exclude items that only have self-identical giveaway examples
  // (e.g. `高い -> 高`, `五 -> 五`) unless the user's filter consists exclusively of those items.
  let eligibleTargets = sourceItems;
  if (params.mode === 'kanji-ke-bushu') {
    const validKanjiTargets = sourceItems.filter((item) => hasNonGiveawayExample(item));
    if (validKanjiTargets.length > 0) {
      eligibleTargets = validKanjiTargets;
    }
  }

  const shuffledTargets = seededShuffle(eligibleTargets, baseSeed);
  const targetCount =
    params.count === 'all'
      ? shuffledTargets.length
      : Math.min(Math.max(1, params.count), shuffledTargets.length);
  const selectedTargets = shuffledTargets.slice(0, targetCount);

  // Build deduplicated distractor pool (prefer active filtered deck, then full catalog)
  const seenPoolIds = new Set<string>();
  const combinedPool: BushuItem[] = [];
  for (const item of sourceItems) {
    if (!seenPoolIds.has(item.id)) {
      seenPoolIds.add(item.id);
      combinedPool.push(item);
    }
  }
  for (const item of fallbackPool) {
    if (!seenPoolIds.has(item.id)) {
      seenPoolIds.add(item.id);
      combinedPool.push(item);
    }
  }

  // Precompute kanji -> set of bushu IDs that use that kanji as an example, so we never
  // pick a distractor that is ALSO a valid bushu of the prompt kanji.
  const kanjiToBushuIds = new Map<string, Set<string>>();
  for (const item of combinedPool) {
    for (const ex of item.examples) {
      for (const seg of ex.segments) {
        if (seg.t === 'k') {
          let set = kanjiToBushuIds.get(seg.c);
          if (!set) {
            set = new Set<string>();
            kanjiToBushuIds.set(seg.c, set);
          }
          set.add(item.id);
        }
      }
    }
  }

  return selectedTargets.map((target, index) => {
    const qSeed = (baseSeed + (index + 1) * 7919) | 0;
    const shuffledCandidates = seededShuffle(combinedPool, qSeed);
    const promptExample =
      params.mode === 'kanji-ke-bushu'
        ? pickExampleForQuiz(target, qSeed)
        : pickReferenceExample(target, qSeed);

    const promptWordChars = new Set<string>(
      promptExample ? (promptExample.word.match(CJK_CHAR_RE) ?? []) : [],
    );
    const conflictingBushuIds = new Set<string>();
    if (params.mode === 'kanji-ke-bushu' && promptExample) {
      for (const seg of promptExample.segments) {
        if (seg.t === 'k') {
          const owners = kanjiToBushuIds.get(seg.c);
          if (owners) {
            for (const ownerId of owners) {
              conflictingBushuIds.add(ownerId);
            }
          }
        }
      }
    }

    const usedIds = new Set<string>([target.id]);
    const usedRadicals = new Set<string>([target.radical]);
    const usedDescriptions = new Set<string>([target.description.trim().toLowerCase()]);
    const usedReadings = new Set<string>([target.reading.trim().toLowerCase()]);

    const distractors: BushuItem[] = [];
    for (const candidate of shuffledCandidates) {
      if (distractors.length >= 3) break;
      if (usedIds.has(candidate.id) || usedRadicals.has(candidate.radical)) continue;

      const descKey = candidate.description.trim().toLowerCase();
      const readKey = candidate.reading.trim().toLowerCase();

      if (
        params.mode === 'bushu-ke-arti' &&
        (usedDescriptions.has(descKey) || usedReadings.has(readKey))
      ) {
        continue;
      }

      if (params.mode === 'arti-ke-bushu' && usedDescriptions.has(descKey)) {
        continue;
      }

      if (params.mode === 'kanji-ke-bushu' && promptExample) {
        // Avoid distractors that also own the same example kanji or appear verbatim in the prompt word
        if (conflictingBushuIds.has(candidate.id)) continue;
        const candRadChars = extractRadicalChars(candidate.radical);
        let overlapsPromptWord = false;
        for (const ch of candRadChars) {
          if (promptWordChars.has(ch)) {
            overlapsPromptWord = true;
            break;
          }
        }
        if (overlapsPromptWord) continue;
      }

      usedIds.add(candidate.id);
      usedRadicals.add(candidate.radical);
      usedDescriptions.add(descKey);
      usedReadings.add(readKey);
      distractors.push(candidate);
    }

    // Relax secondary uniqueness only if pool is tiny and we still need 3 distractors
    if (distractors.length < 3) {
      for (const candidate of shuffledCandidates) {
        if (distractors.length >= 3) break;
        if (usedIds.has(candidate.id)) continue;
        usedIds.add(candidate.id);
        distractors.push(candidate);
      }
    }

    const rawOptions: QuizOption[] = [
      { id: target.id, item: target, isCorrect: true },
      ...distractors.map((item) => ({ id: item.id, item, isCorrect: false })),
    ];
    const options = seededShuffle(rawOptions, (qSeed ^ 0x5f3759df) | 0);

    return {
      id: `${target.id}-${index}`,
      mode: params.mode,
      target,
      promptExample,
      maskedDescription: maskRadicalInDescription(target.description, target.radical),
      options,
    };
  });
}

/**
 * Computes end-of-round quiz summary statistics including accuracy, best streak,
 * and unique missed BushuItems for targeted retry.
 */
export function computeQuizSummary(
  questions: readonly QuizQuestion[],
  answers: readonly QuizAnswerRecord[],
): QuizSummary {
  const total = questions.length;
  let correct = 0;
  let currentStreak = 0;
  let bestStreak = 0;

  const targetByQuestionId = new Map<string, BushuItem>();
  for (const q of questions) {
    targetByQuestionId.set(q.id, q.target);
  }

  const missedSeen = new Set<string>();
  const missedItems: BushuItem[] = [];

  for (const ans of answers) {
    if (ans.isCorrect) {
      correct += 1;
      currentStreak += 1;
      if (currentStreak > bestStreak) {
        bestStreak = currentStreak;
      }
    } else {
      currentStreak = 0;
      const target = targetByQuestionId.get(ans.questionId);
      if (target && !missedSeen.has(target.id)) {
        missedSeen.add(target.id);
        missedItems.push(target);
      }
    }
  }

  const wrong = Math.max(0, answers.length - correct);
  const accuracyPercent = total > 0 ? Math.round((correct / total) * 100) : 0;

  return {
    total,
    correct,
    wrong,
    accuracyPercent,
    bestStreak,
    missedItems,
  };
}
