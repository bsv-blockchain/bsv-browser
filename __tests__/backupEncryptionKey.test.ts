import { HD, Mnemonic, PrivateKey, Utils } from '@bsv/sdk'
import { BackupKeyMismatchError, decodeEntry, emptyChunk, encodeChunk } from '@bsv/expo-wallet-toolbox/core/backup/codec'
import {
  BACKUP_ENCRYPTION_HKDF_SALT,
  backupEncryptionInfo,
  deriveBackupEncryptionKey,
  hkdfSha256
} from '@bsv/expo-wallet-toolbox/core/backup/encryptionKey'
import { BACKUP_KEY_PURPOSE, deriveProfileKeys, hdFromMnemonic, profilePaths } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import type { SyncChunk } from '@bsv/expo-wallet-toolbox/core/toolboxTypes'

// The BIP39 test mnemonic. Public, never funded.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

const hex = (bytes: number[]): string => Utils.toHex(bytes)
const fromHex = (h: string): number[] => Utils.toArray(h, 'hex')

describe('hkdfSha256 (RFC 5869)', () => {
  it('matches RFC 5869 test case 1', () => {
    const okm = hkdfSha256(
      new Array(22).fill(0x0b),
      fromHex('000102030405060708090a0b0c'),
      fromHex('f0f1f2f3f4f5f6f7f8f9'),
      42
    )
    expect(hex(okm)).toBe('3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865')
  })

  it('matches RFC 5869 test case 3 (empty salt and info)', () => {
    const okm = hkdfSha256(new Array(22).fill(0x0b), [], [], 42)
    expect(hex(okm)).toBe('8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8')
  })

  it('refuses an output length HKDF cannot produce', () => {
    expect(() => hkdfSha256([1], [], [], 0)).toThrow()
    expect(() => hkdfSha256([1], [], [], 255 * 32 + 1)).toThrow()
  })
})

describe('backup encryption key path', () => {
  it("is m/1651209584'/n', the ASCII tag 'bkup'", () => {
    expect(BACKUP_KEY_PURPOSE).toBe(0x626b7570)
    expect(Utils.toUTF8([0x62, 0x6b, 0x75, 0x70])).toBe('bkup')
    expect(profilePaths(0).backup).toBe("m/1651209584'/0'")
    expect(profilePaths(7).backup).toBe("m/1651209584'/7'")
  })

  it('shares no branch with the primary or privileged keys', () => {
    for (const n of [0, 1, 2]) {
      const p = profilePaths(n)
      const top = (path: string) => path.split('/')[1]
      expect(new Set([top(p.primary), top(p.privileged), top(p.backup)]).size).toBe(3)
    }
  })

  it('stays clear of the BIP43 purposes and legacy roots other wallets use', () => {
    const top = Number(profilePaths(0).backup.split('/')[1].replaceAll("'", ''))
    for (const used of [0, 1, 2, 44, 45, 48, 49, 84, 86, 1852]) expect(top).not.toBe(used)
  })

  it('gives each profile a 32-byte key unlike its primary and privileged keys', () => {
    const hd = hdFromMnemonic(MNEMONIC)
    const keys = deriveProfileKeys(hd, 0)
    expect(keys.backupKey).toHaveLength(32)
    expect(hex(keys.backupKey)).not.toBe(hex(new PrivateKey(keys.primaryKey).toArray('be', 32)))
    expect(hex(keys.backupKey)).not.toBe(hex(keys.privilegedKey.toArray('be', 32)))
    expect(hex(keys.backupKey)).not.toBe(hex(deriveProfileKeys(hd, 1).backupKey))
  })
})

describe('deriveBackupEncryptionKey', () => {
  const backupKey = (n: number) => deriveProfileKeys(HD.fromSeed(Mnemonic.fromString(MNEMONIC).toSeed('')), n).backupKey

  it('uses the frozen salt and info strings', () => {
    expect(BACKUP_ENCRYPTION_HKDF_SALT).toBe('bsv wallet backup log')
    expect(backupEncryptionInfo('main')).toBe('aes-256-gcm key v1 main')
  })

  it('MATCHES THE FROZEN VECTORS', () => {
    // Computed independently with Node's crypto.hkdfSync over the BIP32 child at
    // m/1651209584'/n'. If this fails, DO NOT update the values: a change orphans every
    // backup written under them, with no error shown to anyone.
    expect(hex(backupKey(0))).toBe('654adfc195a8061d20f80f4b1800697101b4c76a96eae58495753720a01c4bd4')
    const vectors: Array<[number, 'main' | 'test' | 'teratest', string]> = [
      [0, 'main', '30686355ae933d3fe8fbb1971412ab64a6a5b712935989da29bfbc55385aebf7'],
      [0, 'test', '41ee12ecf34245d33eb0c954025100b7d327037446a527273518e742b752967e'],
      [0, 'teratest', 'e712e48059f2f8c0bc5a2e9c37094d0eb897b451cb8217c094acc4208b98ea72'],
      [1, 'main', 'e9f737dedb8a7f1aacfe4d5cc73539db414ce4f124ead9260311a335d673f270']
    ]
    for (const [n, chain, expected] of vectors) {
      expect(hex(deriveBackupEncryptionKey(backupKey(n), chain).toArray('be', 32))).toBe(expected)
    }
  })

  it('refuses key material that is not exactly 32 bytes', () => {
    expect(() => deriveBackupEncryptionKey(new Array(31).fill(1), 'main')).toThrow()
    expect(() => deriveBackupEncryptionKey(new Array(33).fill(1), 'main')).toThrow()
  })

  describe('separation', () => {
    const chunk = emptyChunk('from', 'to', 'user') as SyncChunk
    const position = { deviceId: 'ab'.repeat(16), generation: 1, seq: 1 }

    it('round-trips under the same key and chain', async () => {
      const key = deriveBackupEncryptionKey(backupKey(0), 'main')
      const decoded = await decodeEntry(
        key,
        await encodeChunk(key, chunk, 'main', undefined, undefined, position),
        'main'
      )
      expect(decoded.chunk.userIdentityKey).toBe('user')
    })

    it('a key derived from the primary key cannot decrypt', async () => {
      // The threat model in one assertion: an attacker who recovers the primary key from
      // the public identity key still cannot read the backup.
      const hd = hdFromMnemonic(MNEMONIC)
      const { primaryKey, backupKey: real } = deriveProfileKeys(hd, 0)
      const ct = await encodeChunk(
        deriveBackupEncryptionKey(real, 'main'),
        chunk,
        'main',
        undefined,
        undefined,
        position
      )
      const fromPrimary = deriveBackupEncryptionKey(new PrivateKey(primaryKey).toArray('be', 32), 'main')
      await expect(decodeEntry(fromPrimary, ct, 'main')).rejects.toThrow(BackupKeyMismatchError)
    })

    it('a blob from one network does not decrypt on another', async () => {
      const ct = await encodeChunk(
        deriveBackupEncryptionKey(backupKey(0), 'main'),
        chunk,
        'main',
        undefined,
        undefined,
        position
      )
      await expect(decodeEntry(deriveBackupEncryptionKey(backupKey(0), 'test'), ct, 'test')).rejects.toThrow(
        BackupKeyMismatchError
      )
    })

    it("one profile cannot read another profile's blob", async () => {
      const ct = await encodeChunk(
        deriveBackupEncryptionKey(backupKey(0), 'main'),
        chunk,
        'main',
        undefined,
        undefined,
        position
      )
      await expect(decodeEntry(deriveBackupEncryptionKey(backupKey(1), 'main'), ct, 'main')).rejects.toThrow(
        BackupKeyMismatchError
      )
    })
  })
})
