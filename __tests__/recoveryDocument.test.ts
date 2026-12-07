import { recoveryDocument, recoveryFileName } from '@/utils/recoveryDocument'

const at = new Date('2026-12-07T18:55:12Z')
const phrase = 'illegal narrow tray develop unveil canvas window tool often puppy various question'

describe('recoveryDocument', () => {
  it('numbers the words in two columns and repeats them on one pasteable line', () => {
    const doc = recoveryDocument({ value: phrase, kind: 'phrase', savedAt: at })
    expect(doc.startsWith('BSV Browser · Recovery phrase\nSaved 2026-12-07')).toBe(true)
    expect(doc).toMatch(/^ {3} 1 {2}illegal +7 {2}window$/m)
    expect(doc).toMatch(/^ {4}6 {2}canvas +12 {2}question$/m)
    expect(doc.split('\n')).toContain(phrase)
    expect(doc).toContain('KEEP THIS FILE SECRET.')
  })

  it('writes a hex key on its own line, without a word grid', () => {
    const key = 'ab'.repeat(32)
    const doc = recoveryDocument({ value: key, kind: 'key', savedAt: at })
    expect(doc.split('\n')).toContain(key)
    expect(doc).toContain('Recovery key')
    expect(doc).not.toContain('words, in order')
  })

  it('names the file after the app, the kind and the time', () => {
    expect(recoveryFileName('phrase', at)).toBe('bsv-browser-recovery-phrase-2026-12-07-185512.txt')
  })
})
