/**
 * "Check your backup" (desktop's pages/Dashboard/Security/BackupCheck.tsx, after 1Password's
 * Watchtower reminders): once a year, prove the backup you kept still restores this wallet. The
 * phrase is never shown: pick the right word for three positions from what you wrote down (with
 * decoys that aren't in the phrase), or paste or scan two of your backup shares, which must
 * rebuild this wallet's phrase. Passing records a fresh backup time, which resets the check-up's
 * yearly reminder.
 *
 * Opened from Settings → Check your backup and from the check-up's row; `?method=phrase|shares`
 * opens straight on one check. Only reads the phrase on this phone; changes nothing but the
 * backup record.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { Mnemonic } from '@bsv/sdk'
import CustomSafeArea from '@bsv/expo-wallet-toolbox/ui/components/ui/CustomSafeArea'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { recoverMnemonicWallet } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import {
  backupAttestation,
  type BackupAttestation,
  type BackupMedium
} from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { ENTROPY_BYTES } from '@bsv/expo-wallet-toolbox/core/recovery/shares'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'
import QRScanner from '@bsv/expo-wallet-toolbox/ui/components/QRScanner'
import { BalancedText } from '@/components/ui/BalancedText'
import { useSecureWindow } from '@/utils/secureClipboard'
import { relativeTime } from '@/utils/relativeTime'
import { backupCheckDue, checkShares, makePhraseCheck, phraseCheckPassed, type PhraseQuestion } from '@/utils/backupCheck'
import tryOutStore from '@/stores/tryOutStore'

type Method = 'phrase' | 'shares'
type Material = { phrase: string; identityKey: string } | 'none' | 'loading' | 'error'

/** One position: "Word #7" and four choices; a wrong pick says so and can be changed. */
function Question({
  question,
  pick,
  onPick
}: {
  question: PhraseQuestion
  pick: string | undefined
  onPick: (word: string) => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const right = pick === question.answer
  return (
    <View style={styles.question} accessibilityRole="radiogroup" accessibilityLabel={t('backup_quiz_word_n', { n: question.position })}>
      <View style={styles.questionHead}>
        <Text style={[styles.questionTitle, { color: colors.textPrimary }]}>
          {t('backup_quiz_word_n', { n: question.position })}
        </Text>
        {right ? <Ionicons name="checkmark-circle" size={20} color={colors.success} /> : null}
      </View>
      <View style={styles.choices}>
        {question.choices.map(word => {
          const picked = pick === word
          return (
            <PressableScale
              key={word}
              onPress={() => onPick(word)}
              haptic="tap"
              style={[
                styles.choice,
                {
                  backgroundColor: colors.fillTertiary,
                  borderColor: picked ? (right ? colors.success : colors.error) : 'transparent'
                }
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: picked }}
              accessibilityLabel={word}
            >
              <Text style={[styles.choiceText, { color: colors.textPrimary }]}>{word}</Text>
              {picked ? (
                <Ionicons name={right ? 'checkmark' : 'close'} size={16} color={right ? colors.success : colors.error} />
              ) : null}
            </PressableScale>
          )
        })}
      </View>
      {pick && !right ? (
        <Text style={[styles.hint, { color: colors.error }]} accessibilityLiveRegion="polite">
          {t('backup_quiz_wrong')}
        </Text>
      ) : null}
    </View>
  )
}

export default function BackupCheckScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ method?: string }>()
  const { getMnemonic, hasStoredIdentity, secretsReady } = useLocalStorage()
  const [material, setMaterial] = useState<Material>('loading')
  const [record, setRecord] = useState<BackupAttestation | null>(null)
  const [method, setMethod] = useState<Method | null>(
    params.method === 'phrase' || params.method === 'shares' ? params.method : null
  )
  const [round, setRound] = useState(0)
  const [picks, setPicks] = useState<Record<number, string>>({})
  const [typed, setTyped] = useState(['', ''])
  const [scanning, setScanning] = useState<number | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  /** the round whose pass was recorded, so each pass records the backup once */
  const recordedRound = useRef(-1)

  // The phrase is read once and kept only in this screen's memory; it's never drawn.
  useEffect(() => {
    if (!secretsReady) return
    let alive = true
    ;(async () => {
      try {
        if (!(await hasStoredIdentity())) {
          if (alive) setMaterial('none')
          return
        }
        const phrase = (await getMnemonic())?.trim()
        if (!alive) return
        if (!phrase) {
          setMaterial('none')
          return
        }
        const identityKey = recoverMnemonicWallet(phrase).identityKey
        setMaterial({ phrase, identityKey })
        setRecord(await backupAttestation.get(identityKey))
      } catch {
        if (alive) setMaterial('error')
      }
    })()
    return () => {
      alive = false
    }
  }, [secretsReady, getMnemonic, hasStoredIdentity])

  const phrase = typeof material === 'object' ? material.phrase : ''
  // Shares are made from twelve-word phrases (printRecoveryShares refuses 24 words).
  const sharesAvailable = useMemo(() => {
    try {
      return !!phrase && Mnemonic.fromString(phrase).toEntropy().length === ENTROPY_BYTES
    } catch {
      return false
    }
  }, [phrase])
  const questions = useMemo(
    () => (method === 'phrase' && phrase ? makePhraseCheck(phrase) : []),
    [method, phrase, round] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const shares = useMemo(() => (method === 'shares' ? checkShares(typed, phrase) : null), [method, typed, phrase])
  const ok = method === 'phrase' ? phraseCheckPassed(questions, picks) : shares?.tone === 'ok'
  const passed = !!method && ok

  // Words to pick and shares typed are on screen: no screenshots (Android) while a check is open.
  useSecureWindow(method !== null)

  // Passing records the backup once: the check-up's yearly reminder starts again from today.
  useEffect(() => {
    if (!passed || typeof material !== 'object' || !method || recordedRound.current === round) return
    recordedRound.current = round
    const medium: BackupMedium = method === 'shares' ? 'shares' : 'phrase'
    backupAttestation
      .set(material.identityKey, medium)
      .then(async () => {
        setRecord(await backupAttestation.get(material.identityKey))
        void tryOutStore.refresh(material.identityKey)
      })
      .catch(() => setSaveFailed(true))
  }, [passed, material, method, round])

  const open = useCallback((next: Method) => {
    setMethod(next)
    setRound(r => r + 1)
    setPicks({})
    setTyped(['', ''])
    setSaveFailed(false)
  }, [])
  const close = () => {
    if (passed || !method) router.back()
    else {
      setMethod(null)
      setPicks({})
      setTyped(['', ''])
    }
  }

  const due = backupCheckDue(record?.at)
  const when = record ? relativeTime(record.at, i18n.language) || new Date(record.at).toLocaleDateString(i18n.language) : ''
  const shareText =
    shares?.tone === 'ok'
      ? t('tryout_backup_shares_ok')
      : shares?.tone === 'other'
        ? t('tryout_backup_shares_other')
        : shares?.tone === 'error'
          ? t('backup_check_shares_invalid')
          : t('tryout_backup_shares_hint')

  return (
    <CustomSafeArea style={[styles.screen, { backgroundColor: colors.backgroundSecondary }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={close}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={t('go_back')}
          hitSlop={6}
        >
          <Ionicons name="chevron-back" size={24} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Ionicons name="shield-checkmark-outline" size={26} color={due ? colors.warning : colors.textPrimary} />
          <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('sec_check_title')}
          </BalancedText>
        </View>
        <BalancedText style={[styles.body, { color: colors.textSecondary }]}>{t('sec_check_body')}</BalancedText>
        {material !== 'loading' ? (
          <Text style={[styles.status, { color: due ? colors.warning : colors.textPrimary }]}>
            {record ? t('sec_backed_up_ago', { when }) : t('sec_check_never_phone')}
            {due ? ` ${t('sec_check_due')}` : ''}
          </Text>
        ) : null}

        {material === 'loading' ? (
          <ActivityIndicator style={styles.loading} />
        ) : material === 'none' || material === 'error' ? (
          <View style={[styles.panel, { backgroundColor: colors.surfaceRaised }]}>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{t('sec_check_missing_phone')}</Text>
          </View>
        ) : !method ? (
          <View style={styles.actions}>
            <Button label={t('sec_check_with_phrase')} icon="list-outline" onPress={() => open('phrase')} fullWidth />
            {sharesAvailable ? (
              <Button
                label={t('sec_check_with_shares')}
                icon="layers-outline"
                variant="secondary"
                onPress={() => open('shares')}
                fullWidth
              />
            ) : null}
          </View>
        ) : (
          <View style={[styles.panel, { backgroundColor: colors.surfaceRaised }]}>
            <Text style={[styles.panelTitle, { color: colors.textPrimary }]} accessibilityRole="header">
              {method === 'phrase' ? t('tryout_backup_check_words_title') : t('tryout_backup_check_shares_title')}
            </Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              {method === 'phrase' ? t('tryout_backup_check_words_body') : t('tryout_backup_check_shares_body_phone')}
            </Text>
            {method === 'phrase' ? (
              questions.map(question => (
                <Question
                  key={`${round}-${question.position}`}
                  question={question}
                  pick={picks[question.position]}
                  onPick={word => !passed && setPicks(current => ({ ...current, [question.position]: word }))}
                />
              ))
            ) : (
              <View style={styles.shares}>
                {[0, 1].map(index => (
                  <View key={index} style={styles.shareField}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>
                      {t('tryout_backup_share_n', { n: index + 1 })}
                    </Text>
                    <View style={styles.shareRow}>
                      <TextInput
                        value={typed[index]}
                        editable={!passed}
                        onChangeText={value => setTyped(values => values.map((v, i) => (i === index ? value : v)))}
                        multiline
                        autoCapitalize="none"
                        autoCorrect={false}
                        spellCheck={false}
                        style={[styles.input, { backgroundColor: colors.fill, color: colors.textPrimary }]}
                        accessibilityLabel={t('tryout_backup_share_n', { n: index + 1 })}
                        testID={`share-input-${index}`}
                      />
                      <TouchableOpacity
                        onPress={() => setScanning(index)}
                        disabled={passed}
                        style={[styles.scan, { backgroundColor: colors.fillTertiary }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('backup_check_scan_share', { n: index + 1 })}
                      >
                        <Ionicons name="scan-outline" size={22} color={colors.textPrimary} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
                <View style={styles.statusRow} accessibilityLiveRegion="polite">
                  {shares?.tone === 'ok' ? <Ionicons name="checkmark-circle" size={16} color={colors.success} /> : null}
                  <Text
                    style={[
                      styles.hint,
                      {
                        color:
                          shares?.tone === 'ok'
                            ? colors.success
                            : shares?.tone === 'other' || shares?.tone === 'error'
                              ? colors.error
                              : colors.textSecondary
                      }
                    ]}
                  >
                    {shareText}
                  </Text>
                </View>
              </View>
            )}
            {passed ? (
              <View style={[styles.passed, { backgroundColor: colors.fillTertiary }]} accessibilityLiveRegion="polite">
                <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                <Text style={[styles.passedText, { color: colors.textPrimary }]}>
                  {saveFailed ? t('mnemonic_err_save_backup') : t('sec_check_passed')}
                </Text>
              </View>
            ) : null}
            <Button
              label={passed ? t('sec_check_done') : t('sec_check_cancel')}
              variant={passed ? 'primary' : 'plain'}
              onPress={close}
              fullWidth
              style={styles.doneButton}
            />
          </View>
        )}
      </ScrollView>

      <Modal visible={scanning !== null} animationType="slide" onRequestClose={() => setScanning(null)}>
        {scanning !== null ? (
          <QRScanner
            onScan={data => {
              const index = scanning
              setTyped(values => values.map((v, i) => (i === index ? data.trim() : v)))
              setScanning(null)
            }}
            onClose={() => setScanning(null)}
            hintText={t('backup_check_scan_share', { n: scanning + 1 })}
          />
        ) : null}
      </Modal>
    </CustomSafeArea>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.md },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.largeTitle, flexShrink: 1 },
  body: { ...typography.subhead },
  status: { ...typography.subhead, fontWeight: '600' },
  loading: { marginTop: spacing.xxl },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  panel: { borderRadius: radii.xl, padding: spacing.lg, gap: spacing.md, marginTop: spacing.sm },
  panelTitle: { ...typography.title3, fontWeight: '700' },
  question: { gap: spacing.sm, marginTop: spacing.xs },
  questionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  questionTitle: { ...typography.headline },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    width: '48.5%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.md
  },
  choiceText: { ...typography.body, fontWeight: '600' },
  hint: { ...typography.footnote, flexShrink: 1 },
  shares: { gap: spacing.md },
  shareField: { gap: spacing.xs },
  shareRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  label: { ...typography.footnote, fontWeight: '600' },
  input: {
    ...typography.footnote,
    flex: 1,
    minHeight: 64,
    borderRadius: radii.md,
    padding: spacing.md,
    textAlignVertical: 'top'
  },
  scan: { width: 48, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  passed: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.md },
  passedText: { ...typography.subhead, flex: 1 },
  doneButton: { marginTop: spacing.xs }
})
