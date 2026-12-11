/**
 * Messages' action menus: the "…" buttons and long presses. iOS shows its native action sheet; Android
 * shows the app's own action menu (the browser's ActionMenu, a Sheet). Same rules on both: destructive
 * items last and red, then Cancel. A screen that opens a menu mounts <MessagesMenuHost /> so the Android
 * sheet draws above it.
 */
import React from 'react'
import { ActionSheetIOS, Alert, Platform } from 'react-native'
import type { Ionicons } from '@expo/vector-icons'
import { ActionMenuHost, showActionMenu } from '@/components/browser/ActionMenu'
import i18n from '@/context/i18n/browserTranslations'

export interface MenuItem {
  key: string
  label: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  destructive?: boolean
  onPress: () => void
}

/** A quick pick shown above the list (a reaction). `label` is what is drawn, `name` what a screen reader says. */
export interface MenuChip { key: string; label: string; name: string; onPress: () => void }

export function MessagesMenuHost() {
  // only while its screen is on show: the wallet's tabs stay mounted behind each other
  return Platform.OS === 'android' ? <ActionMenuHost whileFocused /> : null
}

export function showMessagesMenu({ title, subtitle, chips = [], items }: { title?: string; subtitle?: string; chips?: MenuChip[]; items: MenuItem[] }) {
  // Destructive last, whatever order the caller gave (a stable sort).
  const ordered = [...items.filter(i => !i.destructive), ...items.filter(i => i.destructive)]
  if (Platform.OS === 'ios') {
    const picks: { onPress: () => void; destructive?: boolean; label: string }[] = [...chips.map(c => ({ label: c.label, onPress: c.onPress })), ...ordered]
    const destructive = picks.flatMap((p, i) => (p.destructive ? [i] : []))
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message: subtitle, options: [...picks.map(p => p.label), i18n.t('msg_cancel')], cancelButtonIndex: picks.length, destructiveButtonIndex: destructive.length ? destructive : undefined },
      // let the sheet finish closing before the pick opens an alert or another screen
      i => { if (picks[i]) setTimeout(picks[i].onPress, 150) }
    )
    return
  }
  showActionMenu({
    title: title ?? '',
    subtitle,
    chips: chips.map(c => ({ key: c.key, label: c.label, accessibilityLabel: c.name, onPress: c.onPress })),
    actions: ordered
  })
}

/** "Are you sure?" for something that can't be undone: Cancel, then the red action. */
export function confirmDestructive({ title, message, action, onConfirm }: { title: string; message?: string; action: string; onConfirm: () => void }) {
  Alert.alert(title, message, [
    { text: i18n.t('msg_cancel'), style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm }
  ])
}
