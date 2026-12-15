/**
 * Who someone is, from a tap on their name or face (a message, a member list, a chat's header): a small
 * sheet with their name and where it comes from (your contact, a certificate, themselves, or made from
 * their identifier), the full identifier with Copy, and "Name this person" (or Rename for a contact).
 * Naming them saves a contact, so that name wins everywhere. The same sheet opens straight on naming
 * from a DM's "Not in your contacts" banner.
 *
 * A custom photo isn't offered: the contacts store keeps only a cached photo the identity refresh
 * replaces, and this build has no photo picker.
 *
 * Use: `const sheet = usePersonSheet(people)`, call `sheet.openPerson(key)` or `sheet.namePerson(key)`,
 * and render `sheet.element` last in the screen (the sheet is drawn over it).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useContactsStore } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactsStore'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Avatar, nameColour } from './Avatars'
import { useMessagesSelector } from './messagesStore'
import { contactsChanged, type People } from './names'
import type { NameKind } from './nameModel'
import { Field } from './SpaceFrame'
import { InCommon } from './InCommon'

const MONO = 'Courier'
/** As long as a contact's name may be on the Contacts screens. */
const CONTACT_NAME_MAX = 80

const NOTE: Record<NameKind, string> = {
  generated: 'msg_name_generated_note',
  chosen: 'msg_name_chosen_note',
  certified: 'msg_name_certified_note',
  contact: 'msg_name_contact_note'
}

type Open = { person: string; mode: 'about' | 'name'; fromAbout: boolean }

export function usePersonSheet(people: People) {
  const me = useMessagesSelector(s => s.me?.w)
  const meRef = useRef(me)
  meRef.current = me
  const [open, setOpen] = useState<Open | null>(null)
  const [visible, setVisible] = useState(false)
  // Stable, so memoised rows can hold them. You aren't looked up: your own name is set in Your name.
  const openPerson = useCallback((person: string) => {
    if (!person || person === meRef.current) return
    setOpen({ person, mode: 'about', fromAbout: false })
    setVisible(true)
  }, [])
  const namePerson = useCallback((person: string) => {
    if (!person || person === meRef.current) return
    setOpen({ person, mode: 'name', fromAbout: false })
    setVisible(true)
  }, [])
  const close = useCallback(() => setVisible(false), [])
  const element = open ? (
    <PersonSheet
      key={open.person}
      visible={visible}
      open={open}
      people={people}
      onClose={close}
      onMode={mode => setOpen(o => (o ? { ...o, mode, fromAbout: mode === 'name' } : o))}
    />
  ) : null
  return { openPerson, namePerson, element }
}

function PersonSheet({ visible, open, people, onClose, onMode }: { visible: boolean; open: Open; people: People; onClose: () => void; onMode: (mode: 'about' | 'name') => void }) {
  const { t } = useTranslation()
  const { person, mode, fromAbout } = open
  const kind = people.kindOf(person)
  const naming = mode === 'name'
  const title = kind === 'contact' ? t('msg_rename_person') : t('msg_name_this_person')
  return (
    <Sheet visible={visible} onClose={onClose} title={naming ? title : undefined} onBack={naming && fromAbout ? () => onMode('about') : undefined} fitContent>
      {naming ? <NamePerson person={person} people={people} onSaved={onClose} /> : <AboutPerson person={person} people={people} kind={kind} action={title} onName={() => onMode('name')} onNavigate={onClose} />}
    </Sheet>
  )
}

function AboutPerson({ person, people, kind, action, onName, onNavigate }: { person: string; people: People; kind: NameKind; action: string; onName: () => void; onNavigate: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const name = people.nameOf(person)
  const copy = () => void Clipboard.setStringAsync(person).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {})
  return (
    <View style={styles.body}>
      <View style={styles.head} accessible accessibilityLabel={`${name}. ${t(NOTE[kind])}`}>
        <Avatar person={person} avatarUrl={people.avatarOf(person)} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.title3, { color: nameColour(kind, colors) }]} numberOfLines={2} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{name}</Text>
          <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t(NOTE[kind])}</Text>
        </View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_cmd_identifier')}</Text>
        <Text style={[typography.footnote, { color: colors.textPrimary, fontFamily: MONO }]} selectable maxFontSizeMultiplier={1.4}>{person}</Text>
        <Button label={t('msg_cmd_copy_identifier')} variant="plain" size="small" icon="copy-outline" onPress={copy} style={{ alignSelf: 'flex-start', marginStart: -spacing.sm }} />
      </View>
      <InCommon person={person} compact onNavigate={onNavigate} />
      <Button label={action} variant="secondary" icon={kind === 'contact' ? 'create-outline' : 'person-add-outline'} haptic="tap" onPress={onName} fullWidth />
    </View>
  )
}

function NamePerson({ person, people, onSaved }: { person: string; people: People; onSaved: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const store = useContactsStore()
  const { walletUserId } = useWallet()
  const kind = people.kindOf(person)
  // A contact keeps the name you gave them; anyone else starts from their certified or chosen name, else empty.
  const initial = kind === 'contact' ? people.nameOf(person) : people.suggestedName(person)
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  useEffect(() => setName(initial), [person]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!store && typeof walletUserId === 'number'
  const changed = !!name.trim() && (kind !== 'contact' || name.trim() !== initial.trim())
  const save = async () => {
    if (!store || typeof walletUserId !== 'number' || !changed) return
    const next = name.trim()
    setBusy(true)
    try {
      const existing = (await store.getContact(walletUserId, person)) ?? (await store.getContact(walletUserId, person.toLowerCase()))
      if (existing) {
        // Removed earlier: naming them again brings them back under this name.
        if (existing.removedAt) await store.restoreContact(walletUserId, existing.identityKey)
        await store.renameContact(walletUserId, existing.identityKey, next)
      } else {
        await store.createContact({
          userId: walletUserId,
          identityKey: person,
          name: next,
          source: 'manual',
          // the name their certificate gives now, for the key check before paying them later
          ...(kind === 'certified' && people.suggestedName(person) ? { certifiedName: people.suggestedName(person) } : {})
        })
      }
      contactsChanged()
      showToast(t('msg_saved'), { type: 'success' })
      // The sheet closes; the keyboard it opened goes with it.
      Keyboard.dismiss()
      onSaved()
    } catch {
      showToast(t('contacts_save_failed'), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={styles.body}>
      <View style={styles.head}>
        <Avatar person={person} avatarUrl={people.avatarOf(person)} size={40} />
        <Text style={[typography.subhead, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{people.nameOf(person)}</Text>
      </View>
      <Field label={t('msg_name_field')} value={name} onChangeText={setName} maxLength={CONTACT_NAME_MAX} autoFocus autoCorrect={false} returnKeyType="done" onSubmitEditing={() => void save()} hint={t('msg_name_person_hint')} />
      <Button label={t('msg_save')} haptic="tap" onPress={() => void save()} disabled={!changed || !ready} loading={busy} fullWidth />
    </View>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md }
})
