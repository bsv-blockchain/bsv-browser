/**
 * Copy from BSV Desktop (docs/copy-to-phone.md in bsv-desktop, §3.1): scan the code on the
 * computer, find it on the local network or over AWDL, match the 4-digit code, check the wallet's
 * identity ("Is this your wallet?"), then copy the phrase, each chosen profile's records (through
 * the wallet toolbox's own storage sync, inside the wallet build) and the settings and notes.
 *
 * Nothing is kept unless the whole copy completes: the build deletes a database it created when
 * the copy fails, and every profile the desktop offers must be one this phrase derives.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Device from 'expo-device'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { recoverMnemonicWallet } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import { appendProfile, getProfilesState, setActiveProfile, setProfileColor, updateProfile } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { applySettings } from '@bsv/expo-wallet-toolbox/core/backup/settingsBackup'
import { clearPendingDesktopCopies, setPendingDesktopCopy } from '@bsv/expo-wallet-toolbox/core/walletCopy/pendingCopy'
import QRScanner from '@bsv/expo-wallet-toolbox/ui/components/QRScanner'
import Button from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import Celebration from '@bsv/expo-wallet-toolbox/ui/components/ui/Celebration'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { CopyArt } from '@/components/art/CopyArt'
import { connectToDesktop, CopyTransportError } from '@/modules/wallet-copy-transport'
import { secp256k1Suite } from '@/utils/walletCopy/suite'
import { nativeAead } from '@/utils/walletCopy/nativeAead'
import { connectAsInitiator, parseInvite, type CopyInvite, type CopyMessage } from '@/utils/walletCopy/protocol'
import { CopyError, runReceiver } from '@/utils/walletCopy/session'
import { phoneSettingsFromDesktop } from '@/utils/walletCopy/localBundle'

type Offer = Extract<CopyMessage, { t: 'offer' }>
type Phase =
  | { kind: 'scan', error?: string }
  | { kind: 'looking', device: string }
  | { kind: 'code', code: string, device: string }
  | { kind: 'confirm', offer: Offer }
  | { kind: 'copying', name: string }
  | { kind: 'done' }
  | { kind: 'error', message: string }

const suite = secp256k1Suite(nativeAead)
/** the desktop's network names, in this app's */
const APP_CHAIN: Record<string, 'main' | 'test' | 'teratest'> = { main: 'main', test: 'test', ttn: 'teratest' }
const short = (key: string) => `${key.slice(0, 6)}…${key.slice(-6)}`

export default function CopyFromDesktopScreen() {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const { buildWalletFromMnemonic, rebuildWallet, switchProfile, walletBuilt } = useWallet()
  const { setMnemonic } = useLocalStorage()
  const [phase, setPhase] = useState<Phase>({ kind: 'scan' })
  const busy = useRef(false)
  const answer = useRef<((yes: boolean) => void) | null>(null)
  const builtOnce = useRef(walletBuilt)
  /** the offer, kept for applyLocal (runReceiver hands it to confirmWallet first) */
  const channelOffer = useRef<Offer | null>(null)

  // leaving the screen ends the copy: nothing is left waiting for a build
  useEffect(() => () => { answer.current?.(false); clearPendingDesktopCopies('left') }, [])

  const copy = useCallback(async (invite: CopyInvite) => {
    const me = { name: Device.deviceName || (Platform.OS === 'ios' ? 'iPhone' : 'Android phone'), platform: Platform.OS }
    setPhase({ kind: 'looking', device: invite.deviceName || t('copyd_from_computer') })
    let channel
    try {
      const { pipe } = await connectToDesktop(invite.instance)
      channel = await connectAsInitiator(suite, pipe, invite, me)
    } catch (error) {
      const code = error instanceof CopyTransportError ? error.code : 'failed'
      setPhase({ kind: 'error', message: t(code === 'unavailable' ? 'copyd_error_update' : code === 'not-found' ? 'copyd_error_not_found' : code === 'not-local' ? 'copyd_error_not_local' : 'copyd_error_generic') })
      haptics.error()
      return
    }

    let mnemonic = ''
    let chain: 'main' | 'test' | 'teratest' = 'main'
    try {
      await runReceiver(channel, {
        showCode: (code, peer) => setPhase({ kind: 'code', code, device: peer.name }),
        confirmWallet: async offer => {
          channelOffer.current = offer
          haptics.success()
          setPhase({ kind: 'confirm', offer })
          return await new Promise<boolean>(resolve => { answer.current = resolve })
        },
        createWallet: async (phrase, offer) => {
          const appChain = APP_CHAIN[offer.chain]
          if (!appChain) throw new CopyError('version', 'network')
          // Every profile offered must be one this phrase derives: a mismatched offer is refused.
          for (const p of offer.profiles) {
            if (recoverMnemonicWallet(phrase, '', p.index).identityKey !== p.identityKey) throw new CopyError('protocol', 'mismatch')
          }
          if (!(await setMnemonic(phrase))) throw new CopyError('internal', 'keychain')
          mnemonic = phrase
          chain = appChain
          // The profiles, by index: a record for each, named and coloured as on the computer.
          const top = Math.max(...offer.profiles.map(p => p.index))
          while (getProfilesState().profiles.length <= top) await appendProfile(appChain)
          for (const p of offer.profiles) {
            await updateProfile(p.index, { network: appChain, ...(p.name ? { name: p.name.slice(0, 24) } : {}) })
            if (p.color) await setProfileColor(p.index, p.color as any).catch(() => {})
          }
        },
        syncProfile: async (profile, reader) => {
          setPhase({ kind: 'copying', name: profile.name })
          const done = setPendingDesktopCopy(profile.index, chain, reader)
          // Build this profile: its records come in at the build's restore point (pendingCopy.ts).
          const build = (async () => {
            if (!builtOnce.current) {
              await setActiveProfile(profile.index)
              await buildWalletFromMnemonic(mnemonic)
              builtOnce.current = true
            } else if (getProfilesState().active === profile.index) {
              await rebuildWallet()
            } else {
              await switchProfile(profile.index)
            }
          })()
          const [counts] = await Promise.all([done, build])
          return counts
        },
        applyLocal: async bundle => {
          // offered profiles were checked above; settings merge, never wipe
          for (const profile of (channelOffer.current?.profiles ?? [])) {
            const settings = phoneSettingsFromDesktop(bundle, profile.index, channelOffer.current!.chain)
            if (settings) await applySettings({ chain, identityKey: profile.identityKey, profileIndex: profile.index }, JSON.stringify(settings)).catch(() => 0)
          }
        },
      })
      // back on the first profile copied
      const first = channelOffer.current?.profiles[0]?.index
      if (first !== undefined && getProfilesState().active !== first) await switchProfile(first)
      haptics.success()
      setPhase({ kind: 'done' })
    } catch (error) {
      clearPendingDesktopCopies('failed')
      const code = error instanceof CopyError ? error.code : 'internal'
      const message = (error as Error)?.message
      setPhase({ kind: 'error', message: t(code === 'declined' ? 'copyd_error_declined' : message === 'mismatch' ? 'copyd_error_mismatch' : code === 'version' ? 'copyd_error_update' : 'copyd_error_generic') })
      haptics.error()
    } finally {
      channel.close()
      busy.current = false
    }
  }, [t, setMnemonic, buildWalletFromMnemonic, rebuildWallet, switchProfile])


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
    } else {
      setPhase({ kind: 'scan', error: t(parsed.kind === 'error' && parsed.reason === 'expired' ? 'copyd_code_expired' : 'copyd_not_copy_code') })
      haptics.error()
    }
  }, [copy, t])

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS !== '1' || !testCode || fedTestCode.current) return
    fedTestCode.current = true
    onScan(testCode)
  }, [testCode, onScan])

  if (phase.kind === 'scan') {
    return (
      <View style={styles.full}>
        <StatusBar style="light" />
        <QRScanner onScan={onScan} onClose={() => router.back()} hintText={t('copyd_scan_hint')}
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

  if (phase.kind === 'done') {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Celebration onDone={() => router.dismissAll()} />
      </View>
    )
  }

  const body = (() => {
    switch (phase.kind) {
      case 'looking':
        return <>
          <CopyArt mode="searching" />
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">{t('copyd_looking', { device: phase.device })}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{t('copyd_looking_hint')}</Text>
          <ActivityIndicator color={colors.textSecondary} style={{ marginTop: spacing.md }} />
        </>
      case 'code':
        return <>
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">{t('copyd_check_code', { device: phase.device })}</Text>
          <Text style={[styles.code, { color: colors.textPrimary }]} accessibilityLabel={phase.code.split('').join(' ')}>{phase.code}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{t('copyd_check_code_hint')}</Text>
        </>
      case 'confirm':
        return <>
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">{t('copyd_is_this_yours')}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{t('copyd_is_this_yours_body')}</Text>
          <View style={[styles.fingerprint, { backgroundColor: colors.fill }]}>
            <Text style={[styles.mono, { color: colors.textPrimary }]}>{short(phase.offer.identityKey)}</Text>
          </View>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('copyd_profiles')}</Text>
          {phase.offer.profiles.map(p => (
            <Text key={p.index} style={[styles.profile, { color: colors.textPrimary }]}>{p.name} · <Text style={styles.mono}>{short(p.identityKey)}</Text></Text>
          ))}
          <View style={styles.actions}>
            <Button label={t('copyd_yes_copy')} onPress={() => { answer.current?.(true); answer.current = null }} haptic="tap" />
            <Button label={t('copyd_not_mine')} variant="plain" onPress={() => { answer.current?.(false); answer.current = null }} haptic="tap" />
          </View>
        </>
      case 'copying':
        return <>
          <CopyArt mode="copying" />
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">{t('copyd_copying')}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">{t('copyd_copying_profile', { name: phase.name })}</Text>
          <ActivityIndicator color={colors.textSecondary} style={{ marginTop: spacing.md }} />
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('copyd_keep_open')}</Text>
        </>
      case 'error':
        return <>
          <CopyArt mode="offline" />
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">{t('copyd_error_title')}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{phase.message}</Text>
          <View style={styles.actions}>
            <Button label={t('copyd_try_again')} onPress={() => setPhase({ kind: 'scan' })} haptic="tap" />
            <Button label={t('copyd_cancel')} variant="plain" onPress={() => router.back()} haptic="tap" />
          </View>
        </>
    }
  })()

  return (
    <View style={[styles.centered, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {body}
    </View>
  )
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.sm },
  scanBottom: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, alignItems: 'center' },
  scanWhere: { ...typography.footnote, color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  scanError: { ...typography.footnote, color: '#FF8A80', textAlign: 'center' },
  title: { ...typography.title3, textAlign: 'center', marginTop: spacing.lg },
  body: { ...typography.body, textAlign: 'center', maxWidth: 340 },
  hint: { ...typography.footnote, textAlign: 'center', marginTop: spacing.md },
  code: { fontSize: 52, fontWeight: '700', letterSpacing: 10, fontVariant: ['tabular-nums'], marginVertical: spacing.md },
  fingerprint: { borderRadius: radii.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, marginTop: spacing.md },
  mono: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  label: { ...typography.footnote, marginTop: spacing.lg, textTransform: 'uppercase', letterSpacing: 0.6 },
  profile: { ...typography.body },
  actions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.xl },
})
