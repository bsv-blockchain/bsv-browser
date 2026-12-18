import { Hash, type SymmetricKey } from '@bsv/sdk'
import type { BackupChain } from '@bsv/expo-wallet-toolbox/core/backup/constants'
import { deriveBackupEncryptionKey } from '@bsv/expo-wallet-toolbox/core/backup/encryptionKey'

/**
 * A stand-in for ProfileKeys.backupKey in tests that have only a primary key.
 *
 * Deliberately NOT the primary key itself: if the two were equal, code that wrongly
 * encrypted under the primary key would still pass every round-trip test.
 */
export function testBackupKey(primaryKey: number[]): number[] {
  return Hash.sha256([...primaryKey, 0x62, 0x6b, 0x75, 0x70])
}

/** The AES key the code under test derives for `primaryKey`'s stand-in backup key. */
export function testEncryptionKey(primaryKey: number[], chain: BackupChain): SymmetricKey {
  return deriveBackupEncryptionKey(testBackupKey(primaryKey), chain)
}
