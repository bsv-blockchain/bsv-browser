/**
 * What the icon before the site name opens (Brave-style): the site, and
 * whether the connection to it is private, in a bubble pointing back at the
 * icon. Above the bar when it sits at the bottom, below it when at the top.
 * Site settings is one tap further.
 */
import React from 'react'
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native'
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'

export type SiteInfoAnchor = { x: number; y: number; width: number; height: number }

const ARROW = 10
const GAP = 8

export function SiteInfoPopover({
  anchor,
  host,
  secure,
  isPrivate,
  below,
  onClose,
  onSiteSettings
}: {
  /** the icon's frame in the window; null hides the bubble */
  anchor: SiteInfoAnchor | null
  host: string
  secure: boolean
  isPrivate: boolean
  /** the bar is at the top: open downwards */
  below: boolean
  onClose: () => void
  onSiteSettings: () => void
}) {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const reduced = useReducedMotion()
  const { height: screenH } = useWindowDimensions()
  if (!anchor) return null

  const tint = secure ? colors.success : colors.warning
  const title = secure ? t('site_info_secure_title') : t('site_info_insecure_title')
  const body = secure ? t('site_info_secure_body') : t('site_info_insecure_body')
  const card = isDark ? colors.backgroundTertiary : colors.backgroundElevated
  const arrowLeft = anchor.x + anchor.width / 2 - spacing.md - ARROW

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <Animated.View
        entering={reduced ? undefined : FadeIn.duration(140)}
        exiting={FadeOut.duration(100)}
        style={[
          styles.wrap,
          below ? { top: anchor.y + anchor.height + GAP } : { bottom: screenH - anchor.y + GAP }
        ]}
        accessibilityViewIsModal
      >
        {below ? (
          <View style={[styles.arrow, styles.arrowUp, { left: arrowLeft, backgroundColor: card }]} />
        ) : null}
        <View
          style={[
            styles.card,
            {
              backgroundColor: card,
              // floats over the page, so it keeps a lift
              boxShadow: isDark ? '0 12px 32px rgba(0,0,0,0.6)' : '0 12px 32px rgba(0,0,0,0.18)'
            }
          ]}
        >
          <Text style={[styles.host, { color: colors.textPrimary }]} numberOfLines={1} accessibilityRole="header">
            {host}
          </Text>
          <View style={styles.status}>
            <Ionicons name={secure ? 'lock-closed' : 'information-circle'} size={22} color={tint} />
            <View style={styles.statusText}>
              <Text style={[styles.statusTitle, { color: tint }]}>{title}</Text>
              <Text style={[styles.statusBody, { color: colors.textSecondary }]}>{body}</Text>
            </View>
          </View>
          {isPrivate ? (
            <View style={styles.status}>
              <Ionicons name="eye-off-outline" size={22} color={colors.textPrimary} />
              <View style={styles.statusText}>
                <Text style={[styles.statusTitle, { color: colors.textPrimary }]}>{t('private_tab')}</Text>
                <Text style={[styles.statusBody, { color: colors.textSecondary }]}>{t('site_info_private_body')}</Text>
              </View>
            </View>
          ) : null}
          <TouchableOpacity
            onPress={() => {
              onClose()
              onSiteSettings()
            }}
            style={[styles.settings, { backgroundColor: colors.fill }]}
            accessibilityRole="button"
          >
            <Ionicons name="options-outline" size={18} color={colors.textPrimary} />
            <Text style={[styles.settingsText, { color: colors.textPrimary }]}>{t('site_settings')}</Text>
          </TouchableOpacity>
        </View>
        {!below ? (
          <View style={[styles.arrow, styles.arrowDown, { left: arrowLeft, backgroundColor: card }]} />
        ) : null}
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md },
  card: { borderRadius: radii.lg + 4, padding: spacing.xl, gap: spacing.lg },
  host: { ...typography.title3 },
  status: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  statusText: { flex: 1, gap: 4 },
  statusTitle: { ...typography.body, fontWeight: '500' },
  statusBody: { ...typography.subhead },
  settings: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: radii.pill
  },
  settingsText: { ...typography.subhead, fontWeight: '600' },
  // a small square turned 45°, half of it showing past the card's edge
  arrow: { position: 'absolute', width: ARROW * 2, height: ARROW * 2, transform: [{ rotate: '45deg' }], zIndex: 1 },
  arrowDown: { bottom: -ARROW + 2 },
  arrowUp: { top: -ARROW + 2 }
})
