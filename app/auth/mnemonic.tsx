import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  TextInput,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Platform,
  AccessibilityInfo,
  AppState
} from 'react-native'
import CustomSafeArea from '@bsv/expo-wallet-toolbox/ui/components/ui/CustomSafeArea'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, radii, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useTranslation } from 'react-i18next'
import i18n from '@/context/i18n/browserTranslations'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { PrivateKey } from '@bsv/sdk'
import { generateMnemonicWallet, recoverMnemonicWallet, validateMnemonic } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import { backupAttestation, type BackupMedium } from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { printRecoveryShares } from '@bsv/expo-wallet-toolbox/ui/printRecoveryShares'
import { copySecret, useSecureWindow } from '@/utils/secureClipboard'
import { buildBackupQuiz, isQuizAnswer, type QuizQuestion } from '@/utils/backupQuiz'
import { Directory } from 'expo-file-system'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import Celebration from '@bsv/expo-wallet-toolbox/ui/components/ui/Celebration'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'
import { BalancedText } from '@/components/ui/BalancedText'
import { KeysArt } from '@/components/art/KeysArt'
import { BRAND_NAME, brandMarkSvg } from '@/utils/brand'
import { recoveryDocument, recoveryFileName } from '@/utils/recoveryDocument'
import securityStore from '@/stores/securityStore'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import tryOutStore from '@/stores/tryOutStore'
import { printEmergencyKit } from '@/utils/printEmergencyKit'
import { useStartTryOut, type TryOutKind } from '@/components/tryout/useStartTryOut'
import { OpeningSteps } from '@/components/wallet/OpeningSteps'

type MnemonicMode = 'choose' | 'generate' | 'import'
const HANDWRITTEN_BACKUP_DELAY_MS = 15_000

type BackupSession = { identityKey: string }
// verified: the export itself proves the user holds the material (a re-read
// file, a print), so Confirm needs no word check. A copy proves nothing: the
// clipboard is cleared a minute later.
type BackupProgress = { session: BackupSession; medium: BackupMedium; attested: boolean; verified: boolean }
type BackupQuiz = { session: BackupSession; questions: QuizQuestion[]; step: number; wrongChoice: string | null }
type BackupMaterial = {
  mnemonic: string | null
  recoveredKeyWif: string | null
  value: string
  identityKey: string
}

export default function MnemonicScreen() {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const { buildWalletFromMnemonic, buildWalletFromRecoveredKey, rebuildWallet, backupRestore, getBackupRestore, walletBuilt, walletBuilding, profiles } =
    useWallet()
  const { start: startTryOut, starting: tryOutStarting } = useStartTryOut()
  const { setMnemonic: storeMnemonic, createMnemonic, getMnemonic, setRecoveredKey, getRecoveredKey, hasStoredIdentity, secretsReady, unlock } = useLocalStorage()
  const { flow } = useLocalSearchParams<{ flow?: 'backup' | 'import' }>()

  const [mode, setMode] = useState<MnemonicMode>(flow === 'backup' ? 'generate' : flow === 'import' ? 'import' : 'choose')
  const [mnemonic, setMnemonic] = useState<string>('')
  const [importedMnemonic, setImportedMnemonic] = useState<string>('')

  const [confirmationSession, setConfirmationSession] = useState<BackupSession | null>(null)
  const backupProgressRef = useRef<BackupProgress | null>(null)
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [loading, setLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [isCopying, setIsCopying] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [celebrating, setCelebrating] = useState(false)
  const [hasExistingWallet, setHasExistingWallet] = useState<boolean | null>(null)
  const [backupMaterial, setBackupMaterial] = useState<BackupMaterial | null>(null)
  const [backupReadStatus, setBackupReadStatus] = useState<'loading' | 'ready' | 'error' | 'none'>('loading')
  const [backupReadAttempt, setBackupReadAttempt] = useState(0)
  const [backupTab, setBackupTab] = useState<'phrase' | 'slices'>('phrase')
  const [quiz, setQuiz] = useState<BackupQuiz | null>(null)
  /**
   * The words stay hidden under a warning until "Show" (desktop's concealed phrase): shown for
   * one display of the secret only, so a new session starts hidden again.
   */
  const [revealedFor, setRevealedFor] = useState<BackupSession | null>(null)
  const [isPrintingKit, setIsPrintingKit] = useState(false)
  const generatingRef = useRef(false)
  const confirmingRef = useRef(false)
  const exportingRef = useRef(false)
  const flowRef = useRef(flow)
  flowRef.current = flow
  const isCurrentBackupFlow = () => flowRef.current === 'backup'
  const isBackup = flow === 'backup'
  const isRecoveryKey = isBackup && !!backupMaterial?.recoveredKeyWif
  const recoveryValue = isBackup ? backupMaterial?.value ?? '' : mnemonic
  const backupBusy = loading || isPrinting || isSaving || isCopying || isPrintingKit
  // A new display of saved key material gets its own confirmation window.
  // Time spent migrating, unlocking, or creating an unsaved phrase never counts.
  const backupSession = useMemo<BackupSession | null>(() => {
    if (!secretsReady || !recoveryValue || celebrating ||
      (!isBackup && (mode !== 'generate' || hasExistingWallet !== true))) return null
    return { identityKey: isBackup ? backupMaterial!.identityKey : recoverMnemonicWallet(mnemonic).identityKey }
  }, [flow, isBackup, secretsReady, recoveryValue, celebrating, mode, hasExistingWallet, backupMaterial, mnemonic])
  const backupSessionRef = useRef(backupSession)
  backupSessionRef.current = backupSession
  const confirmationAvailable = backupSession !== null && confirmationSession === backupSession
  const quizActive = quiz !== null && backupSession !== null && quiz.session === backupSession
  const revealed = backupSession !== null && revealedFor === backupSession

  // Android: no screenshots or recents thumbnail while key material (shown,
  // being checked, or being typed in) is on screen.
  const secretOnScreen = isBackup
    ? backupReadStatus === 'ready' && !!backupMaterial
    : (mode === 'generate' && !!mnemonic && !celebrating) || (mode === 'import' && importedMnemonic.length > 0)
  useSecureWindow(secretOnScreen)

  useEffect(() => {
    backupSessionRef.current = backupSession
    confirmingRef.current = false
    backupProgressRef.current = null
    setCopied(false)
    setQuiz(null)
    if (!backupSession) return
    const timer = setTimeout(() => {
      if (backupSessionRef.current === backupSession) setConfirmationSession(backupSession)
    }, HANDWRITTEN_BACKUP_DELAY_MS)
    return () => {
      clearTimeout(timer)
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
      if (backupSessionRef.current === backupSession) backupSessionRef.current = null
    }
  }, [backupSession])

  // Hidden again whenever the app goes to the background (desktop blurs on losing focus).
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') setRevealedFor(null)
    })
    return () => sub.remove()
  }, [])

  // Expo Router can reuse this screen when only its flow parameter changes.
  useEffect(() => {
    setMode(flow === 'backup' ? 'generate' : flow === 'import' ? 'import' : 'choose')
    confirmingRef.current = false
    backupProgressRef.current = null
    setCelebrating(false)
  }, [flow])

  // Read the saved identity only after migration. Failed or cancelled unlocks
  // remain in this backup-only screen and can never fall through to creation.
  useEffect(() => {
    let cancelled = false
    setBackupMaterial(null)
    setBackupReadStatus('loading')
    backupProgressRef.current = null
    if (flow !== 'backup' || !secretsReady) return

    const readBackup = async () => {
      try {
        // nothing to back up yet: say so, instead of a failed unlock
        if (!(await hasStoredIdentity())) {
          if (!cancelled) setBackupReadStatus('none')
          return
        }
        const phrase = await getMnemonic()
        if (cancelled) return
        let material: BackupMaterial
        if (phrase) {
          material = {
            mnemonic: phrase, recoveredKeyWif: null, value: phrase,
            identityKey: recoverMnemonicWallet(phrase).identityKey
          }
        } else {
          const wif = await getRecoveredKey()
          if (cancelled) return
          if (!wif) throw new Error('Recovery material unavailable')
          const key = PrivateKey.fromWif(wif)
          material = {
            mnemonic: null, recoveredKeyWif: wif, value: key.toHex(),
            identityKey: key.toPublicKey().toString()
          }
        }
        setBackupMaterial(material)
        setBackupReadStatus('ready')
      } catch {
        if (!cancelled) setBackupReadStatus('error')
      }
    }
    void readBackup()
    return () => { cancelled = true }
  }, [flow, secretsReady, getMnemonic, getRecoveredKey, hasStoredIdentity, backupReadAttempt])

  const handleRetryBackup = async () => {
    setBackupReadStatus('loading')
    try {
      await unlock()
      if (isCurrentBackupFlow()) setBackupReadAttempt(attempt => attempt + 1)
    } catch {
      setBackupReadStatus('error')
    }
  }

  // Existing keys can be present before the wallet manager finishes migrating,
  // unlocking, or building. Check storage before offering a new identity.
  useEffect(() => {
    if (!secretsReady || flow === 'backup') return
    let cancelled = false
    hasStoredIdentity().then(existing => {
      if (!cancelled) setHasExistingWallet(existing)
    }).catch(() => {
      if (!cancelled) {
        // i18n.t, not t: keeps this storage check from re-running on a language change.
        showToast(i18n.t('mnemonic_err_check_existing'), { type: 'error' })
        router.back()
      }
    })
    return () => { cancelled = true }
  }, [flow, secretsReady, hasStoredIdentity])

  useEffect(() => {
    if (flow !== 'backup' && mode === 'choose' && hasExistingWallet) router.replace({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
  }, [flow, mode, hasExistingWallet])

  // Generate a new mnemonic and immediately build the wallet
  const handleGenerateNew = async () => {
    if (isCurrentBackupFlow() || generatingRef.current || !secretsReady || walletBuilding) return
    generatingRef.current = true
    setLoading(true)
    try {
      if (walletBuilt || await hasStoredIdentity()) {
        router.replace({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
        return
      }
      if (isCurrentBackupFlow()) return
      const wallet = generateMnemonicWallet()

      // Store and build the wallet immediately so it is ready by the time the
      // user finishes the save screen. (Print Recovery Shares no longer needs
      // this — it derives the identity key from the mnemonic itself.)
      console.log('[Mnemonic] Building wallet eagerly after mnemonic generation')
      const stored = await createMnemonic(wallet.mnemonic)
      if (!stored) {
        if (await hasStoredIdentity()) router.replace({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
        else showToast(t('mnemonic_err_create'), { type: 'error' })
        return
      }
      setMnemonic(wallet.mnemonic)
      setMode('generate')
      setHasExistingWallet(true)
      try {
        await backupAttestation.markPending(wallet.identityKey)
      } catch (error) {
        console.warn('[Mnemonic] Could not record pending backup reminder:', error)
      }
      await buildWalletFromMnemonic(wallet.mnemonic)
      console.log('[Mnemonic] Wallet built successfully during generate flow')
    } catch (error: any) {
      console.error('Error generating mnemonic:', error)
      showToast(t('mnemonic_err_generate'), { type: 'error' })
    } finally {
      generatingRef.current = false
      setLoading(false)
    }
  }

  // Completed exports count as a backup immediately. Platforms that only report
  // opening an export dialog reveal Confirm for the user to attest completion.
  const recordExport = async (session: BackupSession, medium: BackupMedium, attestImmediately = true, verified = true) => {
    if (backupSessionRef.current !== session) return
    setConfirmationSession(session)
    // a copy after a saved file or a print doesn't undo that verified export
    if (!verified && backupProgressRef.current?.session === session && backupProgressRef.current.verified) return
    const progress: BackupProgress = { session, medium, attested: false, verified }
    backupProgressRef.current = progress
    if (!attestImmediately) return
    try {
      await backupAttestation.set(session.identityKey, medium)
      void tryOutStore.refresh(session.identityKey)
      if (backupSessionRef.current === session && backupProgressRef.current === progress) progress.attested = true
    } catch {
      if (backupSessionRef.current === session) {
        showToast(t('mnemonic_err_save_backup'), { type: 'error' })
      }
    }
  }

  // Save to a user-selected folder. A dismissed share sheet does not prove a
  // file was saved, so attest only after writing and verifying the actual file.
  const handleSaveMnemonic = async () => {
    if (!backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current || exportingRef.current) return
    exportingRef.current = true
    setIsSaving(true)
    let directorySelected = false
    try {
      const directory = await Directory.pickDirectoryAsync()
      if (backupSessionRef.current !== backupSession) return
      directorySelected = true
      const kind = isRecoveryKey ? 'key' : 'phrase'
      const savedAt = new Date()
      const document = recoveryDocument({ value: recoveryValue, kind, savedAt })
      const file = directory.createFile(recoveryFileName(kind, savedAt), 'text/plain')
      file.write(document)
      if (await file.text() !== document) throw new Error('Recovery file could not be verified')
      await recordExport(backupSession, 'phrase')
    } catch (error) {
      console.info('[Mnemonic] Saving recovery keys did not complete:', error instanceof Error ? error.message : error)
      if (directorySelected && backupSessionRef.current === backupSession) {
        showToast(t('mnemonic_err_save_keys'), { type: 'error' })
      }
    } finally {
      exportingRef.current = false
      setIsSaving(false)
    }
  }

  const handleCopyMnemonic = async () => {
    if (!backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current || exportingRef.current) return
    exportingRef.current = true
    setIsCopying(true)
    try {
      // Sensitive, local-only, and wiped after a minute — so a copy is a way to
      // move the words, not a backup. Confirm still runs the word check.
      const succeeded = await copySecret(recoveryValue)
      if (!succeeded || backupSessionRef.current !== backupSession) return
      setCopied(true)
      showToast(t('backup_copied_clears'), { type: 'success' })
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
      copiedTimeoutRef.current = setTimeout(() => {
        if (backupSessionRef.current === backupSession) setCopied(false)
      }, 3000)
      await recordExport(backupSession, 'phrase', false, false)
    } catch (error) {
      console.info('[Mnemonic] Copying recovery keys did not complete:', error instanceof Error ? error.message : error)
    } finally {
      exportingRef.current = false
      setIsCopying(false)
    }
  }

  /**
   * "Show my recovery phrase". A saved wallet's phrase (Settings → Back up) asks first: Face ID or
   * the passcode, then not again for five minutes (utils/reauth.ts). A phrase made just now
   * doesn't: nobody else has had the phone in between.
   */
  const handleReveal = async () => {
    if (revealed || !backupSession) return
    if (isBackup && !(await securityStore.reauthenticate(t(isRecoveryKey ? 'sec2_show_key' : 'sec2_show_phrase')))) return
    if (backupSessionRef.current === backupSession) setRevealedFor(backupSession)
  }

  /** Before backup shares or the kit leave a saved wallet's screen: asks first, as above. */
  const confirmSecret = async (reason: string) => !isBackup || (await securityStore.reauthenticate(reason))

  // The emergency kit: the words, the Identifier as a QR code, how to restore and where to keep
  // it, on one printable page (utils/emergencyKit.ts). Like a print of the shares, a printed kit
  // counts as a backup; Android only reports the print window opening, so Confirm attests there.
  const handlePrintKit = async () => {
    if (!backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current || exportingRef.current || isRecoveryKey) return
    if (!(await confirmSecret(t('sec_print_kit')))) return
    exportingRef.current = true
    setIsPrintingKit(true)
    try {
      // the phrase's wallet is its first profile: the name it goes by here
      const first = profiles?.find(p => p.index === 0)
      const walletName = first ? profileLabel(first, t) : BRAND_NAME
      await printEmergencyKit({ phrase: recoveryValue, identityKey: backupSession.identityKey, walletName })
      if (backupSessionRef.current !== backupSession) return
      await recordExport(backupSession, 'phrase', Platform.OS !== 'android')
    } catch (error: any) {
      console.info('[Mnemonic] Print emergency kit did not complete:', error?.message)
    } finally {
      exportingRef.current = false
      setIsPrintingKit(false)
    }
  }

  // "Try out BSV Browser first" / "Try with free test coins": a wallet made now, its backup left
  // for later (components/tryout/useStartTryOut.ts); Home then says it's a try-out wallet.
  const handleTryOut = async (kind: TryOutKind) => {
    if (isCurrentBackupFlow() || loading || tryOutStarting) return
    const outcome = await startTryOut(kind)
    if (outcome === 'created') {
      router.dismissAll()
      router.push('/wallet')
    } else if (outcome === 'exists') {
      router.replace({ pathname: '/auth/mnemonic', params: { flow: 'backup' } })
    } else if (outcome === 'refused' || outcome === 'failed') {
      showToast(t('mnemonic_err_create'), { type: 'error' })
    }
  }

  const handlePrintRecoveryShares = async () => {
    if (!backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current || exportingRef.current) return
    if (!(await confirmSecret(t('backup_print_slices')))) return
    exportingRef.current = true
    setIsPrinting(true)
    try {
      const result = await printRecoveryShares({
        mnemonic: isBackup ? backupMaterial!.mnemonic : mnemonic,
        recoveredKeyWif: isBackup ? backupMaterial!.recoveredKeyWif : null,
        // Without this, generatePrintHTML falls back to "your wallet app" and
        // the printed sheet — a permanent offline artefact — never names the
        // app that can actually read it back.
        appName: BRAND_NAME,
        brand: { markSvg: brandMarkSvg(64) }
      })
      if (backupSessionRef.current !== backupSession) return
      if (!result.ok) {
        showToast(
          result.reason === 'unsupported-word-count'
            ? t('vault_shares_word_count')
            : t('vault_shares_unavailable'),
          { type: 'error' }
        )
      } else {
        // Android resolves when the print dialog opens, so Confirm must attest
        // that printing completed. iOS reports completion or cancellation.
        await recordExport(backupSession, 'shares', Platform.OS !== 'android')
      }
    } catch (error: any) {
      console.info('[Mnemonic] Print recovery shares did not complete:', error?.message)
    } finally {
      exportingRef.current = false
      setIsPrinting(false)
    }
  }

  // Handwritten backups become eligible after the delay; elapsed time alone
  // never marks a wallet backed up. Export attestations need no duplicate write.
  // A handwritten (or only copied) phrase gets a short word check first; a
  // verified file or a print does not, and neither does a hex key.
  const handleConfirmBackup = async () => {
    if (!backupSession || backupSessionRef.current !== backupSession || !confirmationAvailable || backupBusy || confirmingRef.current || exportingRef.current || flowRef.current !== flow) return
    const progress = backupProgressRef.current?.session === backupSession ? backupProgressRef.current : null
    if (!isRecoveryKey && !progress?.verified) {
      const questions = buildBackupQuiz(recoveryValue.trim().split(/\s+/).filter(Boolean))
      if (questions.length > 0) {
        setQuiz({ session: backupSession, questions, step: 0, wrongChoice: null })
        return
      }
    }
    await completeBackup(backupSession)
  }

  const handleQuizChoice = async (choice: string) => {
    if (!quiz || !backupSession || quiz.session !== backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current) return
    const question = quiz.questions[quiz.step]
    if (!isQuizAnswer(question, choice)) {
      setQuiz({ ...quiz, wrongChoice: choice })
      AccessibilityInfo.announceForAccessibility(t('backup_quiz_wrong'))
      return
    }
    if (quiz.step + 1 < quiz.questions.length) {
      setQuiz({ ...quiz, step: quiz.step + 1, wrongChoice: null })
      return
    }
    await completeBackup(quiz.session)
  }

  const showPhraseAgain = () => {
    setQuiz(null)
    setBackupTab('phrase')
  }

  // Leaves without recording a backup: the pending reminder stays, so the
  // wallet keeps asking until the phrase is checked, saved, or printed.
  const handleSkipQuiz = () => {
    if (!quiz || !backupSession || quiz.session !== backupSession || backupSessionRef.current !== backupSession || backupBusy || confirmingRef.current) return
    confirmingRef.current = true
    if (isBackup) router.back()
    else setCelebrating(true)
  }

  // The original Confirm path: attest unless an export already did, then leave.
  const completeBackup = async (backupSession: BackupSession) => {
    if (backupSessionRef.current !== backupSession || confirmationSession !== backupSession || backupBusy || confirmingRef.current || exportingRef.current || flowRef.current !== flow) return
    confirmingRef.current = true
    setLoading(true)
    try {
      const progress = backupProgressRef.current?.session === backupSession ? backupProgressRef.current : null
      if (!progress?.attested) {
        const medium = progress?.medium ?? 'phrase'
        await backupAttestation.set(backupSession.identityKey, medium)
        if (backupSessionRef.current !== backupSession) return
        backupProgressRef.current = { session: backupSession, medium, attested: true, verified: progress?.verified ?? false }
      }
      if (backupSessionRef.current !== backupSession) return
      // a try-out wallet that's backed up is simply this person's wallet now
      void tryOutStore.refresh(backupSession.identityKey)
      if (isBackup) {
        showToast(t('mnemonic_backup_confirmed'), { type: 'success' })
        router.back()
      }
      else setCelebrating(true)
    } catch {
      confirmingRef.current = false
      if (backupSessionRef.current === backupSession) {
        showToast(t('mnemonic_err_save_backup'), { type: 'error' })
      }
    } finally {
      setLoading(false)
    }
  }

  // Validate and continue with imported mnemonic or hex private key
  const handleContinueWithImported = async () => {
    if (isCurrentBackupFlow()) return
    const trimmed = importedMnemonic.trim()

    // Detect 64-char hex string as a raw private key
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      setLoading(true)
      try {
        const importedKey = PrivateKey.fromHex(trimmed)
        const wif = importedKey.toWif()
        // Computed directly from the key, not through the wallet: recording
        // this depended on the just-(re)built wallet's permissions manager
        // resolving getPublicKey, which is only ready once the build (and any
        // backup replay inside it) fully settles — an async chain with too
        // many places to silently miss. The identity key is exactly this
        // key's public key regardless, so write it before the wallet exists
        // at all.
        const identityKey = importedKey.toPublicKey().toString()
        const stored = await setRecoveredKey(wif)
        if (!stored) {
          const choice = await showAlert({
            title: t('mnemonic_biometric_title'),
            message: t('mnemonic_biometric_body'),
            buttons: [
              { text: 'Cancel', style: 'cancel', key: 'cancel' },
              { text: 'Try Again', key: 'retry' },
            ],
          })
          if (choice === 'retry') await handleContinueWithImported()
          return
        }
        if (walletBuilt) {
          // Replacing the auto-created wallet from onboarding's backup
          // reminder — buildWalletFromRecoveredKey no-ops once a wallet is
          // already built, so tear it down and re-trigger the build instead.
          await rebuildWallet({ restoreFromBackup: true })
        } else {
          await buildWalletFromRecoveredKey(wif, { restoreFromBackup: true })
        }
        if (await handledRestoreFailure(() => handleContinueWithImported())) return
        // An imported key is, by definition, already backed up — the user just
        // proved they hold it. Recording this here means the reminder never
        // nags someone who imported instead of generating.
        await backupAttestation.set(identityKey, 'phrase')
        setCelebrating(true)
      } catch (error: any) {
        console.error('[Mnemonic] Error importing hex key:', error)
        showToast(t('mnemonic_err_invalid_key'), { type: 'error' })
      } finally {
        setLoading(false)
      }
      return
    }

    if (!validateMnemonic(trimmed)) {
      await showAlert({
        title: t('mnemonic_invalid_input_title'),
        message: t('mnemonic_invalid_input_body'),
      })
      return
    }

    await initializeWallet(trimmed, { restore: true })
  }

  /**
   * Deal with an import whose backup replay failed.
   *
   * Returns true when the failure was handled and the caller must NOT proceed to the
   * celebration: the wallet was deliberately not built, because a half-replayed database
   * presented as a working wallet is the one outcome worth blocking. `retry` re-runs the
   * same import; the alternative rebuilds without a restore, which yields a usable wallet
   * with no history.
   *
   * Reads getBackupRestore() rather than the `backupRestore` render value: this runs
   * immediately after the build's own await, where the captured value is still the
   * pre-build one.
   */
  const handledRestoreFailure = async (retry: () => Promise<void>): Promise<boolean> => {
    const state = getBackupRestore()
    if (state.phase !== 'failed') return false

    setLoading(false)
    const choice = await showAlert({
      title: t('restore_backup_failed_title'),
      message: `${t('restore_backup_failed_message')}${state.error ? `\n\n${state.error}` : ''}`,
      buttons: [
        { text: t('restore_backup_retry'), key: 'retry' },
        // Destructive, not cancel: abandoning the history forfeits past change
        // outputs whose derivation data only existed in the backup.
        { text: t('restore_backup_skip'), key: 'skip', style: 'destructive' }
      ]
    })

    if (choice === 'retry') {
      await retry()
      return true
    }

    // Without a restore: a working wallet, no past transactions, and past change outputs
    // that stay unspendable because their derivation data only ever existed in the backup.
    const trimmed = importedMnemonic.trim()
    if (validateMnemonic(trimmed)) await initializeWallet(trimmed, { restore: false })
    return true
  }

  // Initialize wallet with mnemonic
  const initializeWallet = async (mnemonicPhrase: string, opts?: { restore?: boolean }) => {
    if (isCurrentBackupFlow()) return
    setLoading(true)
    try {
      console.log('[Mnemonic] Starting wallet initialization with mnemonic')
      const stored = await storeMnemonic(mnemonicPhrase)
      if (!stored) {
        const choice = await showAlert({
          title: t('mnemonic_biometric_title'),
          message: t('mnemonic_biometric_body'),
          buttons: [
            { text: 'Cancel', style: 'cancel', key: 'cancel' },
            { text: 'Try Again', key: 'retry' },
          ],
        })
        if (choice === 'retry') await initializeWallet(mnemonicPhrase, opts)
        return
      }
      // An imported phrase replays the encrypted backup log BEFORE the wallet becomes
      // usable — the phrase alone cannot rebuild change-output derivation data. A freshly
      // generated wallet passes no options and skips this entirely, since there is
      // nothing on the server under a brand-new seed.
      if (walletBuilt) {
        // Replacing the auto-created wallet from onboarding's backup reminder —
        // buildWalletFromMnemonic no-ops once a wallet is already built, so tear
        // it down and re-trigger the build instead.
        await rebuildWallet({ restoreFromBackup: opts?.restore === true })
      } else {
        await buildWalletFromMnemonic(mnemonicPhrase, { restoreFromBackup: opts?.restore === true })
      }
      if (opts?.restore === true && (await handledRestoreFailure(() => initializeWallet(mnemonicPhrase, opts)))) {
        return
      }
      // initializeWallet is only ever reached via the import path — an imported
      // phrase is by definition already backed up, so record it and skip the
      // nag. Computed directly from the phrase (recoverMnemonicWallet already
      // derives it) rather than through the wallet's getPublicKey — that
      // depended on the just-(re)built wallet's permissions manager being
      // ready, an async chain (rebuild → auto-build effect → possible backup
      // replay) with too many places to silently miss.
      await backupAttestation.set(recoverMnemonicWallet(mnemonicPhrase).identityKey, 'phrase')
      setCelebrating(true)
    } catch (error: any) {
      console.error('[Mnemonic] Error setting up wallet:', error)
      showToast(t('mnemonic_err_setup'), { type: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const backupBackHeader = (
    <View style={s.backupHeader}>
      <TouchableOpacity
        style={s.backButton}
        // from the word check, back means "show me the phrase again"
        onPress={() => (quizActive ? showPhraseAgain() : router.back())}
        accessibilityRole="button"
        accessibilityLabel={t('go_back')}
      >
        <Ionicons name="chevron-back" size={24} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  )

  if (isBackup && (!secretsReady || backupReadStatus !== 'ready' || !backupMaterial)) {
    return (
      <CustomSafeArea style={[s.screen, { backgroundColor: colors.background }]}>
        {backupBackHeader}
        <View style={s.centeredContent}>
          {backupReadStatus === 'none' || backupReadStatus === 'error' ? (
            <View style={s.stateBlock}>
              <KeysArt state={backupReadStatus === 'none' ? 'none' : 'locked'} />
              <BalancedText style={[s.stateTitle, { color: colors.textPrimary }]} accessibilityRole="header">
                {t(backupReadStatus === 'none' ? 'backup_no_wallet_title' : 'backup_read_error_title')}
              </BalancedText>
              <BalancedText style={[s.stateBody, { color: colors.textSecondary }]}>
                {t(backupReadStatus === 'none' ? 'backup_no_wallet_body' : 'backup_read_error_body')}
              </BalancedText>
              <PressableScale
                style={[s.primaryButton, s.stateButton, { backgroundColor: colors.accent }]}
                onPress={
                  backupReadStatus === 'none'
                    ? // the create-or-import choice
                      () => router.replace('/auth/mnemonic')
                    : handleRetryBackup
                }
                haptic="tap"
                accessibilityRole="button"
                accessibilityLabel={t(backupReadStatus === 'none' ? 'import_prompt_create' : 'backup_unlock_retry')}
              >
                <Ionicons
                  name={backupReadStatus === 'none' ? 'add-circle-outline' : 'lock-open-outline'}
                  size={20}
                  color={colors.textOnAccent}
                  style={s.btnIcon}
                />
                <Text style={[s.btnLabel, { color: colors.textOnAccent }]}>
                  {t(backupReadStatus === 'none' ? 'import_prompt_create' : 'backup_unlock_retry')}
                </Text>
              </PressableScale>
            </View>
          ) : <ActivityIndicator />}
        </View>
      </CustomSafeArea>
    )
  }

  if (!isBackup && (!secretsReady || hasExistingWallet === null || (mode === 'choose' && hasExistingWallet))) {
    return <CustomSafeArea style={[s.screen, { backgroundColor: colors.background }]}><ActivityIndicator /></CustomSafeArea>
  }

  // ─── Celebration overlay (wallet created) ────────────────────────────
  if (celebrating && !isBackup) {
    return (
      <View style={[s.screen, s.celebrationScreen, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Celebration
          onDone={() => {
            // dismissAll() returns to the existing root /index (Browser). Do NOT push('/')
            // after — that mounts a SECOND Browser on top, leaking a duplicate that
            // re-renders forever (2x JS work on every nav/SSE tick).
            router.dismissAll()
          }}
        />
      </View>
    )
  }

  // ─── Choose mode ──────────────────────────────────────────────────────
  if (!isBackup && mode === 'choose') {
    return (
      <CustomSafeArea style={[s.screen, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={s.centeredContent}>
          {/* Hero icon */}
          <View style={[s.heroIcon, { backgroundColor: colors.fillTertiary }]}>
            <Ionicons name="key-outline" size={40} color={colors.accent} />
          </View>

          <BalancedText style={[s.largeTitle, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('wallet_data')}
          </BalancedText>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            Your keys and transactions are stored on this device{' '}
            <Text style={{ fontWeight: 'bold', fontStyle: 'italic' }}>only</Text>. Expect occasional loss.{'\n\n'}
            Designed for p2p electronic cash.{'\n'}
            <Text style={{ fontWeight: 'bold' }}>Not life savings</Text>.
          </Text>

          {/* Actions */}
          <View style={s.actionArea}>
            <PressableScale
              style={[s.primaryButton, { backgroundColor: colors.accent }]}
              onPress={handleGenerateNew}
              disabled={loading || walletBuilding}
              haptic="confirm"
            >
              <Ionicons name="add-circle-outline" size={22} color={colors.textOnAccent} style={s.btnIcon} />
              <View style={s.btnTextGroup}>
                <Text style={[s.btnLabel, { color: colors.textOnAccent }]}>{t('create_new_wallet')}</Text>
                <Text style={[s.btnCaption, { color: colors.textOnAccent, opacity: 0.75 }]}>
                  {t('generate_recovery_phrase_caption')}
                </Text>
              </View>
            </PressableScale>

            <PressableScale
              style={[
                s.secondaryButton,
                { backgroundColor: colors.fill }
              ]}
              onPress={() => setMode('import')}
              haptic="tap"
            >
              <Ionicons name="download-outline" size={22} color={colors.accent} style={s.btnIcon} />
              <View style={s.btnTextGroup}>
                <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{t('import_existing_wallet')}</Text>
                <Text style={[s.btnCaption, { color: colors.textSecondary }]}>{t('paste_recovery_phrase')}</Text>
              </View>
            </PressableScale>

            {/* Desktop's welcome: try it first, a real wallet now with the backup later, or on
                free test coins (components/tryout). */}
            <PressableScale
              style={[s.secondaryButton, { backgroundColor: colors.fillTertiary }]}
              onPress={() => void handleTryOut('main')}
              disabled={loading || walletBuilding || !!tryOutStarting}
              haptic="tap"
              accessibilityRole="button"
              accessibilityLabel={t('greeter_try_out')}
              testID="try-out-main"
            >
              {tryOutStarting === 'main' ? (
                <ActivityIndicator color={colors.textPrimary} style={s.btnIcon} />
              ) : (
                <Ionicons name="sparkles-outline" size={22} color={colors.accent} style={s.btnIcon} />
              )}
              <View style={s.btnTextGroup}>
                <Text style={[s.btnLabel, { color: colors.textPrimary }]}>
                  {tryOutStarting === 'main' ? t('greeter_try_out_setting_up') : t('greeter_try_out')}
                </Text>
                <Text style={[s.btnCaption, { color: colors.textSecondary }]}>{t('tryout_card_body')}</Text>
              </View>
            </PressableScale>
            <PressableScale
              style={[s.textButton, s.tryTestButton]}
              onPress={() => void handleTryOut('test')}
              disabled={loading || walletBuilding || !!tryOutStarting}
              haptic="tap"
              accessibilityRole="button"
              accessibilityLabel={t('greeter_try_test_coins')}
              testID="try-out-test"
            >
              <Text style={[s.textButtonLabel, { color: colors.textSecondary }]}>
                {tryOutStarting === 'test' ? t('greeter_try_test_progress') : t('greeter_try_test_coins')}
              </Text>
            </PressableScale>
          </View>

          {/* Legal disclaimer */}
          <Text style={[s.legalText, { color: colors.textTertiary }]}>
            By continuing, you agree to our{' '}
            <Text
              style={[s.legalLink, { color: colors.textTertiary }]}
              onPress={() => Linking.openURL('https://mobile.bsvb.tech/privacy.html')}
            >
              privacy
            </Text>{' '}
            and{' '}
            <Text
              style={[s.legalLink, { color: colors.textTertiary }]}
              onPress={() => Linking.openURL('https://mobile.bsvb.tech/usage.html')}
            >
              usage
            </Text>{' '}
            policies.
          </Text>

          {/* Cancel */}
          <PressableScale style={s.textButton} onPress={() => router.back()} haptic="tap">
            <Text style={[s.textButtonLabel, { color: colors.textSecondary }]}>{t('cancel')}</Text>
          </PressableScale>
        </View>
      </CustomSafeArea>
    )
  }

  // ─── Generate mode ────────────────────────────────────────────────────
  if ((isBackup || mode === 'generate') && quizActive) {
    const question = quiz.questions[quiz.step]
    return (
      <CustomSafeArea style={[s.screen, { backgroundColor: colors.backgroundSecondary }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {backupBackHeader}
        <ScrollView contentContainerStyle={s.saveScroll} showsVerticalScrollIndicator={false}>
          <BalancedText style={[s.saveTitle, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('backup_quiz_title')}
          </BalancedText>
          <BalancedText style={[s.saveSubtitle, { color: colors.textSecondary }]}>{t('backup_quiz_subtitle')}</BalancedText>

          <View style={[s.phraseCard, { backgroundColor: colors.backgroundElevated }]} testID="backup-quiz">
            <Text style={[s.quizProgress, { color: colors.textTertiary }]}>
              {t('backup_quiz_progress', { current: quiz.step + 1, total: quiz.questions.length })}
            </Text>
            <Text style={[s.quizPrompt, { color: colors.textPrimary }]} accessibilityRole="header">
              {t('backup_quiz_word_n', { n: question.position + 1 })}
            </Text>
            {/* tap to choose: no keyboard, so nothing typed can be logged */}
            <View style={s.wordGrid}>
              {question.choices.map(choice => {
                const wrong = quiz.wrongChoice === choice
                return (
                  <PressableScale
                    key={`${quiz.step}-${choice}`}
                    style={[
                      s.quizChoice,
                      { backgroundColor: colors.fillTertiary, borderColor: wrong ? colors.error : 'transparent' }
                    ]}
                    onPress={() => handleQuizChoice(choice)}
                    disabled={backupBusy}
                    haptic="tap"
                    accessibilityRole="button"
                    accessibilityLabel={choice}
                  >
                    <Text style={[s.wordText, { color: colors.textPrimary }]}>{choice}</Text>
                  </PressableScale>
                )
              })}
            </View>
          </View>

          {quiz.wrongChoice !== null && (
            <View style={s.hintRow}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.error} style={{ marginTop: 2 }} />
              <Text style={[s.hintText, { color: colors.textSecondary }]}>{t('backup_quiz_wrong')}</Text>
            </View>
          )}
        </ScrollView>

        <View style={[s.saveFooter, { borderTopColor: colors.separator, backgroundColor: colors.backgroundSecondary }]}>
          <PressableScale
            style={[s.primaryButton, { backgroundColor: colors.fillTertiary }]}
            onPress={showPhraseAgain}
            disabled={backupBusy}
            haptic="tap"
            accessibilityRole="button"
            accessibilityLabel={t('backup_quiz_show_phrase')}
          >
            {loading ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <>
                <Ionicons name="eye-outline" size={20} color={colors.textPrimary} style={s.btnIcon} />
                <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{t('backup_quiz_show_phrase')}</Text>
              </>
            )}
          </PressableScale>
          <PressableScale
            style={[s.textButton, s.quizSkip]}
            onPress={handleSkipQuiz}
            disabled={backupBusy}
            haptic="tap"
            accessibilityRole="button"
            accessibilityLabel={t('backup_quiz_skip')}
          >
            <Text style={[s.textButtonLabel, { color: colors.textSecondary }]}>{t('backup_quiz_skip')}</Text>
          </PressableScale>
        </View>
      </CustomSafeArea>
    )
  }

  if (isBackup || mode === 'generate') {
    const words = isRecoveryKey ? [] : recoveryValue.trim().split(/\s+/).filter(Boolean)
    const confirmEnabled = confirmationAvailable && !backupBusy && !!recoveryValue
    const tabs: { key: 'phrase' | 'slices'; label: string }[] = [
      { key: 'phrase', label: t(isRecoveryKey ? 'backup_tab_key' : 'backup_tab_phrase') },
      { key: 'slices', label: t('backup_tab_slices') }
    ]
    return (
      // grey canvas, so the flat phrase and slices cards read without a border
      <CustomSafeArea style={[s.screen, { backgroundColor: colors.backgroundSecondary }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {backupBackHeader}
        <ScrollView contentContainerStyle={s.saveScroll} showsVerticalScrollIndicator={false}>
          <BalancedText style={[s.saveTitle, { color: colors.textPrimary }]} accessibilityRole="header">
            {isRecoveryKey ? t('save_recovery_phrase_heading') : t('save_words_title')}
          </BalancedText>
          <BalancedText style={[s.saveSubtitle, { color: colors.textSecondary }]}>{t('save_words_subtitle')}</BalancedText>

          {/* two ways to keep the same secret: the words themselves, or printed slices */}
          <View style={[s.segment, { backgroundColor: colors.surfaceSunken }]} accessibilityRole="tablist">
            {tabs.map(tab => {
              const on = backupTab === tab.key
              return (
                <PressableScale
                  key={tab.key}
                  onPress={() => setBackupTab(tab.key)}
                  haptic="tap"
                  style={[
                    s.segmentItem,
                    on && { backgroundColor: colors.surfaceRaised }
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={tab.label}
                >
                  <Text style={[s.segmentText, { color: on ? colors.textPrimary : colors.textSecondary }]}>
                    {tab.label}
                  </Text>
                </PressableScale>
              )
            })}
          </View>

          {backupTab === 'phrase' ? (
            <View>
              {/* Numbered, so the order is impossible to get wrong when writing it
                  down. The warning hint under it says why it matters. */}
              <View style={[s.phraseCard, { backgroundColor: colors.backgroundElevated }]}>
                {!revealed ? (
                  // Hidden under a warning until "Show": nothing secret is drawn, only blanks.
                  <View testID="phrase-concealed">
                    <View style={s.wordGrid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                      {Array.from({ length: isRecoveryKey ? 4 : Math.max(words.length, 12) }, (_, i) => (
                        <View key={i} style={[s.wordCell, { backgroundColor: colors.fillTertiary }]}>
                          <Text style={[s.wordIndex, { color: colors.textQuaternary }]}>{isRecoveryKey ? '' : i + 1}</Text>
                          <View style={[s.wordBlank, { backgroundColor: colors.fill }]} />
                        </View>
                      ))}
                    </View>
                    <View style={[s.concealOverlay, { backgroundColor: colors.backgroundElevated }]}>
                      <Ionicons name="eye-off-outline" size={28} color={colors.textSecondary} />
                      <BalancedText style={[s.concealText, { color: colors.textSecondary }]}>
                        {t(isRecoveryKey ? 'backup_key_hint' : 'tryout_backup_warning_phrase')}
                      </BalancedText>
                      <PressableScale
                        style={[s.revealButton, { backgroundColor: colors.accent }]}
                        onPress={() => void handleReveal()}
                        haptic="tap"
                        accessibilityRole="button"
                        accessibilityLabel={t(isRecoveryKey ? 'sec2_show_key' : 'tryout_backup_show')}
                        testID="reveal-phrase"
                      >
                        <Ionicons name="eye-outline" size={18} color={colors.textOnAccent} style={s.btnIcon} />
                        <Text style={[s.btnLabel, { color: colors.textOnAccent }]}>
                          {t(isRecoveryKey ? 'sec2_show_key' : 'tryout_backup_show')}
                        </Text>
                      </PressableScale>
                    </View>
                  </View>
                ) : isRecoveryKey ? (
                  <Text style={[s.keyText, { color: colors.textPrimary }]} selectable>
                    {recoveryValue}
                  </Text>
                ) : (
                  <View style={s.wordGrid}>
                    {words.map((word, i) => (
                      <View
                        key={i}
                        style={[s.wordCell, { backgroundColor: colors.fillTertiary }]}
                        accessible
                        accessibilityLabel={t('a11y_word_n', { n: i + 1, word })}
                      >
                        <Text style={[s.wordIndex, { color: colors.textTertiary }]}>{i + 1}</Text>
                        <Text style={[s.wordText, { color: colors.textPrimary }]} selectable>
                          {word}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              <View style={s.hintRow}>
                <Ionicons name="warning-outline" size={16} color={colors.warning} style={{ marginTop: 2 }} />
                <Text style={[s.hintText, { color: colors.textSecondary }]}>
                  {t(isRecoveryKey ? 'backup_key_hint' : 'backup_phrase_hint')}
                </Text>
              </View>

              {/* Save and copy only once the words are shown: a copy of hidden words is a way around the warning. */}
              {revealed ? (
              <View style={s.inlineButtonRow}>
                <PressableScale
                  style={[s.inlineButton, { backgroundColor: colors.fillTertiary }]}
                  onPress={handleSaveMnemonic}
                  disabled={backupBusy}
                  haptic="confirm"
                  accessibilityRole="button"
                  accessibilityLabel={t('save')}
                >
                  <Ionicons name="share-outline" size={20} color={colors.textPrimary} style={s.btnIcon} />
                  <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{t('save')}</Text>
                </PressableScale>
                <PressableScale
                  style={[s.inlineButton, { backgroundColor: colors.fillTertiary }]}
                  onPress={handleCopyMnemonic}
                  disabled={backupBusy}
                  haptic="tap"
                  accessibilityRole="button"
                  accessibilityLabel={copied ? t('copied') : t('copy')}
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={20}
                    color={colors.textPrimary}
                    style={s.btnIcon}
                  />
                  <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{copied ? t('copied') : t('copy')}</Text>
                </PressableScale>
              </View>
              ) : null}
              {revealed && !isRecoveryKey ? (
                <PressableScale
                  style={[s.primaryButton, { backgroundColor: colors.fillTertiary, marginTop: spacing.sm }]}
                  onPress={handlePrintKit}
                  disabled={backupBusy}
                  haptic="confirm"
                  accessibilityRole="button"
                  accessibilityLabel={t('sec_print_kit')}
                  accessibilityHint={t('sec_print_kit_hint')}
                >
                  {isPrintingKit ? (
                    <ActivityIndicator color={colors.textPrimary} style={s.btnIcon} />
                  ) : (
                    <Ionicons name="print-outline" size={20} color={colors.textPrimary} style={s.btnIcon} />
                  )}
                  <Text style={[s.btnLabel, { color: colors.textPrimary }]}>
                    {isPrintingKit ? t('sec_printing') : t('sec_print_kit')}
                  </Text>
                </PressableScale>
              ) : null}
            </View>
          ) : (
            <View style={[s.slicesCard, { backgroundColor: colors.backgroundElevated }]}>
              {/* three pages, two of them lit: any two restore */}
              <View style={s.pagesRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {[0, 1, 2].map(i => (
                  <View
                    key={i}
                    style={[
                      s.page,
                      {
                        backgroundColor: colors.background,
                        borderColor: i < 2 ? colors.textPrimary : colors.separator,
                        transform: [{ rotate: `${(i - 1) * 6}deg` }]
                      }
                    ]}
                  >
                    <Ionicons name="key-outline" size={16} color={i < 2 ? colors.textPrimary : colors.textTertiary} />
                    <Text style={[s.pageNumber, { color: i < 2 ? colors.textPrimary : colors.textTertiary }]}>
                      {i + 1}/3
                    </Text>
                  </View>
                ))}
              </View>
              <BalancedText style={[s.slicesTitle, { color: colors.textPrimary }]}>{t('backup_slices_title')}</BalancedText>
              <BalancedText style={[s.slicesBody, { color: colors.textSecondary }]}>{t('backup_slices_body')}</BalancedText>
              <PressableScale
                style={[s.primaryButton, { backgroundColor: colors.fillTertiary, marginTop: spacing.lg }]}
                onPress={handlePrintRecoveryShares}
                disabled={backupBusy}
                haptic="confirm"
                accessibilityRole="button"
                accessibilityLabel={t('backup_print_slices')}
              >
                {isPrinting ? (
                  <ActivityIndicator color={colors.textPrimary} style={s.btnIcon} />
                ) : (
                  <Ionicons name="print-outline" size={20} color={colors.textPrimary} style={s.btnIcon} />
                )}
                <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{t('backup_print_slices')}</Text>
              </PressableScale>
            </View>
          )}
        </ScrollView>

        {/* Confirm stays at the bottom. It is the explicit backup acknowledgment
            (handwritten copies included), so it only unlocks once the words have
            been on screen long enough to write down, or were saved or printed. */}
        <View
          style={[s.saveFooter, { borderTopColor: colors.separator, backgroundColor: colors.backgroundSecondary }]}
          testID={confirmationAvailable ? 'backup-confirmation-section' : undefined}
        >
          <Text style={[s.footerHint, { color: colors.textSecondary }]}>
            {t(confirmationAvailable ? 'backup_confirm_ready' : 'backup_confirm_wait')}
          </Text>
          <PressableScale
            style={[
              s.primaryButton,
              { backgroundColor: confirmEnabled ? colors.accent : colors.fillSecondary }
            ]}
            onPress={handleConfirmBackup}
            disabled={!confirmEnabled}
            accessibilityRole="button"
            accessibilityLabel={t('confirm', { defaultValue: 'Confirm' })}
            accessibilityState={{ disabled: !confirmEnabled, busy: backupBusy }}
            haptic="confirm"
          >
            {loading ? (
              <ActivityIndicator color={colors.textOnAccent} />
            ) : (
              <Text style={[s.btnLabel, { color: confirmEnabled ? colors.textOnAccent : colors.textTertiary }]}>
                {t('confirm', { defaultValue: 'Confirm' })}
              </Text>
            )}
          </PressableScale>
        </View>
      </CustomSafeArea>
    )
  }

  // ─── Import mode ──────────────────────────────────────────────────────
  return (
    <CustomSafeArea style={[s.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero icon */}
        <View style={[s.heroIcon, { backgroundColor: colors.fillTertiary, alignSelf: 'flex-start' }]}>
          <Ionicons name="download-outline" size={36} color={colors.accent} />
        </View>

        <BalancedText style={[s.largeTitle, { color: colors.textPrimary, textAlign: 'left' }]} accessibilityRole="header">
          {t('import_wallet')}
        </BalancedText>
        <BalancedText style={[s.bodyText, { color: colors.textSecondary, marginBottom: spacing.xxl }]}>
          {t('restore_wallet_description')}
        </BalancedText>

        <TextInput
          style={[
            s.mnemonicInput,
            {
              backgroundColor: colors.fill,
              color: colors.textPrimary
            }
          ]}
          value={importedMnemonic}
          onChangeText={setImportedMnemonic}
          placeholder={t('enter_recovery_words')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('a11y_recovery_words_input')}
          accessibilityHint={t('enter_recovery_words')}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          textAlignVertical="top"
        />

        <PressableScale
          style={[
            s.primaryButton,
            {
              backgroundColor: importedMnemonic.trim() ? colors.accent : colors.fillSecondary,
              opacity: loading ? 0.6 : 1,
              marginTop: spacing.xxl
            }
          ]}
          onPress={handleContinueWithImported}
          disabled={!importedMnemonic.trim() || loading}
          haptic="confirm"
        >
          {loading ? (
            <ActivityIndicator color={colors.textOnAccent} />
          ) : (
            <Text
              style={[
                s.btnLabel,
                {
                  color: importedMnemonic.trim() ? colors.textOnAccent : colors.textTertiary
                }
              ]}
            >
              {t('import_wallet')}
            </Text>
          )}
        </PressableScale>

        {/* Restore progress. The import blocks on replaying the encrypted backup log, and
            a large history takes many chunks — a bare spinner would read as a hang. */}
        {/* Opening: real steps from the wallet's own restore (desktop's progress steps). A failed
            restore asks what to do next (Try again, or continue without the history). */}
        {loading ? <OpeningSteps restore={backupRestore} building={walletBuilding} /> : null}

        {/* ── Divider ── */}
        <View style={[s.orDivider, { marginTop: spacing.xl }]}>
          <View style={[s.orDividerLine, { backgroundColor: colors.separator }]} />
          <Text style={[s.orDividerText, { color: colors.textTertiary }]}>{t('or')}</Text>
          <View style={[s.orDividerLine, { backgroundColor: colors.separator }]} />
        </View>

        {/* ── Scan Backup Shares ── */}
        <PressableScale
          style={[
            s.secondaryButton,
            {
              backgroundColor: colors.fill,
              marginTop: spacing.xl
            }
          ]}
          onPress={() => router.push('/auth/scan-shares')}
          haptic="tap"
        >
          <Ionicons name="scan-outline" size={22} color={colors.accent} style={s.btnIcon} />
          <View style={s.btnTextGroup}>
            <Text style={[s.btnLabel, { color: colors.textPrimary }]}>{t('scan_backup_shares')}</Text>
            <Text style={[s.btnCaption, { color: colors.textSecondary }]}>{t('scan_backup_shares_caption')}</Text>
          </View>
        </PressableScale>

        <PressableScale style={s.textButton} onPress={() => flow === 'import' ? router.back() : setMode('choose')} haptic="tap">
          <Text style={[s.textButtonLabel, { color: colors.textSecondary }]}>Go Back</Text>
        </PressableScale>
      </ScrollView>
    </CustomSafeArea>
  )
}

// ─── Static Styles ────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  screen: {
    flex: 1
  },
  celebrationScreen: {
    alignItems: 'center',
    justifyContent: 'center'
  },

  backupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },

  // Centered layout for the choose screen
  // ─── Save these words ─────────────────────────────────────────────
  saveScroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
  saveTitle: { ...typography.largeTitle, marginTop: spacing.sm },
  saveSubtitle: { ...typography.subhead, marginTop: spacing.xs, marginBottom: spacing.xl },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radii.md, marginBottom: spacing.lg },
  segmentItem: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md - 2
  },
  segmentText: { ...typography.subhead, fontWeight: '600' },
  phraseCard: { borderRadius: radii.xl, padding: spacing.md },
  wordGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  wordCell: {
    // two columns: half the row less half the gap
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md
  },
  wordIndex: { ...typography.footnote, fontVariant: ['tabular-nums'], minWidth: 18, textAlign: 'right' },
  wordText: { ...typography.body, fontWeight: '600', flexShrink: 1 },
  keyText: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 15,
    lineHeight: 24,
    letterSpacing: 0.5,
    padding: spacing.xs
  },
  // ─── Word check ────────────────────────────────────────────────────
  quizProgress: { ...typography.footnote, fontVariant: ['tabular-nums'], marginBottom: spacing.xs, paddingHorizontal: spacing.xs },
  quizPrompt: { ...typography.title3, fontWeight: '700', marginBottom: spacing.md, paddingHorizontal: spacing.xs },
  quizChoice: {
    // two columns, matching the word grid
    width: '48.5%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5
  },
  quizSkip: { marginTop: 0, paddingVertical: spacing.sm },
  // ─── Hidden phrase ─────────────────────────────────────────────────
  wordBlank: { height: 10, borderRadius: 5, flex: 1, maxWidth: 72 },
  concealOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    opacity: 0.97
  },
  concealText: { ...typography.subhead, textAlign: 'center', maxWidth: 280 },
  revealButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill
  },
  tryTestButton: { marginTop: 0, paddingVertical: spacing.md },
  hintRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.lg },
  hintText: { ...typography.footnote, flex: 1 },
  slicesCard: {
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center'
  },
  pagesRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg, marginTop: spacing.sm },
  page: {
    width: 54,
    height: 70,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4
  },
  pageNumber: { ...typography.caption2, fontWeight: '600' },
  slicesTitle: { ...typography.headline, textAlign: 'center' },
  slicesBody: { ...typography.subhead, textAlign: 'center', marginTop: spacing.xs },
  saveFooter: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm
  },
  footerHint: { ...typography.footnote, textAlign: 'center' },
  // the screen's no-keys / locked state: picture, words, one way forward
  stateBlock: { width: '100%', maxWidth: 380, alignItems: 'center' },
  stateTitle: { ...typography.title3, fontWeight: '700', textAlign: 'center', marginTop: spacing.lg, maxWidth: 320 },
  stateBody: { ...typography.subhead, textAlign: 'center', marginTop: spacing.sm, maxWidth: 320 },
  stateButton: { marginTop: spacing.xxl },
  centeredContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xxxl
  },

  // Scrollable layout for generate / import
  scrollContent: {
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.xxxl + spacing.xl,
    paddingBottom: 60
  },

  // ─── Hero icon ──────────────────────────────────────────────────────
  heroIcon: {
    width: 80,
    height: 80,
    borderRadius: radii.xl,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xxl
  },

  // ─── Typography ─────────────────────────────────────────────────────
  largeTitle: {
    ...typography.largeTitle,
    marginBottom: spacing.md,
    textAlign: 'center',
    marginTop: spacing.xl
  },
  subtitle: {
    ...typography.subhead,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing.xxxl + spacing.sm
  },
  bodyText: {
    ...typography.body,
    lineHeight: 24
  },

  // ─── Mnemonic display ──────────────────────────────────────────────

  // ─── Buttons ────────────────────────────────────────────────────────
  actionArea: {
    width: '100%',
    gap: spacing.md,
    marginBottom: spacing.xxl
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.lg,
    minHeight: 50
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl,
    minHeight: 50
  },
  tertiaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.md,
    minHeight: 50
  },
  inlineButtonRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  inlineButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    minHeight: 50
  },
  btnIcon: {
    marginRight: spacing.sm
  },
  btnTextGroup: {
    flex: 1
  },
  btnLabel: {
    ...typography.headline
  },
  btnCaption: {
    ...typography.footnote,
    marginTop: 2
  },
  legalText: {
    ...typography.caption2,
    textAlign: 'center',
    lineHeight: 16
  },
  legalLink: {
    ...typography.caption2,
    textDecorationLine: 'underline'
  },
  textButton: {
    alignSelf: 'center',
    marginTop: spacing.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl
  },
  textButtonLabel: {
    ...typography.subhead
  },


  // ─── Import text input ─────────────────────────────────────────────
  mnemonicInput: {
    ...typography.body,
    minHeight: 140,
    borderRadius: radii.xl,
    padding: spacing.lg,
    paddingTop: spacing.lg,
    lineHeight: 26
  },

  // ─── Or divider ───────────────────────────────────────────────────
  orDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%'
  },
  orDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth
  },
  orDividerText: {
    ...typography.footnote,
    marginHorizontal: spacing.md
  }
})
