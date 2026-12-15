/**
 * The message composer: the text field and Send, and, while the field has focus, a formatting
 * toolbar (bold, italic, strikethrough, link, lists, code, quote through core `applyFormat` with
 * the field's selection). Typing "@" lists the chat's people (`mentionQuery`, `insertMention`;
 * `encodeMentions` on sending). A thread composer also has "Also send to …".
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from 'react-native'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Avatar } from './Avatars'
import { applyFormat, encodeMentions, insertMention, mentionQuery, type FormatAction } from './core/format'
import { linkHref, mentionMatches } from './spaceModel'
import { commandHint, splitSuggestions } from './commandModel'
import { suggestVerbs } from './core/commands'
import { friendlyError } from './errors'
import { KEYBOARD_PADS } from './SpaceFrame'

type Glyph = React.ComponentProps<typeof MaterialCommunityIcons>['name']

const TOOLS: Array<{ action: FormatAction; icon: Glyph; label: string }> = [
  { action: 'bold', icon: 'format-bold', label: 'msg_format_bold' },
  { action: 'italic', icon: 'format-italic', label: 'msg_format_italic' },
  { action: 'strike', icon: 'format-strikethrough-variant', label: 'msg_format_strike' },
  { action: 'link', icon: 'link-variant', label: 'msg_format_link' },
  { action: 'bullets', icon: 'format-list-bulleted', label: 'msg_format_bullets' },
  { action: 'numbers', icon: 'format-list-numbered', label: 'msg_format_numbers' },
  { action: 'code', icon: 'code-tags', label: 'msg_format_code' },
  { action: 'quote', icon: 'format-quote-close', label: 'msg_format_quote' }
]

export interface ComposerPerson { person: string; name: string }

export function Composer({ placeholder, people, avatarOf, onSend, also, autoFocus, initial, editing, onCancelEdit, commands }: {
  placeholder: string
  /** who "@" can name (not you) */
  people: ComposerPerson[]
  avatarOf: (key: string) => string | undefined
  /** sends (or runs) the text; resolves `false` to keep the draft (a refused or cancelled command), throws to say it failed */
  onSend: (text: string, alsoChat: boolean) => Promise<void | boolean>
  /** a thread: the label of the "Also send" check box */
  also?: string
  autoFocus?: boolean
  /** the text to start with, and the people already mentioned in it (editing a message; give the Composer a new `key` per message) */
  initial?: { text: string; picked: Array<{ name: string; who: string }> }
  /** editing a sent message: shows the Cancel bar */
  editing?: boolean
  onCancelEdit?: () => void
  /** chat commands (BRC-218): "/" lists them, and what is typed after the verb is hinted */
  commands?: boolean
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const input = useRef<TextInput>(null)
  const [value, setValue] = useState(initial?.text ?? '')
  const [sel, setSel] = useState({ start: initial?.text.length ?? 0, end: initial?.text.length ?? 0 })
  // Set only after the toolbar or a mention moves the caret; typing leaves the field's own selection alone.
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>()
  const [focused, setFocused] = useState(false)
  const [picked, setPicked] = useState<Array<{ name: string; who: string }>>(initial?.picked ?? [])
  const [alsoChat, setAlsoChat] = useState(false)
  const [sending, setSending] = useState(false)
  const [dialog, setDialog] = useState<{ start: number; end: number; text: string } | null>(null)
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced)
  }, [])

  const caret = sel.start === sel.end ? sel.end : -1
  const query = caret >= 0 ? mentionQuery(value, caret) : undefined
  const suggestions = useMemo(() => (query ? mentionMatches(people, query.query) : []), [people, query])
  const ready = value.trim().length > 0 && !sending
  const hint = commands && !editing ? commandHint(value) : undefined
  const verbs = hint?.kind === 'verbs' ? splitSuggestions(suggestVerbs(hint.prefix)) : undefined

  const onSelection = useCallback((e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    setSel(e.nativeEvent.selection)
    setForced(undefined)
  }, [])
  const edit = (next: { value: string; start: number; end: number }) => {
    setValue(next.value)
    setSel({ start: next.start, end: next.end })
    setForced({ start: next.start, end: next.end })
  }
  const tool = (action: FormatAction) => {
    if (action === 'link') {
      setDialog({ start: sel.start, end: sel.end, text: value.slice(sel.start, sel.end) })
      return
    }
    edit(applyFormat(value, sel.start, sel.end, action))
  }
  const pickMention = (p: ComposerPerson) => {
    const next = insertMention(value, caret, p.name)
    edit({ value: next.value, start: next.caret, end: next.caret })
    setPicked(list => (list.some(x => x.who === p.person) ? list : [...list, { name: p.name, who: p.person }]))
  }
  const pickVerb = (verb: string) => {
    const text = `/${verb} `
    edit({ value: text, start: text.length, end: text.length })
    setTimeout(() => input.current?.focus(), 30)
  }
  const send = async () => {
    if (!ready) return
    const text = encodeMentions(value.trim(), picked)
    // A plain message shows in the chat at once, so the composer empties at once too; if it can't be
    // sent, its text comes back (unless something new was typed). Edits and commands wait for their answer.
    if (!editing && !(commands && value.trim().startsWith('/') && !value.trim().startsWith('//'))) {
      const kept = { value, picked, alsoChat }
      setValue(''); setSel({ start: 0, end: 0 }); setForced(undefined); setPicked([]); setAlsoChat(false)
      try {
        await onSend(text, kept.alsoChat)
      } catch (error) {
        showToast(friendlyError(error, 'msg_send_failed'), { type: 'error' })
        setValue(current => current || kept.value)
        setPicked(current => (current.length ? current : kept.picked))
      }
      return
    }
    setSending(true)
    try {
      // a command that was refused, or a /request that was not sent, leaves what was typed to fix
      if ((await onSend(encodeMentions(value.trim(), picked), alsoChat)) === false) return
      setValue('')
      setSel({ start: 0, end: 0 })
      setForced(undefined)
      setPicked([])
      setAlsoChat(false)
    } catch (error) {
      showToast(friendlyError(error, 'msg_send_failed'), { type: 'error' })
    } finally {
      setSending(false)
    }
  }
  const saveLink = (text: string, href: string) => {
    const d = dialog
    setDialog(null)
    if (!d) return
    const base = value.slice(0, d.start) + text + value.slice(d.end)
    edit(applyFormat(base, d.start, d.start + text.length, 'link', href))
    setTimeout(() => input.current?.focus(), 60)
  }

  return (
    <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.md) }}>
      {verbs && (verbs.works.length > 0 || verbs.rest.length > 0) && (
        <View style={[styles.suggest, { backgroundColor: colors.surfaceRaised, borderColor: colors.separator }]} accessibilityLabel={t('msg_cmd_suggestions')}>
          <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="always" nestedScrollEnabled>
            {[{ id: 'works', list: verbs.works, title: t('msg_cmd_works_here') }, { id: 'rest', list: verbs.rest, title: t('msg_cmd_not_available') }].filter(g => g.list.length > 0).map(g => (
              <View key={g.id}>
                <Text style={[typography.caption1, styles.verbHead, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{g.title}</Text>
                {g.list.map(v => (
                  <Pressable key={v.verb} onPress={() => pickVerb(v.verb)} accessibilityRole="button" accessibilityLabel={`${v.usage}. ${v.status === 'run' ? t(`msg_cmd_sum_${v.verb}`) : g.title}`} style={({ pressed }) => [styles.verbRow, pressed && { backgroundColor: colors.fillTertiary }]}>
                    <Text style={[typography.subhead, { color: g.id === 'works' ? colors.textPrimary : colors.textTertiary, fontWeight: '600', fontFamily: 'Courier' }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{v.usage}</Text>
                    {v.status === 'run' && <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{t(`msg_cmd_sum_${v.verb}`)}</Text>}
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
      )}
      {hint?.kind === 'args' && (
        <Text style={[typography.footnote, styles.argHint, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5}>
          {`/${hint.verb} `}
          {hint.parts.map((part, i) => <Text key={i} style={i === hint.next ? { color: colors.textPrimary, fontWeight: '700' } : undefined}>{i ? ' ' : ''}{part}</Text>)}
        </Text>
      )}
      {suggestions.length > 0 && (
        <View style={[styles.suggest, { backgroundColor: colors.surfaceRaised, borderColor: colors.separator }]} accessibilityLabel={t('msg_mention_suggestions')}>
          {suggestions.map(p => (
            <Pressable key={p.person} onPress={() => pickMention(p)} accessibilityRole="button" accessibilityLabel={t('msg_mention_person', { name: p.name })} style={({ pressed }) => [styles.suggestRow, pressed && { backgroundColor: colors.fillTertiary }]}>
              <Avatar person={p.person} avatarUrl={avatarOf(p.person)} size={28} />
              <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {editing && (
        <View style={[styles.editBar, { backgroundColor: colors.fillTertiary }]}>
          <Ionicons name="create-outline" size={16} color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]} maxFontSizeMultiplier={1.6}>{t('msg_editing')}</Text>
          <Pressable onPress={onCancelEdit} accessibilityRole="button" accessibilityLabel={t('msg_cancel_edit')} hitSlop={8} style={styles.editClose}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      )}
      {also && (
        <Pressable onPress={() => setAlsoChat(v => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: alsoChat }} accessibilityLabel={also} style={styles.also}>
          <Ionicons name={alsoChat ? 'checkbox' : 'square-outline'} size={22} color={alsoChat ? colors.textPrimary : colors.textSecondary} />
          <Text style={[typography.subhead, { color: colors.textPrimary, flex: 1 }]} maxFontSizeMultiplier={1.6}>{also}</Text>
        </Pressable>
      )}
      {(focused || dialog) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.toolbar} accessibilityRole="toolbar" accessibilityLabel={t('msg_formatting')}>
          {TOOLS.map(x => (
            <Pressable key={x.action} onPress={() => tool(x.action)} accessibilityRole="button" accessibilityLabel={t(x.label)} style={({ pressed }) => [styles.tool, pressed && { backgroundColor: colors.fillSecondary }]}>
              <MaterialCommunityIcons name={x.icon} size={22} color={colors.textPrimary} />
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={styles.row}>
        <TextInput
          ref={input}
          value={value}
          onChangeText={setValue}
          selection={forced}
          onSelectionChange={onSelection}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus={autoFocus || editing}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={4000}
          maxFontSizeMultiplier={1.8}
          accessibilityLabel={t('msg_message_label')}
          style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]}
        />
        <Pressable onPress={() => void send()} disabled={!ready} accessibilityRole="button" accessibilityLabel={editing ? t('msg_save') : t('msg_send')} accessibilityState={{ disabled: !ready }} hitSlop={2} style={[styles.send, { backgroundColor: ready ? colors.textPrimary : colors.fillSecondary }]}>
          <Ionicons name={editing ? 'checkmark' : 'arrow-up'} size={20} color={ready ? colors.background : colors.textTertiary} />
        </Pressable>
      </View>
      <LinkDialog dialog={dialog} reduced={reduced} onCancel={() => setDialog(null)} onSave={saveLink} />
    </View>
  )
}

function LinkDialog({ dialog, reduced, onCancel, onSave }: { dialog: { text: string } | null; reduced: boolean; onCancel: () => void; onSave: (text: string, href: string) => void }) {
  return (
    <Modal visible={!!dialog} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onCancel} statusBarTranslucent>
      {dialog && <LinkDialogBody initial={dialog.text} onCancel={onCancel} onSave={onSave} />}
    </Modal>
  )
}

/** Mounted fresh each time the dialog opens, so its fields start from the selected text. */
function LinkDialogBody({ initial, onCancel, onSave }: { initial: string; onCancel: () => void; onSave: (text: string, href: string) => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [text, setText] = useState(initial)
  const [url, setUrl] = useState('')
  const href = linkHref(url)
  const urlRef = useRef<TextInput>(null)
  // a modal's autoFocus can be lost while it fades in: focus once it is up
  useEffect(() => {
    const id = setTimeout(() => urlRef.current?.focus(), 250)
    return () => clearTimeout(id)
  }, [])
  return (
    // the keyboard lifts the dialog, so Save is not left under it on a small phone
    <KeyboardAvoidingView style={[styles.scrim, { backgroundColor: colors.scrim }]} behavior={KEYBOARD_PADS ? 'padding' : undefined}>
      <View style={[styles.dialog, { backgroundColor: colors.surfaceRaised }]} accessibilityViewIsModal>
        <Text style={[typography.headline, { color: colors.textPrimary, textAlign: 'center' }]} accessibilityRole="header">{t('msg_add_link')}</Text>
        <Text style={[typography.footnote, styles.label, { color: colors.textSecondary }]}>{t('msg_link_text')}</Text>
        <TextInput value={text} onChangeText={setText} maxLength={200} accessibilityLabel={t('msg_link_text')} placeholderTextColor={colors.textTertiary} style={[typography.body, styles.field, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]} />
        <Text style={[typography.footnote, styles.label, { color: colors.textSecondary }]}>{t('msg_link_address')}</Text>
        <TextInput ref={urlRef} value={url} onChangeText={setUrl} autoFocus autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" placeholderTextColor={colors.textTertiary} accessibilityLabel={t('msg_link_address')} style={[typography.body, styles.field, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]} />
        <View style={styles.buttons}>
          <Button label={t('msg_cancel')} variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
          <Button label={t('msg_save')} onPress={() => href && onSave(text, href)} disabled={!href} style={{ flex: 1 }} />
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 20, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 9 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  toolbar: { gap: 2, paddingBottom: spacing.xs },
  tool: { width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  editBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, paddingStart: spacing.md, borderRadius: radii.md, marginBottom: spacing.sm },
  editClose: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  also: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  suggest: { borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, marginBottom: spacing.sm, overflow: 'hidden' },
  verbHead: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  verbRow: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  argHint: { fontFamily: 'Courier', marginHorizontal: spacing.sm, marginBottom: spacing.xs },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.md },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 420, borderRadius: radii.xl, padding: spacing.xl, gap: spacing.xs },
  label: { marginTop: spacing.sm, fontWeight: '600' },
  field: { borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }
})
