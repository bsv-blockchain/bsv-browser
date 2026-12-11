/**
 * The wallet: five tabs, as desktop's navigation (Wallet, Activity, Messages, Contacts,
 * Settings) with its Ionicons outline glyphs. Collectibles is part of the Wallet tab (a row
 * there opens it), so it has no tab of its own.
 *
 *   /wallet               Wallet: balance, Pay / Get paid, a short "Recent activity"
 *   /wallet/activity      the full activity list (search, filters, CSV export)
 *   /wallet/messages      end-to-end encrypted chats (a chat is /messages/<id>)
 *   /wallet/contacts      saved people
 *   /wallet/collectibles  1Sat Ordinals, grouped into collections, opened from the Wallet tab (a collection is /collectibles/<id>)
 *   /wallet/settings      wallet settings, with the security check-up on top
 *
 * `/wallet` is still the one address the Browser pushes (address bar, start page,
 * menu), so every existing link lands on the Wallet tab. `/transactions` forwards to
 * the Activity tab. The bar is solid, like the Browser's own toolbar (chromeSolid),
 * with a hairline on top; the selected tab is ink and the rest secondary.
 *
 * While any tab is open, payment requests are checked once a minute (as desktop's
 * dashboard does), and the Wallet tab carries a small count of requests waiting.
 */
import React from 'react'
import { StyleSheet } from 'react-native'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { WALLET_TABS } from '@/components/wallet/walletTabs'
import { usePaymentRequests } from '@bsv/expo-wallet-toolbox/ui/hooks/usePaymentRequests'
import { useMessages } from '@/components/wallet/messages/messagesStore'

export default function WalletTabsLayout() {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const { requests } = usePaymentRequests({ poll: true })
  const waiting = requests.length
  // Unread messages and chat requests: a count on the Messages tab.
  const unread = useMessages().snapshot.unread

  return (
    <Tabs
      // Android back from any tab returns to the Wallet tab first, then leaves the wallet.
      backBehavior="firstRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.textPrimary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: styles.label,
        tabBarStyle: {
          backgroundColor: colors.chromeSolid,
          borderTopColor: colors.separator,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
          shadowOpacity: 0
        },
        sceneStyle: { backgroundColor: colors.canvasBase }
      }}
    >
      {WALLET_TABS.map(tab => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.labelKey),
            tabBarAccessibilityLabel:
              tab.name === 'index' && waiting > 0
                ? `${t(tab.labelKey)}, ${waiting === 1 ? t('home_requests_waiting_one') : t('home_requests_waiting', { count: waiting })}`
                : t(tab.labelKey),
            ...(tab.name === 'index' && waiting > 0
              ? {
                  tabBarBadge: waiting,
                  tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.textOnAccent, ...styles.badge }
                }
              : {}),
            ...(tab.name === 'messages' && unread > 0
              ? {
                  tabBarBadge: unread > 99 ? '99+' : unread,
                  tabBarBadgeStyle: { backgroundColor: colors.textPrimary, color: colors.background, ...styles.badge },
                  tabBarAccessibilityLabel: `${t(tab.labelKey)}, ${t('msg_badge_unread', { count: unread })}`
                }
              : {}),
            tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} size={size ?? 24} color={color} />
          }}
        />
      ))}
      {/* Opened from the Wallet tab, not the bar. */}
      <Tabs.Screen name="collectibles" options={{ href: null }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  label: { ...typography.caption2, fontWeight: '600' },
  badge: { fontSize: 11, fontWeight: '700' }
})
