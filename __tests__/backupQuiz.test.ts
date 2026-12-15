import {
  buildBackupQuiz,
  buildQuizChoices,
  isQuizAnswer,
  pickQuizPositions,
  seededRandom,
  shuffle
} from '../utils/backupQuiz'

const PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow'.split(' ')
const DISTINCT = 'abandon ability able about above absent absorb abstract absurd abuse access accident'.split(' ')

describe('seededRandom', () => {
  it('is deterministic and stays in [0, 1)', () => {
    const a = seededRandom(42)
    const b = seededRandom(42)
    for (let i = 0; i < 1000; i++) {
      const x = a()
      expect(x).toBe(b())
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
})

describe('shuffle', () => {
  it('returns a permutation without touching the input', () => {
    const input = [1, 2, 3, 4, 5]
    const out = shuffle(input, seededRandom(1))
    expect(input).toEqual([1, 2, 3, 4, 5])
    expect([...out].sort()).toEqual(input)
  })

  it('tolerates a source that returns values near 1', () => {
    expect([...shuffle([1, 2, 3], () => 0.9999999999)].sort()).toEqual([1, 2, 3])
  })
})

describe('pickQuizPositions', () => {
  it('picks distinct ascending positions in range', () => {
    for (let seed = 0; seed < 200; seed++) {
      const positions = pickQuizPositions(12, 3, seededRandom(seed))
      expect(positions).toHaveLength(3)
      expect(new Set(positions).size).toBe(3)
      expect([...positions].sort((a, b) => a - b)).toEqual(positions)
      positions.forEach(p => {
        expect(p).toBeGreaterThanOrEqual(0)
        expect(p).toBeLessThan(12)
      })
    }
  })

  it('covers every position over many draws', () => {
    const seen = new Set<number>()
    for (let seed = 0; seed < 200; seed++) pickQuizPositions(24, 3, seededRandom(seed)).forEach(p => seen.add(p))
    expect(seen.size).toBe(24)
  })

  it('never asks for more positions than there are words', () => {
    expect(pickQuizPositions(2, 3, seededRandom(1))).toEqual([0, 1])
    expect(pickQuizPositions(0, 3, seededRandom(1))).toEqual([])
  })
})

describe('buildQuizChoices', () => {
  it('includes the answer exactly once with distinct decoys from the phrase', () => {
    for (let seed = 0; seed < 100; seed++) {
      const choices = buildQuizChoices(DISTINCT, 3, 5, seededRandom(seed))
      expect(choices).toHaveLength(5)
      expect(choices.filter(c => c === 'about')).toHaveLength(1)
      expect(new Set(choices).size).toBe(5)
      choices.forEach(c => expect(DISTINCT).toContain(c))
    }
  })

  it('never offers a repeated copy of the answer as a decoy', () => {
    // "legal" is at positions 0 and 8
    for (let seed = 0; seed < 100; seed++) {
      const choices = buildQuizChoices(PHRASE, 0, 6, seededRandom(seed))
      expect(choices.filter(c => c === 'legal')).toHaveLength(1)
      expect(new Set(choices).size).toBe(choices.length)
    }
  })

  it('shrinks when the phrase has too few distinct words', () => {
    const words = 'abandon abandon abandon about'.split(' ')
    expect([...buildQuizChoices(words, 3, 6, seededRandom(3))].sort()).toEqual(['abandon', 'about'])
  })

  it('places the answer in varying slots', () => {
    const slots = new Set<number>()
    for (let seed = 0; seed < 100; seed++) slots.add(buildQuizChoices(DISTINCT, 0, 6, seededRandom(seed)).indexOf('abandon'))
    expect(slots.size).toBe(6)
  })

  it('returns nothing for an out-of-range position', () => {
    expect(buildQuizChoices(DISTINCT, 12)).toEqual([])
  })
})

describe('buildBackupQuiz', () => {
  it('builds three questions whose answers match the phrase', () => {
    const quiz = buildBackupQuiz(PHRASE, { random: seededRandom(7) })
    expect(quiz).toHaveLength(3)
    quiz.forEach(q => {
      expect(q.answer).toBe(PHRASE[q.position])
      expect(q.choices).toContain(q.answer)
      expect(q.choices.length).toBeGreaterThanOrEqual(4)
      expect(q.choices.length).toBeLessThanOrEqual(6)
      expect(isQuizAnswer(q, q.answer)).toBe(true)
      q.choices.filter(c => c !== q.answer).forEach(c => expect(isQuizAnswer(q, c)).toBe(false))
    })
  })

  it('is reproducible for the same seed', () => {
    expect(buildBackupQuiz(DISTINCT, { random: seededRandom(9) })).toEqual(buildBackupQuiz(DISTINCT, { random: seededRandom(9) }))
  })

  it('respects question and choice counts', () => {
    const quiz = buildBackupQuiz(DISTINCT, { questions: 2, choices: 4, random: seededRandom(5) })
    expect(quiz).toHaveLength(2)
    quiz.forEach(q => expect(q.choices).toHaveLength(4))
  })

  it('has nothing to ask when there are no decoys', () => {
    expect(buildBackupQuiz([])).toEqual([])
    expect(buildBackupQuiz(['abandon'])).toEqual([])
    expect(buildBackupQuiz(['abandon', 'abandon', 'abandon'])).toEqual([])
  })
})
