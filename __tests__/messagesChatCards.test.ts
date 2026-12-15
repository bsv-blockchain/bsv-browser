/**
 * Cards of payments made from a chat, and the requests paid from this phone (messagesStore.tsx
 * createChatCards): kept per profile in storage, so a card that couldn't go and a request already
 * paid survive a restart, and a request is never offered for paying twice.
 */
// The store module's app wiring (navigation, the wallet's providers, MLS) isn't needed here.
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn(), usePathname: jest.fn(() => '/') }))
jest.mock('@bsv/message-box-client', () => ({ MessageBoxClient: jest.fn() }))
jest.mock('ts-mls', () => ({ nobleCryptoProvider: {} }))
jest.mock('@bsv/expo-wallet-toolbox/core/context/WalletContext', () => ({ useWallet: jest.fn(), useWalletManagers: jest.fn(), useWalletStatus: jest.fn() }))
jest.mock('@bsv/expo-wallet-toolbox/core/pay/rails/handle', () => ({ readMessageBoxUrl: jest.fn(), bindMessageBoxNetwork: jest.fn() }))
jest.mock('@bsv/expo-wallet-toolbox/ui/hooks/useContactNames', () => ({ useContactNames: jest.fn(() => ({ contacts: [] })) }))
jest.mock('@bsv/expo-wallet-toolbox/ui/components/ui/Toast', () => ({ showToast: jest.fn() }))
jest.mock('@/components/wallet/messages/sqliteKv', () => ({ SqliteKv: jest.fn() }))
jest.mock('@/components/wallet/messages/useAmountText', () => ({ useAmountText: jest.fn() }))
jest.mock('@/components/wallet/messages/core/messenger', () => ({ Messenger: jest.fn() }))
jest.mock('@/components/wallet/messages/core/mailbox', () => ({ mailbox: jest.fn() }))
jest.mock('@/components/wallet/messages/mlsSubtle', () => ({ mlsSubtle: {} }))

import { cleanDueCards, cleanPaidRequests, createChatCards, type CardStorage } from '@/components/wallet/messages/messagesStore'
import type { PaymentCard } from '@/components/wallet/messages/core/messenger'

const ALICE = '02' + 'a'.repeat(64)
const TXID = 'ab'.repeat(32)
const CHAT = 'chat1'
const card = (extra: Partial<PaymentCard> = {}): PaymentCard => ({ sats: 1000, to: ALICE, txid: TXID, for: 'req1', ...extra })

/** Storage in a Map, shared between "restarts" (new books on the same storage). */
function memoryStorage() {
  const map = new Map<string, string>()
  const storage: CardStorage = {
    getItem: async key => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value)
    }
  }
  return { storage, map }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

describe('requests paid from this phone', () => {
  it('are known as paid at once, and still after a restart', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    expect(book.paidHere(CHAT, 'req1')).toBe(false)
    book.markPaid('p1', CHAT, 'req1')
    expect(book.paidHere(CHAT, 'req1')).toBe(true)
    await settle()

    const restarted = createChatCards(storage)
    expect(restarted.paidHere(CHAT, 'req1')).toBe(false)
    await restarted.open('p1')
    expect(restarted.paidHere(CHAT, 'req1')).toBe(true)
    expect(restarted.paidHere(CHAT, 'req2')).toBe(false)
  })

  it('belong to their profile only', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    book.markPaid('p1', CHAT, 'req1')
    await book.open('p2')
    expect(book.paidHere(CHAT, 'req1')).toBe(false)
    await book.open('p1')
    expect(book.paidHere(CHAT, 'req1')).toBe(true)
  })

  it('keep what was marked while the saved list was still being read', async () => {
    const { storage, map } = memoryStorage()
    map.set('messages_paid_requests_v1:p1', JSON.stringify([`${CHAT}|old`]))
    const book = createChatCards(storage)
    const opening = book.open('p1')
    book.markPaid('p1', CHAT, 'new')
    await opening
    expect(book.paidHere(CHAT, 'old')).toBe(true)
    expect(book.paidHere(CHAT, 'new')).toBe(true)
    expect(JSON.parse(map.get('messages_paid_requests_v1:p1')!)).toEqual(expect.arrayContaining([`${CHAT}|old`, `${CHAT}|new`]))
  })
})

describe('cards that could not be posted', () => {
  it('are tried again until they go, and only then dropped', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    const posted = jest.fn()
    book.add('p1', { chat: CHAT, card: card(), body: 'Paid 1,000 sats' }, posted)
    const send = jest.fn().mockRejectedValueOnce(new Error('This chat is still being set up')).mockResolvedValue(undefined)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(book.post(send, () => 'active')).resolves.toBe(0)
    expect(book.due()).toHaveLength(1)
    expect(posted).not.toHaveBeenCalled()

    await expect(book.post(send, () => 'active')).resolves.toBe(1)
    expect(send).toHaveBeenLastCalledWith(CHAT, card(), 'Paid 1,000 sats')
    expect(book.due()).toHaveLength(0)
    expect(posted).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('survive a restart and go once Messages opens again', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    book.add('p1', { chat: CHAT, card: card(), body: 'Paid 1,000 sats' })
    await settle()

    const restarted = createChatCards(storage)
    await restarted.open('p1')
    expect(restarted.due()).toHaveLength(1)
    const send = jest.fn().mockResolvedValue(undefined)
    await expect(restarted.post(send, () => 'active')).resolves.toBe(1)
    expect(send).toHaveBeenCalledWith(CHAT, card(), 'Paid 1,000 sats')
    await settle()

    const again = createChatCards(storage)
    await again.open('p1')
    expect(again.due()).toHaveLength(0)
  })

  it('are dropped without sending once the chat was left or turned down', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    book.add('p1', { chat: 'left1', card: card(), body: 'x' })
    book.add('p1', { chat: 'gone1', card: card(), body: 'y' })
    const send = jest.fn().mockResolvedValue(undefined)
    await book.post(send, chat => (chat === 'left1' ? 'left' : 'declined'))
    expect(send).not.toHaveBeenCalled()
    expect(book.due()).toHaveLength(0)
  })

  it('go only into the profile they were paid from', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    book.add('p1', { chat: CHAT, card: card(), body: 'x' })
    await book.open('p2')
    const send = jest.fn().mockResolvedValue(undefined)
    await book.post(send, () => 'active')
    expect(send).not.toHaveBeenCalled()
    await book.open('p1')
    await book.post(send, () => 'active')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('added while others are being posted go in the same run', async () => {
    const { storage } = memoryStorage()
    const book = createChatCards(storage)
    await book.open('p1')
    book.add('p1', { chat: CHAT, card: card({ for: 'r1' }), body: 'one' })
    let release!: () => void
    const send = jest.fn().mockImplementationOnce(() => new Promise<void>(resolve => (release = resolve))).mockResolvedValue(undefined)
    const first = book.post(send, () => 'active')
    await settle()
    book.add('p1', { chat: CHAT, card: card({ for: 'r2' }), body: 'two' })
    await expect(book.post(send, () => 'active')).resolves.toBe(0)
    release()
    await expect(first).resolves.toBe(2)
    expect(book.due()).toHaveLength(0)
  })
})

describe('what is read back from storage is checked', () => {
  it('keeps well-formed cards and drops the rest', () => {
    const good = { id: 'c1', chat: CHAT, body: 'Paid', card: card() }
    expect(cleanDueCards([good])).toEqual([good])
    expect(cleanDueCards('nope')).toEqual([])
    expect(cleanDueCards([
      { ...good, card: { ...card(), sats: -1 } },
      { ...good, card: { ...card(), sats: 1.5 } },
      { ...good, card: { ...card(), to: 'someone' } },
      { ...good, card: { ...card(), txid: 'xyz' } },
      { ...good, card: { ...card(), verb: 'steal' } },
      { ...good, chat: '../x' },
      null
    ])).toEqual([])
    expect(cleanPaidRequests([`${CHAT}|req1`, 'no-bar', 5, `a|b|c`])).toEqual([`${CHAT}|req1`])
  })
})
