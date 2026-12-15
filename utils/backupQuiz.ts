/**
 * The "did you really write it down?" check shown when someone confirms a
 * handwritten recovery phrase: a few numbered positions, each answered by
 * tapping one of a handful of candidate words. Pure so the selection can be
 * tested with a seeded source; the screen passes Math.random.
 *
 * Decoys come from the phrase's own other words, so the choices never hint at
 * which word is right and nothing outside the phrase is shown.
 */

/** Returns a float in [0, 1), like Math.random. */
export type QuizRandom = () => number

export interface QuizQuestion {
  /** Zero-based index into the phrase. Show it as `position + 1`. */
  position: number
  answer: string
  /** The answer plus decoys, shuffled. Always contains `answer` once. */
  choices: string[]
}

export interface BackupQuizOptions {
  questions?: number
  choices?: number
  random?: QuizRandom
}

export const DEFAULT_QUIZ_QUESTIONS = 3
export const DEFAULT_QUIZ_CHOICES = 6

const randomIndex = (length: number, random: QuizRandom) =>
  Math.min(length - 1, Math.floor(random() * length))

/** Fisher-Yates over a copy. */
export function shuffle<T>(items: readonly T[], random: QuizRandom = Math.random): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** `count` distinct positions in [0, wordCount), in ascending order. */
export function pickQuizPositions(
  wordCount: number,
  count: number = DEFAULT_QUIZ_QUESTIONS,
  random: QuizRandom = Math.random
): number[] {
  const all = Array.from({ length: Math.max(0, wordCount) }, (_, i) => i)
  return shuffle(all, random)
    .slice(0, Math.max(0, Math.min(count, all.length)))
    .sort((a, b) => a - b)
}

/**
 * The word at `position` plus up to `choiceCount - 1` decoys: distinct words
 * from elsewhere in the phrase that differ from the answer (a phrase can repeat
 * a word, and a duplicate chip would make the right answer ambiguous).
 */
export function buildQuizChoices(
  words: readonly string[],
  position: number,
  choiceCount: number = DEFAULT_QUIZ_CHOICES,
  random: QuizRandom = Math.random
): string[] {
  const answer = words[position]
  if (answer === undefined) return []
  const pool = Array.from(new Set(words.filter(word => word !== answer)))
  const decoys = shuffle(pool, random).slice(0, Math.max(0, choiceCount - 1))
  return shuffle([answer, ...decoys], random)
}

/**
 * Questions for a phrase. Empty when there is nothing meaningful to ask —
 * a single distinct word leaves no decoys — so callers can skip the check.
 */
export function buildBackupQuiz(words: readonly string[], options: BackupQuizOptions = {}): QuizQuestion[] {
  const { questions = DEFAULT_QUIZ_QUESTIONS, choices = DEFAULT_QUIZ_CHOICES, random = Math.random } = options
  if (new Set(words).size < 2) return []
  return pickQuizPositions(words.length, questions, random).map(position => ({
    position,
    answer: words[position],
    choices: buildQuizChoices(words, position, choices, random)
  }))
}

export const isQuizAnswer = (question: QuizQuestion, choice: string): boolean => choice === question.answer

/** Deterministic QuizRandom (mulberry32) for tests and reproducible runs. */
export function seededRandom(seed: number): QuizRandom {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
