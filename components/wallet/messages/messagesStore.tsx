/**
 * Messages in BSV Browser: one Messenger (core/messenger.ts, shared with the desktop app) for the
 * open wallet profile, opened while the wallet is built and closed when the profile, network or
 * MessageBox server changes. A port of desktop's messagingStore.tsx.
 *
 * It uses the profile's MessageBox server (the one payments use), with its own client. MLS runs
 * on ts-mls' pure-JavaScript crypto (noble): Hermes has no WebCrypto Ed25519/X25519, and
 * react-native-quick-crypto's falls short of what MLS needs. Storage is SQLite (sqliteKv.ts),
 * encrypted by the core.
 *
 * Pay in a chat: Pay opens filled in (`payInChat`); when that payment goes through
 * (`bsv.payment-sent`, emitted by the toolbox's UniversalSend), its card goes into the chat.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { AppState, DeviceEventEmitter, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useFocusEffect, usePathname } from 'expo-router'
import { MessageBoxClient } from '@bsv/message-box-client'
import { nobleCryptoProvider } from 'ts-mls'
import type { WalletInterface } from '@bsv/sdk'
import { useWallet, useWalletManagers, useWalletStatus } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { readMessageBoxUrl, bindMessageBoxNetwork } from '@bsv/expo-wallet-toolbox/core/pay/rails/handle'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { SqliteKv } from './sqliteKv'
import { Messenger, type MessengerSnapshot } from './core/messenger'
import { mailbox } from './core/mailbox'
import { mlsSubtle } from './mlsSubtle'
import { amountLine } from './commandModel'
import { generatedName } from './nameModel'
import { recentActions, walletReceived, pickPaymentTxid, type ListWallet, type OutgoingPayment, type PaymentOutput, type PaymentRecords } from './incomingPayment'
import { commandLine, type Amount } from './core/commands'
import { deviceLabel } from './deviceLabel'
import { useAmountText } from './useAmountText'

// MLS on pure-JavaScript crypto here (patches/@bsv+group-messaging+0.2.0.patch reads this).
;(globalThis as any).__bsvMlsCryptoProvider = nobleCryptoProvider
// and its HPKE's HMAC/HKDF (patches/@hpke+common+1.13.0.patch reads this).
;(globalThis as any).__bsvMlsSubtle = mlsSubtle

const EMPTY: MessengerSnapshot = { rev: 0, retentionDays: null, status: 'starting', devices: [], chats: [], requests: [], threads: [], threadUnread: 0, unread: 0 }

let current: Messenger | null = null
let currentKey = ''
let snapshot: MessengerSnapshot = EMPTY
const listeners = new Set<() => void>()
let unsubscribe: (() => void) | null = null

function setCurrent(messenger: Messenger | null) {
  unsubscribe?.()
  unsubscribe = null
  current = messenger
  snapshot = messenger ? messenger.getSnapshot() : EMPTY
  if (messenger)
    unsubscribe = messenger.subscribe(() => {
      snapshot = messenger.getSnapshot()
      listeners.forEach(l => l())
    })
  listeners.forEach(l => l())
  if (__DEV__) (globalThis as any).__messenger = messenger
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getSnapshot = () => snapshot

/** The open Messenger, if any (Copy to computer offers its chats). */
export const getMessenger = () => current

export function useMessages(): { messenger: Messenger | null; snapshot: MessengerSnapshot } {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return { messenger: current, snapshot: snap }
}

/**
 * One value from Messages (a number, a flag, a string): the component renders again only when that
 * value changes, not on every new message. `select` must return a plain value, not a new object.
 */
export function useMessagesSelector<T>(select: (snapshot: MessengerSnapshot, messenger: Messenger | null) => T): T {
  const read = () => select(snapshot, current)
  return useSyncExternalStore(subscribe, read, read)
}

/** A number per object (the same object, the same number), so selectors can return a plain value. */
const objectIds = new WeakMap<object, number>()
let nextObjectId = 1
const idOf = (o: object | undefined): number => {
  if (!o) return 0
  let id = objectIds.get(o)
  if (id === undefined) objectIds.set(o, (id = nextObjectId++))
  return id
}

/**
 * A key that changes when one chat's messages, replies, reactions or threads change, and not when
 * another chat's do (a screen showing part of one chat reads it again only then). Its loaded messages
 * and its thread index are the same objects until they change; a chat with nothing loaded yet falls
 * back to the snapshot's revision.
 */
export function useChatVersion(chat: string | undefined): string {
  return useMessagesSelector((snap, messenger) => {
    if (!messenger || !chat) return `rev:${snap.rev}`
    const messages = messenger.messagesOf(chat)
    const threads = messenger.threadsOf(chat)
    return messages.length ? `${idOf(messages)}:${idOf(threads)}` : `rev:${snap.rev}:${idOf(threads)}`
  })
}

/**
 * How often Messages checks: every few seconds while one of its screens is on screen, slower while
 * the app is in front elsewhere (the browser), and not at all in the background (nothing is shown
 * then; coming back checks at once).
 */
let messagesOnScreen = 0
const activityNow = () => (AppState.currentState !== 'active' ? 'background' : messagesOnScreen > 0 ? 'open' : 'foreground')
/** For each Messages screen (the tab, a chat, a thread, Threads): it counts as on screen while focused. */
export function useMessagesOnScreen() {
  useFocusEffect(
    useCallback(() => {
      messagesOnScreen++
      // Back in Messages: a payment started from a chat has either been sent by now (its card is on its
      // way) or the Pay screen was left without paying, and a later payment must not post a card here.
      disarmPay()
      current?.setActivity(activityNow())
      return () => {
        messagesOnScreen = Math.max(0, messagesOnScreen - 1)
        current?.setActivity(activityNow())
      }
    }, [])
  )
}

/** The chat on screen: no in-app alert for it. */
let openChat = ''
export const setOpenChat = (chat: string) => {
  openChat = chat
}

/** What a payment started from a chat carries into its card: the command (BRC-218) that started it. */
export interface PayExtras {
  verb?: 'pay' | 'tip'
  /** a /tip: the message tipped */
  bound?: string
  /** paying a request: the request message's id */
  for?: string
  memo?: string
  /** the recipient as the command line writes it ("@Alice") */
  label?: string
  /** run after the card is posted (the draft that started it can go) */
  onPosted?: () => void
  /** the amount as typed (fiat is shown beside the satoshis it was worth) and the satoshis it was converted to */
  amount?: Amount
  expectedSats?: number
}

/**
 * The open wallet (for finding a payment's transaction and checking others' cards), and its own
 * payment records: who paid each output it took in, read from this wallet user's rows in local
 * storage. Without local storage (or before the wallet knows its user) there are no records, and
 * others' payment cards stay unconfirmed.
 */
let walletRef: { wallet: WalletInterface; originator?: string; records: () => PaymentRecords | undefined } | null = null

/** This wallet's outgoing peer payments: transaction → satoshis paid out (its own records, the most recent 200). */
async function outgoingPayments(): Promise<OutgoingPayment[]> {
  const out: OutgoingPayment[] = []
  if (!walletRef) return out
  for (const a of await recentActions(walletRef.wallet as unknown as ListWallet, walletRef.originator, ['peerpay'], { recent: 200 })) {
    if (!a.isOutgoing || !a.txid) continue
    const raw = a.created_at
    out.push({ txid: a.txid, paid: Math.abs(a.satoshis), ...(raw !== undefined && raw !== null ? { at: raw instanceof Date ? raw.getTime() : new Date(raw).getTime() } : {}) })
  }
  return out
}

/**
 * The transaction of the payment just made from a chat: the outgoing peer payment that was not there
 * before and pays at least `sats`. The Pay screen doesn't hand the transaction back, so it is read from
 * the wallet's own records (looked for a few times, as the record can land a moment after the screen
 * says "sent"). None found: the card goes without one, and the other side shows it as not confirmed.
 */
async function findPaymentTxid(before: ReadonlySet<string>, sats: number, armedAt: number): Promise<string | undefined> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const found = pickPaymentTxid(await outgoingPayments(), before, sats, armedAt)
      if (found) return found
    } catch {
      // try again
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  return undefined
}

/**
 * Whether this wallet has an incoming payment from `from` in `txid` of at least `sats` (its own
 * records, with a time limit; incomingPayment.ts). Others' payment cards are only their sender's word
 * until this says yes.
 */
const verifyIncoming = (payment: { txid: string; sats: number; from?: string; after?: string }): Promise<boolean> =>
  walletRef ? walletReceived(walletRef.wallet as unknown as ListWallet, walletRef.originator, payment, { records: walletRef.records() }) : Promise.resolve(false)

let payContext: ({ chat: string; recipient: string; until: number; nonce: number; armedAt: number; seenPay: boolean; before: Promise<Set<string>> } & PayExtras) | null = null
let payNonce = 0
/**
 * Arms a payment started from a chat: when the Pay screen reports a payment to `recipient`, its card
 * goes into the chat. Only one is armed at a time, and only until a Messages screen is back in front
 * (useMessagesOnScreen disarms it) or 10 minutes pass, so an abandoned Pay screen can't turn a later
 * payment to the same person into a card here. Returns its nonce; `disarmPay(nonce)` drops that one.
 */
export function payInChat(chat: string, recipient: string, extras: PayExtras = {}): number {
  // what the wallet has paid out already, to tell the new payment's transaction from it afterwards
  const before = outgoingPayments().then(list => new Set(list.map(p => p.txid))).catch(() => new Set<string>())
  const nonce = ++payNonce
  payContext = { chat, recipient, until: Date.now() + 10 * 60_000, nonce, armedAt: Date.now(), seenPay: false, before, ...extras }
  return nonce
}

/** Drops the armed payment (the one with this nonce, or any when none is given): a Pay screen left without paying can't match a later payment. */
export function disarmPay(nonce?: number) {
  if (nonce === undefined || payContext?.nonce === nonce) payContext = null
}


/**
 * Whether this wallet can check payment cards at all: its payment records exist only with local wallet
 * storage (a profile with remote storage has none, so no card from someone else is ever confirmed).
 */
export const paymentsCheckable = (): boolean => !!walletRef?.records()

/** Opens and closes the profile's Messenger. Mounted once, inside the wallet's providers. */
export function MessagesHost() {
  const { t } = useTranslation()
  const { managers, adminOriginator, storage } = useWalletManagers()
  const { walletBuilt, selectedNetwork } = useWalletStatus()
  const { activeProfile, walletUserId } = useWallet()
  const { contacts } = useContactNames()
  const wallet = walletBuilt ? (managers?.permissionsManager as unknown as WalletInterface | undefined) : undefined
  const amountText = useAmountText()
  const latest = useRef({ contacts, t, storage, walletUserId, amountText })
  latest.current = { contacts, t, storage, walletUserId, amountText }

  useEffect(() => {
    if (!wallet) return
    let alive = true
    ;(async () => {
      const host = await readMessageBoxUrl(selectedNetwork, typeof activeProfile === 'number' ? activeProfile : undefined)
      if (!host || !alive) return
      walletRef = {
        wallet,
        originator: adminOriginator,
        records: () => {
          const { storage: local, walletUserId: userId } = latest.current
          if (!local || typeof userId !== 'number') return undefined
          return { outputsOf: txid => local.findOutputs({ partial: { txid, userId }, noScript: true } as never) as Promise<PaymentOutput[]> }
        }
      }
      const { publicKey } = await wallet.getPublicKey({ identityKey: true }, adminOriginator)
      const key = `${publicKey}:${selectedNetwork}:${host}`
      if (!alive) return
      if (current && currentKey === key) return
      if (current) {
        const old = current
        setCurrent(null)
        await old.close()
      }
      currentKey = key
      // No overlay lookup per call, and pushes over the server's WebSocket (core/mailbox.ts). This client
      // version reports no live status: pushes are received, sends stay on HTTP.
      const messageBox = mailbox(bindMessageBoxNetwork(new MessageBoxClient({ walletClient: wallet as any, host, originator: adminOriginator, enableLogging: false } as any), selectedNetwork) as any, host)
      let opened: Messenger
      try {
        opened = await Messenger.open({
          wallet: wallet as any,
          originator: adminOriginator,
          messageBox,
          kv: new SqliteKv(`${publicKey}:${selectedNetwork}/`),
          random: n => crypto.getRandomValues(new Uint8Array(n)),
          deviceLabel: deviceLabel(),
          verifyPayment: verifyIncoming,
          isContact: person => latest.current.contacts.some(c => c.identityKey.toLowerCase() === person.toLowerCase()),
          // mentions read as names in plain text and notifications: a contact's, the one they chose, else the generated one
          nameOf: person => latest.current.contacts.find(c => c.identityKey.toLowerCase() === person.toLowerCase())?.name?.trim() || current?.chosenNameOf(person)?.trim() || generatedName(person),
          onNotify: note => {
            if (note.chat === openChat || AppState.currentState !== 'active') return
            const contact = latest.current.contacts.find(c => c.identityKey.toLowerCase() === note.person.toLowerCase())
            const name = contact?.name?.trim() || current?.chosenNameOf(note.person)?.trim() || generatedName(note.person)
            showToast(note.body ? `${name}: ${note.body.slice(0, 80)}` : latest.current.t('msg_notify_request_from', { name }), { type: 'info' })
          },
          onError: error => console.warn('[Messages]', error.message.slice(0, 300))
        })
      } catch (error) {
        console.warn('[Messages] could not start:', error)
        void messageBox.close?.().catch(() => {})
        snapshot = { ...EMPTY, status: 'error', error: (error as Error).message }
        listeners.forEach(l => l())
        return
      }
      if (!alive) {
        await opened.close()
        return
      }
      if (__DEV__) console.log('[Messages] open', selectedNetwork, host, publicKey.slice(0, 12), opened.getSnapshot().status)
      setCurrent(opened)
      opened.setActivity(activityNow())
    })()
    return () => {
      alive = false
      walletRef = null
      const closing = current
      currentKey = ''
      setCurrent(null)
      void closing?.close()
    }
  }, [wallet, adminOriginator, selectedNetwork, activeProfile])

  // Checks by where the app is (activityNow); a check on coming back. Payment cards others sent that the
  // wallet couldn't confirm yet are checked again then, and every minute while in front.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      current?.setActivity(activityNow())
      if (state === 'active') void current?.verifyPayments().catch(() => {})
    })
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void current?.verifyPayments().catch(() => {})
    }, 60_000)
    return () => {
      sub.remove()
      clearInterval(timer)
    }
  }, [])

  // The Pay screen was opened for an armed payment and has been left (any route out of it): nothing is waiting any more.
  const pathname = usePathname()
  useEffect(() => {
    if (!payContext) return
    if (pathname.startsWith('/pay')) payContext.seenPay = true
    else if (payContext.seenPay) payContext = null
  }, [pathname])

  // A payment started from a chat: its card goes into that chat.
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('bsv.payment-sent', (detail: { recipient: string; amount: number }) => {
      const context = payContext
      if (!detail || !context || context.until < Date.now() || context.recipient !== detail.recipient || !current) return
      // The amount the command or the request asked for: a different payment to the same person is not its card.
      if (context.expectedSats !== undefined && context.expectedSats !== detail.amount) return
      payContext = null
      // A command's card says the line that was typed (in sats, as typed commands write them); the amount
      // is what was actually paid (it can differ if edited on the Pay screen).
      const sats = detail.amount
      const amount = context.amount && context.expectedSats === sats ? amountLine(context.amount, sats) : `${sats.toLocaleString('en')} sats`
      const body = context.verb
        ? commandLine(context.verb, [context.verb === 'pay' ? context.label : undefined, amount, context.memo])
        : latest.current.t('msg_payment_body', { amount: latest.current.amountText(sats) })
      const messenger = current
      void (async () => {
        const txid = await findPaymentTxid(await context.before, sats, context.armedAt)
        await messenger
        .sendPayment(context.chat, { sats, ...(txid ? { txid } : {}), to: detail.recipient, ...(context.verb ? { verb: context.verb } : {}), ...(context.bound ? { bound: context.bound } : {}), ...(context.for ? { for: context.for } : {}), ...(context.memo ? { memo: context.memo } : {}) }, body)
        .then(() => context.onPosted?.())
        .catch(error => console.warn('[Messages] payment card not sent:', error))
      })()
    })
    return () => sub.remove()
  }, [])

  return null
}
