import { matchesSearch, urlForMatch } from '@/utils/searchMatch'

describe('searchMatch', () => {
  const item = { title: 'BSV Blockchain News', url: 'https://www.Example.com/path?q=1' }

  it('strips scheme and www for matching', () => {
    expect(urlForMatch('https://www.Example.com/a')).toBe('example.com/a')
    expect(urlForMatch('http://example.com')).toBe('example.com')
  })

  it('matches title and URL case-insensitively', () => {
    expect(matchesSearch(item, 'blockchain')).toBe(true)
    expect(matchesSearch(item, 'EXAMPLE')).toBe(true)
    expect(matchesSearch(item, 'example.com/path')).toBe(true)
    expect(matchesSearch(item, 'nope')).toBe(false)
  })

  it('ignores a typed scheme or www in the query', () => {
    expect(matchesSearch(item, 'www.example')).toBe(true)
    expect(matchesSearch(item, 'https://example.com')).toBe(true)
  })

  it('does not match the scheme itself', () => {
    expect(matchesSearch({ title: '', url: 'https://a.org' }, 'https')).toBe(false)
  })

  it('needs every word to match somewhere', () => {
    expect(matchesSearch(item, 'bsv example')).toBe(true)
    expect(matchesSearch(item, 'bsv other')).toBe(false)
  })

  it('treats an empty or blank query as matching everything', () => {
    expect(matchesSearch(item, '')).toBe(true)
    expect(matchesSearch(item, '   ')).toBe(true)
  })

  it('copes with a missing title', () => {
    expect(matchesSearch({ url: 'https://foo.dev' }, 'foo')).toBe(true)
  })
})
