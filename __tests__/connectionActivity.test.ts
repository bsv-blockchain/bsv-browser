import {
  formatTimeAgo,
  lastActivityAt,
  sortByRecentUse
} from '@bsv/expo-wallet-toolbox/core/services/connectionActivity'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)

describe('lastActivityAt', () => {
  it('is the last use, or the pairing time before any recorded use', () => {
    expect(lastActivityAt({ connectedAt: 100, lastUsedAt: 500 })).toBe(500)
    expect(lastActivityAt({ connectedAt: 100 })).toBe(100)
    // A use stamped before the pairing (clock change) never moves it back.
    expect(lastActivityAt({ connectedAt: 100, lastUsedAt: 50 })).toBe(100)
  })
})

describe('sortByRecentUse', () => {
  it('puts the most recently used first, without touching the input', () => {
    const a = { id: 'a', connectedAt: 1_000 }
    const b = { id: 'b', connectedAt: 500, lastUsedAt: 5_000 }
    const c = { id: 'c', connectedAt: 3_000 }
    const input = [a, b, c]
    expect(sortByRecentUse(input).map(x => x.id)).toEqual(['b', 'c', 'a'])
    expect(input.map(x => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('keeps the original order on a tie', () => {
    const list = [
      { id: 'x', connectedAt: 10 },
      { id: 'y', connectedAt: 10 }
    ]
    expect(sortByRecentUse(list).map(x => x.id)).toEqual(['x', 'y'])
  })
})

describe('formatTimeAgo', () => {
  it('is null under a minute, so the caller can say "just now"', () => {
    expect(formatTimeAgo(NOW - 30_000, NOW, 'en')).toBeNull()
    expect(formatTimeAgo(NOW + 5_000, NOW, 'en')).toBeNull()
  })

  it('reads in the largest whole unit, in the given language', () => {
    expect(formatTimeAgo(NOW - 5 * MINUTE, NOW, 'en')).toBe('5 minutes ago')
    expect(formatTimeAgo(NOW - 2 * HOUR, NOW, 'en')).toBe('2 hours ago')
    expect(formatTimeAgo(NOW - DAY, NOW, 'en')).toBe('yesterday')
    expect(formatTimeAgo(NOW - 3 * DAY, NOW, 'en')).toBe('3 days ago')
    expect(formatTimeAgo(NOW - 14 * DAY, NOW, 'en')).toBe('2 weeks ago')
    expect(formatTimeAgo(NOW - 400 * DAY, NOW, 'en')).toBe('last year')
    expect(formatTimeAgo(NOW - 3 * DAY, NOW, 'es')).toBe('hace 3 días')
  })

  it('falls back to the date without Intl.RelativeTimeFormat', () => {
    const original = Intl.RelativeTimeFormat
    try {
      ;(Intl as { RelativeTimeFormat?: unknown }).RelativeTimeFormat = undefined
      expect(formatTimeAgo(NOW - 3 * DAY, NOW, 'en')).toMatch(/Dec/)
    } finally {
      ;(Intl as { RelativeTimeFormat?: unknown }).RelativeTimeFormat = original
    }
  })
})

describe('connectionStore.markUsed', () => {
  it('records a use, at most once a minute', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const store = require('@bsv/expo-wallet-toolbox/core/stores/ConnectionStore').default
    store.add({
      sessionId: 'topic-1',
      origin: 'https://example.com',
      relay: 'wss://relay.example.com',
      backendIdentityKey: '02' + '1'.repeat(64),
      mobileIdentityKey: '03' + '2'.repeat(64),
      protocolID: '[2,"wallet pairing"]',
      connectedAt: NOW - DAY,
      status: 'active'
    })
    const conn = () => store.connections.find((c: { sessionId: string }) => c.sessionId === 'topic-1')
    store.markUsed('topic-1', NOW)
    expect(conn().lastUsedAt).toBe(NOW)
    store.markUsed('topic-1', NOW + 30_000)
    expect(conn().lastUsedAt).toBe(NOW)
    store.markUsed('topic-1', NOW + 2 * MINUTE)
    expect(conn().lastUsedAt).toBe(NOW + 2 * MINUTE)
    store.markUsed('unknown-topic', NOW)
    store.remove('topic-1')
  })
})
