/**
 * What the tabs screen does to tabs, with the toasts that go with it: close with Undo (and
 * Disconnect, when the site keeps an "Until I lock" wallet approval no other tab needs), close
 * several, group and ungroup with Undo, group by site, bookmark and share a selection.
 */
import { Share } from 'react-native'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { sessionGrants } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import tabStore from '@/stores/TabStore'
import bookmarkStore from '@/stores/BookmarkStore'
import i18n from '@/context/i18n/browserTranslations'
import { isDefaultHomepage, kNEW_TAB_URL } from '@/shared/constants'
import type { Tab } from '@/shared/types/browser'
import { clusterByHost, shouldOfferDisconnect, siteGroupName, siteHost } from '@/utils/tabs/tabModel'

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options)

/** A new tab or the default homepage: both show the native home page, so both get its preview and name. */
export const isHomeTab = (tab: Pick<Tab, 'url'>) => tab.url === kNEW_TAB_URL || isDefaultHomepage(tab.url)

/** Whether closing this tab can be undone (private tabs and blank tabs aren't kept). */
export const isReopenable = (tab: Tab) => !tab.isPrivate && !!tab.url && !isHomeTab(tab)

/** Ends the site's "Until I lock" wallet approvals: its next request asks again. */
export function disconnectSite(host: string) {
  if (!host) return
  sessionGrants.forgetHost(host)
  showToast(t('tabsv2_disconnected', { site: host }), { type: 'success' })
}

/** Close a tab and offer Undo, Raycast-style, instead of asking first. */
export function closeTabWithUndo(tab: Tab) {
  const reopenable = isReopenable(tab)
  let offerDisconnect = false
  try {
    offerDisconnect = shouldOfferDisconnect(tab, tabStore.tabs, sessionGrants.hosts())
  } catch {}
  const host = siteHost(tab.url)
  tabStore.closeTab(tab.id)
  if (!reopenable && !offerDisconnect) return
  showToast(t('tab_closed'), {
    action: reopenable ? { label: t('undo'), onPress: () => tabStore.reopenClosedTab(0) } : undefined,
    secondaryAction: offerDisconnect
      ? { label: t('tabsv2_disconnect'), onPress: () => disconnectSite(host) }
      : undefined
  })
}

/**
 * Close several tabs, with one Undo that brings them all back in their order. `message` is what
 * the toast says (Close all, Close group, a selection).
 */
export function closeTabsWithUndo(tabs: Tab[], message: string) {
  if (tabs.length === 0) return
  if (tabs.length === 1) return closeTabWithUndo(tabs[0])
  // Recently closed keeps one entry per URL, so count distinct URLs
  const reopenable = new Set(tabs.filter(isReopenable).map(tab => tab.url)).size
  tabStore.closeTabs(tabs.map(tab => tab.id))
  showToast(message, {
    action:
      reopenable > 0
        ? {
            label: t('undo'),
            // oldest first, so the tabs come back in their original order
            onPress: () => {
              for (let i = reopenable - 1; i >= 0; i--) tabStore.reopenClosedTab(i)
            }
          }
        : undefined
  })
}

/** Group tabs; the toast's Undo takes the group apart again. Returns the group's id. */
export function groupTabsWithUndo(tabIds: number[], name = ''): string | null {
  const id = tabStore.createGroup(tabIds, name)
  if (!id) return null
  showToast(t('tabsv2_grouped'), {
    action: { label: t('undo'), onPress: () => tabStore.ungroup(id) }
  })
  return id
}

/** Ungroup, with Undo. */
export function ungroupWithUndo(groupId: string) {
  const removed = tabStore.ungroup(groupId)
  if (!removed) return
  showToast(t('tabsv2_ungrouped'), {
    action: { label: t('undo'), onPress: () => tabStore.restoreGroup(removed.group, removed.tabIds) }
  })
}

/** Arc's Tidy without AI: a group for every site with 3 or more tabs, named after the site. */
export function groupBySite(onlyHost?: string) {
  const clusters = clusterByHost(tabStore.tabs).filter(c => !onlyHost || c.host === onlyHost)
  if (clusters.length === 0) {
    showToast(t('tabsv2_tidy_none'))
    return
  }
  const made = clusters.map(c => tabStore.createGroup(c.tabIds, siteGroupName(c.host))).filter(Boolean) as string[]
  showToast(made.length === 1 ? t('tabsv2_groups_made_one') : t('tabsv2_groups_made', { count: made.length }), {
    type: 'success',
    action: { label: t('undo'), onPress: () => made.forEach(id => tabStore.ungroup(id)) }
  })
}

/** Bookmark the web pages among these tabs (a page already bookmarked is left as it is). */
export function bookmarkTabs(tabs: Tab[]) {
  const pages = tabs.filter(tab => !isHomeTab(tab) && /^https?:/i.test(tab.url))
  for (const tab of pages) bookmarkStore.addBookmark(tab.title || tab.url, tab.url)
  if (pages.length === 0) return
  showToast(pages.length === 1 ? t('tabsv2_bookmarked_one') : t('tabsv2_bookmarked', { count: pages.length }), {
    type: 'success'
  })
}

/** Share the addresses of these tabs, one per line. */
export function shareTabs(tabs: Tab[]) {
  const urls = tabs.filter(tab => !isHomeTab(tab) && /^https?:/i.test(tab.url)).map(tab => tab.url)
  if (urls.length === 0) return
  Share.share({ message: urls.join('\n') }).catch(() => {})
}
