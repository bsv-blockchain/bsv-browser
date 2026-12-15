import { relativeTime } from '@/utils/relativeTime'

describe('relativeTime', () => {
  const now = Date.UTC(2026, 11, 7, 12)
  const day = 24 * 3600 * 1000

  it('uses the largest unit that fits', () => {
    expect(relativeTime(now - 95 * day, 'en', now)).toBe('3 months ago')
    expect(relativeTime(now - day, 'en', now)).toBe('yesterday')
    expect(relativeTime(now - 400 * day, 'en', now)).toBe('last year')
    expect(relativeTime(now - 10 * day, 'en', now)).toBe('last week')
    expect(relativeTime(now - 5000, 'en', now)).toBe('this minute')
  })

  it('never says "in" for a time a little ahead of the clock', () => {
    expect(relativeTime(now + 60_000, 'en', now)).toBe('this minute')
  })
})
