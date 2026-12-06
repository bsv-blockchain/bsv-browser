/**
 * The page a private tab opens on (Brave's pattern): a calm, dark page in
 * both themes, saying plainly what isn't kept and what still is, so private
 * tabs feel different from normal ones at a glance. No favourites or stats:
 * nothing here suggests the tab is being watched.
 */
import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import browserPrefsStore from '@/stores/browserPrefsStore'

const BG = '#121316'
const INK = '#F2F3F5'
const SUB = 'rgba(242,243,245,0.66)'
const CARD = 'rgba(255,255,255,0.06)'
const RIM = 'rgba(255,255,255,0.10)'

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
          <Ionicons name="eye-off-outline" size={34} color={INK} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {t('private_home_title')}
        </Text>
        <Text style={styles.body}>{t('private_home_body')}</Text>
        <View style={styles.card}>
          <Point icon="trash-outline" title={t('private_not_saved_title')} body={t('private_not_saved_body')} />
          <View style={styles.divider} />
          <Point icon="bookmark-outline" title={t('private_still_saved_title')} body={t('private_still_saved_body')} />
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
      </ScrollView>
    </Animated.View>
  )
}

export const PrivateHome = observer(PrivateHomeBase)

const styles = StyleSheet.create({
  root: { backgroundColor: BG, zIndex: 2 },
  mark: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: CARD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: RIM,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl
  },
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
    borderRadius: 18,
    backgroundColor: CARD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: RIM
  },
  point: { flexDirection: 'row', gap: spacing.md },
  pointTitle: { color: INK, ...typography.headline },
  pointBody: { color: SUB, ...typography.subhead, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: RIM, marginVertical: spacing.md }
})
