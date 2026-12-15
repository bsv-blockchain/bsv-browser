jest.mock('@/utils/thumbnailService', () => ({ deleteThumbnail: jest.fn(), captureThumbnail: jest.fn() }))
import tabStore from '@/stores/TabStore'
import type { Tab } from '@/shared/types/browser'
import { arrangeTabs, pinnedFirst, splitInactive } from '@/utils/tabs/tabModel'

const tab = (id: number, over: Partial<Tab> = {}): Tab =>
  ({
    id,
    url: `https://site${id}.com/`,
    sourceUrl: `https://site${id}.com/`,
    title: `Tab ${id}`,
    webviewRef: { current: null },
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    isDesktopMode: false,
    ...over
  }) as Tab

const store = tabStore as any // the history maps are private
const ids = () => tabStore.tabs.map(t => t.id)

describe('pinned tabs', () => {
  // let the store's own start-up load (empty storage) finish before the tests set its state
  beforeAll(() => new Promise(resolve => setTimeout(resolve, 50)))
  beforeEach(() => {
    tabStore.groups = [{ id: 'g1', name: 'G', color: 'blue' as any, createdAt: 0 }]
    tabStore.tabs = [tab(1), tab(2, { groupId: 'g1' }), tab(3), tab(4)]
    tabStore.activeTabId = 1
  })

  it('pinning moves a tab to the end of the pinned ones and out of its group', () => {
    expect(tabStore.togglePinTab(3)).toBe(true)
    expect(ids()).toEqual([3, 1, 2, 4])
    expect(tabStore.togglePinTab(2)).toBe(true)
    expect(ids()).toEqual([3, 2, 1, 4])
    expect(tabStore.tabs.find(t => t.id === 2)?.groupId).toBeUndefined()
  })

  it('unpinning makes it the first of the others', () => {
    tabStore.togglePinTab(3)
    tabStore.togglePinTab(4)
    expect(tabStore.togglePinTab(3)).toBe(false)
    expect(ids()).toEqual([4, 3, 1, 2])
  })

  it('a private tab cannot be pinned', () => {
    tabStore.tabs = [tab(1), tab(5, { isPrivate: true })]
    expect(tabStore.togglePinTab(5)).toBe(false)
    expect(tabStore.tabs[1].pinned).toBeFalsy()
  })

  it('reordering keeps pinned tabs at the front', () => {
    tabStore.togglePinTab(4)
    tabStore.setTabOrder([1, 2, 4, 3])
    expect(ids()).toEqual([4, 1, 2, 3])
  })

  it('joining a group unpins', () => {
    tabStore.togglePinTab(4)
    tabStore.addToGroup([4], 'g1')
    const t4 = tabStore.tabs.find(t => t.id === 4)
    expect(t4?.pinned).toBeFalsy()
    expect(t4?.groupId).toBe('g1')
  })

  it('Close inactive tabs and the inactive fold skip pinned tabs', () => {
    tabStore.tabs = [tab(1), tab(2, { pinned: true, lastActiveAt: 0 }), tab(3, { lastActiveAt: 0 })]
    tabStore.activeTabId = 1
    expect(tabStore.closeInactiveTabs(1000)).toBe(1)
    expect(ids()).toEqual([1, 2])
    const split = splitInactive([tab(2, { pinned: true, lastActiveAt: 0 })], { now: 1e12, afterMs: 1, activeId: 1 })
    expect(split.inactive).toHaveLength(0)
  })

  it('duplicates a tab beside it, in its group, with its history', () => {
    store.tabNavigationHistories[2] = [
      { url: 'about:blank', title: 'New Tab' },
      { url: 'https://site2.com/', title: 'Tab 2' }
    ]
    store.tabHistoryIndexes[2] = 1
    ;(tabStore as any).nextId = 100 // above the made-up ids here
    const id = tabStore.duplicateTab(2)!
    expect(ids()).toEqual([1, 2, id, 3, 4])
    const copy = tabStore.tabs.find(t => t.id === id)!
    expect(copy.groupId).toBe('g1')
    expect(copy.url).toBe('https://site2.com/')
    expect(store.tabHistoryIndexes[id]).toBe(1)
    expect(tabStore.activeTabId).toBe(1)
  })
})

describe('arrangeTabs', () => {
  it('sorts by site or title, pinned first, groups kept together', () => {
    const tabs = [
      tab(1, { url: 'https://b.com/', title: 'Zed' }),
      tab(2, { url: 'https://a.com/', title: 'Yak', pinned: true }),
      tab(3, { url: 'https://c.com/', title: 'Alpha', groupId: 'g' }),
      tab(4, { url: 'https://a.com/', title: 'Beta' }),
      tab(5, { url: 'https://z.com/', title: 'Omega', groupId: 'g' })
    ]
    expect(arrangeTabs(tabs, 'site')).toEqual([2, 4, 1, 3, 5])
    expect(arrangeTabs(tabs, 'title')).toEqual([2, 3, 5, 4, 1])
  })

  it('pinnedFirst keeps each part in order', () => {
    expect(pinnedFirst([tab(1), tab(2, { pinned: true }), tab(3), tab(4, { pinned: true })]).map(t => t.id)).toEqual([
      2, 4, 1, 3
    ])
  })
})
