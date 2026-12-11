/**
 * One action menu for every item — Raycast's action panel, on a long press:
 * a bookmark, a history entry, a tab or a start-page tile all offer the same
 * kind of list (Open, Open in new tab, Copy link, Share, Pin, Delete…).
 *
 *   showActionMenu({ title, subtitle, actions })
 *
 * <ActionMenuHost /> is mounted once by the Browser screen. Built on the
 * toolbox Sheet so it looks and behaves like every other sheet, on both
 * platforms (the native iOS action sheet has no Android equivalent with more
 * than three choices).
 */
import React, { useCallback, useEffect, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { Share } from 'react-native'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'

export interface MenuAction {
  key: string
  label: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  destructive?: boolean
  onPress: () => void
}

interface MenuRequest {
  title: string
  subtitle?: string
  /** A picture of the item beside the title (a tab's page), so you can see what you're acting on. */
  preview?: React.ReactNode
  /** A row of quick picks above the list (reaction emoji in Messages). Each is a 44pt target. */
  chips?: { key: string; label: string; accessibilityLabel: string; onPress: () => void }[]
  actions: MenuAction[]
}

// Mounted hosts, newest last. A screen that covers the app (the tabs screen)
// mounts its own host so its menus draw above it and stay inside its
// accessibility-modal subtree; the newest host gets the menu.
const hosts: ((req: MenuRequest) => void)[] = []

export function showActionMenu(req: MenuRequest) {
  haptics.tap()
  hosts[hosts.length - 1]?.(req)
}

/** The actions every link-shaped item shares: copy and share. */
export function linkActions(url: string): MenuAction[] {
  const t = i18n.t.bind(i18n)
  return [
    {
      key: 'copy',
      label: t('action_copy_link'),
      icon: 'copy-outline',
      onPress: () => {
        Clipboard.setStringAsync(url)
          .then(() => showToast(t('copied'), { type: 'success' }))
          .catch(() => {})
      }
    },
    {
      key: 'share',
      label: t('share'),
      icon: 'share-outline',
      onPress: () => {
        Share.share({ message: url }).catch(() => {})
      }
    }
  ]
}

/**
 * `whileFocused`: for a host on a screen that stays mounted behind others (a wallet tab). It takes
 * menus only while its screen is on show, so a host on another tab can't take them out of sight.
 */
export function ActionMenuHost({ whileFocused = false }: { whileFocused?: boolean } = {}) {
  const { colors } = useTheme()
  const [req, setReq] = useState<MenuRequest | null>(null)
  const [visible, setVisible] = useState(false)

  const register = useCallback(() => {
    const open = (next: MenuRequest) => {
      setReq(next)
      setVisible(true)
    }
    hosts.push(open)
    return () => {
      const i = hosts.indexOf(open)
      if (i >= 0) hosts.splice(i, 1)
    }
  }, [])
  useEffect(() => (whileFocused ? undefined : register()), [whileFocused, register])
  useFocusEffect(useCallback(() => (whileFocused ? register() : undefined), [whileFocused, register]))

  const close = () => setVisible(false)

  return (
    <Sheet visible={visible} onClose={close} fitContent>
      {req ? (
        <View style={styles.body}>
          <View style={[styles.head, req.preview ? styles.headWithPreview : null]}>
            {req.preview ? (
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                {req.preview}
              </View>
            ) : null}
            <View style={styles.headText}>
              <Text
                style={[styles.title, { color: colors.textPrimary }]}
                numberOfLines={2}
                accessibilityRole="header"
              >
                {req.title}
              </Text>
              {req.subtitle ? (
                <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                  {req.subtitle}
                </Text>
              ) : null}
            </View>
          </View>
          {req.chips ? (
            <View style={styles.chips}>
              {req.chips.map(chip => (
                <Pressable
                  key={chip.key}
                  accessibilityRole="button"
                  accessibilityLabel={chip.accessibilityLabel}
                  onPress={() => {
                    close()
                    setTimeout(chip.onPress, 180)
                  }}
                  style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? colors.fillSecondary : colors.fillTertiary }]}
                >
                  <Text style={styles.chipText} maxFontSizeMultiplier={1.4}>{chip.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <GroupedSection>
            {req.actions.map((a, i) => (
              <ListRow
                key={a.key}
                label={a.label}
                icon={a.icon}
                destructive={a.destructive}
                iconColor={a.destructive ? colors.error : undefined}
                showChevron={false}
                isLast={i === req.actions.length - 1}
                onPress={() => {
                  close()
                  // let the sheet start closing before the action opens anything else
                  setTimeout(a.onPress, 180)
                }}
              />
            ))}
          </GroupedSection>
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { paddingBottom: spacing.xl },
  head: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  headWithPreview: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headText: { flex: 1 },
  title: { ...typography.headline },
  subtitle: { ...typography.footnote, marginTop: 2 },
  chips: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  chip: { minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 24 }
})
