/**
 * What Messages shows, picked from its title, as in Slack: the header names the open view
 * ("Direct messages", "Threads" or a workspace) with a chevron, and a dot when another view has
 * something unread. Tapping it opens a sheet with every view and its unread count (a dot for a
 * workspace; a clock for one still waiting to let you in), the open one ticked, then Start a
 * workspace and Join with a link.
 */
import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { SpaceTile } from './Avatars'
import type { Chip } from './spaceModel'

function useChipLabel() {
  const { t } = useTranslation()
  return (chip: Chip) => (chip.kind === 'dms' ? t('msg_direct_messages') : chip.kind === 'threads' ? t('msg_threads') : chip.label ?? '')
}

/** Something to look at in a view: unread messages, or someone asking to join a workspace. */
const needsYou = (chip: Chip) => chip.unread > 0 || chip.attention

/** The header's title: the open view's name, a chevron, and a dot while another view has news. */
export function SwitcherTitle({ chips, active, onPress }: { chips: Chip[]; active: string; onPress: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const labelOf = useChipLabel()
  const chip = chips.find(c => c.id === active) ?? chips[0]
  const elsewhere = chips.some(c => c.id !== chip?.id && needsYou(c))
  if (!chip) return null
  const label = labelOf(chip)
  return (
    <Pressable
      onPress={() => { haptics.tap(); onPress() }}
      accessibilityRole="button"
      accessibilityLabel={[label, elsewhere ? t('msg_unread_elsewhere') : ''].filter(Boolean).join('. ')}
      accessibilityHint={t('msg_switch_hint')}
      hitSlop={8}
      style={({ pressed }) => [styles.title, pressed && { opacity: 0.6 }]}
    >
      {chip.kind === 'workspace' && <SpaceTile kind="workspace" id={chip.id} name={label} icon={chip.icon} size={24} />}
      <Text style={[typography.headline, { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{label}</Text>
      <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
      {elsewhere && <View style={[styles.dot, { backgroundColor: colors.info }]} />}
    </Pressable>
  )
}

function SwitcherRow({ chip, selected, onPress }: { chip: Chip; selected: boolean; onPress: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const label = useChipLabel()(chip)
  const count = chip.unread > 99 ? '99+' : String(chip.unread)
  // the dot also stands for someone asking to join, which a screen reader is told too
  const spoken = [label, chip.unread > 0 ? t('msg_unread_count', { count: chip.unread }) : '', chip.attention ? t('msg_someone_asks_to_join') : '', chip.waiting ? t('msg_waiting_preview') : ''].filter(Boolean).join('. ')
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={spoken}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.fillSecondary : selected ? colors.fillTertiary : 'transparent' }]}
    >
      <View style={styles.lead}>
        {chip.kind === 'workspace'
          ? <SpaceTile kind="workspace" id={chip.id} name={label} icon={chip.icon} size={32} />
          : <Ionicons name={chip.kind === 'dms' ? 'chatbubble-outline' : 'chatbubbles-outline'} size={22} color={colors.textPrimary} />}
      </View>
      <Text style={[typography.body, { flex: 1, color: colors.textPrimary, fontWeight: needsYou(chip) ? '700' : '400' }, chip.waiting && { opacity: 0.6 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{label}</Text>
      {chip.waiting && <Ionicons name="time-outline" size={16} color={colors.textSecondary} />}
      {chip.kind !== 'workspace' && chip.unread > 0 && (
        <View style={[styles.count, { backgroundColor: colors.textPrimary }]}>
          <Text style={[styles.countText, { color: colors.background }]} importantForAccessibility="no">{count}</Text>
        </View>
      )}
      {chip.kind === 'workspace' && needsYou(chip) && <View style={[styles.dot, { backgroundColor: colors.info }]} />}
      {selected && <Ionicons name="checkmark" size={20} color={colors.textPrimary} />}
    </Pressable>
  )
}

function ActionRow({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.fillSecondary : 'transparent' }]}>
      <View style={styles.lead}><Ionicons name={icon} size={22} color={colors.textSecondary} /></View>
      <Text style={[typography.body, { flex: 1, color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{label}</Text>
    </Pressable>
  )
}

/** Every view, then starting or joining a workspace. Picking one closes the sheet. */
export function SwitcherSheet({ visible, chips, active, onSelect, onStart, onJoin, onClose }: {
  visible: boolean
  chips: Chip[]
  active: string
  onSelect: (id: string) => void
  onStart: () => void
  onJoin: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  // The sheet stops at 75% of the screen (its handle takes the top of that), so the list scrolls
  // within what is left: a fixed height would push Join with a link out of reach on a small phone,
  // in landscape or with large text.
  const listMax = Math.max(160, Math.min(520, height * 0.75 - 32))
  const views = chips.filter(c => c.kind !== 'workspace')
  const spaces = chips.filter(c => c.kind === 'workspace')
  // let the sheet close before the next screen opens
  const then = (run: () => void) => () => { onClose(); setTimeout(run, 200) }
  return (
    <Sheet visible={visible} onClose={onClose} fitContent>
      <ScrollView style={{ maxHeight: listMax }} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, spacing.md) }}>
        {views.map(c => <SwitcherRow key={c.id} chip={c} selected={c.id === active} onPress={() => { if (c.id !== active) haptics.tap(); onSelect(c.id); onClose() }} />)}
        <Text style={[typography.sectionHeader, styles.heading, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{t('msg_workspaces_heading')}</Text>
        {spaces.map(c => <SwitcherRow key={c.id} chip={c} selected={c.id === active} onPress={() => { if (c.id !== active) haptics.tap(); onSelect(c.id); onClose() }} />)}
        <ActionRow icon="add-circle-outline" label={t('msg_start_workspace')} onPress={then(onStart)} />
        <ActionRow icon="link-outline" label={t('msg_join_with_link')} onPress={then(onJoin)} />
      </ScrollView>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, maxWidth: '100%', paddingHorizontal: spacing.xs, minHeight: 44 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg, borderRadius: 12, marginHorizontal: spacing.sm },
  lead: { width: 32, alignItems: 'center' },
  heading: { marginTop: spacing.md, marginBottom: spacing.xs, marginHorizontal: spacing.xl },
  count: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 11, fontWeight: '700' }
})
