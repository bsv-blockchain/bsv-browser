/**
 * The bottom toolbar, Brave iOS–style: Back, Wallet, Search, Tabs (with the
 * count) and Menu — Forward joins Back only when there is somewhere to go
 * forward to, always at the bottom edge whether the address bar sits on
 * top of it or at the top of the screen. Hidden while typing and while a page
 * is scrolled into the compact view.
 *
 * Long-press Back or Forward for that direction's history, as before.
 */
import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { usePaymentRequests } from '@bsv/expo-wallet-toolbox/ui/hooks/usePaymentRequests'
import tabStore from '@/stores/TabStore'
import { useMessagesSelector } from '@/components/wallet/messages/messagesStore'
import { TOOLBAR_HEIGHT } from '@/shared/constants'

type Props = {
  safeBottom: number
  canGoBack: boolean
  canGoForward: boolean
  onBack: () => void
  onBackLongPress: () => void
  onForward: () => void
  onForwardLongPress: () => void
  /** The wallet, on the tab last shown; Share lives in the menu */
  onWallet: () => void
  /** Pay, Get paid and Scan without opening the wallet */
  onWalletLongPress: () => void
  onSearch: () => void
  onTabs: () => void
  /** New tab, new private tab, close this tab (Chrome / Safari) */
  onTabsLongPress?: () => void
  onMenu: () => void
}

function ToolbarButton({
  icon,
  label,
  onPress,
  onLongPress,
  disabled,
  badge,
  testID,
  children
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
  onLongPress?: () => void
  disabled?: boolean
  /** A small dot on the icon: something in the wallet is waiting */
  badge?: boolean
  testID?: string
  children?: React.ReactNode
}) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={disabled ? undefined : onPress}
      onLongPress={disabled ? undefined : onLongPress}
      delayLongPress={350}
      activeOpacity={0.6}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <View>
        {children ?? <Ionicons name={icon!} size={23} color={disabled ? colors.textQuaternary : colors.textPrimary} />}
        {badge ? <View style={[styles.badge, { backgroundColor: colors.accent, borderColor: colors.chromeSolid }]} /> : null}
      </View>
    </TouchableOpacity>
  )
}

function BrowserToolbarBase({
  safeBottom,
  canGoBack,
  canGoForward,
  onBack,
  onBackLongPress,
  onForward,
  onForwardLongPress,
  onWallet,
  onWalletLongPress,
  onSearch,
  onTabs,
  onTabsLongPress,
  onMenu
}: Props) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const count = tabStore.tabs.length
  // Payment requests waiting and unread chats: a dot on Wallet, so there's no need to open it to check.
  const waiting = usePaymentRequests().requests.length
  // Only the count: this renders again when it changes, not on every message.
  const unread = useMessagesSelector(s => s.unread)
  const walletLabel = [
    t('wallet'),
    ...(waiting > 0 ? [waiting === 1 ? t('home_requests_waiting_one') : t('home_requests_waiting', { count: waiting })] : []),
    ...(unread > 0 ? [t('msg_badge_unread', { count: unread })] : [])
  ].join(', ')

  // solid, continuous with the address bar above it: one panel, no rule between
  return (
    <View
      style={[
        styles.bar,
        { paddingBottom: safeBottom, backgroundColor: colors.chromeSolid, height: TOOLBAR_HEIGHT + safeBottom }
      ]}
    >
      <View style={styles.row}>
        <ToolbarButton
          icon="chevron-back"
          label={t('back')}
          onPress={onBack}
          onLongPress={onBackLongPress}
          disabled={!canGoBack}
        />
        {canGoForward ? (
          <ToolbarButton
            icon="chevron-forward"
            label={t('a11y_forward')}
            onPress={onForward}
            onLongPress={onForwardLongPress}
          />
        ) : null}
        <ToolbarButton
          icon="wallet-outline"
          label={walletLabel}
          onPress={onWallet}
          onLongPress={onWalletLongPress}
          badge={waiting > 0 || unread > 0}
        />
        <ToolbarButton icon="search" label={t('a11y_address_bar')} onPress={onSearch} />
        <ToolbarButton label={t('a11y_tab_count', { count })} onPress={onTabs} onLongPress={onTabsLongPress}>
          <View style={[styles.tabsBox, { borderColor: colors.textPrimary }]}>
            <Text style={[styles.tabsCount, { color: colors.textPrimary }]} allowFontScaling={false}>
              {count > 99 ? '∞' : count}
            </Text>
          </View>
        </ToolbarButton>
        <ToolbarButton icon="ellipsis-horizontal" label={t('a11y_more_options')} onPress={onMenu} testID="browser-menu-button" />
      </View>
    </View>
  )
}

export const BrowserToolbar = observer(BrowserToolbarBase)

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 21
  },
  row: {
    height: TOOLBAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around'
  },
  button: {
    width: 56,
    height: TOOLBAR_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabsBox: {
    minWidth: 22,
    height: 22,
    borderWidth: 1.8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  tabsCount: { fontSize: 12, fontWeight: '700' }
})
