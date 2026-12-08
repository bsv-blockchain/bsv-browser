import { fetchSuggestions, parseSuggestions, suggestUrl, wantsSuggestions } from '@/utils/searchSuggest'
import { clearUpgrade, fallbackAfterError, httpsFor, noteUpgrade, resetHttpsUpgrade } from '@/utils/httpsUpgrade'
import { buildTable, isListed } from '@/utils/dangerousSites'

describe('search suggestions', () => {
  it('builds the engine URL, or none for an engine without one', () => {
    expect(suggestUrl('brave', 'bsv price')).toBe('https://search.brave.com/api/suggest?q=bsv%20price')
    expect(suggestUrl('bing', 'bsv')).toBeNull()
    expect(suggestUrl('google', '  ')).toBeNull()
  })

  it('parses OpenSearch answers: no query, no duplicates, at most 4', () => {
    expect(parseSuggestions(['bsv', ['bsv', 'BSV price', 'bsv price', 'bsv wallet', 'bsv news', 'bsv x', 'bsv y']], 'bsv')).toEqual([
      'BSV price',
      'bsv wallet',
      'bsv news',
      'bsv x'
    ])
    expect(parseSuggestions({ nope: 1 }, 'bsv')).toEqual([])
    expect(parseSuggestions(['q', [1, null, 'ok']], 'q')).toEqual(['ok'])
  })

  it('only asks for words, not addresses', () => {
    expect(wantsSuggestions('bsv price')).toBe(true)
    expect(wantsSuggestions('example.com')).toBe(false)
    expect(wantsSuggestions('https://x.org')).toBe(false)
    expect(wantsSuggestions('')).toBe(false)
  })

  it('resolves [] when the request fails', async () => {
    const realFetch = global.fetch
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as any
    await expect(fetchSuggestions('brave', 'zzz-offline')).resolves.toEqual([])
    global.fetch = realFetch
  })
})

describe('HTTPS by default', () => {
  beforeEach(() => resetHttpsUpgrade())

  it('upgrades public http:// addresses only', () => {
    expect(httpsFor('http://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(httpsFor('http://example.com:80/')).toBe('https://example.com/')
    expect(httpsFor('https://example.com/')).toBeNull()
    expect(httpsFor('http://localhost:3000/')).toBeNull()
    expect(httpsFor('http://192.168.1.10/')).toBeNull()
    expect(httpsFor('http://printer.local/')).toBeNull()
    expect(httpsFor('http://example.com:8080/')).toBeNull()
    expect(httpsFor('http://intranet/')).toBeNull()
  })

  it('falls back to http:// after a failed upgrade, and keeps that site on http://', () => {
    noteUpgrade(1, 'http://old.example/', 'https://old.example/')
    expect(fallbackAfterError(1, 'https://old.example/')).toBe('http://old.example/')
    expect(httpsFor('http://old.example/page')).toBeNull()
    expect(fallbackAfterError(1, 'https://old.example/')).toBeNull()
  })

  it("ignores failures that aren't the upgraded site, and finished loads clear it", () => {
    noteUpgrade(2, 'http://a.example/', 'https://a.example/')
    expect(fallbackAfterError(2, 'https://b.example/')).toBeNull()
    // another page finishing leaves it; the upgraded site finishing clears it
    clearUpgrade(2, 'https://b.example/', 0)
    clearUpgrade(2, 'https://a.example/', 0)
    expect(fallbackAfterError(2, 'https://a.example/')).toBeNull()
  })
})

describe('dangerous sites', () => {
  it('builds a table from a list and finds listed hosts only', async () => {
    const table = await buildTable(
      '# comment\nevil-login.example\r\nwww.fake-bank.example\n0.0.0.0 tracker.bad.example\n\ndocs.google.com\n'
    )
    expect(table.length).toBe(3)
    expect(isListed(table, 'evil-login.example')).toBe(true)
    expect(isListed(table, 'EVIL-LOGIN.example')).toBe(true)
    expect(isListed(table, 'www.evil-login.example')).toBe(true)
    expect(isListed(table, 'fake-bank.example')).toBe(true)
    expect(isListed(table, 'tracker.bad.example')).toBe(true)
    // parents and siblings aren't listed
    expect(isListed(table, 'bad.example')).toBe(false)
    expect(isListed(table, 'other.example')).toBe(false)
    // big platforms are never flagged
    expect(isListed(table, 'docs.google.com')).toBe(false)
    expect(isListed(null, 'evil-login.example')).toBe(false)
  })

  it('handles a large list', async () => {
    const hosts = Array.from({ length: 50000 }, (_, i) => `site-${i}.phish.example`)
    const table = await buildTable(hosts.join('\n'))
    expect(table.length).toBe(50000)
    expect(isListed(table, 'site-49999.phish.example')).toBe(true)
    expect(isListed(table, 'site-50000.phish.example')).toBe(false)
  })
})
