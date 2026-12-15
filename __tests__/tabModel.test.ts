import {
  INACTIVE_FOLD_MS,
  buildTabItems,
  cellAt,
  clusterByHost,
  filterTabs,
  migrateGroups,
  migrateTabGroup,
  moveIndex,
  nextGroupColor,
  reorderByItems,
  shiftedIndex,
  shouldOfferDisconnect,
  siteHost,
  splitInactive,
  walletStatusFor,
  type TabGroup,
  type TabLike
} from '@/utils/tabs/tabModel'
import { createSessionGrants, sessionKey } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'

const DAY = 24 * 60 * 60 * 1000
const tab = (id: number, url: string, extra: Partial<TabLike> = {}): TabLike => ({
  id,
  url,
  title: `Tab ${id}`,
  ...extra
})
const group = (id: string, extra: Partial<TabGroup> = {}): TabGroup => ({
  id,
  name: id,
  color: 'blue',
  createdAt: 0,
  ...extra
})

describe('siteHost', () => {
  it('folds www and ports, and ignores non-web pages', () => {
    expect(siteHost('https://www.Example.com:8080/a?b')).toBe('example.com')
    expect(siteHost('http://news.example.co.uk/')).toBe('news.example.co.uk')
    expect(siteHost('about:blank')).toBe('')
    expect(siteHost('')).toBe('')
  })
})

describe('filterTabs', () => {
  const tabs = [
    tab(1, 'https://a.com/x', { title: 'Alpha' }),
    tab(2, 'https://b.com/alpha'),
    tab(3, 'https://c.com', { groupId: 'g' })
  ]
  it('matches title or address, case-insensitively, inside groups too', () => {
    expect(filterTabs(tabs, 'ALPHA').map(t => t.id)).toEqual([1, 2])
    expect(filterTabs(tabs, 'c.com').map(t => t.id)).toEqual([3])
    expect(filterTabs(tabs, '  ').map(t => t.id)).toEqual([1, 2, 3])
  })
})

describe('splitInactive', () => {
  const now = 100 * DAY
  const tabs = [
    tab(1, 'https://a.com', { lastActiveAt: now - 10 * DAY }),
    tab(2, 'https://b.com', { lastActiveAt: now - 1 * DAY }),
    tab(3, 'https://c.com', { lastActiveAt: now - 30 * DAY, groupId: 'g' }),
    tab(4, 'https://d.com', { lastActiveAt: now - 30 * DAY, isPrivate: true }),
    tab(5, 'https://e.com', { lastActiveAt: now - 30 * DAY }),
    tab(6, 'https://f.com') // saved by an older version: no lastActiveAt
  ]
  it('folds tabs not opened for the period, except the active, grouped and private ones', () => {
    const { recent, inactive } = splitInactive(tabs, { now, afterMs: INACTIVE_FOLD_MS.days7, activeId: 5 })
    expect(inactive.map(t => t.id)).toEqual([1])
    expect(recent.map(t => t.id)).toEqual([2, 3, 4, 5, 6])
  })
  it('folds nothing when set to never', () => {
    expect(splitInactive(tabs, { now, afterMs: INACTIVE_FOLD_MS.never, activeId: 2 }).inactive).toEqual([])
  })
  it('follows the chosen period', () => {
    expect(splitInactive(tabs, { now, afterMs: INACTIVE_FOLD_MS.days14, activeId: 2 }).inactive.map(t => t.id)).toEqual(
      [5]
    )
  })
})

describe('buildTabItems', () => {
  it('draws a group as one cell where its first tab is, and ignores unknown groups', () => {
    const tabs = [
      tab(1, 'https://a.com'),
      tab(2, 'https://b.com', { groupId: 'g' }),
      tab(3, 'https://c.com'),
      tab(4, 'https://d.com', { groupId: 'g' }),
      tab(5, 'https://e.com', { groupId: 'gone' })
    ]
    const items = buildTabItems(tabs, [group('g')])
    expect(items.map(i => i.key)).toEqual(['t1', 'gg', 't3', 't5'])
    const g = items[1]
    expect(g.kind === 'group' && g.tabs.map(t => t.id)).toEqual([2, 4])
  })
})

describe('clusterByHost', () => {
  it('suggests sites with 3 or more ungrouped, non-private tabs, biggest first', () => {
    const tabs = [
      tab(1, 'https://www.a.com/1'),
      tab(2, 'https://a.com/2'),
      tab(3, 'https://a.com/3'),
      tab(4, 'https://b.com/1'),
      tab(5, 'https://b.com/2'),
      tab(6, 'https://b.com/3'),
      tab(7, 'https://b.com/4'),
      tab(8, 'https://c.com/1'),
      tab(9, 'https://c.com/2'),
      tab(10, 'https://c.com/3', { isPrivate: true }),
      tab(11, 'https://a.com/4', { groupId: 'g' }),
      tab(12, 'about:blank')
    ]
    expect(clusterByHost(tabs)).toEqual([
      { host: 'b.com', tabIds: [4, 5, 6, 7] },
      { host: 'a.com', tabIds: [1, 2, 3] }
    ])
  })
})

describe('ordering', () => {
  it('moveIndex moves one element', () => {
    expect(moveIndex([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4])
    expect(moveIndex([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3])
    expect(moveIndex([1, 2], 5, 0)).toEqual([1, 2])
  })

  it('reorderByItems moves a tab between cells', () => {
    const tabs = [tab(1, 'a'), tab(2, 'b'), tab(3, 'c'), tab(4, 'd')]
    const items = buildTabItems(tabs, [])
    expect(reorderByItems(tabs, items, 0, 2)).toEqual([2, 3, 1, 4])
    expect(reorderByItems(tabs, items, 3, 1)).toEqual([1, 4, 2, 3])
    expect(reorderByItems(tabs, items, 1, 1)).toEqual([1, 2, 3, 4])
  })

  it('reorderByItems moves a group as one block, and leaves tabs not on screen in place', () => {
    const tabs = [tab(1, 'a'), tab(2, 'b', { groupId: 'g' }), tab(3, 'c'), tab(4, 'd', { groupId: 'g' }), tab(5, 'e')]
    const items = buildTabItems(tabs, [group('g')]) // t1, g(2,4), t3, t5
    expect(reorderByItems(tabs, items, 1, 3)).toEqual([1, 3, 5, 2, 4])
    expect(reorderByItems(tabs, items, 3, 0)).toEqual([5, 1, 2, 3, 4])
    // a subset on screen (tab 3 folded away as inactive)
    const shown = items.filter(i => i.key !== 't3')
    expect(reorderByItems(tabs, shown, 2, 0)).toEqual([5, 1, 2, 3, 4])
  })

  it('shiftedIndex slides the cells between the lifted one and its target', () => {
    // lifted 1 → 3: cells 2 and 3 move up one
    expect([0, 1, 2, 3, 4].map(i => shiftedIndex(i, 1, 3))).toEqual([0, 1, 1, 2, 4])
    // lifted 3 → 0: cells 0..2 move down one
    expect([0, 1, 2, 3, 4].map(i => shiftedIndex(i, 3, 0))).toEqual([1, 2, 3, 3, 4])
    expect(shiftedIndex(2, -1, -1)).toBe(2)
  })

  it('cellAt finds the cell under a dragged card, and whether it is over its middle', () => {
    const grid = { cols: 2, pitchX: 100, pitchY: 200, count: 5 }
    expect(cellAt(0, 0, 0, grid)).toEqual({ index: 0, inner: true })
    expect(cellAt(0, 100, 0, grid)).toEqual({ index: 1, inner: true })
    expect(cellAt(0, 60, 210, grid).index).toBe(3)
    expect(cellAt(0, 60, 210, grid).inner).toBe(false)
    // clamped to the last cell, and to the grid
    expect(cellAt(0, 100, 800, grid).index).toBe(4)
    expect(cellAt(3, -500, -900, grid).index).toBe(0)
    // a list is one column
    expect(cellAt(2, 0, -68, { cols: 1, pitchX: 300, pitchY: 68, count: 4 }).index).toBe(1)
  })
})

describe('groups', () => {
  it('nextGroupColor picks an unused colour of a live group', () => {
    const tabs = [tab(1, 'a', { groupId: 'g1' }), tab(2, 'b', { groupId: 'g2' })]
    const groups = [group('g1', { color: 'blue' }), group('g2', { color: 'teal' }), group('g3', { color: 'green' })]
    // g3 has no tabs, so green is free again
    expect(nextGroupColor(groups, tabs)).toBe('green')
    expect(nextGroupColor([], [])).toBe('blue')
  })
})

describe('persistence migration', () => {
  it('reads saved groups, dropping bad, duplicate and unused ones', () => {
    const tabs = [{ groupId: 'a' }, { groupId: 'b' }, {}]
    const groups = migrateGroups(
      [
        { id: 'a', name: 'Work', color: 'red', createdAt: 5 },
        { id: 'a', name: 'dup', color: 'red' },
        { id: 'b', name: 7, color: 'neon' },
        { id: 'c', name: 'unused', color: 'blue' },
        null,
        'junk'
      ],
      tabs
    )
    expect(groups).toEqual([
      { id: 'a', name: 'Work', color: 'red', createdAt: 5 },
      { id: 'b', name: '', color: 'teal', createdAt: 0 }
    ])
    expect(migrateGroups(undefined, tabs)).toEqual([])
    expect(migrateGroups('{}', tabs)).toEqual([])
  })

  it('keeps a saved tab as it was, without a group, when saved before groups existed', () => {
    const old = { id: 1, url: 'https://a.com', title: 'A' }
    expect(migrateTabGroup(old, new Set())).toEqual(old)
  })

  it('drops a group the tab can not be in', () => {
    const ids = new Set(['a'])
    expect(migrateTabGroup({ id: 1, groupId: 'a' }, ids)).toEqual({ id: 1, groupId: 'a' })
    expect(migrateTabGroup({ id: 1, groupId: 'gone' }, ids)).toEqual({ id: 1 })
    expect(migrateTabGroup({ id: 1, groupId: 'a', isPrivate: true }, ids)).toEqual({ id: 1, isPrivate: true })
    expect(migrateTabGroup({ id: 1, groupId: 42 }, ids)).toEqual({ id: 1 })
  })
})

describe('wallet', () => {
  const sets = {
    waiting: new Set(['w.com', 'both.com']),
    blocked: new Set(['b.com', 'both.com']),
    connected: new Set(['c.com', 'b.com'])
  }
  it('walletStatusFor: waiting, then blocked, then connected', () => {
    expect(walletStatusFor('both.com', sets)).toBe('waiting')
    expect(walletStatusFor('b.com', sets)).toBe('blocked')
    expect(walletStatusFor('c.com', sets)).toBe('connected')
    expect(walletStatusFor('x.com', sets)).toBe('none')
    expect(walletStatusFor('', sets)).toBe('none')
  })

  it('shouldOfferDisconnect only for the last open tab of a site with a session approval', () => {
    const a = tab(1, 'https://www.app.com/x')
    const b = tab(2, 'https://app.com/y')
    const c = tab(3, 'https://other.com')
    const hosts = new Set(['app.com'])
    expect(shouldOfferDisconnect(a, [a, c], hosts)).toBe(true)
    expect(shouldOfferDisconnect(a, [a, b, c], hosts)).toBe(false)
    expect(shouldOfferDisconnect(c, [a, c], hosts)).toBe(false)
    expect(shouldOfferDisconnect({ ...a, isPrivate: true }, [a], hosts)).toBe(false)
  })
})

describe('session grants by site', () => {
  it('lists and forgets "Until I lock" approvals by host, www folded', () => {
    const grants = createSessionGrants()
    const req = (originator: string, n: number) => ({ originator, protocolID: [2, `proto ${n}`], counterparty: 'self' })
    const k1 = sessionKey('protocol', req('www.app.com', 1), 'scope')
    const k2 = sessionKey('protocol', req('app.com', 2), 'scope')
    const k3 = sessionKey('basket', { originator: 'other.com', basket: 'b' }, 'scope')
    grants.note('r1', k1)
    grants.note('r2', k2)
    grants.note('r3', k3)
    grants.remember('r1')
    grants.remember('r2')
    grants.remember('r3')
    expect([...grants.hosts()].sort()).toEqual(['app.com', 'other.com'])
    expect(grants.forgetHost('https://app.com/path')).toBe(2)
    expect(grants.has(k1)).toBe(false)
    expect(grants.has(k3)).toBe(true)
    expect([...grants.hosts()]).toEqual(['other.com'])
    expect(grants.forgetHost('')).toBe(0)
  })
})
