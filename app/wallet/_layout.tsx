/**
 * The wallet: Browser, Messages, Activity, Contacts, Settings, with Ionicons outline glyphs.
 *
 *   Browser               a button, not a screen: back to the Browser's open tab
 *   /wallet/messages      end-to-end encrypted chats (a chat is /messages/<id>)
 *   /wallet               Activity: balance, Pay / Get paid, the Collectibles row and every payment
 *   /wallet/contacts      saved people
 *   /wallet/settings      this profile's settings, with the security check-up on top
 *   /wallet/collectibles  1Sat Ordinals, opened from Activity (a collection is /collectibles/<id>)
 *   /wallet/activity      forwards to /wallet, for old links
 *
 * `/wallet` is the address the Browser pushes, so every existing link lands on Activity; the
 * Browser's Wallet button reopens the tab last shown instead (lastWalletTabPath). Leaving: the
 * Browser button, Android's back from any tab, or a swipe right from the screen's left edge
 * (iOS's own back swipe; on Android a pan here, since the stack has no swipe there).
 *
 * While any tab is open, payment requests are checked once a minute (as desktop's dashboard
 * does), and Activity carries a small count of requests waiting.
 */
import React, { useMemo } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { WALLET_TABS, rememberWalletTab } from '@/components/wallet/walletTabs'
import { leaveWallet } from '@/components/wallet/BackToBrowserButton'
import { usePaymentRequests } from '@bsv/expo-wallet-toolbox/ui/hooks/usePaymentRequests'
import { useMessages } from '@/components/wallet/messages/messagesStore'

// Activity is where /wallet lands, though Browser and Messages sit before it in the bar.
export const unstable_settings = { initialRouteName: 'index' }

/** A swipe right that starts at the left edge, on Android (iOS has the stack's own back swipe). */
function useEdgeSwipe() {
  return useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS === 'android')
        .runOnJS(true)
        .hitSlop({ left: 0, width: 32 })
        .activeOffsetX(16)
        .failOffsetY([-16, 16])
        .onEnd(e => {
          if (e.translationX > 64 || e.velocityX > 600) leaveWallet()
        }),
    []
  )
}

export default function WalletTabsLayout() {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const { requests } = usePaymentRequests({ poll: true })
  const waiting = requests.length
  // Unread messages and chat requests: a count on the Messages tab.
  const unread = useMessages().snapshot.unread

  const edgeSwipe = useEdgeSwipe()

  return (
    <GestureDetector gesture={edgeSwipe}>
    <View style={styles.fill}>
    <Tabs
      // Android back from any tab leaves the wallet, as the Browser button and the edge swipe do.
      backBehavior="none"
      screenListeners={({ route }) => ({ focus: () => rememberWalletTab(route.name) })}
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
          listeners={
            tab.name === 'browser'
              ? {
                  tabPress: e => {
                    e.preventDefault()
                    leaveWallet()
                  }
                }
              : undefined
          }
        />
      ))}
      {/* Opened from Activity, not the bar; /wallet/activity only forwards. */}
      <Tabs.Screen name="collectibles" options={{ href: null }} />
      <Tabs.Screen name="activity" options={{ href: null }} />
    </Tabs>
    </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  label: { ...typography.caption2, fontWeight: '600' },
  badge: { fontSize: 11, fontWeight: '700' }
})
