/**
 * Messages' store on the phone: one SQLite table of key → bytes. Values arrive already encrypted
 * (core/kv.ts `EncryptedKv`); each profile and network gets its own key prefix (messagesStore.tsx).
 */
import * as SQLite from 'expo-sqlite'
import type { Kv } from './core/kv'

let opening: Promise<SQLite.SQLiteDatabase> | null = null
function db(): Promise<SQLite.SQLiteDatabase> {
  if (!opening) {
    opening = (async () => {
      const database = await SQLite.openDatabaseAsync('bsv-messages.db')
      // WAL: a write appends to the log instead of a journal file and a sync per row (a message writes 3 to 5 rows).
      await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value BLOB NOT NULL)')
      return database
    })().catch(error => {
      opening = null
      throw error
    })
  }
  return opening
}

export class SqliteKv implements Kv {
  constructor(private readonly prefix: string) {}
  async get(key: string) {
    const row = await (await db()).getFirstAsync<{ value: Uint8Array }>('SELECT value FROM kv WHERE key = ?', this.prefix + key)
    return row ? new Uint8Array(row.value) : undefined
  }
  async set(key: string, value: Uint8Array) {
    await (await db()).runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', this.prefix + key, value)
  }
  async delete(key: string) {
    await (await db()).runAsync('DELETE FROM kv WHERE key = ?', this.prefix + key)
  }
  async keys(prefix: string) {
    const from = this.prefix + prefix
    const rows = await (await db()).getAllAsync<{ key: string }>('SELECT key FROM kv WHERE key >= ? AND key < ?', from, from + '￿')
    return rows.map(row => row.key.slice(this.prefix.length))
  }
}
