jest.mock('@/utils/thumbnailService', () => ({ deleteThumbnail: jest.fn(), captureThumbnail: jest.fn() }))
import tabStore from '@/stores/TabStore'
import type { Tab } from '@/shared/types/browser'

const tab = (over: Partial<Tab>): Tab =>
  ({
    id: 901,
    url: 'https://en.wikipedia.org/wiki/BSV',
    sourceUrl: 'https://en.wikipedia.org/wiki/BSV',
    title: 'New Tab',
    webviewRef: { current: null },
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    isDesktopMode: false,
    ...over
  }) as Tab

describe('tabStore.setLoadedTitle (a background tab finished loading)', () => {
  beforeEach(() => {
    tabStore.tabs = [tab({})]
  })

  it("takes the page's title", () => {
    tabStore.setLoadedTitle(901, '  BSV - Wikipedia ', 'https://en.m.wikipedia.org/wiki/BSV')
    expect(tabStore.tabs[0].title).toBe('BSV - Wikipedia')
  })

  it('ignores empty, placeholder and blank-page titles', () => {
    tabStore.setLoadedTitle(901, '', 'https://en.wikipedia.org/wiki/BSV')
    tabStore.setLoadedTitle(901, 'Loading…', 'https://en.wikipedia.org/wiki/BSV')
    tabStore.setLoadedTitle(901, 'Blank', 'about:blank')
    tabStore.setLoadedTitle(901, 'Something', undefined)
    expect(tabStore.tabs[0].title).toBe('New Tab')
  })

  it('leaves the url and other tabs alone', () => {
    tabStore.setLoadedTitle(902, 'Other', 'https://example.com')
    tabStore.setLoadedTitle(901, 'BSV - Wikipedia', 'https://en.m.wikipedia.org/wiki/BSV')
    expect(tabStore.tabs[0].url).toBe('https://en.wikipedia.org/wiki/BSV')
    expect(tabStore.tabs).toHaveLength(1)
  })
})
