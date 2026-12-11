/**
 * Copy to computer (bsv-desktop docs/copy-to-phone.md §3.2): send this wallet to BSV Desktop.
 * The computer shows the code ("I use BSV Browser on my phone"); this phone scans it, finds the
 * computer on the local network, and is the side that has the wallet (session.ts runSender):
 *
 *   choose profiles → Face ID / passcode → scan → "Does your computer show 4719?" → Send
 *   → the computer checks it's the wallet it expects → phrase, each profile's records, settings
 *
 * Only profiles on the network this phone is on go (the computer's copy is one network). The
 * open profile stays open: other profiles' databases are read alongside it (phoneSender.ts).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Device from 'expo-device'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { hasSecret } from '@bsv/expo-wallet-toolbox/core/services/secrets'
import { recoverMnemonicWallet } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import { profileColorOf } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { confirmSecretAuth } from '@bsv/expo-wallet-toolbox/ui/components/ui/secretAuthGate'
import QRScanner from '@bsv/expo-wallet-toolbox/ui/components/QRScanner'
import Button from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { CopyArt } from '@/components/art/CopyArt'
import { CopyHelpSheet } from '@/components/walletCopy/CopyHelpSheet'
import { CopyStage, MatchCode } from '@/components/walletCopy/CopyStage'
import { connectToDesktop } from '@/modules/wallet-copy-transport'
import { secp256k1Suite } from '@/utils/walletCopy/suite'
import { nativeAead } from '@/utils/walletCopy/nativeAead'
import { connectAsInitiator, parseInvite, type CopyInvite, type ProfileOffer } from '@/utils/walletCopy/protocol'
import { CopyError, runSender } from '@/utils/walletCopy/session'
import { getMessenger } from '@/components/wallet/messages/messagesStore'
import { buildLocalBundle, DESKTOP_CHAIN, openProfileStorage, type OpenedProfileStorage } from '@/utils/walletCopy/phoneSender'
import { rememberDevice } from '@/utils/walletCopy/devices'
import { connectErrorKey, errorCode, rawDetail } from '@/utils/walletCopy/errors'
import { BalancedText } from '@/components/ui/BalancedText'
import { keepTogether } from '@/utils/walletCopy/devices'

type Phase =
  | { kind: 'choose' }
  | { kind: 'scan', error?: string }
  | { kind: 'looking', device: string }
  | { kind: 'approve', code: string, device: string }
  | { kind: 'waiting', device: string }
  | { kind: 'sending', device: string, name?: string }
  | { kind: 'messages', device: string, chats: number }
  | { kind: 'done', device: string }
  | { kind: 'error', message: string, help: boolean, detail?: string, retry?: boolean }

const suite = secp256k1Suite(nativeAead)

export default function CopyToComputerScreen() {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const insets = useSafeAreaInsets()
  const { profiles, activeProfile, selectedNetwork } = useWallet()
  const { getMnemonic } = useLocalStorage()
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const [helpOpen, setHelpOpen] = useState(false)
  const busy = useRef(false)
  const answer = useRef<((yes: boolean) => void) | null>(null)
  /** the phrase, from Face ID until the copy ends; never kept past this screen */
  const phrase = useRef('')

  // the profiles on this network, the open one first
  const candidates = useMemo(() => profiles
    .filter(p => !p.deleted && (p.network ?? selectedNetwork) === selectedNetwork)
    .sort((a, b) => (a.index === activeProfile ? -1 : b.index === activeProfile ? 1 : a.index - b.index)), [profiles, activeProfile, selectedNetwork])
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(candidates.map(p => p.index)))
  const desktopChain = DESKTOP_CHAIN[selectedNetwork]

  // a wallet without a phrase is told so up front, before any Face ID
  const [hasPhrase, setHasPhrase] = useState<boolean | null>(null)
  useEffect(() => { hasSecret('mnemonic').then(setHasPhrase).catch(() => setHasPhrase(false)) }, [])

  // leaving the screen ends the copy
  useEffect(() => () => { answer.current?.(false); phrase.current = '' }, [])

  const toggle = (index: number) => setChosen(s => { const n = new Set(s); if (n.has(index)) n.delete(index); else n.add(index); return n })

  const start = async () => {
    if (!(await confirmSecretAuth(t('copyd_to_computer')))) return
    const words = await getMnemonic().catch(() => null)
    if (!words) { setPhase({ kind: 'error', message: t('copyd_devices_not_phrase'), help: false, retry: false }); return }
    phrase.current = words
    setPhase({ kind: 'scan' })
  }

  const send = useCallback(async (invite: CopyInvite) => {
    const me = { name: Device.deviceName || (Platform.OS === 'ios' ? 'iPhone' : 'Android phone'), platform: Platform.OS }
    const computer = invite.deviceName || t('copyd_your_computer')
    setPhase({ kind: 'looking', device: computer })
    let channel
    try {
      const { pipe } = await connectToDesktop(invite.instance)
      channel = await connectAsInitiator(suite, pipe, invite, me)
    } catch (error) {
      const code = errorCode(error, 'failed')
      setPhase({ kind: 'error', message: t(connectErrorKey(code)), help: code !== 'unavailable', detail: rawDetail(error) })
      haptics.error()
      busy.current = false
      return
    }

    const opened = new Map<number, OpenedProfileStorage>()
    let messageChats = 0
    const order = candidates.filter(p => chosen.has(p.index))
    try {
      const words = phrase.current
      await runSender(channel, {
        approve: async (code, peer) => {
          haptics.confirm()
          setPhase({ kind: 'approve', code, device: peer.name || computer })
          const yes = await new Promise<boolean>(resolve => { answer.current = resolve })
          if (yes) setPhase({ kind: 'waiting', device: peer.name || computer })
          return yes
        },
        offer: async () => {
          const offered: ProfileOffer[] = []
          for (const record of order) {
            const identityKey = recoverMnemonicWallet(words, '', record.index).identityKey
            const storage = await openProfileStorage(identityKey, selectedNetwork)
            if (!storage) continue // never opened on this phone: nothing to send
            opened.set(record.index, storage)
            offered.push({ index: record.index, name: profileLabel(record, t), identityKey, color: profileColorOf(record), settings: storage.settings as any })
          }
          if (offered.length === 0) throw new CopyError('storage', 'no profiles')
          // Messages open for one of these profiles: its chats can come along.
          const me = getMessenger()?.getSnapshot()
          const messages = me?.status === 'ready' && me.me && offered.some(p => p.identityKey === me.me!.w) ? { w: me.me.w, chats: me.chats.length } : undefined
          messageChats = messages?.chats ?? 0
          return { identityKey: recoverMnemonicWallet(words, '', 0).identityKey, chain: desktopChain!, profiles: offered, includes: ['records', 'settings', 'notes', 'apps'], ...(messages ? { messages } : {}) }
        },
        mnemonic: async () => words,
        syncChunk: async (profile, args) => {
          const storage = opened.get(profile.index)
          if (!storage) throw new CopyError('storage')
          return await storage.getSyncChunk(args)
        },
        localBundle: async () => await buildLocalBundle(
          [...opened.keys()].map(index => ({ index, identityKey: recoverMnemonicWallet(words, '', index).identityKey })),
          selectedNetwork
        ),
        linkMessages: w => getMessenger()?.linkHost(w) ?? null,
        onStage: (stage, detail) => {
          if (stage === 'messages') setPhase({ kind: 'messages', device: channel!.peer.name || computer, chats: messageChats })
          if (stage === 'sending') {
            const record = detail?.profile !== undefined ? candidates.find(p => p.index === detail.profile) : undefined
            setPhase({ kind: 'sending', device: channel!.peer.name || computer, name: record ? profileLabel(record, t) : undefined })
          }
        },
      })
      const walletKey = recoverMnemonicWallet(words, '', 0).identityKey
      await rememberDevice(walletKey, { name: channel.peer.name || computer, platform: channel.peer.platform || '', direction: 'to', lastCopiedAt: Date.now() })
      haptics.success()
      setPhase({ kind: 'done', device: channel.peer.name || computer })
    } catch (error) {
      const code = errorCode(error, 'internal')
      const key = code === 'declined' ? 'copyd_send_declined'
        : code === 'rejected' ? 'copyd_send_rejected'
          : code === 'storage' ? 'copyd_send_storage'
            : code === 'version' ? 'copyd_error_update' : 'copyd_error_generic'
      setPhase({ kind: 'error', message: t(key), help: !['declined', 'rejected', 'storage', 'version'].includes(code), detail: rawDetail(error) })
      haptics.error()
    } finally {
      for (const s of opened.values()) await s.close()
      phrase.current = ''
      channel.close()
      busy.current = false
    }
  }, [t, candidates, chosen, selectedNetwork, desktopChain])

  const { testCode, preview } = useLocalSearchParams<{ testCode?: string, preview?: string }>()
  // Test builds only: a step with sample data (+native-intent.ts copy-preview), for screenshots
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS !== '1' || !preview) return
    const device = 'MacBook Pro'
    const previews: Record<string, Phase> = {
      looking: { kind: 'looking', device },
      approve: { kind: 'approve', code: '4719', device },
      waiting: { kind: 'waiting', device },
      sending: { kind: 'sending', device, name: 'Everyday' },
      done: { kind: 'done', device },
      error: { kind: 'error', message: t('copyd_error_not_found'), help: true },
    }
    if (previews[preview]) setPhase(previews[preview])
  }, [preview, t])
  const fedTestCode = useRef(false)

  const onScan = useCallback((data: string) => {
    if (busy.current) return
    const parsed = parseInvite(data)
    if (parsed.kind === 'live' && parsed.invite.direction === 'push') {
      busy.current = true
      void send(parsed.invite)
      return
    }
    const key = parsed.kind === 'error' ? (parsed.reason === 'expired' ? 'copyd_code_expired' : 'copyd_not_copy_code') : 'copyd_to_wrong_code'
    setPhase({ kind: 'scan', error: t(key) })
    haptics.error()
  }, [send, t])

  // Test builds only (EXPO_PUBLIC_WALLET_COPY_TEST_LINKS): a code handed in by link, once the
  // phrase has been read (after the Face ID step), as if scanned.
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS !== '1' || !testCode || fedTestCode.current || phase.kind !== 'scan') return
    fedTestCode.current = true
    onScan(testCode)
  }, [testCode, onScan, phase.kind])

  if (phase.kind === 'scan') {
    return (
      <View style={styles.full}>
        <StatusBar style="light" />
        <QRScanner onScan={onScan} onClose={() => router.back()} hintText={t('copyd_scan_hint')} permissionText={t('copyd_camera_body')}
          renderBottom={() => (
            <View style={styles.scanBottom}>
              {phase.error
                ? <Text style={styles.scanError} accessibilityRole="alert">{phase.error}</Text>
                : <Text style={styles.scanWhere}>{t('copyd_to_where')}</Text>}
            </View>
          )} />
      </View>
    )
  }

  if (phase.kind === 'choose') {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <WalletScreenHeader title={t('copyd_to_computer')} />
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
          <View style={styles.artRow}><CopyArt mode="intro" reverse /></View>
          <Text style={[styles.lead, { color: colors.textSecondary }]}>{t('copyd_to_intro')}</Text>
          {hasPhrase === false
            ? <View style={[styles.note, { backgroundColor: colors.fillTertiary }]}>
                <Ionicons name="information-circle-outline" size={20} color={colors.textPrimary} />
                <Text style={[styles.noteText, { color: colors.textPrimary }]}>{t('copyd_devices_not_phrase')}</Text>
              </View>
            : !desktopChain
            ? <Text style={[styles.lead, { color: colors.textPrimary }]}>{t('copyd_to_network_unsupported')}</Text>
            : <>
                <GroupedSection header={t('copyd_to_choose')} footer={<Text style={[styles.footer, { color: colors.textSecondary }]}>{t('copyd_to_choose_hint')}</Text>}>
                  {candidates.map((p, i) => (
                    <ListRow
                      key={p.index}
                      label={profileLabel(p, t)}
                      icon="person-circle-outline"
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: chosen.has(p.index) }}
                      showChevron={false}
                      trailing={<Ionicons name={chosen.has(p.index) ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={chosen.has(p.index) ? colors.textPrimary : colors.textTertiary} />}
                      onPress={() => toggle(p.index)}
                      isLast={i === candidates.length - 1}
                    />
                  ))}
                </GroupedSection>
                <View style={styles.pad}>
                  <Button label={t('copyd_to_continue')} onPress={() => void start()} disabled={chosen.size === 0} haptic="tap" />
                </View>
              </>}
        </ScrollView>
      </View>
    )
  }

  const leave = () => router.back()
  const cancel = <Button label={t('copyd_cancel')} variant="plain" onPress={leave} haptic="tap" />
  switch (phase.kind) {
    case 'looking':
      return <CopyStage art={<CopyArt mode="searching" reverse />} title={t('copyd_looking', { device: keepTogether(phase.device) })} body={t('copyd_looking_hint')} onClose={leave} actions={cancel}>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
      </CopyStage>
    case 'approve':
      return <CopyStage title={t('copyd_to_check_code', { device: keepTogether(phase.device) })}
        actions={<>
          <Button label={t('copyd_to_send')} onPress={() => { answer.current?.(true); answer.current = null }} haptic="tap" />
          <Button label={t('copyd_to_not_mine')} variant="plain" onPress={() => { answer.current?.(false); answer.current = null }} haptic="tap" />
        </>}>
        <MatchCode code={phase.code} />
        <BalancedText style={[styles.body, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_to_check_code_hint')}</BalancedText>
      </CopyStage>
    case 'waiting':
      return <CopyStage art={<CopyArt mode="searching" reverse />} title={t('copyd_to_waiting', { device: keepTogether(phase.device) })} body={t('copyd_to_waiting_hint')} onClose={leave} actions={cancel}>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
      </CopyStage>
    case 'sending':
      return <CopyStage art={<CopyArt mode="copying" reverse />} title={t('copyd_to_sending', { device: keepTogether(phase.device) })} body={phase.name ? t('copyd_copying_profile', { name: phase.name }) : undefined} live>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
        <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_keep_open')}</Text>
      </CopyStage>
    case 'messages':
      return <CopyStage art={<CopyArt mode="copying" reverse />} title={t('copy_messages_sending', { device: keepTogether(phase.device) })} body={t('copy_messages_title', { count: phase.chats })} live>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
        <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_keep_open')}</Text>
      </CopyStage>
    case 'done':
      return <CopyStage art={<CopyArt mode="done" reverse />} title={t('copyd_to_done', { device: keepTogether(phase.device) })} body={t('copyd_to_done_hint')}
        actions={<Button label={t('copyd_done')} onPress={leave} haptic="tap" />} />
    case 'error':
      return <>
      <CopyStage art={<CopyArt mode="offline" reverse />} title={t('copyd_to_error_title')} body={phase.message}
        actions={<>
          {phase.retry !== false && <Button label={t('copyd_try_again')} onPress={() => setPhase({ kind: 'choose' })} haptic="tap" />}
          {phase.help && <Button label={t('copyd_help_cta')} variant="secondary" icon="help-circle-outline" onPress={() => setHelpOpen(true)} haptic="tap" />}
          <Button label={t(phase.retry === false ? 'copyd_done' : 'copyd_cancel')} variant={phase.retry === false ? 'primary' : 'plain'} onPress={leave} haptic="tap" />
        </>}>
        {phase.detail ? <Text style={[styles.hint, styles.mono, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{phase.detail}</Text> : null}
      </CopyStage>
      {/* beside the layout, not in its scroll view: the sheet covers the whole screen */}
      <CopyHelpSheet visible={helpOpen} onClose={() => setHelpOpen(false)} onTryAgain={() => { setHelpOpen(false); setPhase({ kind: 'choose' }) }} />
      </>
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  full: { flex: 1, backgroundColor: '#000' },
  artRow: { alignItems: 'center', marginTop: spacing.sm },
  lead: { ...typography.subhead, textAlign: 'center', paddingHorizontal: spacing.xl, marginBottom: spacing.lg },
  footer: { ...typography.footnote },
  note: { flexDirection: 'row', gap: spacing.md, marginHorizontal: spacing.lg, borderRadius: 12, padding: spacing.lg },
  noteText: { ...typography.body, flex: 1 },
  pad: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  scanBottom: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, alignItems: 'center' },
  scanWhere: { ...typography.footnote, color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  scanError: { ...typography.footnote, color: '#FF8A80', textAlign: 'center' },
  body: { ...typography.body, textAlign: 'center', maxWidth: 340 },
  hint: { ...typography.footnote, textAlign: 'center', marginTop: spacing.md },
  spinner: { marginTop: spacing.md },
  mono: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
})

