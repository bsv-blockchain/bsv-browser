/**
 * The start page's app directory: reading the overlay's answer (utils/apps/appCatalog.ts), the
 * cards, categories, New shelf and sorting (utils/apps/appsModel.ts), and the session cache
 * that also feeds the Verified check (utils/apps/appDirectory.ts).
 */
import { LockingScript, OP, PrivateKey, Transaction, Utils } from '@bsv/sdk'
import { decodePushDropOutput, parseListingJson, parseLookupAnswer, type PublishedApp } from '@/utils/apps/appCatalog'
import {
  ALL_CATEGORIES,
  appCategories,
  cardForHost,
  catalogCards,
  categoryLabel,
  directoryView,
  effectiveCategory,
  isNew,
  launchableUrl,
  matchesSearch,
  newestApps,
  safeImage,
  sortDiscover,
  splitCategories,
  subtitleOf,
  type AppCard
} from '@/utils/apps/appsModel'
import { __setDirectoryLoaderForTests, catalogNetworkOf, getDirectory, listingsOf, loadDirectory } from '@/utils/apps/appDirectory'

jest.mock('@bsv/expo-wallet-toolbox/core/apps/verifiedApps', () => ({ setAppListingsSource: jest.fn() }))
jest.mock('@bsv/expo-wallet-toolbox/core/profiles/profileStore', () => ({ getActiveProfile: () => ({ index: 0, network: 'main' }) }))

const DAY = 86_400_000
const NOW = Date.parse('2026-12-08T12:00:00Z')

const listing = (over: Partial<PublishedApp['metadata']> = {}, txid = 'a'.repeat(64)): PublishedApp => ({
  metadata: { name: 'Peck Shop', description: 'Buy things. Pay in sats.', icon: 'https://peck.shop/icon.png', domain: 'peck.shop', ...over },
  token: { txid, outputIndex: 0 }
})

/** A PushDrop-shaped output (key, CHECKSIG, the JSON, DROP) in a BEEF, as the overlay returns it. */
function pushDropBeef(json: string): number[] {
  const key = PrivateKey.fromRandom().toPublicKey().encode(true) as number[]
  const field = Utils.toArray(json, 'utf8')
  const script = new LockingScript([
    { op: key.length, data: key },
    { op: OP.OP_CHECKSIG },
    { op: OP.OP_PUSHDATA1, data: field },
    { op: OP.OP_DROP }
  ])
  const tx = new Transaction(1, [], [{ lockingScript: script, satoshis: 1 }], 0)
  return tx.toBEEF()
}

describe('reading the overlay answer', () => {
  it('decodes a PushDrop listing out of a BEEF', () => {
    const json = JSON.stringify({ name: 'Peck', domain: 'peck.shop', description: '', icon: '' })
    const decoded = decodePushDropOutput(pushDropBeef(json), 0)
    expect(decoded?.json).toBe(json)
    expect(decoded?.txid).toMatch(/^[0-9a-f]{64}$/)
    expect(decodePushDropOutput(pushDropBeef(json), 3)).toBeNull()
    expect(decodePushDropOutput([1, 2, 3], 0)).toBeNull()
  })

  it('skips malformed records instead of failing the whole lookup', () => {
    const records: Record<string, { txid: string; json: string } | null> = {
      good: { txid: 't1', json: JSON.stringify({ name: 'One', domain: 'one.app', description: 'x', icon: '' }) },
      noDomain: { txid: 't2', json: JSON.stringify({ name: 'Two' }) },
      notJson: { txid: 't3', json: '{nope' },
      notListing: null
    }
    const outputs = Object.keys(records).map(key => ({ beef: [key.length], outputIndex: 0, key }))
    const apps = parseLookupAnswer({ type: 'output-list', outputs } as never, (_beef, _i) => {
      const next = outputs.shift()!
      return records[next.key]
    })
    expect(apps.map(app => app.metadata.domain)).toEqual(['one.app'])
    expect(parseLookupAnswer({ type: 'freeform', result: {} } as never)).toEqual([])
    expect(parseLookupAnswer(null)).toEqual([])
  })

  it('keeps one listing per outpoint', () => {
    const json = JSON.stringify({ name: 'One', domain: 'one.app', description: '', icon: '' })
    const apps = parseLookupAnswer({ type: 'output-list', outputs: [{ beef: [], outputIndex: 0 }, { beef: [], outputIndex: 0 }] } as never, () => ({ txid: 't', json }))
    expect(apps).toHaveLength(1)
  })

  it('reads only strings where strings belong', () => {
    expect(parseListingJson(JSON.stringify({ domain: ' x.app ', name: 7, tags: ['a', 3, 'b'], screenshot_urls: 'no' }))).toEqual({
      name: '',
      description: '',
      icon: '',
      domain: 'x.app',
      tags: ['a', 'b']
    })
    expect(parseListingJson('[]')).toBeNull()
    expect(parseListingJson('null')).toBeNull()
  })
})

describe('cards', () => {
  it('turns listings into cards: https pictures only, a date when it parses, one per site', () => {
    const cards = catalogCards([
      listing({
        release_date: '2026-12-01',
        banner_image_url: 'http://peck.shop/banner.png',
        screenshot_urls: ['https://peck.shop/1.png', 'javascript:alert(1)', 'file:///etc/passwd'],
        category: '  shopping ',
        httpURL: 'https://www.peck.shop/'
      }),
      listing({ name: 'Peck again' }, 'b'.repeat(64)),
      listing({ domain: 'evil.app', httpURL: 'javascript:alert(1)' }),
      listing({ domain: 'no-date.app', release_date: 'someday' })
    ])
    expect(cards.map(card => card.domain)).toEqual(['peck.shop', 'no-date.app'])
    expect(cards[0]).toMatchObject({ banner: undefined, screenshots: ['https://peck.shop/1.png'], category: 'shopping', releasedAt: Date.parse('2026-12-01') })
    expect(cards[1].releasedAt).toBeUndefined()
    expect(safeImage('ftp://x/y.png')).toBeUndefined()
  })

  it('opens http(s) only, at the listed address or the domain', () => {
    expect(launchableUrl({ domain: 'peck.shop' })).toBe('https://peck.shop/')
    expect(launchableUrl({ domain: 'peck.shop', url: 'https://app.peck.shop/start' })).toBe('https://app.peck.shop/start')
    expect(launchableUrl({ domain: 'x', url: 'data:text/html,hi' })).toBeNull()
  })

  it('finds a site’s listing by its host, www aside', () => {
    const cards = catalogCards([listing({ httpURL: 'https://app.peck.shop' }), listing({ domain: 'www.other.app' }, 'c'.repeat(64))])
    expect(cardForHost(cards, 'https://app.peck.shop/page')?.domain).toBe('peck.shop')
    expect(cardForHost(cards, 'other.app')?.domain).toBe('www.other.app')
    expect(cardForHost(cards, 'nope.app')).toBeUndefined()
  })

  it('subtitles with the first sentence, and searches every word', () => {
    const card = catalogCards([listing({ category: 'Shopping', tags: ['market'] })])[0]
    expect(subtitleOf(card)).toBe('Buy things.')
    expect(matchesSearch(card, 'peck market')).toBe(true)
    expect(matchesSearch(card, 'peck games')).toBe(false)
  })
})

describe('categories', () => {
  const cards = (categories: (string | undefined)[]): AppCard[] =>
    categories.map((category, i) => ({ name: `App ${i}`, description: '', domain: `app${i}.test`, category }))

  it('tidies labels: a lower-case word gets its capital, AI stays', () => {
    expect(categoryLabel('  news  ')).toBe('News')
    expect(categoryLabel('AI tools')).toBe('AI Tools')
    expect(categoryLabel('Books & Publishing')).toBe('Books & Publishing')
  })

  it('counts categories ignoring case and spacing, largest first then by name', () => {
    const found = appCategories(cards(['games', 'Games', ' games ', 'Finance', 'finance', 'Social', undefined, '  ']))
    expect(found).toEqual([
      { key: 'games', label: 'Games', count: 3 },
      { key: 'finance', label: 'Finance', count: 2 },
      { key: 'social', label: 'Social', count: 1 }
    ])
  })

  it('shows chips for categories with a few apps; the rest go under More', () => {
    const found = appCategories(cards(['a', 'a', 'a', 'b', 'b', 'b', 'c']))
    const { shown, more } = splitCategories(found)
    expect(shown.map(c => c.key)).toEqual(['a', 'b'])
    expect(more.map(c => c.key)).toEqual(['c'])
  })

  it('falls back to All when the chosen category is gone', () => {
    const found = appCategories(cards(['games']))
    expect(effectiveCategory('games', found)).toBe('games')
    expect(effectiveCategory('finance', found)).toBe(ALL_CATEGORIES)
  })

  it('filters by category', () => {
    const list = cards(['Games', 'finance', 'games'])
    expect(directoryView(list, { category: 'games', sort: 'featured' }).map(c => c.domain)).toEqual(['app0.test', 'app2.test'])
    expect(directoryView(list, { category: ALL_CATEGORIES, sort: 'featured' })).toHaveLength(3)
  })
})

describe('sorting and the New shelf', () => {
  const list: AppCard[] = [
    { name: 'beta', description: '', domain: 'b.test', releasedAt: NOW - 40 * DAY },
    { name: 'Alpha', description: '', domain: 'a.test', releasedAt: NOW - 2 * DAY },
    { name: 'app 10', description: '', domain: 'c.test' },
    { name: 'app 9', description: '', domain: 'd.test', releasedAt: NOW - 10 * DAY },
    { name: 'Future', description: '', domain: 'f.test', releasedAt: NOW + DAY }
  ]

  it('Featured keeps the directory order; Newest is newest first; A–Z ignores case and reads numbers', () => {
    expect(sortDiscover(list, 'featured')).toBe(list)
    expect(sortDiscover(list, 'newest').map(c => c.domain)).toEqual(['f.test', 'a.test', 'd.test', 'b.test', 'c.test'])
    expect(sortDiscover(list, 'name', 'en').map(c => c.name)).toEqual(['Alpha', 'app 9', 'app 10', 'beta', 'Future'])
  })

  it('New means published in the last 30 days (never in the future)', () => {
    expect(isNew(list[1], NOW)).toBe(true)
    expect(isNew(list[0], NOW)).toBe(false)
    expect(isNew(list[2], NOW)).toBe(false)
    expect(isNew(list[4], NOW)).toBe(false)
    expect(newestApps(list, 8, NOW).map(c => c.domain)).toEqual(['a.test', 'd.test'])
  })
})

describe('the session directory', () => {
  afterEach(() => __setDirectoryLoaderForTests(null))

  it('loads once per network, keeps the cards, and tries again after a failure', async () => {
    let calls = 0
    let fail = true
    __setDirectoryLoaderForTests(async () => {
      calls++
      if (fail) throw new Error('offline')
      return [listing()]
    })
    await expect(loadDirectory('mainnet')).rejects.toThrow('offline')
    expect(getDirectory('mainnet')).toMatchObject({ failed: true, settled: true, cards: [] })
    fail = false
    await loadDirectory('mainnet')
    await loadDirectory('mainnet')
    expect(calls).toBe(2)
    expect(getDirectory('mainnet').cards.map(c => c.domain)).toEqual(['peck.shop'])
    expect(getDirectory('testnet').settled).toBe(false)
  })

  it('maps listings for the Verified check and networks as the directory knows them', () => {
    expect(listingsOf([listing({ httpURL: 'https://peck.shop', publisher: '02ab' })])).toEqual([
      { domain: 'peck.shop', url: 'https://peck.shop', publisher: '02ab' }
    ])
    expect(catalogNetworkOf('main')).toBe('mainnet')
    expect(catalogNetworkOf('teratest')).toBe('testnet')
    expect(catalogNetworkOf(undefined)).toBe('mainnet')
  })
})
