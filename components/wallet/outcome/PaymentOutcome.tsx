import IdentifierRow from '@bsv/expo-wallet-toolbox/ui/components/wallet/IdentifierRow'
import { identonym, personLabel } from '@bsv/expo-wallet-toolbox/core/pay/identityDisplay'
import React, { useContext, useEffect, useRef, useState } from 'react'
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { router, type Href } from 'expo-router'
import {
  ExchangeRateContext,
  formatAmount,
  haptics,
  sounds,
  typography,
  useTheme,
  useWallet
} from '@bsv/expo-wallet-toolbox'
import { backupAttestation } from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { abbreviateKey, counterpartyOf } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'
import type { ContactRow } from '@bsv/expo-wallet-toolbox/core/contacts/contactsStore'
import { useContactsStore } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactsStore'
import { Button } from './ReceiptButton'
import ContactSigil from '@bsv/expo-wallet-toolbox/ui/components/wallet/ContactSigil'
import AmountDisplay from '@bsv/expo-wallet-toolbox/ui/components/wallet/AmountDisplay'
import {
  completed,
  inviteUrl,
  motion,
  outcomeCopy,
  paymentState,
  splitShare,
  suggestion,
  type OutcomeFacts
} from './outcomePolicy'
import { OutcomeMark } from './OutcomeMark'

export interface ReceivedOverlayProps extends Omit<OutcomeFacts, 'direction'> {
  direction?: OutcomeFacts['direction']
  amount: number
  amountText?: string
  count?: number
  recipientName?: string
  identityKey?: string
  address?: string
  handle?: string
  merchant?: boolean
  issuerPending?: boolean
  txid?: string
  firstHoldNote?: string
  statusNote?: string
  dismissTo?: Href
  onAddContact?: () => void
  onDismiss: () => void
}

const icons = {
  save: 'person-add-outline',
  message: 'chatbubble-outline',
  backup: 'shield-checkmark-outline',
  favourite: 'star-outline',
  invite: 'share-outline',
  split: 'people-outline'
} as const

export default function PaymentOutcome(props: ReceivedOverlayProps) {
  const {
    direction = 'received',
    amount,
    amountText,
    count = 1,
    recipientName,
    txid,
    statusNote,
    firstHoldNote,
    dismissTo = '/'
  } = props
  const { t, i18n } = useTranslation()
  const copy = outcomeCopy(i18n.language)
  const { colors } = useTheme()
  const { managers, adminOriginator, settings, walletUserId, selectedNetwork } = useWallet()
  const wallet = managers?.permissionsManager
  const store = useContactsStore()
  const { satoshisPerUSD } = useContext(ExchangeRateContext)
  const reduced = useReducedMotion()
  const insets = useContext(SafeAreaInsetsContext)
  const scroll = useRef<ScrollView>(null)
  const state = paymentState({
    ...props,
    direction,
    verification: props.issuerPending && props.verification !== 'not-credited' ? 'pending' : props.verification
  })
  const success = completed(state)
  const sent = direction === 'sent'
  const [details, setDetails] = useState(false)
  const [splitting, setSplitting] = useState(false)
  const [people, setPeople] = useState(2)
  const share = amountText == null ? splitShare(amount, people) : null
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [used, setUsed] = useState(false)
  const [contact, setContact] = useState<ContactRow | null>()
  const [backup, setBackup] = useState(false)
  const [repeat, setRepeat] = useState(false)
  const [first, setFirst] = useState(false)
  const played = useRef(false)
  const closed = useRef(false)
  const identity = props.identityKey && /^(02|03)[0-9a-f]{64}$/i.test(props.identityKey) ? props.identityKey : undefined
  const peer = count === 1 && !props.merchant ? (identity ?? props.address) : undefined
  const known = contact?.identityKey === peer && contact?.userId === walletUserId ? contact : undefined
  const name =
    identity && peer
      ? personLabel(identity, known?.name, recipientName, known?.cachedHandle, props.handle)
      : known?.name || recipientName || (peer && abbreviateKey(peer))
  const handle = known?.cachedHandle || props.handle
  const counterpart =
    amountText != null
      ? null
      : settings?.currency && settings.currency !== 'BSV'
        ? formatAmount(amount, 'BSV')
        : satoshisPerUSD > 0
          ? '≈ ' + formatAmount(amount, 'USD', satoshisPerUSD)
          : null

  useEffect(() => {
    if (!success || played.current) return
    const timer = setTimeout(
      () => {
        if (closed.current) return
        played.current = true
        haptics.success()
        if (sent) sounds.paymentSend()
        else sounds.paymentReceive()
      },
      reduced ? 0 : motion.feedback
    )
    return () => clearTimeout(timer)
  }, [success, sent, reduced])
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
      sounds.release()
    }
  }, [])

  useEffect(() => {
    if (!success) return
    let cancelled = false
    if (peer && store && walletUserId != null) {
      void store
        .getContact(walletUserId, peer)
        .then(row => {
          if (cancelled || row?.removedAt) return
          setContact(row ?? null)
        })
        .catch(() => {})
    }
    if (wallet && !sent) {
      void wallet
        .getPublicKey({ identityKey: true }, adminOriginator)
        .then(({ publicKey }) => backupAttestation.needsReminder(publicKey))
        .then(value => {
          if (!cancelled) setBackup(value)
        })
        .catch(() => {})
    }
    if (wallet && sent && !props.merchant && !amountText) {
      void wallet
        .listActions({ labels: [], includeLabels: true, limit: 30, offset: 0 }, adminOriginator)
        .then(history => {
          if (cancelled) return
          const outgoing = history.actions.filter(a => a.isOutgoing && a.status !== 'failed')
          setRepeat(!!peer && outgoing.filter(a => counterpartyOf(a)?.value === peer).length >= 2)
          setFirst(
            !!txid &&
              history.totalActions === history.actions.length &&
              outgoing.length === 1 &&
              outgoing[0].txid === txid
          )
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [success, peer, identity, walletUserId, store, wallet, sent, adminOriginator, props.merchant, amountText, txid])

  const canSplit = success && sent && share != null
  const editingSplit = splitting && canSplit
  const card = used
    ? null
    : suggestion(state, {
        backup,
        merchant: props.merchant,
        save: !!props.onAddContact,
        favourite: repeat && !!known && !known.favourite,
        invite: first,
        split: canSplit
      })
  const leave = (next?: Href) => {
    if (closed.current) return
    closed.current = true
    props.onDismiss()
    router.dismissTo(dismissTo)
    if (next) router.push(next)
  }
  const invite = async () => {
    try {
      await Share.share({ message: inviteUrl })
    } catch {
      setError(true)
    }
  }
  const act = async () => {
    if (busy || closed.current) return
    setBusy(true)
    setError(false)
    try {
      switch (card) {
        case 'backup':
          leave('/auth/mnemonic?flow=backup')
          break
        case 'save':
          props.onAddContact?.()
          break
        case 'favourite':
          if (!store || !known) return
          await store.setFavourite(known.userId, known.identityKey, true)
          setUsed(true)
          break
        case 'invite':
          await invite()
          break
        case 'split':
          startSplit()
          break
      }
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const secondary = [styles.text, { color: colors.textSecondary }]
  const heading = copy[state]
  const showReceipt = card === 'receipt'
  const startSplit = () => {
    setDetails(false)
    setSplitting(true)
  }
  return (
    <Modal
      visible
      animationType={reduced ? 'none' : 'fade'}
      statusBarTranslucent
      onRequestClose={() => {
        if (splitting) setSplitting(false)
        else if (details) setDetails(false)
        else leave()
      }}
    >
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.background,
            paddingTop: Math.max(insets?.top ?? 0, 16),
            paddingBottom: Math.max(insets?.bottom ?? 0, 16)
          }
        ]}
        accessibilityViewIsModal
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.stage}
          onContentSizeChange={() => {
            if (splitting || details) scroll.current?.scrollToEnd({ animated: !reduced })
          }}
        >
          <View style={{ marginTop: 'auto' }}>
            <OutcomeMark key={state} state={state} />
          </View>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[typography.headline, styles.title, { color: colors.textPrimary }]}
          >
            {heading}
          </Text>
          <Animated.View
            entering={reduced || !success ? undefined : FadeInDown.delay(300).duration(230)}
            style={styles.figure}
          >
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[typography.display, styles.amount, { color: colors.textPrimary }]}
            >
              {amountText ?? <AmountDisplay>{amount}</AmountDisplay>}
            </Text>
            {!!counterpart && <Text style={secondary}>{counterpart}</Text>}
          </Animated.View>
          {!!name && (
            <Pressable
              style={styles.peer}
              disabled={!peer || !identity || editingSplit}
              accessible={!!peer && !!identity}
              accessibilityRole={peer && identity ? 'button' : undefined}
              accessibilityState={peer && identity ? { expanded: details } : undefined}
              onPress={() => setDetails(!details)}
            >
              {peer && (
                <ContactSigil
                  identityKey={peer}
                  kind={identity ? 'identityKey' : 'address'}
                  avatarUrl={known?.cachedAvatarUrl}
                  size={36}
                />
              )}
              <View style={{ flexShrink: 1 }}>
                <Text numberOfLines={1} ellipsizeMode="middle" style={[typography.body, { color: colors.textPrimary }]}>
                  {sent ? t('pay_sent_to', { name }) : name}
                </Text>
                {details && !!handle && handle !== name && (
                  <Text numberOfLines={1} style={secondary}>
                    {handle}
                  </Text>
                )}
              </View>
            </Pressable>
          )}
          {!sent && state !== 'failed' && (!success || count > 1 || details) && (
            <Text style={secondary}>
              {t(
                props.verification === 'pending'
                  ? 'local_pay_received_confirming'
                  : props.verification === 'not-credited'
                    ? 'local_pay_received_not_credited'
                    : count > 1
                      ? 'local_pay_added_multiple'
                      : 'local_pay_added',
                count > 1 ? { count } : undefined
              )}
            </Text>
          )}
          {state === 'offline' && (
            <Text style={secondary}>{t(sent ? 'pay_sent_not_broadcast' : 'pay_received_not_broadcast')}</Text>
          )}
          {!!statusNote && <Text style={secondary}>{statusNote}</Text>}
          {sent && !success && state !== 'failed' && (
            <Text style={[styles.text, { color: colors.warning }]}>{copy.wait}</Text>
          )}
          {!!firstHoldNote && <Text style={secondary}>{firstHoldNote}</Text>}
          {!editingSplit && (
            <Button
              label={details ? t('hide_details') : showReceipt ? copy.receipt : t('details')}
              accessibilityLabel={details ? t('hide_details') : showReceipt ? copy.receipt : copy.details}
              variant="plain"
              size="medium"
              onPress={() => setDetails(!details)}
            />
          )}
          {details && (
            <View style={[styles.panel, { backgroundColor: colors.fillSecondary }]}>
              {!!peer &&
                (identity ? (
                  <View style={{ alignSelf: 'stretch' }}>
                    <Text style={secondary}>{t('contact_identifier')}</Text>
                    <IdentifierRow identityKey={identity} showName={name !== identonym(identity)} />
                  </View>
                ) : (
                  <Text selectable style={secondary}>
                    {peer}
                  </Text>
                ))}
              <Text style={secondary}>
                {t('bsv_network')} · {selectedNetwork}
              </Text>
              {!!txid && (
                <View style={{ alignSelf: 'stretch' }}>
                  <Text style={secondary}>{t('tx_detail_txid')}</Text>
                  <IdentifierRow identityKey={txid} transaction />
                </View>
              )}
              <Button
                variant="plain"
                size="medium"
                label={t('activity')}
                onPress={() => {
                  if (!txid) return leave('/wallet')
                  props.onDismiss()
                  router.dismissTo({ pathname: '/wallet', params: { open: txid } })
                }}
              />
              {!!card && card !== 'receipt' && card !== 'backup' && (
                <Button
                  label={copy[card]}
                  icon={icons[card]}
                  size="medium"
                  variant="plain"
                  loading={busy}
                  onPress={() => void act()}
                />
              )}
              {first && success && card !== 'invite' && (
                <Button
                  variant="plain"
                  size="medium"
                  icon={icons.invite}
                  label={copy.invite}
                  onPress={() => void invite()}
                />
              )}
              {canSplit && !splitting && card !== 'split' && (
                <Button variant="plain" size="medium" icon={icons.split} label={copy.split} onPress={startSplit} />
              )}
            </View>
          )}
          {editingSplit && (
            <View style={[styles.panel, { backgroundColor: colors.fillSecondary }]}>
              <Text style={secondary}>{copy.people}</Text>
              <View style={styles.peer}>
                <Button label="−" variant="secondary" disabled={people <= 2} onPress={() => setPeople(people - 1)} />
                <Text style={[typography.title2, { color: colors.textPrimary }]}>{people}</Text>
                <Button
                  label="+"
                  variant="secondary"
                  disabled={people >= amount}
                  onPress={() => setPeople(people + 1)}
                />
              </View>
              <Button
                label={copy.request + ' · ' + formatAmount(share, 'BSV')}
                onPress={() => leave({ pathname: '/pay', params: { direction: 'get', sats: String(share) } })}
              />
              <Button label={t('cancel')} variant="plain" onPress={() => setSplitting(false)} />
            </View>
          )}
          {error && (
            <Text accessibilityRole="alert" style={{ color: colors.error }}>
              {t('unknown_error')}
            </Text>
          )}
          <View style={{ marginBottom: 'auto' }} />
        </ScrollView>
        {card === 'backup' && (
          <Button
            label={copy.backup}
            icon={icons.backup}
            variant="secondary"
            fullWidth
            style={{ marginBottom: 12 }}
            onPress={() => void act()}
          />
        )}
        {!editingSplit && <Button label={t('done')} fullWidth haptic="tap" onPress={() => leave()} />}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 22 },
  stage: { flexGrow: 1, alignItems: 'center', paddingVertical: 16, gap: 10 },
  title: { textAlign: 'center', fontWeight: '600' },
  figure: { alignSelf: 'stretch', alignItems: 'center', gap: 4 },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center', width: '100%' },
  text: { ...typography.subhead, textAlign: 'center' },
  peer: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 6 },
  panel: { alignSelf: 'stretch', alignItems: 'center', padding: 14, borderRadius: 18, gap: 6 }
})
