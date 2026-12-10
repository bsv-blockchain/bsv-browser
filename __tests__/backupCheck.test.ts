import { Mnemonic } from '@bsv/sdk'
import { generateEntropyShares } from '@bsv/expo-wallet-toolbox/core/recovery/shares'
import {
  backupCheckDue,
  checkShares,
  makePhraseCheck,
  phraseCheckPassed,
  PHRASE_CHECK_CHOICES,
  PHRASE_CHECK_QUESTIONS
} from '@/utils/backupCheck'
import { seededRandom } from '@/utils/backupQuiz'

const PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const OTHER = 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above'

const sharesOf = (phrase: string) => generateEntropyShares(Mnemonic.fromString(phrase).toEntropy())

describe('the word check (desktop phraseCheckModel)', () => {
  it('asks three positions in order, each with four choices', () => {
    const questions = makePhraseCheck(PHRASE, seededRandom(7))
    expect(questions).toHaveLength(PHRASE_CHECK_QUESTIONS)
    const positions = questions.map(q => q.position)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    for (const q of questions) {
      expect(q.choices).toHaveLength(PHRASE_CHECK_CHOICES)
      expect(q.choices.filter(c => c === q.answer)).toHaveLength(1)
      expect(q.answer).toBe(PHRASE.split(' ')[q.position - 1])
    }
  })

  it('never shows another word of the phrase as a decoy', () => {
    const words = new Set(PHRASE.split(' '))
    for (let seed = 1; seed < 20; seed++) {
      for (const q of makePhraseCheck(PHRASE, seededRandom(seed))) {
        for (const choice of q.choices) if (choice !== q.answer) expect(words.has(choice)).toBe(false)
      }
    }
  })

  it('works for 24-word phrases too', () => {
    const long = Mnemonic.fromRandom(256).toString()
    expect(makePhraseCheck(long, seededRandom(3))).toHaveLength(3)
  })

  it('passes only when every pick is right', () => {
    const questions = makePhraseCheck(PHRASE, seededRandom(1))
    const right = Object.fromEntries(questions.map(q => [q.position, q.answer]))
    expect(phraseCheckPassed(questions, right)).toBe(true)
    const wrongPick = questions[0].choices.find(c => c !== questions[0].answer)!
    expect(phraseCheckPassed(questions, { ...right, [questions[0].position]: wrongPick })).toBe(false)
    expect(phraseCheckPassed([], {})).toBe(false)
  })
})

describe('the share check: two shares must restore the same phrase', () => {
  const [a, b, c] = sharesOf(PHRASE)

  it('waits for two shares', () => {
    expect(checkShares(['', ''], PHRASE)).toEqual({ tone: 'hint' })
    expect(checkShares([a, '  '], PHRASE)).toEqual({ tone: 'hint' })
  })

  it('accepts any two of this wallet’s shares, pasted with stray spaces', () => {
    expect(checkShares([a, b], PHRASE)).toEqual({ tone: 'ok' })
    expect(checkShares([` ${c}\n`, a], PHRASE)).toEqual({ tone: 'ok' })
    // the phrase as typed, in any case
    expect(checkShares([b, c], PHRASE.toUpperCase())).toEqual({ tone: 'ok' })
  })

  it('says when the shares belong to another backup', () => {
    const [x, y] = sharesOf(OTHER)
    expect(checkShares([x, y], PHRASE)).toEqual({ tone: 'other' })
  })

  it('says something is wrong with mixed or broken shares, without the secret', () => {
    const [x] = sharesOf(OTHER)
    expect(checkShares([a, x], PHRASE).tone).toBe('error')
    expect(checkShares(['not a share', 'nor this'], PHRASE).tone).toBe('error')
  })
})

describe('the yearly check', () => {
  const day = 86_400_000
  const made = Date.UTC(2025, 0, 15)
  it('is due only after twelve months', () => {
    expect(backupCheckDue(made, made + 300 * day)).toBe(false)
    expect(backupCheckDue(made, Date.UTC(2026, 0, 14))).toBe(false)
    expect(backupCheckDue(made, Date.UTC(2026, 0, 16))).toBe(true)
  })
  it('is never due without a backup', () => {
    expect(backupCheckDue(null)).toBe(false)
    expect(backupCheckDue(undefined)).toBe(false)
  })
})
