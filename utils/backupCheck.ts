/**
 * Checking a backup without showing it (desktop's pages/Greeter/phraseCheckModel.ts and
 * pages/Dashboard/Security/backupCheckModel.ts, and the yearly reminder from settingsHub.ts):
 *
 *   - the word check: three positions, each with four choices, the right word and three other
 *     BIP39 words that are NOT in the phrase (so the choices never give other words away; the
 *     handwritten-backup quiz in backupQuiz.ts runs while the phrase is on screen anyway);
 *   - the share check: two backup shares, which must rebuild this wallet's own phrase;
 *   - when a backup is due its yearly check.
 *
 * Pure, so it is tested directly (__tests__/backupCheck.test.ts). Nothing here keeps, logs or
 * returns the secret.
 */
import { Mnemonic } from '@bsv/sdk'
import { recoverSecretFromShares } from '@bsv/expo-wallet-toolbox/core/recovery/shares'

export interface PhraseQuestion {
  /** 1-based, as it's shown ("Word #7") */
  position: number
  answer: string
  choices: string[]
}

export const PHRASE_CHECK_QUESTIONS = 3
export const PHRASE_CHECK_CHOICES = 4

let bip39: string[] | null = null
function wordlist(): string[] {
  if (!bip39) bip39 = ((new Mnemonic() as unknown as { Wordlist?: { value?: string[] } }).Wordlist?.value ?? []).slice()
  return bip39
}

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** The phrase as lower-case words. */
export function phraseWords(phrase: string): string[] {
  return phrase.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

/** Positions are 1-based and in order; a phrase too short to ask about gives no questions. */
export function makePhraseCheck(
  phrase: string,
  random: () => number = Math.random,
  words: readonly string[] = wordlist()
): PhraseQuestion[] {
  const phraseList = phraseWords(phrase)
  if (phraseList.length < PHRASE_CHECK_QUESTIONS) return []
  const inPhrase = new Set(phraseList)
  const pool = words.filter(word => !inPhrase.has(word))
  const positions = shuffle(
    phraseList.map((_, index) => index),
    random
  )
    .slice(0, PHRASE_CHECK_QUESTIONS)
    .sort((a, b) => a - b)
  return positions.map(index => {
    const decoys = shuffle(pool, random).slice(0, PHRASE_CHECK_CHOICES - 1)
    return { position: index + 1, answer: phraseList[index], choices: shuffle([phraseList[index], ...decoys], random) }
  })
}

export function phraseCheckPassed(questions: readonly PhraseQuestion[], picks: Record<number, string>): boolean {
  return questions.length > 0 && questions.every(question => picks[question.position] === question.answer)
}

/**
 * What the typed shares say: too few yet ("hint"), they rebuild this wallet's phrase ("ok"),
 * they are a valid set for another backup ("other"), or something is wrong with them ("error").
 * Never returns the recovered secret.
 */
export type ShareCheckResult = { tone: 'hint' } | { tone: 'ok' } | { tone: 'other' } | { tone: 'error'; message: string }

export function checkShares(typed: readonly string[], phrase: string): ShareCheckResult {
  const filled = typed.map(share => share.trim()).filter(Boolean)
  if (filled.length < 2) return { tone: 'hint' }
  try {
    const recovered = recoverSecretFromShares(filled)
    if (recovered.kind !== 'entropy' || !phrase.trim()) return { tone: 'other' }
    const mine = Mnemonic.fromString(phraseWords(phrase).join(' ')).toEntropy()
    const same = mine.length === recovered.entropy.length && mine.every((byte, i) => byte === recovered.entropy[i])
    return same ? { tone: 'ok' } : { tone: 'other' }
  } catch (problem) {
    return { tone: 'error', message: (problem as Error)?.message || '' }
  }
}

/** A backup older than this is worth checking: paper fades, drawers move, shares get lost. */
export const BACKUP_CHECK_MONTHS = 12

/** Whether a backup made at `backedUpAt` (ms) is due its yearly check: more than 12 months old. */
export function backupCheckDue(backedUpAt: number | null | undefined, now: number = Date.now()): boolean {
  if (backedUpAt == null || !Number.isFinite(backedUpAt)) return false
  const due = new Date(backedUpAt)
  due.setMonth(due.getMonth() + BACKUP_CHECK_MONTHS)
  return now > due.getTime()
}
