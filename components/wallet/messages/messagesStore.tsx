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
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { AppState, DeviceEventEmitter, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'
import { MessageBoxClient } from '@bsv/message-box-client'
import { nobleCryptoProvider } from 'ts-mls'
import type { WalletInterface } from '@bsv/sdk'
import { useWallet, useWalletManagers, useWalletStatus } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { readMessageBoxUrl, bindMessageBoxNetwork } from '@bsv/expo-wallet-toolbox/core/pay/rails/handle'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { SqliteKv } from './sqliteKv'
import { Messenger, type MessengerSnapshot } from './core/messenger'
import { mlsSubtle } from './mlsSubtle'
import { deviceLabel } from './deviceLabel'

// MLS on pure-JavaScript crypto here (patches/@bsv+group-messaging+0.2.0.patch reads this).
;(globalThis as any).__bsvMlsCryptoProvider = nobleCryptoProvider
// and its HPKE's HMAC/HKDF (patches/@hpke+common+1.13.0.patch reads this).
;(globalThis as any).__bsvMlsSubtle = mlsSubtle

const EMPTY: MessengerSnapshot = { rev: 0, retentionDays: null, status: 'starting', devices: [], chats: [], requests: [], unread: 0 }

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

/** The chat on screen: no in-app alert for it. */
let openChat = ''
export const setOpenChat = (chat: string) => {
  openChat = chat
}

let payContext: { chat: string; recipient: string; until: number } | null = null
export function payInChat(chat: string, recipient: string) {
  payContext = { chat, recipient, until: Date.now() + 30 * 60_000 }
}


/** Opens and closes the profile's Messenger. Mounted once, inside the wallet's providers. */
export function MessagesHost() {
  const { t } = useTranslation()
  const { managers, adminOriginator } = useWalletManagers()
  const { walletBuilt, selectedNetwork } = useWalletStatus()
  const { activeProfile } = useWallet()
  const { contacts } = useContactNames()
  const wallet = walletBuilt ? (managers?.permissionsManager as unknown as WalletInterface | undefined) : undefined
  const latest = useRef({ contacts, t })
  latest.current = { contacts, t }

  useEffect(() => {
    if (!wallet) return
    let alive = true
    ;(async () => {
      const host = await readMessageBoxUrl(selectedNetwork, typeof activeProfile === 'number' ? activeProfile : undefined)
      if (!host || !alive) return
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
      const messageBox = bindMessageBoxNetwork(new MessageBoxClient({ walletClient: wallet as any, host, originator: adminOriginator, enableLogging: false } as any), selectedNetwork)
      let opened: Messenger
      try {
        opened = await Messenger.open({
          wallet: wallet as any,
          originator: adminOriginator,
          messageBox: messageBox as any,
          kv: new SqliteKv(`${publicKey}:${selectedNetwork}/`),
          random: n => crypto.getRandomValues(new Uint8Array(n)),
          deviceLabel: deviceLabel(),
          isContact: person => latest.current.contacts.some(c => c.identityKey.toLowerCase() === person.toLowerCase()),
          onNotify: note => {
            if (note.chat === openChat || AppState.currentState !== 'active') return
            const contact = latest.current.contacts.find(c => c.identityKey.toLowerCase() === note.person.toLowerCase())
            const name = contact?.name || `${note.person.slice(0, 8)}…`
            showToast(note.body ? `${name}: ${note.body.slice(0, 80)}` : latest.current.t('msg_notify_request_from', { name }), { type: 'info' })
          },
          onError: error => console.warn('[Messages]', error.message.slice(0, 300))
        })
      } catch (error) {
        console.warn('[Messages] could not start:', error)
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
      opened.setActive(AppState.currentState === 'active')
    })()
    return () => {
      alive = false
      const closing = current
      currentKey = ''
      setCurrent(null)
      void closing?.close()
    }
  }, [wallet, adminOriginator, selectedNetwork, activeProfile])

  // Quicker checks while the app is in front; a check on coming back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => current?.setActive(state === 'active'))
    return () => sub.remove()
  }, [])

  // A payment started from a chat: its card goes into that chat.
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('bsv.payment-sent', (detail: { recipient: string; amount: number }) => {
      const context = payContext
      if (!detail || !context || context.until < Date.now() || context.recipient !== detail.recipient || !current) return
      payContext = null
      void current
        .sendPayment(context.chat, { sats: detail.amount, to: detail.recipient }, latest.current.t('msg_payment_body', { amount: `${detail.amount.toLocaleString()} sats` }))
        .catch(error => console.warn('[Messages] payment card not sent:', error))
    })
    return () => sub.remove()
  }, [])

  return null
}
