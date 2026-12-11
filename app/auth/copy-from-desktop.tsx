/**
 * Copy from BSV Desktop (docs/copy-to-phone.md in bsv-desktop, §3.1): scan the code on the
 * computer, find it on the local network or over AWDL, match the 4-digit code, check the wallet's
 * identity ("Is this your wallet?"), then copy the phrase, each chosen profile's records (through
 * the wallet toolbox's own storage sync, inside the wallet build) and the settings and notes.
 *
 * Nothing is kept unless the whole copy completes: the build deletes a database it created when
 * the copy fails, and every profile the desktop offers must be one this phrase derives.
 *
 * With a wallet already on this phone it's "copy again" (Settings → Your devices): only the same
 * wallet (the same phrase) is taken, its records merge in, and nothing is wiped; another wallet's
 * code is refused.
 *
 * File mode (§5.3): when the two can't reach each other, the computer saves a `.bsvcopy` file and
 * shows a code carrying the phrase and the file's key. The phone opens the file and replays it
 * into the same steps (copyFile.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native'
import { getDocumentAsync } from 'expo-document-picker'
import { File } from 'expo-file-system'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Device from 'expo-device'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { hasSecret } from '@bsv/expo-wallet-toolbox/core/services/secrets'
import { recoverMnemonicWallet } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import { appendProfile, getProfilesState, setActiveProfile, setProfileColor, updateProfile } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { applySettings } from '@bsv/expo-wallet-toolbox/core/backup/settingsBackup'
import { clearPendingDesktopCopies, setPendingDesktopCopy, takePendingDesktopCopy } from '@bsv/expo-wallet-toolbox/core/walletCopy/pendingCopy'
import QRScanner from '@bsv/expo-wallet-toolbox/ui/components/QRScanner'
import Button from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import Celebration from '@bsv/expo-wallet-toolbox/ui/components/ui/Celebration'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { CopyArt } from '@/components/art/CopyArt'
import { CopyHelpSheet } from '@/components/walletCopy/CopyHelpSheet'
import { CopyStage, MatchCode } from '@/components/walletCopy/CopyStage'
import { Ionicons } from '@expo/vector-icons'
import { defaultProfileColor, isProfileColorId, PROFILE_COLORS } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { connectToDesktop } from '@/modules/wallet-copy-transport'
import { secp256k1Suite } from '@/utils/walletCopy/suite'
import { nativeAead } from '@/utils/walletCopy/nativeAead'
import { connectAsInitiator, parseInvite, type CopyInvite, type CopyMessage, type FileInvite, type ProfileOffer } from '@/utils/walletCopy/protocol'
import { CopyError, runReceiver } from '@/utils/walletCopy/session'
import { joinOverLink, setPendingJoin, type JoinProgress, type LinkReply } from '@/components/wallet/messages/core/link'
import { deviceLabel } from '@/components/wallet/messages/deviceLabel'
import { phoneSettingsFromDesktop } from '@/utils/walletCopy/localBundle'
import { openCopyFile, replayReader, type CopyFileContents } from '@/utils/walletCopy/copyFile'
import { connectErrorKey, errorCode, rawDetail } from '@/utils/walletCopy/errors'
import { rememberDevice } from '@/utils/walletCopy/devices'
import { BalancedText } from '@/components/ui/BalancedText'
import { keepTogether } from '@/utils/walletCopy/devices'

type Offer = Extract<CopyMessage, { t: 'offer' }>
type Phase =
  | { kind: 'scan', error?: string }
  | { kind: 'looking', device: string }
  | { kind: 'code', code: string, device: string }
  | { kind: 'file', invite: FileInvite, error?: string, opening?: boolean }
  | { kind: 'confirm', offer: Offer, device: string }
  | { kind: 'copying', name: string }
  | { kind: 'messages', progress: JoinProgress }
  | { kind: 'done', fromFile?: boolean }
  | { kind: 'error', message: string, help: boolean, detail?: string }

const suite = secp256k1Suite(nativeAead)
/** the desktop's network names, in this app's */
const APP_CHAIN: Record<string, 'main' | 'test' | 'teratest'> = { main: 'main', test: 'test', ttn: 'teratest' }
const short = (key: string) => `${key.slice(0, 6)}…${key.slice(-6)}`
/** the largest copy file read (a sync chunk is ~10 MB; a big wallet has a few) */
const MAX_FILE_BYTES = 512 * 1024 * 1024

/** What went wrong in a copy, in words (a translation key), and whether the network tips help. */
function copyErrorOf (error: unknown): { key: string, help: boolean } {
  const code = errorCode(error, 'internal')
  const message = (error as Error)?.message
  if (code === 'declined') return { key: 'copyd_error_declined', help: false }
  if (message === 'mismatch') return { key: 'copyd_error_mismatch', help: false }
  if (message === 'other-wallet') return { key: 'copyd_error_other_wallet', help: false }
  if (message === 'other-network') return { key: 'copyd_error_other_network', help: false }
  if (code === 'version') return { key: 'copyd_error_update', help: false }
  if (code === 'file-wrong-key') return { key: 'copyd_file_wrong_key', help: false }
  if (code === 'file-not-a-copy') return { key: 'copyd_file_not_a_copy', help: false }
  if (code === 'file-damaged') return { key: 'copyd_file_damaged', help: false }
  return { key: 'copyd_error_generic', help: true }
}

export default function CopyFromDesktopScreen() {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const { buildWalletFromMnemonic, rebuildWallet, switchProfile, walletBuilt, switchNetwork, selectedNetwork } = useWallet()
  /** the network the next build uses (the context's, as of its last render) */
  const networkRef = useRef(selectedNetwork)
  networkRef.current = selectedNetwork
  const { setMnemonic, getMnemonic } = useLocalStorage()
  const [phase, setPhase] = useState<Phase>({ kind: 'scan' })
  const [helpOpen, setHelpOpen] = useState(false)
  const busy = useRef(false)
  const answer = useRef<((yes: boolean) => void) | null>(null)
  const builtOnce = useRef(walletBuilt)
  /** a wallet was here when the copy started: "copy again" */
  const hadWallet = useRef(walletBuilt)
  /** the profile open before the copy, to go back to if it fails */
  const openBefore = useRef(getProfilesState().active)

  // leaving the screen ends the copy: nothing is left waiting for a build
  useEffect(() => () => { answer.current?.(false); clearPendingDesktopCopies('left') }, [])

  // ---------- the steps a live copy and a file share ----------

  /** "Is this your wallet?": resolves with the person's answer */
  const confirm = useCallback(async (offer: Offer, device: string): Promise<boolean> => {
    haptics.confirm()
    setPhase({ kind: 'confirm', offer, device })
    return await new Promise<boolean>(resolve => { answer.current = resolve })
  }, [])

  /** Check the phrase against the offer and this phone, keep it, and set up the profiles. */
  const prepare = useCallback(async (phrase: string, offer: Pick<Offer, 'chain' | 'profiles'>): Promise<'main' | 'test' | 'teratest'> => {
    const appChain = APP_CHAIN[offer.chain]
    if (!appChain) throw new CopyError('version', 'network')
    // Every profile offered must be one this phrase derives: a mismatched offer is refused.
    for (const p of offer.profiles) {
      if (recoverMnemonicWallet(phrase, '', p.index).identityKey !== p.identityKey) throw new CopyError('protocol', 'mismatch')
    }
    // Copy again: only into the same wallet. Another wallet's phrase never replaces this one's.
    const kept = await hasSecret('mnemonic').catch(() => false)
    const existing = kept ? await getMnemonic().catch(() => null) : null
    if (kept && !existing) throw new CopyError('internal', 'keychain') // couldn't unlock it: try again
    if (existing ? recoverMnemonicWallet(existing, '', 0).identityKey !== recoverMnemonicWallet(phrase, '', 0).identityKey : hadWallet.current) {
      throw new CopyError('wallet-type', 'other-wallet')
    }
    if (!existing && !(await setMnemonic(phrase))) throw new CopyError('internal', 'keychain')
    // The profiles, by index: one for each, named and coloured as on the computer (new ones only;
    // a profile already here keeps its own name and colour).
    // On a phone with no wallet yet, every offered profile takes the copy's network (profile 0
    // exists already, on the default network). Copying again: a profile here keeps its own, so one
    // on another network than the copy's is refused (its records couldn't merge).
    const had = hadWallet.current ? getProfilesState().profiles.length : 0
    for (const p of offer.profiles) {
      const here = p.index < had ? getProfilesState().profiles[p.index] : undefined
      if (here && here.network && here.network !== appChain) throw new CopyError('wallet-type', 'other-network')
    }
    const top = Math.max(...offer.profiles.map(p => p.index))
    while (getProfilesState().profiles.length <= top) await appendProfile(appChain)
    for (const p of offer.profiles) {
      if (p.index < had) continue
      await updateProfile(p.index, { network: appChain, ...(p.name ? { name: p.name.slice(0, 24) } : {}) })
      if (p.color) await setProfileColor(p.index, p.color as any).catch(() => {})
    }
    return appChain
  }, [getMnemonic, setMnemonic])

  /** Build (or switch to) this profile; its records come in at the build's restore point (pendingCopy.ts). */
  const syncInto = useCallback(async (phrase: string, chain: string, profile: ProfileOffer, reader: { makeAvailable(): Promise<any>, getSyncChunk(args: any): Promise<any> }) => {
    setPhase({ kind: 'copying', name: profile.name })
    // known once the build picks the copy up (its sync asks the reader first)
    let taken = false
    const done = setPendingDesktopCopy(profile.index, chain, { makeAvailable: async () => { taken = true; return await reader.makeAvailable() }, getSyncChunk: async args => await reader.getSyncChunk(args) })
    done.catch(() => {}) // awaited below; a failed build rejects it first
    const build = (async () => {
      if (!builtOnce.current) {
        await setActiveProfile(profile.index)
        await buildWalletFromMnemonic(phrase)
        builtOnce.current = true
        // A new wallet builds on the selected network. A copy on another one (testnet, on a fresh
        // phone) moves there the way Try it out's test coins do: switchNetwork rebuilds once, on the
        // copy's network, and that build takes the copy.
        if (networkRef.current !== chain) await switchNetwork(chain as any)
      } else if (getProfilesState().active === profile.index) {
        await rebuildWallet()
      } else {
        await switchProfile(profile.index)
      }
    })()
    // A build that didn't take the copy (it opened another profile or network than the one the
    // copy waits for) must fail the copy, not leave it waiting forever.
    await build.catch(error => { takePendingDesktopCopy(profile.index, chain)?.reject(error); throw error })
    // The call can return while a build already under way (one a network change started) is still
    // on its way to the point where it takes the copy: give it time before calling it missed.
    for (let i = 0; i < 600 && !taken; i++) await new Promise(r => setTimeout(r, 100))
    if (!taken) {
      takePendingDesktopCopy(profile.index, chain)?.reject(new CopyError('internal', 'not-built'))
      throw new CopyError('internal', 'not-built')
    }
    return await done
  }, [buildWalletFromMnemonic, rebuildWallet, switchProfile, switchNetwork])

  /** Settings and notes from the computer: merged, never wiping. */
  const applyLocal = useCallback(async (bundle: unknown, offer: Pick<Offer, 'chain' | 'profiles'>, chain: string) => {
    for (const profile of offer.profiles) {
      const settings = phoneSettingsFromDesktop(bundle, profile.index, offer.chain)
      if (settings) await applySettings({ chain, identityKey: profile.identityKey, profileIndex: profile.index }, JSON.stringify(settings)).catch(() => 0)
    }
  }, [])

  /** After a copy: back on the first profile copied. After a failed one: back where it was. */
  const settle = useCallback(async (ok: boolean, offer: Pick<Offer, 'profiles'> | null) => {
    try {
      if (ok) {
        const first = offer?.profiles[0]?.index
        if (first !== undefined && getProfilesState().active !== first) await switchProfile(first)
      } else if (hadWallet.current) {
        // a failed copy again leaves the wallet as it was: rebuilt without a copy waiting
        if (getProfilesState().active !== openBefore.current) await switchProfile(openBefore.current)
        else await rebuildWallet()
      }
    } catch { /* the wallet screen rebuilds on its own */ }
  }, [switchProfile, rebuildWallet])

  const fail = useCallback((error: unknown) => {
    clearPendingDesktopCopies('failed')
    const { key, help } = copyErrorOf(error)
    setPhase({ kind: 'error', message: t(key), help, detail: rawDetail(error) })
    haptics.error()
  }, [t])

  // ---------- live: over the local network ----------

  const copy = useCallback(async (invite: CopyInvite) => {
    const me = { name: Device.deviceName || (Platform.OS === 'ios' ? 'iPhone' : 'Android phone'), platform: Platform.OS }
    setPhase({ kind: 'looking', device: invite.deviceName || t('copyd_your_computer') })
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

    let mnemonic = ''
    let chain = 'main'
    let offered: Offer | null = null
    try {
      await runReceiver(channel, {
        showCode: (code, peer) => setPhase({ kind: 'code', code, device: peer.name }),
        confirmWallet: async offer => { offered = offer; return await confirm(offer, channel.peer.name || invite.deviceName || t('copyd_your_computer')) },
        createWallet: async (phrase, offer) => { chain = await prepare(phrase, offer); mnemonic = phrase },
        syncProfile: async (profile, reader) => await syncInto(mnemonic, chain, profile, reader),
        applyLocal: async bundle => { if (offered) await applyLocal(bundle, offered, chain) },
        joinMessages: async (offer, talk) => {
          const w = offer.messages?.w
          if (!w || !offer.profiles.some(p => p.identityKey === w)) return
          setPhase({ kind: 'messages', progress: { stage: 'joining', chats: offer.messages?.chats ?? 0, joined: 0, parts: 0, got: 0 } })
          const join = await joinOverLink({ w, label: deviceLabel(), talk: request => talk(request) as Promise<LinkReply>, onProgress: progress => setPhase({ kind: 'messages', progress }) })
          setPendingJoin(join)
        },
      })
      await settle(true, offered)
      await rememberDevice(recoverMnemonicWallet(mnemonic, '', 0).identityKey, { name: channel.peer.name || invite.deviceName, platform: channel.peer.platform || '', direction: 'from', lastCopiedAt: Date.now() })
      haptics.success()
      setPhase({ kind: 'done' })
    } catch (error) {
      fail(error)
      await settle(false, null)
    } finally {
      channel.close()
      busy.current = false
    }
  }, [t, confirm, prepare, syncInto, applyLocal, settle, fail])

  // ---------- file: the computer saved a .bsvcopy ----------

  const copyFromFile = useCallback(async (invite: FileInvite) => {
    if (busy.current) return
    busy.current = true
    let picked: string | undefined
    try {
      const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })
      if (result.canceled || !result.assets?.length) { busy.current = false; return }
      picked = result.assets[0].uri
      setPhase({ kind: 'file', invite, opening: true })
      const file = new File(picked)
      if ((file.size ?? 0) > MAX_FILE_BYTES) throw Object.assign(new Error('too big'), { name: 'CopyFileError', reason: 'not-a-copy' })
      let contents: CopyFileContents
      try {
        contents = await openCopyFile(nativeAead, invite.fileKey, await file.bytes())
      } catch (error) {
        const { key } = copyErrorOf(error)
        setPhase({ kind: 'file', invite, error: t(key) })
        haptics.error()
        busy.current = false
        return
      }
      // only the profiles both the code and the file name
      const profiles = contents.offer.profiles.filter(p => invite.profiles.includes(p.index))
      if (profiles.length === 0) throw Object.assign(new Error('damaged'), { name: 'CopyFileError', reason: 'damaged' })
      const offer: Offer = { t: 'offer', identityKey: contents.offer.identityKey, chain: contents.offer.chain, profiles, includes: contents.offer.includes }
      if (!(await confirm(offer, invite.deviceName || t('copyd_your_computer')))) { setPhase({ kind: 'file', invite }); busy.current = false; return }
      const chain = await prepare(invite.mnemonic, offer)
      for (const profile of profiles) {
        await syncInto(invite.mnemonic, chain, profile, replayReader(profile.settings, contents.chunks.get(profile.index) ?? []))
      }
      await applyLocal(contents.bundle, offer, chain)
      await settle(true, offer)
      await rememberDevice(recoverMnemonicWallet(invite.mnemonic, '', 0).identityKey, { name: invite.deviceName || t('copyd_your_computer'), platform: '', direction: 'from', lastCopiedAt: Date.now() })
      haptics.success()
      setPhase({ kind: 'done', fromFile: true })
    } catch (error) {
      fail(error)
      await settle(false, null)
    } finally {
      // our cached copy of the file goes; the original stays where it was saved (the done screen says so)
      if (picked) { try { new File(picked).delete() } catch { /* the cache is cleared in time */ } }
      busy.current = false
    }
  }, [t, confirm, prepare, syncInto, applyLocal, settle, fail])

  // Test builds only (EXPO_PUBLIC_WALLET_COPY_TEST_LINKS, see +native-intent.ts): a code handed in
  // by link, as if scanned. Shipped builds never read it.
  const { testCode } = useLocalSearchParams<{ testCode?: string }>()
  const fedTestCode = useRef(false)

  const onScan = useCallback((data: string) => {
    if (busy.current) return
    const parsed = parseInvite(data)
    if (parsed.kind === 'live' && parsed.invite.direction === 'pull') {
      busy.current = true
      void copy(parsed.invite)
    } else if (parsed.kind === 'file') {
      haptics.success()
      setPhase({ kind: 'file', invite: parsed.invite })
    } else {
      setPhase({ kind: 'scan', error: t(parsed.kind === 'error' && parsed.reason === 'expired' ? 'copyd_code_expired' : parsed.kind === 'live' ? 'copyd_from_wrong_code' : 'copyd_not_copy_code') })
      haptics.error()
    }
  }, [copy, t])

  // Test builds only: a step with sample data (+native-intent.ts copy-preview), for screenshots
  const { preview } = useLocalSearchParams<{ preview?: string }>()
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS !== '1' || !preview) return
    const device = 'MacBook Pro'
    const profiles: ProfileOffer[] = [
      { index: 0, name: 'Everyday', identityKey: '0319' + 'a7'.repeat(30) + '28', color: 'amber', settings: {} },
      { index: 1, name: 'Savings', identityKey: '0303' + '83'.repeat(30) + '10', color: 'teal', settings: {} },
    ]
    const offer: Offer = { t: 'offer', identityKey: profiles[0].identityKey, chain: 'main', profiles, includes: [] }
    const invite = { v: 1, fileKey: new Uint8Array(32), mnemonic: '', profiles: [0, 1], expiresAt: Math.floor(Date.now() / 1000) + 600, deviceName: device }
    const previews: Record<string, Phase> = {
      looking: { kind: 'looking', device },
      code: { kind: 'code', code: '4719', device },
      confirm: { kind: 'confirm', offer, device },
      copying: { kind: 'copying', name: 'Everyday' },
      file: { kind: 'file', invite },
      'file-error': { kind: 'file', invite, error: t('copyd_file_wrong_key') },
      'file-done': { kind: 'done', fromFile: true },
      error: { kind: 'error', message: t('copyd_error_not_found'), help: true },
    }
    if (previews[preview]) setPhase(previews[preview])
  }, [preview, t])

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS !== '1' || !testCode || fedTestCode.current) return
    fedTestCode.current = true
    onScan(testCode)
  }, [testCode, onScan])

  if (phase.kind === 'scan') {
    return (
      <View style={styles.full}>
        <StatusBar style="light" />
        <QRScanner onScan={onScan} onClose={() => router.back()} hintText={t('copyd_scan_hint')} permissionText={t('copyd_camera_body')}
          renderBottom={() => (
            <View style={styles.scanBottom}>
              {phase.error
                ? <Text style={styles.scanError} accessibilityRole="alert">{phase.error}</Text>
                : <Text style={styles.scanWhere}>{t('copyd_where')}</Text>}
            </View>
          )} />
      </View>
    )
  }

  if (phase.kind === 'done' && !phase.fromFile) {
    return (
      <View style={[styles.celebrate, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Celebration onDone={() => router.dismissAll()} />
      </View>
    )
  }

  const leave = () => router.back()
  switch (phase.kind) {
    case 'looking':
      return <CopyStage art={<CopyArt mode="searching" />} title={t('copyd_looking', { device: keepTogether(phase.device) })} body={t('copyd_looking_hint')} onClose={leave}
        actions={<Button label={t('copyd_cancel')} variant="plain" onPress={leave} haptic="tap" />}>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} accessibilityLabel={t('copyd_looking', { device: keepTogether(phase.device) })} />
      </CopyStage>
    case 'code':
      return <CopyStage title={t('copyd_check_code', { device: keepTogether(phase.device) })} onClose={leave}
        actions={<Button label={t('copyd_cancel')} variant="plain" onPress={leave} haptic="tap" />}>
        <MatchCode code={phase.code} />
        <BalancedText style={[styles.body, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_check_code_hint')}</BalancedText>
        <View style={styles.waitRow} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.textSecondary} />
          <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_to_waiting', { device: keepTogether(phase.device) })}</Text>
        </View>
      </CopyStage>
    case 'confirm':
      return <CopyStage title={t('copyd_is_this_yours')} body={t('copyd_is_this_yours_from', { device: keepTogether(phase.device) })}
        actions={<>
          <Button label={t('copyd_yes_copy')} onPress={() => { answer.current?.(true); answer.current = null }} haptic="tap" />
          <Button label={t('copyd_not_mine')} variant="plain" onPress={() => { answer.current?.(false); answer.current = null }} haptic="tap" />
        </>}>
        <ProfileList profiles={phase.offer.profiles} />
      </CopyStage>
    case 'messages': {
      const p = phase.progress
      return <CopyStage art={<CopyArt mode="copying" />} title={t('copy_messages_title', { count: p.chats })} body={p.stage === 'joining' ? t('copy_messages_joining', { joined: p.joined, chats: p.chats }) : t('copy_messages_history', { got: p.got, parts: p.parts })} live>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
        <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_keep_open')}</Text>
      </CopyStage>
    }
    case 'copying':
      return <CopyStage art={<CopyArt mode="copying" />} title={t('copyd_copying')} body={t('copyd_copying_profile', { name: phase.name })} live>
        <ActivityIndicator color={colors.textSecondary} style={styles.spinner} />
        <Text style={[styles.hint, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('copyd_keep_open')}</Text>
      </CopyStage>
    case 'file':
      return <CopyStage art={<CopyArt mode={phase.opening ? 'copying' : 'intro'} />} title={t('copyd_file_title')}
        body={t('copyd_file_body', { device: keepTogether(phase.invite.deviceName || t('copyd_your_computer')) })} onClose={phase.opening ? undefined : leave}
        actions={phase.opening ? undefined : <>
          <Button label={t('copyd_file_open')} icon="document-outline" onPress={() => { const invite = phase.invite; if (invite.expiresAt * 1000 < Date.now()) { setPhase({ kind: 'scan', error: t('copyd_code_expired') }); return } void copyFromFile(invite) }} haptic="tap" />
          <Button label={t('copyd_cancel')} variant="plain" onPress={leave} haptic="tap" />
        </>}>
        {phase.error ? <BalancedText style={[styles.body, { color: colors.error }]} maxFontSizeMultiplier={1.8} accessibilityRole="alert">{phase.error}</BalancedText> : null}
        {phase.opening ? <ActivityIndicator color={colors.textSecondary} style={styles.spinner} /> : null}
      </CopyStage>
    case 'done':
      return <CopyStage art={<CopyArt mode="done" />} title={t('copyd_file_done')}
        actions={<Button label={t('copyd_done')} onPress={() => router.dismissAll()} haptic="tap" />}>
        <View style={[styles.note, { backgroundColor: colors.fillTertiary }]}>
          <Ionicons name="trash-outline" size={20} color={colors.textPrimary} />
          <Text style={[styles.noteText, { color: colors.textPrimary }]}>{t('copyd_file_delete_hint')}</Text>
        </View>
      </CopyStage>
    case 'error':
      return <>
      <CopyStage art={<CopyArt mode="offline" />} title={t('copyd_error_title')} body={phase.message}
        actions={<>
          <Button label={t('copyd_try_again')} onPress={() => setPhase({ kind: 'scan' })} haptic="tap" />
          {phase.help && <Button label={t('copyd_help_cta')} variant="secondary" icon="help-circle-outline" onPress={() => setHelpOpen(true)} haptic="tap" />}
          <Button label={t('copyd_cancel')} variant="plain" onPress={leave} haptic="tap" />
        </>}>
        {phase.detail ? <Text style={[styles.hint, styles.mono, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{phase.detail}</Text> : null}
      </CopyStage>
      {/* beside the layout, not in its scroll view: the sheet covers the whole screen */}
      <CopyHelpSheet visible={helpOpen} onClose={() => setHelpOpen(false)} onTryAgain={() => { setHelpOpen(false); setPhase({ kind: 'scan' }) }} />
      </>
  }
}

/** The offered profiles, each with its colour and the start and end of its identity (to compare with the computer's). */
function ProfileList ({ profiles }: { profiles: ProfileOffer[] }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <View style={[styles.profiles, { backgroundColor: colors.backgroundSecondary }]} accessibilityRole="list" accessibilityLabel={t('copyd_profiles')}>
      {profiles.map((p, i) => (
        <View key={p.index} style={[styles.profileRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator }]}>
          <View style={[styles.dot, { backgroundColor: PROFILE_COLORS[isProfileColorId(p.color) ? p.color : defaultProfileColor(p.identityKey)] }]} />
          <View style={styles.profileText}>
            <Text style={[styles.profileName, { color: colors.textPrimary }]} numberOfLines={1}>{p.name}</Text>
            <Text style={[styles.mono, styles.profileKey, { color: colors.textSecondary }]} accessibilityLabel={t('copyd_key_a11y', { start: p.identityKey.slice(0, 6), end: p.identityKey.slice(-6) })}>{short(p.identityKey)}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#000' },
  celebrate: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scanBottom: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, alignItems: 'center' },
  scanWhere: { ...typography.footnote, color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  scanError: { ...typography.footnote, color: '#FF8A80', textAlign: 'center' },
  body: { ...typography.body, textAlign: 'center', maxWidth: 340 },
  hint: { ...typography.footnote, textAlign: 'center' },
  spinner: { marginTop: spacing.md },
  waitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  mono: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  note: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', borderRadius: radii.md, padding: spacing.lg, marginTop: spacing.md, alignSelf: 'stretch' },
  noteText: { ...typography.subhead, flex: 1 },
  profiles: { alignSelf: 'stretch', borderRadius: radii.md, marginTop: spacing.lg, overflow: 'hidden' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 56 },
  dot: { width: 28, height: 28, borderRadius: 14 },
  profileText: { flex: 1, gap: 2 },
  profileName: { ...typography.headline },
  profileKey: { ...typography.footnote },
})
