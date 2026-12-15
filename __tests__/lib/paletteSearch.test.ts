import {
  activityItems,
  activityPath,
  appItems,
  contactItems,
  contactPath,
  fieldScore,
  prefixScore,
  scoreCommand,
  scoreContent,
  searchCommands,
  searchContent
} from '@/utils/palette/paletteSearch'

describe('fieldScore (desktop word-start ranking)', () => {
  it('ranks prefix > word start > every word start > substring > fuzzy', () => {
    expect(fieldScore('Payments', 'pay')).toBe(5)
    expect(fieldScore('Switch network', 'net')).toBe(4)
    expect(fieldScore('Switch network', 'sw net')).toBe(3)
    expect(fieldScore('Switch network', 'work')).toBe(2)
    const fuzzy = fieldScore('Backup and recovery', 'bkup')
    expect(fuzzy).toBeGreaterThan(1)
    expect(fuzzy).toBeLessThan(2)
    expect(fieldScore('Payments', 'xyz')).toBe(0)
  })

  it('ignores case and accents', () => {
    expect(fieldScore('Réglages', 'regl')).toBe(5)
    expect(fieldScore('APP LOCK', 'lock')).toBe(4)
  })
})

describe('scoreCommand', () => {
  it('counts keywords and subtitles only at word starts', () => {
    expect(scoreCommand({ id: 'a', title: 'Appearance', keywords: ['dark theme'] }, 'theme')).toBe(41)
    expect(scoreCommand({ id: 'a', title: 'Appearance', keywords: ['dark theme'] }, 'hem')).toBe(0)
    expect(scoreCommand({ id: 'a', title: 'Lock', subtitle: 'Face ID or passcode' }, 'pass')).toBe(40)
  })

  it('holds search-only rows to word starts on the title', () => {
    expect(scoreCommand({ id: 'a', title: 'Network', searchOnly: true }, 'work')).toBe(0)
    expect(scoreCommand({ id: 'a', title: 'Network', searchOnly: true }, 'net')).toBe(52)
  })

  it('a title match beats a keyword match at the same tier', () => {
    const rows = [
      { id: 'kw', title: 'Something', keywords: ['backup'] },
      { id: 'title', title: 'Backup' }
    ]
    expect(searchCommands(rows, 'back').map(r => r.id)).toEqual(['title', 'kw'])
  })
})

describe('content matching', () => {
  const key = '02' + 'ab'.repeat(32)

  it('matches keys and txids from 4 characters, amounts from 2 digits', () => {
    expect(prefixScore([key], '02a')).toBe(0)
    expect(prefixScore([key], '02ab')).toBe(41)
    expect(prefixScore(['1500'], '1')).toBe(0)
    expect(prefixScore(['1500'], '15')).toBe(41)
    expect(prefixScore(['1500'], '1,5')).toBe(41)
  })

  it('a fuzzy match counts on the title only', () => {
    expect(scoreContent({ id: 'x', title: 'Alice Smith' }, 'alsm')).toBeGreaterThan(0)
    expect(scoreContent({ id: 'x', title: 'Bob', keywords: ['alice smith'] }, 'alsm')).toBe(0)
  })

  it('breaks ties by rank (favourites first)', () => {
    const found = searchContent(
      [
        { id: 'a', title: 'Sam', rank: 0 },
        { id: 'b', title: 'Sam', rank: 1 }
      ],
      'sam'
    )
    expect(found.map(i => i.id)).toEqual(['b', 'a'])
  })
})

describe('builders', () => {
  it('contacts open the Contact screen, by identity key or address', () => {
    const rows = contactItems(
      [
        { kind: 'identity', recipient: '02' + 'cd'.repeat(32), name: 'Alice', favourite: true, handle: '@alice' },
        { kind: 'address', recipient: '1BoatSLRHtKNngkdXEeobR76b53LETtpyT', name: 'Shop till' }
      ],
      { address: 'BSV address' }
    )
    expect(rows[0].title).toBe('Alice')
    expect(rows[0].target).toEqual({ type: 'route', path: contactPath({ kind: 'identity', recipient: '02' + 'cd'.repeat(32) }) })
    expect(rows[1].target).toEqual({ type: 'route', path: '/contact?address=1BoatSLRHtKNngkdXEeobR76b53LETtpyT' })
    expect(rows[1].subtitle).toBe('BSV address · 1BoatSLR…ETtpyT')
    expect(searchContent(rows, 'ali')[0].id).toBe(rows[0].id)
    expect(searchContent(rows, '1Bo').length).toBe(0)
    expect(searchContent(rows, '1Boat')[0].id).toBe(rows[1].id)
  })

  it('apps open their http(s) address and leave out anything else', () => {
    const rows = appItems([
      { name: 'Peck Shop', domain: 'peck.shop', category: 'shopping' },
      { name: 'Bad', domain: 'bad.app', url: 'javascript:alert(1)' }
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0].target).toEqual({ type: 'url', url: 'https://peck.shop/' })
    expect(searchContent(rows, 'shop').map(r => r.title)).toEqual(['Peck Shop'])
  })

  it('activity opens the payment on Activity, and amounts match only when shown', () => {
    const txid = 'f'.repeat(64)
    const rows = activityItems([{ txid, satoshis: -1500, title: 'Coffee', amount: '0.000015 BSV' }])
    expect(rows[0].target).toEqual({ type: 'route', path: activityPath(txid) })
    expect(searchContent(rows, '15').length).toBe(1)
    expect(searchContent(rows, 'ffff').length).toBe(1)
    const hidden = activityItems([{ txid, satoshis: -1500, title: 'Coffee', amount: '' }])
    expect(searchContent(hidden, '15').length).toBe(0)
  })
})
