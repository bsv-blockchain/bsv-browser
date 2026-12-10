import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  MAX_TX_NOTE_LENGTH,
  TX_NOTES_KEY_PREFIX,
  __resetTxNotesForTests,
  forgetTxNotes,
  getTxNote,
  loadTxNotes,
  normalizeTxNote,
  parseTxNotes,
  removeTxNote,
  setTxNote,
  subscribeTxNotes,
  txNotesStorageKey
} from '@bsv/expo-wallet-toolbox/core/services/txNotes'
import { purgeProfile, type PurgeProfileIo } from '@bsv/expo-wallet-toolbox/core/profiles/purgeProfile'
import { buildTransactionsCsv } from '@bsv/expo-wallet-toolbox/ui/exportTransactions'
import { matchesActivity, searchTerms } from '@bsv/expo-wallet-toolbox/ui/activityFilter'
import type { WalletAction } from '@bsv/sdk'

const TXID_A = 'a'.repeat(64)
const TXID_B = 'b'.repeat(64)

beforeEach(async () => {
  __resetTxNotesForTests()
  await AsyncStorage.clear()
})

describe('normalizeTxNote / parseTxNotes', () => {
  it('keeps one trimmed line, capped at the maximum length', () => {
    expect(normalizeTxNote('  Rent \n for   May  ')).toBe('Rent for May')
    expect(normalizeTxNote('x'.repeat(MAX_TX_NOTE_LENGTH + 50))).toHaveLength(MAX_TX_NOTE_LENGTH)
    expect(normalizeTxNote('   ')).toBe('')
    expect(normalizeTxNote(42)).toBe('')
  })

  it('drops anything that is not a txid -> non-empty note', () => {
    const parsed = parseTxNotes({ [TXID_A]: 'Rent', [TXID_B]: '  ', c: 5, '': 'x' })
    expect([...parsed]).toEqual([[TXID_A, 'Rent']])
    expect(parseTxNotes(['Rent']).size).toBe(0)
    expect(parseTxNotes(null).size).toBe(0)
  })
})

describe('storage key', () => {
  it('is per network and profile-scoped by the __p<n> suffix', () => {
    expect(txNotesStorageKey('main', 0)).toBe('tx_notes_main')
    expect(txNotesStorageKey('test', 0)).toBe('tx_notes_test')
    expect(txNotesStorageKey('main', 2)).toBe('tx_notes_main__p2')
    expect(txNotesStorageKey('main', 2).startsWith(TX_NOTES_KEY_PREFIX)).toBe(true)
  })
})

describe('txNotes store', () => {
  it('sets, reads back and persists a note', async () => {
    const listener = jest.fn()
    const unsubscribe = subscribeTxNotes(listener)
    await setTxNote('main', TXID_A, '  Invoice 42 ')
    expect(getTxNote('main', TXID_A)).toBe('Invoice 42')
    expect(listener).toHaveBeenCalled()
    expect(JSON.parse((await AsyncStorage.getItem('tx_notes_main'))!)).toEqual({ [TXID_A]: 'Invoice 42' })
    unsubscribe()

    // A fresh process reads it from disk.
    forgetTxNotes()
    expect(getTxNote('main', TXID_A)).toBeUndefined()
    expect((await loadTxNotes('main')).get(TXID_A)).toBe('Invoice 42')
  })

  it('keeps networks and profiles apart', async () => {
    await setTxNote('main', TXID_A, 'Rent')
    await setTxNote('test', TXID_A, 'Faucet')
    await setTxNote('main', TXID_A, 'Other wallet', 3)
    expect(getTxNote('main', TXID_A)).toBe('Rent')
    expect(getTxNote('test', TXID_A)).toBe('Faucet')
    expect(getTxNote('main', TXID_A, 3)).toBe('Other wallet')
    expect(await AsyncStorage.getItem('tx_notes_main__p3')).not.toBeNull()
  })

  it('removes a note, and the key with the last one', async () => {
    await setTxNote('main', TXID_A, 'Rent')
    await setTxNote('main', TXID_B, 'Coffee')
    await removeTxNote('main', TXID_A)
    expect(getTxNote('main', TXID_A)).toBeUndefined()
    expect(JSON.parse((await AsyncStorage.getItem('tx_notes_main'))!)).toEqual({ [TXID_B]: 'Coffee' })
    // An empty note is a removal too.
    await setTxNote('main', TXID_B, '   ')
    expect(await AsyncStorage.getItem('tx_notes_main')).toBeNull()
  })

  it('loses neither of two writes made back to back', async () => {
    await Promise.all([setTxNote('main', TXID_A, 'One'), setTxNote('main', TXID_B, 'Two')])
    forgetTxNotes()
    const notes = await loadTxNotes('main')
    expect(notes.get(TXID_A)).toBe('One')
    expect(notes.get(TXID_B)).toBe('Two')
  })

  it('ignores a corrupt stored value', async () => {
    await AsyncStorage.setItem('tx_notes_main', '{not json')
    expect((await loadTxNotes('main')).size).toBe(0)
    await setTxNote('main', TXID_A, 'Rent')
    expect(getTxNote('main', TXID_A)).toBe('Rent')
  })
})

describe('profile removal', () => {
  it("sweeps a removed profile's notes on every network, and nobody else's", async () => {
    await setTxNote('main', TXID_A, 'Mine')
    await setTxNote('main', TXID_A, 'Removed', 2)
    await setTxNote('test', TXID_A, 'Removed too', 2)
    await setTxNote('main', TXID_A, 'Profile 20', 20)
    const io: PurgeProfileIo = {
      purgeDbFiles: async () => {},
      clearArcTokens: async () => {},
      getAllKeys: () => AsyncStorage.getAllKeys(),
      removeKeys: keys => AsyncStorage.multiRemove(keys)
    }
    expect(await purgeProfile({ index: 2 }, io)).toBe(true)
    const left = await AsyncStorage.getAllKeys()
    expect(left).toEqual(expect.arrayContaining(['tx_notes_main', 'tx_notes_main__p20']))
    expect(left).not.toContain('tx_notes_main__p2')
    expect(left).not.toContain('tx_notes_test__p2')
  })
})

describe('activity search', () => {
  const action = {
    txid: TXID_A,
    satoshis: -500,
    description: 'Payment',
    status: 'completed',
    isOutgoing: true,
    labels: []
  } as unknown as WalletAction
  const filter = (q: string) => ({ kind: 'all' as const, terms: searchTerms(q) })

  it('matches words in the note', () => {
    expect(matchesActivity(action, undefined, filter('invoice 42'), new Map(), 'Invoice 42')).toBe(true)
    expect(matchesActivity(action, undefined, filter('invoice'), new Map())).toBe(false)
    expect(matchesActivity(action, undefined, filter('payment invoice'), new Map(), 'Invoice 42')).toBe(true)
  })
})

describe('CSV export', () => {
  const actions = [
    { txid: TXID_A, satoshis: 1000, isOutgoing: false, description: 'In', status: 'completed', labels: [], outputs: [] },
    { txid: TXID_B, satoshis: 500, isOutgoing: true, description: 'Out', status: 'completed', labels: [], outputs: [] }
  ] as unknown as WalletAction[]

  it('adds a Note column, escaped like the other free-text columns', () => {
    const notes = new Map([
      [TXID_A, 'Rent, May "flat"'],
      [TXID_B, '=HYPERLINK("x")']
    ])
    const lines = buildTransactionsCsv(actions, new Map([[TXID_A, 812_345]]), notes).trimEnd().split('\n')
    expect(lines[0]).toBe('txid,satoshis,description,status,blockHeight,tags,labels,outputDescriptions,note')
    expect(lines[1]).toBe(`${TXID_A},1000,In,completed,812345,,,,"Rent, May ""flat"""`)
    expect(lines[2]).toBe(`${TXID_B},-500,Out,completed,,,,,"'=HYPERLINK(""x"")"`)
  })

  it('leaves the column empty without notes', () => {
    const lines = buildTransactionsCsv(actions, new Map()).trimEnd().split('\n')
    expect(lines[1]).toBe(`${TXID_A},1000,In,completed,,,,,`)
    expect(lines[1].split(',')).toHaveLength(9)
  })
})
