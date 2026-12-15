/**
 * A link in a message opens as every link in the app does: in the Browser, in a new tab (the
 * deep-link handler's way: loading cover first, then the Browser as the root of the stack).
 *
 * Someone else wrote the link, and a page in the Browser can ask the wallet for things the moment
 * it loads, so the site's address is shown first (the link's text can say anything). An address
 * spelt with letters from another alphabet that look Latin (a Cyrillic "а" in "pаypal.com") reads
 * like the real site, so it comes with a warning.
 */
import { Alert } from 'react-native'
import { router } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import i18n from '@/context/i18n/browserTranslations'
import tabStore from '@/stores/TabStore'
import { hostOf } from '@/utils/generalHelpers'
import { isSuspiciousIdn } from '@/utils/lookalike'
import { safeUrl } from './core/format'

export function openInBrowser(href: string) {
  const url = safeUrl(href)
  if (!url) return
  const host = hostOf(url)
  const shown = host || url
  const message = host && isSuspiciousIdn(host) ? `${shown}\n\n${i18n.t('msg_link_lookalike')}` : shown
  Alert.alert(i18n.t('msg_open_link'), message, [
    { text: i18n.t('msg_cancel'), style: 'cancel' },
    { text: i18n.t('msg_link_copy'), onPress: () => void Clipboard.setStringAsync(url).catch(() => {}) },
    { text: i18n.t('msg_open_link'), onPress: () => open(url) }
  ])
}

function open(url: string) {
  tabStore.raiseLoadingForUrl(url)
  tabStore.newTab(url)
  router.dismissTo('/')
}
