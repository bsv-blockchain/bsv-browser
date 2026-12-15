/**
 * Contacts at parity with desktop: address contacts in the SQLite store (and its migration),
 * the CSV export and import, the key check before paying, and the totals on a contact.
 * Ported from bsv-desktop test/contacts.test.ts, contactsCsv.test.ts and contactPayments.test.ts.
 */
import { DatabaseSync } from 'node:sqlite'
import { PublicKey } from '@bsv/sdk'
import { parseCsv } from '@bsv/expo-wallet-toolbox/core/csv'
import {
  cleanName,
  contactFromRow,
  contactLabel,
  judgeKeyCheck,
  kindOf,
  sortContacts,
  type Contact
} from '@bsv/expo-wallet-toolbox/core/contacts/contactsModel'
import {
  contactsCsv,
  contactsCsvFileName,
  planContactsImport,
  type ContactsCsvWords,
  type RecipientCheck
} from '@bsv/expo-wallet-toolbox/core/contacts/contactsCsv'
import { checkContactKey } from '@bsv/expo-wallet-toolbox/core/contacts/keyCheck'
import { checkContactRecipient } from '@bsv/expo-wallet-toolbox/core/contacts/contactRecipient'
import {
  contactTotals,
  readContactPayments,
  receivedLabels,
  sentLabels
} from '@bsv/expo-wallet-toolbox/core/contacts/contactPayments'
import { addressLabel, counterpartyOf } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'
import { createContactsStore, type ContactsDb } from '@bsv/expo-wallet-toolbox/core/contacts/contactsStore'
import { ensureContactsColumns } from '@bsv/expo-wallet-toolbox/core/storage/schema/createTables'
import { applyContacts, captureContacts } from '@bsv/expo-wallet-toolbox/core/backup/contactsBackup'

const KEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
const KEY2 = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'
const ADDRESS = '1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH'
const TEST_ADDRESS = 'mrCDrCybB6J1vRfbwM5hemdJz73FwDBC8r'

const key = (c: string) => '02' + c.repeat(64)
const person = (name: string, c: string, extra: Partial<Contact> = {}): Contact => ({
  kind: 'identity',
  recipient: key(c),
  name,
  favourite: false,
  source: 'manual',
  addedAt: 1,
  ...extra
})
const shopAddress = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT'
const shop: Contact = { kind: 'address', recipient: shopAddress, name: 'Coffee shop', favourite: true, source: 'qr', addedAt: 2 }

describe('contacts: kinds and names', () => {
  it('tells an identity key from an address', () => {
    expect(kindOf(key('a'))).toBe('identity')
    expect(kindOf(shopAddress)).toBe('address')
    expect(kindOf('alice')).toBeNull()
  })
  it('keeps names tidy and falls back to the short key', () => {
    expect(cleanName('  Rosa \n  Parks\u0000 ')).toBe('Rosa Parks')
    expect(cleanName('x'.repeat(80))).toHaveLength(60)
    expect(contactLabel(person('', 'b'))).toBe(`${key('b').slice(0, 8)}…${key('b').slice(-6)}`)
  })
  it('puts favourites first, then names alphabetically, unnamed last', () => {
    const list = sortContacts([person('', 'e'), person('bob', 'b'), person('Alice', 'a'), { ...person('Zed', 'z'), favourite: true }])
    expect(list.map(c => c.name)).toEqual(['Zed', 'Alice', 'bob', ''])
  })
  it('accepts a key on the curve, and an address only on its own network', () => {
    expect(checkContactRecipient(KEY.toUpperCase(), 'main')).toEqual({ kind: 'identity', recipient: KEY })
    expect(checkContactRecipient(KEY.replace('79', '78'), 'main')).toBeNull()
    expect(checkContactRecipient(` ${ADDRESS} `, 'main')).toEqual({ kind: 'address', recipient: ADDRESS })
    expect(checkContactRecipient(ADDRESS, 'test')).toBeNull()
    expect(checkContactRecipient(TEST_ADDRESS, 'test')).toEqual({ kind: 'address', recipient: TEST_ADDRESS })
    expect(checkContactRecipient(TEST_ADDRESS, 'teratest')).toEqual({ kind: 'address', recipient: TEST_ADDRESS })
    expect(checkContactRecipient('alice', 'main')).toBeNull()
  })
})

describe('contacts: key check before paying', () => {
  const rosa = person('Mum', 'a', { certifiedName: 'Rosa Parks' })
  const id = (name: string, c: string) => ({ name, identityKey: key(c) })
  it('is ok while the saved key still carries the certified name', () => {
    expect(judgeKeyCheck(rosa, [id('rosa parks', 'a')], [])).toEqual({ result: 'ok' })
  })
  it('warns only when the saved key lost its certificate and exactly one other key has the name', () => {
    expect(judgeKeyCheck(rosa, [], [id('Rosa Parks', 'f')])).toEqual({ result: 'changed', newKey: key('f'), newName: 'Rosa Parks' })
    expect(judgeKeyCheck(rosa, [], [id('Rosa Parks', 'f'), id('Rosa Parks', '9')])).toEqual({ result: 'unverified' })
    expect(judgeKeyCheck(rosa, [id('Someone Else', 'a')], [id('Rosa Parks', 'f')])).toEqual({ result: 'unverified' })
    expect(judgeKeyCheck(rosa, [], [])).toEqual({ result: 'unverified' })
  })
  it('skips addresses and contacts saved without a certified name', () => {
    expect(judgeKeyCheck(shop, [], [])).toEqual({ result: 'skip' })
    expect(judgeKeyCheck(person('Bob', 'b'), [], [id('Bob', 'f')])).toEqual({ result: 'skip' })
  })
  it('asks the overlay only (not our contacts), and never waits longer than the cap', async () => {
    const calls: unknown[] = []
    const client = {
      resolveByIdentityKey: async (_args: unknown, opts?: unknown) => {
        calls.push(opts)
        return []
      },
      resolveByAttributes: async (_args: unknown, opts?: unknown) => {
        calls.push(opts)
        return [id('Rosa Parks', 'f')]
      }
    }
    await expect(checkContactKey(client, rosa)).resolves.toEqual({ result: 'changed', newKey: key('f'), newName: 'Rosa Parks' })
    expect(calls).toEqual([{ useContacts: false }, { useContacts: false }])
    const never = { resolveByIdentityKey: () => new Promise<never>(() => {}), resolveByAttributes: () => new Promise<never>(() => {}) }
    await expect(checkContactKey(never as never, rosa, 20)).resolves.toEqual({ result: 'unverified' })
    const broken = { resolveByIdentityKey: async () => Promise.reject(new Error('down')), resolveByAttributes: async () => [] }
    await expect(checkContactKey(broken as never, rosa)).resolves.toEqual({ result: 'unverified' })
    await expect(checkContactKey(null, rosa)).resolves.toEqual({ result: 'unverified' })
    await expect(checkContactKey(client, shop)).resolves.toEqual({ result: 'skip' })
  })
})

// ── CSV (desktop's contactsCsv.test.ts) ─────────────────────────────────────
const words: ContactsCsvWords = {
  headers: ['Name', 'Recipient', 'Kind', 'Favourite', 'Added'],
  kinds: { identity: 'Person', address: 'BSV address' },
  yes: 'Yes',
  no: 'No'
}
const spanish: ContactsCsvWords = {
  headers: ['Nombre', 'Destinatario', 'Tipo', 'Favorito', 'Añadido'],
  kinds: { identity: 'Persona', address: 'Dirección BSV' },
  yes: 'Sí',
  no: 'No'
}
// Mainnet only, as New contact checks.
const check: RecipientCheck = value => {
  const kind = kindOf(value)
  if (!kind || (kind === 'address' && !value.startsWith('1'))) return null
  if (kind === 'identity') {
    try {
      PublicKey.fromString(value.toLowerCase())
    } catch {
      return null
    }
  }
  return { kind, recipient: kind === 'identity' ? value.toLowerCase() : value }
}
const rosaCsv: Contact = { kind: 'identity', recipient: KEY, name: 'Rosa, "the" Parks', favourite: true, source: 'manual', addedAt: Date.UTC(2026, 2, 12, 9, 41) }
const shopCsv: Contact = { kind: 'address', recipient: ADDRESS, name: '=HYPERLINK("x")', favourite: false, source: 'qr', addedAt: 0 }

describe('CSV parsing', () => {
  it('reads quoted fields with commas, quotes and line breaks, CRLF or LF, and drops the BOM', () => {
    expect(parseCsv('﻿a,"b, c","say ""hi"""\r\n"two\nlines",x\n\n,last\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['two\nlines', 'x'],
      ['', 'last']
    ])
  })
  it('reads a last row without a line break, and trims bare cells', () => {
    expect(parseCsv(' a , b ')).toEqual([['a', 'b']])
    expect(parseCsv('')).toEqual([])
  })
  it('reads semicolon- and tab-separated files', () => {
    expect(parseCsv('a;b;"c;d"\n1;2;3')).toEqual([
      ['a', 'b', 'c;d'],
      ['1', '2', '3']
    ])
    expect(parseCsv('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
  })
  it('gives back text the export protected from running as a formula', () => {
    expect(parseCsv("'=SUM(A1),'+1,'@x,it's")).toEqual([['=SUM(A1)', '+1', '@x', "it's"]])
  })
})

describe('contacts CSV: export', () => {
  const file = contactsCsv([rosaCsv, shopCsv], words)
  it('starts with a BOM and headings, one row per contact, CRLF between rows', () => {
    expect(file.startsWith('﻿Name,Recipient,Kind,Favourite,Added\r\n')).toBe(true)
    expect(file.split('\r\n')).toHaveLength(4)
    expect(file).toContain(`"Rosa, ""the"" Parks",${KEY},Person,Yes,2026-03-12T09:41:00.000Z`)
  })
  it('never lets a name run as a formula, and leaves an unknown date empty', () => {
    expect(file).toContain(`"'=HYPERLINK(""x"")",${ADDRESS},BSV address,No,\r\n`)
  })
  it('names the file by network and day', () => {
    expect(contactsCsvFileName('main', new Date(2026, 2, 12))).toBe('bsv-contacts-2026-03-12.csv')
    expect(contactsCsvFileName('test', new Date(2026, 2, 12))).toBe('bsv-contacts-test-2026-03-12.csv')
  })
})

describe('contacts CSV: import', () => {
  const now = Date.UTC(2026, 5, 1)
  it('round-trips an export into an empty address book', () => {
    const plan = planContactsImport(contactsCsv([rosaCsv, shopCsv], words), [], check, undefined, words, now)
    expect(plan).toMatchObject({ already: 0, invalid: 0 })
    expect(plan.add).toEqual([
      { ...rosaCsv, source: 'manual' },
      { ...shopCsv, source: 'manual', addedAt: now }
    ])
  })
  it('reads an English file in another language, by its headings in any order', () => {
    const text = `Favourite,Added,Recipient,Name\r\nyes,,${KEY2},Ana\r\n`
    expect(planContactsImport(text, [], check, undefined, spanish, now).add).toEqual([
      { kind: 'identity', recipient: KEY2, name: 'Ana', favourite: true, source: 'manual', addedAt: now }
    ])
    expect(planContactsImport(contactsCsv([rosaCsv], spanish), [], check, undefined, spanish, now).add[0]).toMatchObject({
      recipient: KEY,
      favourite: true
    })
  })
  it('still reads the old "Identity key" heading', () => {
    const text = `Name,Identity key\r\nAna,${KEY2}\r\n`
    expect(planContactsImport(text, [], check, undefined, words, now).add).toEqual([
      { kind: 'identity', recipient: KEY2, name: 'Ana', favourite: false, source: 'manual', addedAt: now }
    ])
  })
  it('reads a plain list with no headings', () => {
    expect(planContactsImport(`${KEY}\n${ADDRESS}\n`, [], check, undefined, words, now).add.map(row => row.recipient)).toEqual([KEY, ADDRESS])
    expect(planContactsImport(`Ana,${KEY}\n`, [], check, undefined, words, now).add[0]).toMatchObject({ name: 'Ana', recipient: KEY })
  })
  it('counts what is already saved (or repeated) and what isn’t valid here', () => {
    const text = [
      `Name,Recipient`,
      `Rosa,${KEY.toUpperCase()}`,
      `Ana,${KEY2}`,
      `Ana again,${KEY2}`,
      `Test,${TEST_ADDRESS}`,
      `Me,${KEY.replace('79', '78')}`,
      `Blank,`,
      `Own,${KEY2}`
    ].join('\n')
    const own = planContactsImport(text, [rosaCsv], check, KEY2, words, now)
    expect(own).toMatchObject({ add: [], already: 1, invalid: 6 })
    const plan = planContactsImport(text, [rosaCsv], check, undefined, words, now)
    expect(plan.add.map(row => row.name)).toEqual(['Ana'])
    expect(plan.already).toBe(3)
    expect(plan.invalid).toBe(3)
  })
  it('keeps names tidy and refuses dates from the future', () => {
    const plan = planContactsImport(`Name,Recipient,Added\n"  Ana\n Lee ",${KEY2},2999-01-01\n`, [], check, undefined, words, now)
    expect(plan.add[0]).toMatchObject({ name: 'Ana Lee', addedAt: now })
  })
  it('takes a first row of headings it can’t read as headings, not as a row that isn’t valid', () => {
    const french: ContactsCsvWords = {
      headers: ['Nom', 'Destinataire', 'Type', 'Favori', 'Ajouté'],
      kinds: { identity: 'Personne', address: 'Adresse BSV' },
      yes: 'Oui',
      no: 'Non'
    }
    const plan = planContactsImport(contactsCsv([rosaCsv], french), [], check, undefined, words)
    expect(plan).toMatchObject({ already: 0, invalid: 0 })
    expect(plan.add[0]).toMatchObject({ recipient: KEY, name: 'Rosa, "the" Parks', favourite: true, addedAt: rosaCsv.addedAt })
  })
})

// ── totals (desktop's contactPayments.test.ts, with this app's labels) ───────
const action = (satoshis: number, status = 'completed', n = 0) => ({
  txid: String(n).padStart(64, '0'),
  satoshis,
  status,
  isOutgoing: satoshis < 0,
  description: '',
  labels: [] as string[]
})

describe('contact payments: which labels find them', () => {
  it('finds payments to a person by their key (lower case); payments from them by the sender key', () => {
    expect(sentLabels({ kind: 'identity', recipient: KEY.toUpperCase() })).toEqual([KEY])
    expect(receivedLabels({ kind: 'identity', recipient: KEY })).toEqual([])
  })
  it('finds payments to and from an address by the address rail’s hex labels', () => {
    const shopContact = { kind: 'address' as const, recipient: ADDRESS }
    expect(sentLabels(shopContact)).toEqual([addressLabel('to:', ADDRESS)])
    expect(receivedLabels(shopContact)).toEqual([addressLabel('from:', ADDRESS)])
    // The same labels Activity reads the address back from.
    expect(counterpartyOf({ labels: receivedLabels(shopContact) })).toEqual({ kind: 'address', value: ADDRESS })
    expect(counterpartyOf({ labels: sentLabels(shopContact) })).toEqual({ kind: 'address', value: ADDRESS })
  })
})

describe('contact payments: totals', () => {
  it('adds up what went out and came in, leaving out what failed and what moved nothing', () => {
    expect(contactTotals([action(-12_400), action(3_000), action(-100, 'failed'), action(0), action(-600, 'unproven')])).toEqual({
      sent: 13_000,
      received: 3_000,
      payments: 3
    })
    expect(contactTotals([])).toEqual({ sent: 0, received: 0, payments: 0 })
  })
})

describe('contact payments: reading the newest', () => {
  it('reads the newest in one call (this wallet lists newest first)', async () => {
    const listActions = jest.fn(async () => ({ totalActions: 2, actions: [action(2, 'completed', 2), action(-1, 'completed', 1)] }))
    const result = await readContactPayments({ listActions }, 'admin', ['a', 'b'])
    expect(listActions).toHaveBeenCalledTimes(1)
    expect((listActions.mock.calls[0] as unknown[])[0]).toMatchObject({ labels: ['a', 'b'], labelQueryMode: 'any', includeLabels: true, limit: 25 })
    expect(result.actions.map(row => row.satoshis)).toEqual([2, -1])
    expect(result).toMatchObject({ total: 2, capped: false })
  })
  it('says it is capped when there are more than it read', async () => {
    const listActions = jest.fn(async () => ({ totalActions: 40, actions: Array.from({ length: 25 }, (_, i) => action(-1, 'completed', 39 - i)) }))
    const result = await readContactPayments({ listActions }, 'admin', ['a'])
    expect(result.actions[0].txid).toBe(String(39).padStart(64, '0'))
    expect(result).toMatchObject({ total: 40, capped: true })
  })
  it('makes no call with nothing to look for', async () => {
    const listActions = jest.fn()
    await readContactPayments({ listActions }, 'admin', [])
    expect(listActions).not.toHaveBeenCalled()
  })
})

// ── the store: address contacts beside people, and the migration ─────────────
function adapt(db: DatabaseSync) {
  return {
    execAsync: async (sql: string) => {
      db.exec(sql)
    },
    getAllAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])),
    getFirstAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).get(...(params as never[])) ?? null,
    runAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).run(...(params as never[]))
  }
}

describe('contacts store: addresses', () => {
  let db: ReturnType<typeof adapt>
  beforeEach(async () => {
    db = adapt(new DatabaseSync(':memory:'))
    // The table as it first shipped, with one person already saved.
    await db.execAsync(`CREATE TABLE contacts (
      contactId INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      userId INTEGER NOT NULL, identityKey TEXT NOT NULL, name TEXT NOT NULL, cachedHandle TEXT,
      cachedAvatarUrl TEXT, cachedCertifier TEXT, source TEXT NOT NULL DEFAULT 'manual');
      CREATE UNIQUE INDEX idx_contacts_unique ON contacts(userId, identityKey);`)
    await db.runAsync(
      `INSERT INTO contacts (created_at, updated_at, userId, identityKey, name, source) VALUES (?, ?, 1, ?, 'Rosa', 'manual')`,
      ['2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', KEY]
    )
    await ensureContactsColumns(db)
  })

  it('migrates an old table: existing rows read back as people, unchanged', async () => {
    const store = createContactsStore(db as unknown as ContactsDb)
    const [rosa] = await store.listContacts(1)
    expect(rosa).toMatchObject({ identityKey: KEY, name: 'Rosa', kind: 'identity', favourite: false })
    expect(rosa.certifiedName).toBeUndefined()
    // Running it again changes nothing.
    await ensureContactsColumns(db)
    expect(await store.listContacts(1)).toHaveLength(1)
  })

  it('keeps addresses out of the people lists, and finds them by name or address', async () => {
    const store = createContactsStore(db as unknown as ContactsDb)
    await store.createContact({ userId: 1, identityKey: ADDRESS, name: 'Coffee shop', source: 'manual', kind: 'address', favourite: true })
    expect((await store.listContacts(1)).map(c => c.identityKey)).toEqual([KEY])
    expect((await store.searchContacts(1, 'coffee')).length).toBe(0)
    const [saved] = await store.listAddressContacts(1)
    expect(saved).toMatchObject({ identityKey: ADDRESS, kind: 'address', favourite: true, name: 'Coffee shop' })
    expect((await store.searchAddressContacts(1, 'coffee')).length).toBe(1)
    expect((await store.searchAddressContacts(1, ADDRESS.slice(5, 15).toLowerCase())).length).toBe(1)
    expect(contactFromRow(saved)).toMatchObject({ kind: 'address', recipient: ADDRESS, favourite: true })
    await store.deleteContact(1, ADDRESS)
    expect(await store.listAddressContacts(1)).toEqual([])
  })

  it('keeps the first certified name, and moves a person to a new key', async () => {
    const store = createContactsStore(db as unknown as ContactsDb)
    await store.setCertifiedName(1, KEY, 'Rosa Parks')
    await store.setCertifiedName(1, KEY, 'Someone Else')
    expect((await store.getContact(1, KEY))?.certifiedName).toBe('Rosa Parks')
    await store.changeContactKey(1, KEY, KEY2.toUpperCase(), 'Rosa Parks')
    expect(await store.getContact(1, KEY)).toBeUndefined()
    expect(await store.getContact(1, KEY2)).toMatchObject({ name: 'Rosa', certifiedName: 'Rosa Parks', kind: 'identity' })
  })

  it('carries the kind through a backup and a restore', async () => {
    const store = createContactsStore(db as unknown as ContactsDb)
    await store.createContact({ userId: 1, identityKey: ADDRESS, name: 'Coffee shop', source: 'manual', kind: 'address' })
    const snapshot = await captureContacts(db as unknown as ContactsDb, 1)
    await applyContacts(db as unknown as ContactsDb, 2, snapshot)
    expect((await store.listAddressContacts(2)).map(c => c.identityKey)).toEqual([ADDRESS])
    expect((await store.listContacts(2)).map(c => c.identityKey)).toEqual([KEY])
  })
})
