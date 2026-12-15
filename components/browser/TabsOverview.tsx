/**
 * The tabs screen, after Chrome, Brave, Safari and Arc on a phone:
 *
 *   - Tabs | Private: private tabs live on their own page, each with its count.
 *   - Search at the top, always: title and address, across groups and inactive tabs.
 *   - Pinned sites as a row of icons; a gentle "Group tabs by site" chip when a site has 3+ tabs;
 *     Inactive tabs (not opened for 7 days, by default) folded into one section.
 *   - Tabs and groups as a grid of thumbnails or a compact list (remembered). Long press lifts a
 *     card to move it; let go without moving for its menu; hold it over another card to group.
 *   - Groups: one card with a 2×2 collage, name and count; tap to open it (rename, colour,
 *     ungroup, close, add a tab).
 *   - Select tabs: Close, Bookmark, Share or Group several at once.
 *   - The bottom bar keeps ⋯ (Select tabs, Group tabs by site, list or grid, Recently closed,
 *     Close all), New tab and Done.
 *   - A small wallet badge on tabs whose site can use the wallet, has a request waiting, or is
 *     blocked; closing the last tab of a site with an "Until I lock" approval offers Disconnect.
 *
 * The logic is in utils/tabs/tabModel (pure, tested) and stores/TabStore; the parts are in
 * components/browser/tabs/.
 */
import React from 'react'
import {
  BackHandler,
  useWindowDimensions,
  FlatList,
  InteractionManager,
  Keyboard,
  StyleSheet,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View
} from 'react-native'
import Reanimated, { FadeInDown, css, useReducedMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { BlurChrome } from '@bsv/expo-wallet-toolbox/ui/components/ui/BlurChrome'
import { IconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/IconButton'
import { SegmentedControl } from '@bsv/expo-wallet-toolbox/ui/components/ui/SegmentedControl'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { darkColors, radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { springs, durations } from '@bsv/expo-wallet-toolbox/core/theme/motion'
import tabStore from '@/stores/TabStore'
import browserPrefsStore from '@/stores/browserPrefsStore'
import { ActionMenuHost, linkActions, showActionMenu, type MenuAction } from '@/components/browser/ActionMenu'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { PrivateMark } from '@/components/art/StatusArt'
import type { Bookmark, Tab } from '@/shared/types/browser'
import {
  INACTIVE_FOLD_MS,
  buildTabItems,
  clusterByHost,
  filterTabs,
  itemTabs,
  reorderByItems,
  siteGroupName,
  siteHost,
  splitInactive,
  type TabItem
} from '@/utils/tabs/tabModel'
import { DraggableCell, useDragState, type GridMetrics } from '@/components/browser/tabs/DraggableCell'
import {
  GroupGridCard,
  GroupListRow,
  LIST_ROW_GAP,
  LIST_ROW_HEIGHT,
  TabGridCard,
  TabListRow,
  groupCountLabel,
  groupTitle,
  tabTitle,
  TabMenuPreview
} from '@/components/browser/tabs/TabCards'
import {
  GroupHeader,
  InactiveSection,
  PinnedRow,
  RecentlyClosedSheet,
  TidyChip
} from '@/components/browser/tabs/TabsSections'
import { useTabWalletStatus } from '@/components/browser/tabs/useTabWalletStatus'
import {
  arrangeTabsWithUndo,
  bookmarkTab,
  closeAllTabsWithUndo,
  bookmarkTabs,
  closeOtherTabs,
  closeTabWithUndo,
  duplicateTab,
  togglePinTabWithUndo,
  closeTabsWithUndo,
  groupBySite,
  groupTabsWithUndo,
  isHomeTab,
  shareTabs,
  ungroupWithUndo
} from '@/components/browser/tabs/tabActions'

export { closeTabWithUndo } from '@/components/browser/tabs/tabActions'

const gridIn = css.keyframes({
  from: { opacity: 0, transform: [{ scale: 1.06 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] }
})

const DAYS: Record<string, number> = { days7: 7, days14: 14, days21: 21 }

/** Which card is lifted, so its row is drawn above the others (FlatList rows are siblings). */
const LiftContext = React.createContext<string | null>(null)

/** A FlatList row (a pair of cells in the grid) raised above its neighbours while one of its cards is lifted. */
function LiftAwareCell({ cellKey, style, children, ...rest }: any) {
  const lifted = React.useContext(LiftContext)
  const raised =
    !!lifted &&
    String(cellKey ?? '')
      .split(':')
      .includes(lifted)
  return (
    <View {...rest} style={[style, raised && { zIndex: 10, elevation: 10 }]}>
      {children}
    </View>
  )
}

type Page = 'tabs' | 'private'

interface TabsOverviewProps {
  onDismiss: () => void
  setAddressFocused: (focused: boolean) => void
  onNewTab?: () => void
  onNewPrivateTab?: () => void
}

const TabsOverviewBase: React.FC<TabsOverviewProps> = ({ onDismiss, setAddressFocused, onNewTab, onNewPrivateTab }) => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const insets = useSafeAreaInsets()
  const prefs = browserPrefsStore.prefs
  const layout = prefs.tabsLayout === 'list' ? 'list' : 'grid'
  const wallet = useTabWalletStatus()
  const drag = useDragState()

  // ── Geometry ──
  // Deterministic pitches let getItemLayout report exact offsets without
  // measuring/rendering every row, and let a dragged card work out where it is.
  // Follows rotation and iPad window sizes: more columns on wider screens, cards kept in a
  // page-like shape (two columns on a phone held upright, as before).
  const screen = useWindowDimensions()
  const innerW = screen.width - spacing.md * 2
  const ROW_GUTTER = spacing.sm
  const gridCols = screen.width >= 1100 ? 5 : screen.width >= 820 ? 4 : screen.width >= 560 ? 3 : 2
  const cols = layout === 'grid' ? gridCols : 1
  const cellW = innerW / cols
  const ITEM_W = cellW * 0.9
  const ITEM_H = Math.min(ITEM_W * 1.42, screen.height * 0.6)
  const pitchY = layout === 'grid' ? ITEM_H + ROW_GUTTER * 2 : LIST_ROW_HEIGHT + LIST_ROW_GAP * 2
  const grid: GridMetrics = React.useMemo(() => ({ cols, pitchX: cellW, pitchY }), [cols, cellW, pitchY])

  // ── Screen state ──
  const [page, setPage] = React.useState<Page>(() => (tabStore.activeTab?.isPrivate ? 'private' : 'tabs'))
  const [query, setQuery] = React.useState('')
  const [selecting, setSelecting] = React.useState(false)
  const [selected, setSelected] = React.useState<Set<number>>(() => new Set())
  const [openGroupId, setOpenGroupId] = React.useState<string | null>(null)
  const [showRecent, setShowRecent] = React.useState(false)
  const [dismissedTidy, setDismissedTidy] = React.useState<Set<string>>(() => new Set())
  const [openingId, setOpeningId] = React.useState<number | null>(null)
  const [liftedKey, setLiftedKey] = React.useState<string | null>(null)
  const [topH, setTopH] = React.useState(insets.top + 120)
  const [headerH, setHeaderH] = React.useState(0)
  const [now] = React.useState(() => Date.now())

  // Tabs are stored oldest-first → newest fills the bottom of the grid.
  // Open anchored at the bottom (newest in view); scroll up reaches older tabs.
  // Stop auto-anchoring once the user drags, so closing/relayout never yanks
  // their scroll position. Remounts per open (showTabsView toggle) reset this.
  const listRef = React.useRef<FlatList<TabItem<Tab>>>(null)
  const userScrolled = React.useRef(false)
  const [listH, setListH] = React.useState(0)

  // ── What this page shows ──
  const allTabs = tabStore.tabs
  const regularTabs = allTabs.filter(tab => !tab.isPrivate)
  const privateTabs = allTabs.filter(tab => tab.isPrivate)
  const pageTabs = page === 'private' ? privateTabs : regularTabs
  const openGroup = openGroupId ? tabStore.groupById(openGroupId) : undefined
  const groupTabs = openGroup ? regularTabs.filter(tab => tab.groupId === openGroup.id) : []
  // a group emptied (closed, ungrouped) closes its page
  const group = openGroup && groupTabs.length > 0 ? openGroup : undefined

  const q = query.trim()
  const scopeTabs = group ? groupTabs : pageTabs
  const foldAfter = prefs.inactiveTabsAfter ?? 'days7'
  const foldMs = INACTIVE_FOLD_MS[foldAfter] ?? INACTIVE_FOLD_MS.days7
  const showSections = page === 'tabs' && !group && !q && !selecting

  let items: TabItem<Tab>[]
  let inactive: Tab[] = []
  if (q) {
    items = filterTabs(scopeTabs, q).map(tab => ({ kind: 'tab' as const, key: `t${tab.id}`, tab }))
  } else if (group || page === 'private') {
    items = scopeTabs.map(tab => ({ kind: 'tab' as const, key: `t${tab.id}`, tab }))
  } else {
    const split = splitInactive(pageTabs, { now, afterMs: foldMs, activeId: tabStore.activeTabId })
    // while selecting, inactive tabs are part of the page (Select all reaches them)
    inactive = selecting ? [] : split.inactive
    items = buildTabItems(selecting ? pageTabs : split.recent, tabStore.groups)
  }

  const clusters = showSections ? clusterByHost(pageTabs).filter(c => !dismissedTidy.has(c.host)) : []

  // ── Drag ──
  const pendingReset = React.useRef(false)
  const resetDrag = React.useCallback(() => {
    drag.from.set(-1)
    drag.to.set(-1)
    drag.merge.set(-1)
  }, [drag])
  // after a reorder renders, drop the slide-aside offsets in the same frame as the new order
  React.useLayoutEffect(() => {
    if (pendingReset.current) {
      pendingReset.current = false
      resetDrag()
    }
  })
  const hoverTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  React.useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
    },
    []
  )

  const onLift = (index: number) => {
    haptics.tap()
    Keyboard.dismiss()
    setLiftedKey(items[index]?.key ?? null)
  }
  const onHover = React.useCallback(
    (index: number) => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
      hoverTimer.current = null
      drag.merge.set(-1)
      if (index < 0) return
      // hold over a card a moment to group with it
      hoverTimer.current = setTimeout(() => {
        drag.merge.set(index)
        haptics.tap()
      }, 450)
    },
    [drag]
  )

  // ── Opening and closing ──
  const openTab = (tab: Tab, animate = layout === 'grid') => {
    haptics.tap()
    if (reducedMotion || !animate) {
      tabStore.setActiveTab(tab.id)
      onDismiss()
      return
    }
    // the tab grows towards the full page, then the grid closes onto it
    setOpeningId(tab.id)
    setTimeout(() => {
      tabStore.setActiveTab(tab.id)
      onDismiss()
    }, 180)
  }

  const closeOne = (tab: Tab) => {
    InteractionManager.runAfterInteractions(() => {
      setAddressFocused(false)
      Keyboard.dismiss()
      closeTabWithUndo(tab)
    })
  }

  const openPinned = (pin: Bookmark) => {
    const host = siteHost(pin.url)
    const open =
      regularTabs.find(tab => tab.url === pin.url) ??
      (host ? regularTabs.find(tab => siteHost(tab.url) === host) : undefined)
    if (open) return openTab(open, false)
    haptics.tap()
    tabStore.newTab(pin.url)
    onDismiss()
  }

  const toggleSelected = (ids: number[]) => {
    setSelected(prev => {
      const next = new Set(prev)
      const allOn = ids.every(id => next.has(id))
      for (const id of ids) {
        if (allOn) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  const startSelecting = (ids: number[] = []) => {
    haptics.tap()
    setSelected(new Set(ids))
    setSelecting(true)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
  }

  /** Group a dragged card with the one it was dropped on. */
  const mergeItems = (dragged: TabItem<Tab>, target: TabItem<Tab>) => {
    const before = new Map(allTabs.map(tab => [tab.id, tab.groupId]))
    const draggedIds = itemTabs(dragged).map(tab => tab.id)
    if (target.kind === 'group') tabStore.addToGroup(draggedIds, target.group.id)
    else if (dragged.kind === 'group') tabStore.addToGroup([target.tab.id], dragged.group.id)
    else tabStore.createGroup([target.tab.id, dragged.tab.id])
    haptics.success()
    showToast(t('tabsv2_grouped'), {
      action: {
        label: t('undo'),
        onPress: () => {
          for (const [id, groupId] of before) {
            const tab = tabStore.tabs.find(x => x.id === id)
            if (!tab || tab.groupId === groupId) continue
            if (groupId) tabStore.addToGroup([id], groupId)
            else tabStore.removeFromGroup([id])
          }
        }
      }
    })
  }

  const onRelease = (from: number, to: number, merge: number, moved: boolean) => {
    setLiftedKey(null)
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    const list = items
    const dragged = list[from]
    if (!dragged) return resetDrag()
    if (!moved) {
      resetDrag()
      return openItemMenu(dragged)
    }
    if (merge >= 0 && list[merge] && merge !== from) {
      resetDrag()
      return mergeItems(dragged, list[merge])
    }
    if (to === from) return resetDrag()
    haptics.tap()
    pendingReset.current = true
    tabStore.setTabOrder(reorderByItems(tabStore.tabs, list, from, to))
    // in case nothing re-rendered (the order didn't change)
    requestAnimationFrame(() => {
      if (pendingReset.current) {
        pendingReset.current = false
        resetDrag()
      }
    })
  }

  /** Screen readers can't drag: Move earlier / later as actions. */
  const moveBy = (index: number, delta: number) => {
    const to = index + delta
    if (to < 0 || to >= items.length) return
    tabStore.setTabOrder(reorderByItems(tabStore.tabs, items, index, to))
  }

  // ── Menus ──
  const addToGroupMenu = (tab: Tab) => {
    const live = tabStore.groups.filter(g => g.id !== tab.groupId && regularTabs.some(x => x.groupId === g.id))
    showActionMenu({
      title: t('tabsv2_add_to_group'),
      actions: [
        {
          key: 'new',
          label: t('tabsv2_new_group'),
          icon: 'add-circle-outline',
          onPress: () => {
            const id = groupTabsWithUndo([tab.id])
            if (id) setOpenGroupId(id)
          }
        },
        ...live.map(g => ({
          key: g.id,
          label: groupTitle(
            g,
            regularTabs.filter(x => x.groupId === g.id),
            t
          ),
          icon: 'albums-outline' as const,
          onPress: () => {
            tabStore.addToGroup([tab.id], g.id)
            showToast(t('tabsv2_grouped'), {
              action: {
                label: t('undo'),
                onPress: () =>
                  tab.groupId ? tabStore.addToGroup([tab.id], tab.groupId) : tabStore.removeFromGroup([tab.id])
              }
            })
          }
        }))
      ]
    })
  }

  const openTabMenu = (tab: Tab) => {
    const isBlank = isHomeTab(tab)
    const isWeb = !isBlank && /^https?:/i.test(tab.url)
    const priorGroup = tab.groupId
    const hasOthers = tabStore.tabs.some(x => x.id !== tab.id && !!x.isPrivate === !!tab.isPrivate && !x.pinned)
    // most used first, as Safari and Chrome order theirs; Close tab last
    const actions: MenuAction[] = [
      ...(hasOthers
        ? [
            {
              key: 'others',
              label: t('tabsv2_close_others'),
              icon: 'close-circle-outline' as const,
              onPress: () => closeOtherTabs(tab)
            }
          ]
        : []),
      ...(tab.isPrivate
        ? []
        : [
            {
              key: 'pin',
              label: tab.pinned ? t('tabsv2_unpin_tab') : t('tabsv2_pin_tab'),
              icon: tab.pinned ? ('pin' as const) : ('pin-outline' as const),
              onPress: () => togglePinTabWithUndo(tab)
            }
          ]),
      ...(isWeb && !tab.isPrivate
        ? [
            {
              key: 'bookmark',
              label: t('tabsv2_action_bookmark'),
              icon: 'bookmark-outline' as const,
              onPress: () => bookmarkTab(tab)
            }
          ]
        : []),
      ...(tab.isPrivate
        ? []
        : [
            {
              key: 'group',
              label: t('tabsv2_add_to_group'),
              icon: 'albums-outline' as const,
              onPress: () => addToGroupMenu(tab)
            },
            ...(priorGroup
              ? [
                  {
                    key: 'ungroup',
                    label: t('tabsv2_remove_from_group'),
                    icon: 'remove-circle-outline' as const,
                    onPress: () => {
                      tabStore.removeFromGroup([tab.id])
                      showToast(t('tabsv2_ungrouped'), {
                        action: { label: t('undo'), onPress: () => tabStore.addToGroup([tab.id], priorGroup) }
                      })
                    }
                  }
                ]
              : [])
          ]),
      ...(isBlank ? [] : [...linkActions(tab.url)].reverse()),
      ...(isBlank
        ? []
        : [
            {
              key: 'duplicate',
              label: t('tabsv2_duplicate'),
              icon: 'duplicate-outline' as const,
              onPress: () => duplicateTab(tab)
            }
          ]),
      {
        key: 'select',
        label: t('tabsv2_select_tabs'),
        icon: 'checkmark-circle-outline',
        onPress: () => startSelecting([tab.id])
      },
      {
        key: 'close',
        label: t('a11y_close_tab'),
        icon: 'close',
        destructive: true,
        onPress: () => closeTabWithUndo(tab)
      }
    ]
    showActionMenu({
      title: tabTitle(tab, t),
      subtitle: isBlank ? undefined : siteHost(tab.url) || tab.url,
      preview: <TabMenuPreview tab={tab} />,
      actions
    })
  }

  const groupOptions = (groupId: string) => {
    const g = tabStore.groupById(groupId)
    if (!g) return
    const members = tabStore.tabsInGroup(groupId)
    showActionMenu({
      title: groupTitle(g, members, t),
      subtitle: groupCountLabel(members.length, t),
      actions: [
        ...(onNewTab
          ? [
              {
                key: 'add',
                label: t('tabsv2_new_tab_in_group'),
                icon: 'add-outline' as const,
                onPress: () => newTabHere(groupId)
              }
            ]
          : []),
        {
          key: 'ungroup',
          label: t('tabsv2_ungroup'),
          icon: 'albums-outline',
          onPress: () => {
            setOpenGroupId(null)
            ungroupWithUndo(groupId)
          }
        },
        {
          key: 'close',
          label: t('tabsv2_close_group'),
          icon: 'close-circle-outline',
          destructive: true,
          onPress: () => {
            setOpenGroupId(null)
            closeTabsWithUndo(tabStore.tabsInGroup(groupId), t('tabsv2_group_closed'))
          }
        }
      ]
    })
  }

  const openItemMenu = (item: TabItem<Tab>) =>
    item.kind === 'tab' ? openTabMenu(item.tab) : groupOptions(item.group.id)

  /** A new tab; inside a group's page it joins the group. */
  const newTabHere = (groupId: string | null = openGroupId) => {
    haptics.confirm()
    if (page === 'private') return onNewPrivateTab?.()
    if (!onNewTab) return
    onNewTab()
    if (groupId) tabStore.addToGroup([tabStore.activeTabId], groupId)
  }

  const closeAllOnPage = () => {
    haptics.confirm()
    setAddressFocused(false)
    Keyboard.dismiss()
    if (page === 'private') {
      tabStore.closeTabs(privateTabs.map(tab => tab.id))
      if (!tabStore.tabs.some(tab => !tab.isPrivate)) {
        tabStore.newTab()
        tabStore.clearSwitchLoading()
      }
      showToast(t('tabsv2_private_closed'))
      setPage('tabs')
      return
    }
    // pinned tabs stay open, as in Safari and Chrome
    const pinnedCount = regularTabs.filter(tab => tab.pinned).length
    if (pinnedCount > 0 && pinnedCount === regularTabs.length) {
      showToast(t('tabsv2_pinned_kept'))
      return
    }
    onDismiss()
    closeAllTabsWithUndo()
  }

  const openMoreMenu = () => {
    const actions: MenuAction[] = [
      {
        key: 'select',
        label: t('tabsv2_select_tabs'),
        icon: 'checkmark-circle-outline',
        onPress: () => startSelecting()
      }
    ]
    if (page === 'tabs' && !group) {
      actions.push({
        key: 'tidy',
        label: t('tabsv2_group_by_site'),
        icon: 'albums-outline',
        onPress: () => groupBySite()
      })
    }
    if (page === 'tabs' && !group && regularTabs.length > 2) {
      actions.push({
        key: 'arrange',
        label: t('tabsv2_arrange'),
        icon: 'swap-vertical-outline',
        onPress: () =>
          showActionMenu({
            title: t('tabsv2_arrange'),
            actions: [
              {
                key: 'site',
                label: t('tabsv2_arrange_site'),
                icon: 'globe-outline',
                onPress: () => arrangeTabsWithUndo('site')
              },
              {
                key: 'title',
                label: t('tabsv2_arrange_title'),
                icon: 'text-outline',
                onPress: () => arrangeTabsWithUndo('title')
              }
            ]
          })
      })
    }
    actions.push({
      key: 'layout',
      label: layout === 'grid' ? t('tabsv2_show_list') : t('tabsv2_show_grid'),
      icon: layout === 'grid' ? 'list-outline' : 'grid-outline',
      onPress: () => browserPrefsStore.set('tabsLayout', layout === 'grid' ? 'list' : 'grid')
    })
    if (page === 'tabs') {
      actions.push({
        key: 'recent',
        label: t('recently_closed'),
        icon: 'time-outline',
        onPress: () => setShowRecent(true)
      })
    }
    if (group) {
      actions.push({
        key: 'closegroup',
        label: t('tabsv2_close_group'),
        icon: 'close-circle-outline',
        destructive: true,
        onPress: () => {
          const id = group.id
          setOpenGroupId(null)
          closeTabsWithUndo(tabStore.tabsInGroup(id), t('tabsv2_group_closed'))
        }
      })
    } else {
      actions.push({
        key: 'closeall',
        label: page === 'private' ? t('tabsv2_close_all_private') : t('clear_all_tabs'),
        icon: 'trash-outline',
        destructive: true,
        onPress: closeAllOnPage
      })
    }
    showActionMenu({
      title: page === 'private' ? t('tabsv2_segment_private', { count: privateTabs.length }) : t('tabs'),
      actions
    })
  }

  // ── Selection actions ──
  const selectedTabs = scopeTabs.filter(tab => selected.has(tab.id))
  const allSelected = scopeTabs.length > 0 && selectedTabs.length === scopeTabs.length
  const runOnSelection = (fn: (tabs: Tab[]) => void) => {
    if (selectedTabs.length === 0) return
    haptics.confirm()
    fn(selectedTabs)
    stopSelecting()
  }

  // ── Escape: selection, then a group's page, then the screen ──
  const escape = () => {
    if (selecting) return stopSelecting()
    if (group) return setOpenGroupId(null)
    onDismiss()
  }
  // Android's back button steps out of a selection or a group first (registered after the
  // browser's own handler, so it runs before it); otherwise the browser closes the screen.
  const backState = React.useRef({ selecting, inGroup: !!group })
  React.useEffect(() => {
    backState.current = { selecting, inGroup: !!group }
  })
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const { selecting: sel, inGroup } = backState.current
      if (sel) {
        setSelecting(false)
        setSelected(new Set())
        return true
      }
      if (inGroup) {
        setOpenGroupId(null)
        return true
      }
      return false
    })
    return () => sub.remove()
  }, [])

  // ── Cells ──
  const renderItem = ({ item, index }: { item: TabItem<Tab>; index: number }) => {
    const members = itemTabs(item)
    const ids = members.map(tab => tab.id)
    const isSelected = ids.length > 0 && ids.every(id => selected.has(id))
    const activeInside = members.some(tab => tab.id === tabStore.activeTabId)
    const onPress = () => {
      if (selecting) {
        haptics.tap()
        return toggleSelected(ids)
      }
      if (item.kind === 'group') {
        haptics.tap()
        setQuery('')
        return setOpenGroupId(item.group.id)
      }
      openTab(item.tab)
    }
    const reorderable = !q && !selecting
    const a11yActions = [
      ...(item.kind === 'tab' ? [{ name: 'close', label: t('a11y_close_tab') }] : []),
      { name: 'more', label: t('a11y_more_options') },
      ...(reorderable && index > 0 ? [{ name: 'earlier', label: t('tabsv2_move_earlier') }] : []),
      ...(reorderable && index < items.length - 1 ? [{ name: 'later', label: t('tabsv2_move_later') }] : [])
    ]
    const onA11yAction = (event: { nativeEvent: { actionName: string } }) => {
      const name = event.nativeEvent.actionName
      if (name === 'close' && item.kind === 'tab') closeTabWithUndo(item.tab)
      else if (name === 'more') openItemMenu(item)
      else if (name === 'earlier') moveBy(index, -1)
      else if (name === 'later') moveBy(index, 1)
    }
    const label =
      item.kind === 'tab'
        ? t('a11y_tab_label', { title: tabTitle(item.tab, t), index: index + 1, count: items.length })
        : t('tabsv2_group_a11y', {
            name: groupTitle(item.group, members, t),
            count: groupCountLabel(members.length, t)
          })
    const common = {
      selecting,
      selected: isSelected,
      onPress,
      accessibilityLabel: label,
      accessibilityActions: a11yActions,
      onAccessibilityAction: onA11yAction
    }

    let card: React.ReactNode
    if (layout === 'grid') {
      card =
        item.kind === 'tab' ? (
          <TabGridCard
            {...common}
            tab={item.tab}
            active={item.tab.id === tabStore.activeTabId}
            width={ITEM_W}
            height={ITEM_H}
            wallet={wallet.statusOf(item.tab.url)}
            onClose={() => closeTabWithUndo(item.tab)}
          />
        ) : (
          <GroupGridCard
            {...common}
            group={item.group}
            tabs={members}
            width={ITEM_W}
            height={ITEM_H}
            activeInside={activeInside}
          />
        )
    } else {
      card =
        item.kind === 'tab' ? (
          <TabListRow
            {...common}
            tab={item.tab}
            active={item.tab.id === tabStore.activeTabId}
            wallet={wallet.statusOf(item.tab.url)}
            onClose={() => closeTabWithUndo(item.tab)}
          />
        ) : (
          <GroupListRow {...common} group={item.group} tabs={members} activeInside={activeInside} />
        )
    }

    const opening = openingId != null
    const isOpening = item.kind === 'tab' && openingId === item.tab.id
    const sideInset = (cellW - ITEM_W) / 2
    return (
      <DraggableCell
        index={index}
        count={items.length}
        grid={grid}
        drag={drag}
        enabled={!selecting}
        reorderable={reorderable}
        allowMerge={page === 'tabs' && !group && !q}
        onLift={onLift}
        onHover={onHover}
        onRelease={onRelease}
        onSwipeClose={item.kind === 'tab' && !selecting ? () => closeOne(item.tab) : undefined}
        lifted={liftedKey === item.key}
        style={
          layout === 'grid'
            ? { width: cellW, height: pitchY, alignItems: 'center', justifyContent: 'center' }
            : { width: cellW, height: pitchY }
        }
        ringStyle={
          layout === 'grid'
            ? { top: ROW_GUTTER, bottom: ROW_GUTTER, left: sideInset, right: sideInset }
            : { top: LIST_ROW_GAP, bottom: LIST_ROW_GAP }
        }
      >
        <Reanimated.View
          style={{
            transitionProperty: ['transform', 'opacity'],
            transitionDuration: 180,
            transform: [{ scale: isOpening ? 1.18 : 1 }],
            opacity: opening && !isOpening ? 0 : 1
          }}
          entering={
            reducedMotion || layout === 'list'
              ? undefined
              : FadeInDown.duration(durations.quick)
                  .delay(Math.min(index * 20, 160))
                  .springify()
                  .stiffness(springs.settle.stiffness)
                  .damping(springs.settle.damping)
          }
        >
          {card}
        </Reanimated.View>
      </DraggableCell>
    )
  }

  // ── Header above the cells: pinned sites, the Group by site chip, Inactive tabs ──
  const listHeader = showSections ? (
    <View onLayout={e => setHeaderH(e.nativeEvent.layout.height)}>
      <PinnedRow onOpen={openPinned} />
      {clusters[0] ? (
        <TidyChip
          host={clusters[0].host}
          count={clusters[0].tabIds.length}
          onGroup={() => {
            haptics.confirm()
            const c = clusters[0]
            groupTabsWithUndo(c.tabIds, siteGroupName(c.host))
          }}
          onDismiss={() => setDismissedTidy(prev => new Set(prev).add(clusters[0].host))}
        />
      ) : null}
      <InactiveSection
        tabs={inactive}
        days={DAYS[foldAfter] ?? 7}
        statusOf={wallet.statusOf}
        onOpen={tab => openTab(tab, false)}
        onClose={tab => closeTabWithUndo(tab)}
        onCloseAll={() => {
          haptics.confirm()
          closeTabsWithUndo(inactive, t('tabsv2_inactive_closed'))
        }}
      />
    </View>
  ) : null
  const headerOffset = showSections ? headerH : 0

  /**
   * Open on the current tab, whole: the newest rows in view as before, but scrolled by whole rows,
   * so the current tab's card is never half behind the bottom bar and the top row starts right
   * under the search header (a row half under the header read as cards with their tops masked).
   */
  const anchorOnActive = () => {
    const list = listRef.current
    if (!list) return
    const index = items.findIndex(item =>
      item.kind === 'tab'
        ? item.tab.id === tabStore.activeTabId
        : (item.kind === 'group' && regularTabs.some(tab => tab.groupId === item.group.id && tab.id === tabStore.activeTabId))
    )
    if (index < 0 || !listH) {
      list.scrollToEnd({ animated: false })
      return
    }
    const row = Math.floor(index / cols)
    const room = listH - (topH + spacing.sm) - (insets.bottom + 90)
    const rowsInView = Math.max(1, Math.floor(room / pitchY))
    const firstRow = Math.max(0, row - rowsInView + 1)
    list.scrollToOffset({ offset: headerOffset + firstRow * pitchY, animated: false })
  }
  // When the cards don't all fit, the space left under the last whole row goes at the bottom, so
  // the list can come to rest with a row's top right under the header instead of half under it.
  const rowsRoom = listH - (topH + spacing.sm) - (insets.bottom + 90)
  const rowsTotal = Math.ceil(items.length / cols)
  const rowSlack =
    listH && rowsRoom > pitchY && headerOffset + rowsTotal * pitchY > rowsRoom ? rowsRoom % pitchY : 0
  // the list's height can land after its content: anchor again once it's known
  React.useEffect(() => {
    if (listH && !userScrolled.current) anchorOnActive()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listH])

  const emptyPage = q ? (
    <EmptyState
      compact
      art={<NoMatchArt />}
      title={t('find_in_page_no_matches')}
      body={t('tabs_no_match_body', { query: q })}
    />
  ) : page === 'private' ? (
    // dark in both themes, like the private home page
    <View style={[styles.privateEmpty, { backgroundColor: darkColors.canvasBase }]}>
      <PrivateMark ink={darkColors.textPrimary} ring={darkColors.separator} fill={darkColors.fillTertiary} />
      <Text style={[styles.privateTitle, { color: darkColors.textPrimary }]} accessibilityRole="header">
        {t('tabsv2_private_empty_title')}
      </Text>
      <Text style={[styles.privateBody, { color: darkColors.textSecondary }]}>{t('tabsv2_private_empty_body')}</Text>
      {onNewPrivateTab ? (
        // drawn with the dark palette: the shared Button follows the app theme
        // and its tonal fill disappears on this always-dark card
        <Pressable
          onPress={() => {
            haptics.confirm()
            onNewPrivateTab()
          }}
          accessibilityRole="button"
          accessibilityLabel={t('new_private_tab')}
          style={({ pressed }) => [
            styles.privateButton,
            { backgroundColor: darkColors.fillSecondary, transform: [{ scale: pressed ? 0.97 : 1 }] }
          ]}
        >
          <Ionicons name="eye-off-outline" size={18} color={darkColors.textPrimary} />
          <Text style={[styles.privateButtonText, { color: darkColors.textPrimary }]}>{t('new_private_tab')}</Text>
        </Pressable>
      ) : null}
    </View>
  ) : (
    <EmptyState
      compact
      title={t('tabsv2_no_tabs')}
      action={onNewTab ? { label: t('new_tab'), onPress: () => newTabHere(null) } : undefined}
    />
  )

  const extraData = [
    tabStore.activeTabId,
    selecting ? [...selected].join(',') : '-',
    openingId,
    liftedKey,
    wallet.version,
    layout,
    allTabs.length
  ].join('|')

  // ── Top chrome: Tabs | Private (or a group's header, or the selection bar), then search ──
  const top = (
    <View style={styles.topWrap} onLayout={e => setTopH(e.nativeEvent.layout.height)}>
      <BlurChrome
        style={[
          styles.top,
          {
            paddingTop: insets.top + spacing.sm,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.separator
          }
        ]}
      >
        {selecting ? (
          <View style={styles.selectBar}>
            <TouchableOpacity
              style={styles.textButton}
              onPress={() => {
                haptics.tap()
                setSelected(allSelected ? new Set() : new Set(scopeTabs.map(tab => tab.id)))
              }}
              accessibilityRole="button"
              accessibilityLabel={allSelected ? t('tabsv2_deselect_all') : t('tabsv2_select_all')}
            >
              <Text style={[styles.textButtonLabel, { color: colors.accent }]}>
                {allSelected ? t('tabsv2_deselect_all') : t('tabsv2_select_all')}
              </Text>
            </TouchableOpacity>
            <Text
              style={[styles.selectTitle, { color: colors.textPrimary }]}
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
            >
              {selectedTabs.length > 0
                ? t('tabsv2_selected_count', { count: selectedTabs.length })
                : t('tabsv2_select_tabs')}
            </Text>
            <TouchableOpacity
              style={[styles.textButton, { alignItems: 'flex-end' }]}
              onPress={stopSelecting}
              accessibilityRole="button"
              accessibilityLabel={t('done')}
            >
              <Text style={[styles.textButtonLabel, { color: colors.accent, fontWeight: '600' }]}>{t('done')}</Text>
            </TouchableOpacity>
          </View>
        ) : group ? (
          <GroupHeader
            key={group.id}
            group={group}
            count={groupCountLabel(groupTabs.length, t)}
            fallbackName={groupTitle({ ...group, name: '' }, groupTabs, t)}
            onBack={() => setOpenGroupId(null)}
            onOptions={() => groupOptions(group.id)}
          />
        ) : (
          <SegmentedControl<Page>
            options={[
              { key: 'tabs', label: t('tabsv2_segment_tabs', { count: regularTabs.length }) },
              { key: 'private', label: t('tabsv2_segment_private', { count: privateTabs.length }) }
            ]}
            value={page}
            onChange={next => {
              setPage(next)
              setQuery('')
              userScrolled.current = false
            }}
            accessibilityLabel={t('tabsv2_segment_label')}
          />
        )}
        <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
          <Ionicons name="search" size={15} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('search_tabs')}
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={t('search_tabs')}
            clearButtonMode="while-editing"
          />
        </View>
      </BlurChrome>
    </View>
  )

  // ── Bottom bar: ⋯, New tab, Done — or, while selecting, what to do with the selection ──
  const none = selectedTabs.length === 0
  const footer = selecting ? (
    <>
      {[
        {
          key: 'close',
          icon: 'close-circle-outline' as const,
          label: t('tabsv2_action_close'),
          run: (tabs: Tab[]) =>
            closeTabsWithUndo(
              tabs,
              tabs.length === 1 ? t('tab_closed') : t('tabsv2_closed_count', { count: tabs.length })
            )
        },
        { key: 'bookmark', icon: 'bookmark-outline' as const, label: t('tabsv2_action_bookmark'), run: bookmarkTabs },
        { key: 'share', icon: 'share-outline' as const, label: t('tabsv2_action_share'), run: shareTabs },
        ...(page === 'tabs' && !group
          ? [
              {
                key: 'group',
                icon: 'albums-outline' as const,
                label: t('tabsv2_action_group'),
                run: (tabs: Tab[]) => {
                  const id = groupTabsWithUndo(tabs.map(tab => tab.id))
                  if (id) setOpenGroupId(id)
                }
              }
            ]
          : [])
      ].map(action => (
        <TouchableOpacity
          key={action.key}
          style={[styles.footerAction, none && { opacity: 0.4 }]}
          disabled={none}
          onPress={() => runOnSelection(action.run)}
          accessibilityRole="button"
          accessibilityState={{ disabled: none }}
          accessibilityLabel={action.label}
        >
          <Ionicons name={action.icon} size={22} color={colors.accent} />
          <Text style={[styles.footerActionLabel, { color: colors.accent }]} numberOfLines={1}>
            {action.label}
          </Text>
        </TouchableOpacity>
      ))}
    </>
  ) : (
    <>
      <IconButton
        name="ellipsis-horizontal-circle-outline"
        onPress={openMoreMenu}
        size={26}
        color={colors.accent}
        accessibilityLabel={t('a11y_more_options')}
      />
      {(page === 'private' ? onNewPrivateTab : onNewTab) ? (
        <IconButton
          name="add"
          onPress={() => newTabHere()}
          size={28}
          color={colors.accent}
          accessibilityLabel={
            page === 'private' ? t('new_private_tab') : group ? t('tabsv2_new_tab_in_group') : t('new_tab')
          }
        />
      ) : null}
      <TouchableOpacity
        style={styles.done}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('done')}
      >
        <Text style={[styles.doneText, { color: colors.accent }]}>{t('done')}</Text>
      </TouchableOpacity>
    </>
  )

  return (
    <Reanimated.View
      // opening the grid zooms out of the page a little, as Brave and Safari do
      style={[
        styles.container,
        { backgroundColor: colors.background },
        reducedMotion ? null : { animationName: gridIn, animationDuration: 220, animationTimingFunction: 'ease-out' }
      ]}
      accessibilityViewIsModal
      onAccessibilityEscape={escape}
    >
      <TouchableWithoutFeedback onPress={onDismiss} accessibilityRole="button" accessibilityLabel={t('dismiss')}>
        <View style={StyleSheet.absoluteFill} />
      </TouchableWithoutFeedback>

      <LiftContext.Provider value={liftedKey}>
        <FlatList
          key={`${layout}-${cols}`}
          ref={listRef}
          data={items}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={listHeader}
          // tabs stay anchored at the bottom (near the thumb); pinned sites and
          // inactive tabs stay at the top, the spare room goes between them
          ListHeaderComponentStyle={{ flexGrow: 1 }}
          ListEmptyComponent={emptyPage}
          renderItem={renderItem}
          keyExtractor={item => item.key}
          numColumns={cols}
          CellRendererComponent={LiftAwareCell}
          removeClippedSubviews
          maxToRenderPerBatch={6}
          updateCellsBatchingPeriod={50}
          initialNumToRender={layout === 'grid' ? 6 : 12}
          windowSize={10}
          extraData={extraData}
          getItemLayout={(_, index) => {
            const row = Math.floor(index / cols)
            return { length: pitchY, offset: headerOffset + pitchY * row, index }
          }}
          onLayout={e => setListH(e.nativeEvent.layout.height)}
          onScrollBeginDrag={() => {
            userScrolled.current = true
          }}
          onContentSizeChange={() => {
            if (!userScrolled.current) anchorOnActive()
          }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'flex-end',
            paddingHorizontal: spacing.md,
            paddingTop: topH + spacing.sm,
            paddingBottom: insets.bottom + 90 + rowSlack
          }}
        />
      </LiftContext.Provider>

      {top}

      <BlurChrome
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.md,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.separator
          }
        ]}
      >
        {footer}
      </BlurChrome>

      <RecentlyClosedSheet visible={showRecent} onClose={() => setShowRecent(false)} onReopened={onDismiss} />
      {/* the tab menus draw above this screen and inside its modal subtree */}
      <ActionMenuHost />
    </Reanimated.View>
  )
}

export const TabsOverview = observer(TabsOverviewBase)

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 100
  },
  topWrap: { position: 'absolute', top: 0, left: 0, right: 0 },
  top: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radii.md
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  selectBar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  selectTitle: { ...typography.headline, flex: 1, textAlign: 'center' },
  textButton: { minWidth: 96, minHeight: 44, justifyContent: 'center' },
  textButtonLabel: { ...typography.body },
  privateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginTop: spacing.sm
  },
  privateButtonText: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  privateEmpty: {
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.sm,
    marginBottom: spacing.lg,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl
  },
  privateTitle: { ...typography.title3, textAlign: 'center' },
  privateBody: { ...typography.subhead, textAlign: 'center' },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.xl
  },
  footerAction: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 },
  footerActionLabel: { ...typography.caption1 },
  done: { minWidth: 64, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  doneText: { ...typography.body, fontWeight: '600' }
})
