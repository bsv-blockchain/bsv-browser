/**
 * The page a private tab opens on (Brave's pattern): a calm, dark page in
 * both themes, saying plainly what isn't kept and what still is, so private
 * tabs feel different from normal ones at a glance. No favourites or stats:
 * nothing here suggests the tab is being watched. It also says what private
 * browsing can't hide (sites, the network, a site the wallet is connected to),
 * and closes every private tab in one tap.
 */
import React from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { darkColors, radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import browserPrefsStore from '@/stores/browserPrefsStore'
import tabStore from '@/stores/TabStore'
import { PrivateMark } from '@/components/art/StatusArt'

// Dark in both themes, so the dark tokens whatever the app's theme is.
const BG = darkColors.canvasBase
const INK = darkColors.textPrimary
const SUB = darkColors.textSecondary
const CARD = darkColors.fillTertiary
const RIM = darkColors.separator

function Point({
  icon,
  title,
  body
}: {
  icon: React.ComponentProps<typeof Ionicons>['name']
  title: string
  body: string
}) {
  return (
    <View style={styles.point}>
      <Ionicons name={icon} size={20} color={INK} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.pointTitle}>{title}</Text>
        <Text style={styles.pointBody}>{body}</Text>
      </View>
    </View>
  )
}

function PrivateHomeBase({ topInset, bottomInset }: { topInset: number; bottomInset: number }) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const { lockPrivateTabs, closePrivateOnLeave } = browserPrefsStore.prefs
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(220)} style={[StyleSheet.absoluteFill, styles.root]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topInset + spacing.xxxl, paddingBottom: bottomInset + spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.mark}>
          <PrivateMark ink={INK} ring={RIM} fill={CARD} />
        </View>
        <BalancedText style={styles.title} accessibilityRole="header">
          {t('private_home_title')}
        </BalancedText>
        <BalancedText style={styles.body}>{t('private_home_body')}</BalancedText>
        <View style={styles.card}>
          <Point icon="trash-outline" title={t('private_not_saved_title')} body={t('private_not_saved_body')} />
          <View style={styles.divider} />
          <Point icon="bookmark-outline" title={t('private_still_saved_title')} body={t('private_still_saved_body')} />
          <View style={styles.divider} />
          <Point icon="eye-outline" title={t('private_visible_title')} body={t('private_visible_body')} />
          {lockPrivateTabs || closePrivateOnLeave ? (
            <>
              <View style={styles.divider} />
              <Point
                icon="lock-closed-outline"
                title={closePrivateOnLeave ? t('private_close_on_leave') : t('private_lock')}
                body={closePrivateOnLeave ? t('private_closes_body') : t('private_lock_subtitle')}
              />
            </>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.closeAll}
          onPress={() => {
            for (const tab of tabStore.tabs.filter(x => x.isPrivate)) tabStore.closeTab(tab.id)
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Ionicons name="close-circle-outline" size={18} color={INK} />
          <Text style={styles.closeAllText}>{t('private_close_all')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </Animated.View>
  )
}

export const PrivateHome = observer(PrivateHomeBase)

const styles = StyleSheet.create({
  root: { backgroundColor: BG, zIndex: 2 },
  mark: { marginBottom: spacing.xl },
  title: { color: INK, fontSize: 26, lineHeight: 31, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  body: {
    color: SUB,
    ...typography.body,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginHorizontal: spacing.xxl
  },
  card: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xxl,
    padding: spacing.lg,
    borderRadius: radii.xl,
    backgroundColor: CARD
  },
  point: { flexDirection: 'row', gap: spacing.md },
  pointTitle: { color: INK, ...typography.headline },
  pointBody: { color: SUB, ...typography.subhead, marginTop: 2 },
  closeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
    minHeight: 44,
    borderRadius: radii.pill,
    backgroundColor: CARD
  },
  closeAllText: { color: INK, ...typography.subhead, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: RIM, marginVertical: spacing.md }
})
