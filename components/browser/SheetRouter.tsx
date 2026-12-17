import React, { useCallback } from 'react'
import { StartPageCustomiseList } from '@/components/browser/StartPageCustomise'
import { useTranslation } from 'react-i18next'

import type { Tab, HistoryEntry } from '@/shared/types/browser'
import { kNEW_TAB_URL } from '@/shared/constants'
import { PermissionType, PermissionState } from '@/utils/permissionsManager'
import type { SheetContextType } from '@/context/SheetContext'
import tabStore from '@/stores/TabStore'

import { BrowserHub } from '@/components/browser/BrowserHub'
import { SiteSettings } from '@/components/browser/SiteSettings'
import { BookmarkEditor } from '@/components/browser/BookmarkEditor'
import { ClearBrowsingData } from '@/components/browser/ClearBrowsingData'
import { DownloadsList } from '@/components/browser/DownloadsList'
import { BrowserSettings } from '@/components/browser/BrowserSettings'
import { SitePermissions } from '@/components/browser/SitePermissions'
import { QuicklinksSettings } from '@/components/browser/QuicklinksSettings'
import { SecurityCheckup } from '@/components/browser/SecurityCheckup'
import { WalletAccessList, WalletAccessSite } from '@/components/browser/WalletAccess'
import { BlockedAppsList } from '@/components/permissions/BlockedAppsList'
import { AppDetailSheet } from '@/components/browser/AppDetailSheet'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'

type Props = {
  sheet: SheetContextType
  activeTab: Tab | null | undefined
  domainForUrl: (u: string) => string
  homepageUrl: string
  updateActiveTab: (patch: Partial<Tab>) => void
  history: HistoryEntry[]
  clearHistory: () => Promise<void>
  removeHistoryItem: (url: string) => Promise<HistoryEntry[]>
  restoreHistoryEntries: (entries: HistoryEntry[]) => Promise<void>
  removeHistoryEntries: (keys: Set<string>) => Promise<HistoryEntry[]>
  clearHistorySince: (since: number) => Promise<void>
  handlePermissionChange: (permission: PermissionType, state: PermissionState) => Promise<void>
  addBookmark: (title: string, url: string) => void
}

export function SheetRouter({
  sheet,
  activeTab,
  domainForUrl,
  homepageUrl,
  updateActiveTab,
  history,
  restoreHistoryEntries,
  removeHistoryEntries,
  clearHistorySince,
  addBookmark
}: Props) {
  const { t } = useTranslation()
  const isNewTab = activeTab?.url === kNEW_TAB_URL

  // every route is a bottom sheet (Bookmarks & history included), like Settings
  const isFullPage = false
  // No route is fit-content any more: the wallet menu became a full screen
  // (app/wallet.tsx) rather than a bottom sheet.
  const isFitContent = false

  const getSheetTitle = (): string | undefined => {
    switch (sheet.route) {
      case 'browser-menu':
      case 'bookmarks':
      case 'history':
        return t('bookmarks_and_history')
      case 'site':
        return t('site_settings')
      case 'clear-data':
        return t('clear_browsing_data')
      case 'start-customise':
        return t('start_customise')
      case 'bookmark-edit':
        return sheet.params.addFavourite ? t('favourite_add') : t('edit_bookmark')
      case 'downloads':
        return t('downloads')
      case 'settings':
        return t('settings')
      case 'permissions':
        return t('site_permissions')
      case 'quicklinks':
        return t('quicklinks')
      case 'security-checkup':
        return t('checkup_title')
      case 'wallet-access':
      case 'wallet-access-site':
        return t('wa_title')
      case 'blocked-apps':
        return t('prompts_blocked_apps_title')
      default:
        return undefined
    }
  }

  // Stable callbacks so memoised child components don't re-render needlessly.
  const navigateAndClose = useCallback(
    (url: string) => {
      updateActiveTab({ url })
      sheet.close()
    },
    [updateActiveTab, sheet]
  )

  const canGoBack = sheet.history.length > 0
  // pushed screens (edit bookmark, clear data) return to where they came from
  const done = canGoBack ? sheet.pop : sheet.close

  const openInNewTab = useCallback(
    (url: string) => {
      tabStore.newTab(url)
      sheet.close()
    },
    [sheet]
  )

  // The page open behind the sheet, offered by an empty bookmark list.
  const currentPage =
    activeTab && !isNewTab && activeTab.url.startsWith('http')
      ? { title: activeTab.title || domainForUrl(activeTab.url) || activeTab.url, url: activeTab.url }
      : undefined

  return (
    <Sheet
      visible={sheet.isOpen && sheet.route !== 'tabs'}
      onClose={sheet.close}
      title={getSheetTitle()}
      onBack={canGoBack ? sheet.pop : undefined}
      heightPercent={0.85}
      fullPage={isFullPage}
      fitContent={isFitContent}
    >
      {(sheet.route === 'browser-menu' || sheet.route === 'bookmarks' || sheet.route === 'history') && (
        <BrowserHub
          initialTab={sheet.route === 'history' ? 'history' : 'bookmarks'}
          history={history}
          homepageUrl={homepageUrl}
          currentPage={currentPage}
          onNavigate={navigateAndClose}
          onOpenInNewTab={openInNewTab}
          onAddBookmark={addBookmark}
          onEditBookmark={url => sheet.push('bookmark-edit', { url })}
          removeHistoryEntries={removeHistoryEntries}
          restoreHistoryEntries={restoreHistoryEntries}
          clearHistorySince={clearHistorySince}
        />
      )}

      {sheet.route === 'settings' && <BrowserSettings />}

      {sheet.route === 'permissions' && <SitePermissions />}

      {sheet.route === 'quicklinks' && <QuicklinksSettings />}
      {sheet.route === 'security-checkup' && <SecurityCheckup />}
      {sheet.route === 'wallet-access' && <WalletAccessList />}
      {sheet.route === 'wallet-access-site' && (
        <WalletAccessSite host={String(sheet.params.host ?? '')} onEmptied={done} />
      )}
      {sheet.route === 'blocked-apps' && <BlockedAppsList />}

      {sheet.route === 'site' && <SiteSettings />}

      {sheet.route === 'downloads' && <DownloadsList />}

      {sheet.route === 'start-customise' && <StartPageCustomiseList />}

      {sheet.route === 'clear-data' && <ClearBrowsingData clearHistorySince={clearHistorySince} onDone={done} />}

      {sheet.route === 'bookmark-edit' && <BookmarkEditor url={String(sheet.params.url ?? '')} addFavourite={!!sheet.params.addFavourite} onDone={done} />}

      {/* An app's page from the start page's directory: Get / Open loads it in this tab. */}
      {sheet.route === 'app-detail' && (
        <AppDetailSheet app={sheet.params.app ?? null} connected={!!sheet.params.connected} onOpen={navigateAndClose} />
      )}
    </Sheet>
  )
}
