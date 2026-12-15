/**
 * Names for people in Messages: the generated name made from an identifier (the same seed as the
 * sigil), the order names are picked in and their kinds, and the identifier excerpt that stops a
 * name passing for another person's, including a generated one.
 */
import { generatedName, looksGenerated, nameKindOf, personName } from '@/components/wallet/messages/nameModel'
import { nameCollisions } from '@/components/wallet/messages/commandModel'
import { isPatpPair, PATP_PREFIXES, PATP_SUFFIXES } from '@/components/wallet/messages/patpSyllables'

const A = '02854dc3740d8d8d330498f81de838c11d5a6153ac52655b694ec43b6a1d04598b'
const B = '038ed62c17b13e3d38d77a18170f13bbc2e70c249c1c5195ed3df97706a6fe196f'
const C = '03c2ab36a581374029eea6da70a16bdce09f5968e0a550dcd8ec2bb7a00a84cf5f'

describe('generatedName', () => {
  it('matches the shared vectors (desktop makes the same names)', () => {
    expect(generatedName(A)).toBe('Haczod Sitlet')
    expect(generatedName(B)).toBe('Fotduc Hacrec')
    expect(generatedName(C)).toBe('Bitden Hocdex')
  })

  it('is the same every time and has the shape of a generated name', () => {
    expect(generatedName(A)).toBe(generatedName(A))
    for (const key of [A, B, C]) expect(looksGenerated(generatedName(key))).toBe(true)
  })
})

describe('the @p syllables', () => {
  it('has 256 prefixes and 256 suffixes', () => {
    expect(PATP_PREFIXES.size).toBe(256)
    expect(PATP_SUFFIXES.size).toBe(256)
  })

  it('knows two @p words, written any way', () => {
    expect(isPatpPair('haczodsitlet')).toBe(true)
    expect(looksGenerated('Haczod Sitlet')).toBe(true)
    expect(looksGenerated('haczod-sitlet')).toBe(true)
    expect(looksGenerated('~haczod-sitlet')).toBe(true)
    expect(looksGenerated('HACZOD SITLET')).toBe(true)
    expect(looksGenerated('Hаczоd Sitlet')).toBe(true) // Cyrillic а and о
    expect(looksGenerated('Marzod Binnec')).toBe(true)
  })

  it('leaves other names alone', () => {
    expect(looksGenerated('Haczod')).toBe(false)
    expect(looksGenerated('Zodhac Letsit')).toBe(false) // suffix then prefix
    expect(looksGenerated('Haczod Sitlet Bitden')).toBe(false)
    expect(looksGenerated('Alice Smith')).toBe(false)
    expect(looksGenerated('')).toBe(false)
  })
})

describe('name order and kinds', () => {
  it('picks a contact, then a certified name, then a chosen one, then the generated one', () => {
    expect(personName(A, { contact: 'Ann', overlay: 'Anna', chosen: 'Annie' })).toEqual({ name: 'Ann', kind: 'contact' })
    expect(personName(A, { overlay: 'Anna', chosen: 'Annie' })).toEqual({ name: 'Anna', kind: 'certified' })
    expect(personName(A, { chosen: 'Annie' })).toEqual({ name: 'Annie', kind: 'chosen' })
    expect(personName(A, {})).toEqual({ name: 'Haczod Sitlet', kind: 'generated' })
  })

  it('treats blank names as missing', () => {
    expect(nameKindOf({ contact: ' ', overlay: '', chosen: '  ' })).toBe('generated')
    expect(personName(B, { contact: '  ', chosen: ' Bo ' })).toEqual({ name: 'Bo', kind: 'chosen' })
  })
})

describe('nameCollisions', () => {
  const generatedOf = (...keys: string[]) => keys.map(person => ({ person, name: generatedName(person) }))

  it('marks a chosen name that copies someone’s generated name', () => {
    const entries = [{ person: B, name: 'haczod-sitlet', chosen: true }]
    expect([...nameCollisions(entries, generatedOf(A, B))]).toEqual([B])
  })

  it('marks a certified name that copies a generated one, ignoring a leading ~, case and look-alike letters', () => {
    const entries = [{ person: C, name: '~HACZ0D SITLET', chosen: false, certified: true }]
    expect([...nameCollisions(entries, generatedOf(A))]).toEqual([C])
  })

  it('marks a chosen or certified name with the shape of a generated one, even when nobody known has it', () => {
    expect([...nameCollisions([{ person: B, name: 'Marzod Binnec', chosen: true }])]).toEqual([B])
    expect([...nameCollisions([{ person: C, name: 'Marzod Binnec', chosen: false, certified: true }])]).toEqual([C])
  })

  it('never marks your own contact names', () => {
    const entries = [
      { person: B, name: 'Haczod Sitlet', chosen: false },
      { person: C, name: 'Marzod Binnec', chosen: false }
    ]
    expect(nameCollisions(entries, generatedOf(A, B, C)).size).toBe(0)
  })

  it('leaves ordinary names alone', () => {
    const entries = [
      { person: B, name: 'Bob', chosen: true },
      { person: C, name: 'Carol', chosen: false, certified: true }
    ]
    expect(nameCollisions(entries, generatedOf(A, B, C)).size).toBe(0)
  })

  it('marks both people when two in view share a generated name', () => {
    const entries = [
      { person: A, name: 'Haczod Sitlet', chosen: false, generated: true },
      { person: B, name: 'Haczod Sitlet', chosen: false, generated: true },
      { person: C, name: generatedName(C), chosen: false, generated: true }
    ]
    expect([...nameCollisions(entries)].sort()).toEqual([A, B].sort())
  })

  it('still marks a chosen name that looks like another shown name', () => {
    const entries = [
      { person: A, name: 'Alice', chosen: false },
      { person: B, name: '~alice', chosen: true }
    ]
    expect([...nameCollisions(entries)]).toEqual([B])
  })
})
