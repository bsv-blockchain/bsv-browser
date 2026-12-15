/**
 * Reactions: the pills under a message (count, highlighted when it's yours; tap toggles, touch and
 * hold shows who reacted), the add-reaction pill, the emoji picker sheet (search, Frequently used,
 * category tabs, a virtualised grid) and the "who reacted" sheet. `useReactionTools` holds the
 * picker and the sheet for a screen, so a message row only calls back.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewToken } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { Avatar, nameColour } from './Avatars'
import { EMOJI_GROUPS, emojiByGroup, nameOfEmoji, searchEmoji, type Emoji } from './core/emoji'
import { useMessages } from './messagesStore'
import type { NameKind } from './nameModel'
import { useFrequentEmoji } from './messagesPrefs'
import { emojiRows, headIndexes, type EmojiRowItem } from './spaceModel'
import { friendlyError } from './errors'

type IconName = React.ComponentProps<typeof Ionicons>['name']

const GROUP_ICON: Record<string, IconName> = {
  frequent: 'time-outline',
  smileys: 'happy-outline',
  people: 'hand-left-outline',
  nature: 'leaf-outline',
  food: 'fast-food-outline',
  travel: 'car-outline',
  activities: 'basketball-outline',
  objects: 'bulb-outline',
  symbols: 'heart-outline',
  flags: 'flag-outline'
}

const VIEWABILITY = { itemVisiblePercentThreshold: 60 }
const CELL = 44
const HEAD = 36

// ── Pills ───────────────────────────────────────────────────────────────────

export const ReactionPills = React.memo(function ReactionPills({ reactions, me, onToggle, onWho, onAdd }: { reactions: Record<string, string[]>; me?: string; onToggle: (emoji: string) => void; onWho: (emoji: string) => void; onAdd: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const entries = Object.entries(reactions).filter(([, people]) => people.length > 0)
  if (!entries.length) return null
  return (
    <View style={styles.pills}>
      {entries.map(([emoji, people]) => {
        const mine = !!me && people.includes(me)
        return (
          <Pressable
            key={emoji}
            onPress={() => onToggle(emoji)}
            onLongPress={() => onWho(emoji)}
            delayLongPress={350}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            accessibilityRole="button"
            accessibilityLabel={`${t('msg_reaction_label', { emoji, count: people.length })}${mine ? `. ${t('msg_reaction_yours')}` : ''}`}
            accessibilityState={{ selected: mine }}
            accessibilityActions={[{ name: 'who', label: t('msg_who_reacted') }]}
            onAccessibilityAction={() => onWho(emoji)}
            style={[styles.pill, { backgroundColor: mine ? colors.fillSecondary : colors.fillTertiary, borderColor: mine ? colors.textPrimary : 'transparent' }]}
          >
            <Text style={styles.pillEmoji} importantForAccessibility="no" maxFontSizeMultiplier={1.4}>{emoji}</Text>
            <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: mine ? '700' : '500', fontVariant: ['tabular-nums'] }]} importantForAccessibility="no" maxFontSizeMultiplier={1.4}>{people.length}</Text>
          </Pressable>
        )
      })}
      <Pressable onPress={onAdd} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} accessibilityRole="button" accessibilityLabel={t('msg_add_reaction')} style={[styles.pill, { backgroundColor: colors.fillTertiary, borderColor: 'transparent' }]}>
        <Ionicons name="happy-outline" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  )
})

// ── Picker ──────────────────────────────────────────────────────────────────

const asEmoji = (emoji: string): Emoji => ({ emoji, group: 'smileys', name: '' })

const EmojiCell = React.memo(function EmojiCell({ emoji, onPick }: { emoji: Emoji; onPick: (emoji: string) => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const name = emoji.name || nameOfEmoji(emoji.emoji) || emoji.emoji
  return (
    <Pressable onPress={() => onPick(emoji.emoji)} accessibilityRole="button" accessibilityLabel={`${t('msg_react_with', { emoji: name })}`} style={({ pressed }) => [styles.cell, pressed && { backgroundColor: colors.fillSecondary }]}>
      <Text style={styles.cellEmoji} importantForAccessibility="no">{emoji.emoji}</Text>
    </Pressable>
  )
})

export function EmojiPickerSheet({ visible, frequent, onPick, onClose }: { visible: boolean; frequent: string[]; onPick: (emoji: string) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [query, setQuery] = useState('')
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState('frequent')
  const [reduced, setReduced] = useState(false)
  const list = useRef<FlatList<EmojiRowItem>>(null)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced)
  }, [])
  const perRow = Math.max(5, Math.floor((width - spacing.lg * 2) / CELL) || 8)
  const q = query.trim()
  const rows = useMemo<EmojiRowItem[]>(() => {
    if (!visible) return []
    if (q) return emojiRows([{ id: 'search', title: '', emoji: searchEmoji(q) }], perRow)
    const byGroup = emojiByGroup()
    return emojiRows(
      [
        { id: 'frequent', title: t('msg_emoji_frequent'), emoji: frequent.map(asEmoji) },
        ...EMOJI_GROUPS.map(g => ({ id: g, title: t(`msg_emoji_${g}`), emoji: byGroup.get(g) ?? [] }))
      ],
      perRow
    )
  }, [visible, q, perRow, frequent, t])
  const heads = useMemo(() => headIndexes(rows), [rows])
  const offsets = useMemo(() => {
    const out: number[] = []
    let at = 0
    for (const r of rows) {
      out.push(at)
      at += r.kind === 'head' ? HEAD : CELL
    }
    return out
  }, [rows])

  // The tab follows what is at the top of the list.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems[0]?.item as EmojiRowItem | undefined
    if (first) setActive(first.group)
  }, [])

  const renderItem = useCallback(
    ({ item }: { item: EmojiRowItem }) =>
      item.kind === 'head' ? (
        <Text style={[typography.footnote, styles.head, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>{item.title}</Text>
      ) : (
        <View style={styles.gridRow}>
          {item.emoji.map(e => <EmojiCell key={e.emoji} emoji={e} onPick={onPick} />)}
        </View>
      ),
    [colors.textSecondary, onPick]
  )

  const tabs = ['frequent', ...EMOJI_GROUPS]
  return (
    <Sheet visible={visible} onClose={onClose} title={t('msg_add_reaction')} heightPercent={0.72}>
      <View style={styles.body} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        <View style={[styles.search, { backgroundColor: colors.fillSecondary }]}>
          <Ionicons name="search" size={16} color={colors.textSecondary} />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('msg_emoji_search')} placeholderTextColor={colors.textTertiary} autoCorrect={false} autoCapitalize="none" returnKeyType="search" accessibilityLabel={t('msg_emoji_search')} style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: spacing.sm }]} />
        </View>
        {!q && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
            {tabs.map(g => (
              <Pressable
                key={g}
                onPress={() => {
                  setActive(g)
                  const at = heads[g]
                  if (at !== undefined) list.current?.scrollToOffset({ offset: offsets[at], animated: !reduced })
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active === g }}
                accessibilityLabel={g === 'frequent' ? t('msg_emoji_frequent') : t(`msg_emoji_${g}`)}
                style={[styles.tab, active === g && { borderBottomColor: colors.textPrimary }]}
              >
                <Ionicons name={GROUP_ICON[g]} size={22} color={active === g ? colors.textPrimary : colors.textSecondary} />
              </Pressable>
            ))}
          </ScrollView>
        )}
        {rows.length === 0 && q ? (
          <EmptyState compact art={<NoMatchArt scale={0.7} />} title={t('msg_emoji_none')} />
        ) : (
          <FlatList
            ref={list}
            data={rows}
            keyExtractor={r => r.key}
            renderItem={renderItem}
            getItemLayout={(_, i) => ({ length: rows[i]?.kind === 'head' ? HEAD : CELL, offset: offsets[i] ?? 0, index: i })}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={7}
            removeClippedSubviews
            keyboardShouldPersistTaps="handled"
            onViewableItemsChanged={onViewable}
            viewabilityConfig={VIEWABILITY}
            style={styles.grid}
            contentContainerStyle={{ paddingBottom: spacing.xxxl }}
            accessibilityLabel={t('msg_add_reaction')}
          />
        )}
      </View>
    </Sheet>
  )
}

// ── Who reacted ─────────────────────────────────────────────────────────────

function WhoSheet({ who, nameOf, kindOf, avatarOf, me, onClose }: { who: { emoji: string; people: string[] } | null; nameOf: (k: string) => string; kindOf?: (k: string) => NameKind; avatarOf: (k: string) => string | undefined; me?: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const names = who ? who.people.map(p => (p === me ? t('msg_you') : nameOf(p))) : []
  return (
    <Sheet visible={!!who} onClose={onClose} title={who ? `${who.emoji} ${who.people.length}` : ''} fitContent heightPercent={0.6}>
      {who && (
        <ScrollView contentContainerStyle={styles.who} accessibilityLabel={t('msg_reacted_with', { names: names.join(', '), emoji: nameOfEmoji(who.emoji) ?? who.emoji })}>
          {who.people.map(p => (
            <View key={p} style={styles.whoRow}>
              <Avatar person={p} me={me} avatarUrl={avatarOf(p)} size={36} />
              <Text style={[typography.headline, { color: p === me ? colors.textPrimary : nameColour(kindOf?.(p), colors), flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{p === me ? t('msg_you') : nameOf(p)}</Text>
            </View>
          ))}
        </ScrollView>
      )}
    </Sheet>
  )
}

// ── One screen's tools ──────────────────────────────────────────────────────

export function useReactionTools(chat: string | undefined, people: { nameOf: (k: string) => string; kindOf?: (k: string) => NameKind; avatarOf: (k: string) => string | undefined }) {
  const { messenger, snapshot } = useMessages()
  const me = snapshot.me?.w
  const { frequent, note } = useFrequentEmoji(me)
  // `n` counts openings: each opening mounts a fresh picker (empty search, first tab)
  const [picker, setPicker] = useState<{ id: string | null; n: number }>({ id: null, n: 0 })
  const pickFor = picker.id
  const setPickFor = useCallback((id: string | null) => setPicker(p => ({ id, n: id ? p.n + 1 : p.n })), [])
  const [who, setWho] = useState<{ emoji: string; people: string[] } | null>(null)

  const toggle = useCallback(
    (id: string, emoji: string) => {
      if (!messenger || !chat) return
      haptics.tap()
      void messenger.react(chat, id, emoji).catch(error => showToast(friendlyError(error), { type: 'error' }))
    },
    [messenger, chat]
  )
  const pick = useCallback(
    (emoji: string) => {
      const id = pickFor
      setPickFor(null)
      if (!id) return
      note(emoji)
      toggle(id, emoji)
    },
    [pickFor, note, toggle, setPickFor]
  )
  const showWho = useCallback((emoji: string, people: string[]) => {
    haptics.tap()
    setWho({ emoji, people })
  }, [])

  const element = (
    <>
      <EmojiPickerSheet key={picker.n} visible={pickFor !== null} frequent={frequent} onPick={pick} onClose={() => setPickFor(null)} />
      <WhoSheet who={who} nameOf={people.nameOf} kindOf={people.kindOf} avatarOf={people.avatarOf} me={me} onClose={() => setWho(null)} />
    </>
  )
  return { frequent, toggle, openPicker: setPickFor, showWho, element }
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28, paddingHorizontal: 10, borderRadius: radii.pill, borderWidth: 1 },
  pillEmoji: { fontSize: 14 },
  body: { flex: 1, paddingHorizontal: spacing.lg },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radii.md },
  tabs: { gap: spacing.xs, paddingVertical: spacing.xs },
  tab: { minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  grid: { flex: 1 },
  head: { height: HEAD, lineHeight: HEAD, fontWeight: '600' },
  gridRow: { flexDirection: 'row', height: CELL },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: radii.sm },
  cellEmoji: { fontSize: 28 },
  who: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xs },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 }
})
