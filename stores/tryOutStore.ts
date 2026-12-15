// stores/tryOutStore.ts
/**
 * Which wallets on this phone are try-out wallets that aren't backed up yet (utils/tryOut.ts),
 * for the chip beside the wallet's name and the Wallet tab's try-out card. Keyed by the
 * phrase's first Identifier. Re-read on focus and after a backup, so it ends the moment the
 * wallet is backed up.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'
import { backupAttestation } from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { parseTryOutMarker, tryOutKey, type TryOutMarker } from '@/utils/tryOut'

class TryOutStore {
  /** identityKey (lower case) → its marker, for wallets still being tried (not backed up) */
  active = new Map<string, TryOutMarker>()

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  /** Is this phrase's wallet a try-out wallet that isn't backed up yet? */
  isTryOut(identityKey: string | undefined | null): boolean {
    return !!identityKey && this.active.has(identityKey.toLowerCase())
  }

  /** Read the marker and the backup record again. */
  async refresh(identityKey: string | undefined | null): Promise<void> {
    if (!identityKey) return
    const id = identityKey.toLowerCase()
    let marker: TryOutMarker | null = null
    try {
      marker = parseTryOutMarker(await AsyncStorage.getItem(tryOutKey(id)))
      // backing up ends the try-out (the record is the same one the backup reminder reads)
      if (marker && (await backupAttestation.get(identityKey))) marker = null
    } catch {
      marker = null
    }
    runInAction(() => {
      if (marker) this.active.set(id, marker)
      else this.active.delete(id)
    })
  }

  /** Mark a wallet made with "Try out" (before its first build lands, so the chip is there at once). */
  async mark(identityKey: string, chain: string): Promise<void> {
    const id = identityKey.toLowerCase()
    const marker: TryOutMarker = { v: 1, at: Date.now(), chain }
    runInAction(() => this.active.set(id, marker))
    try {
      await AsyncStorage.setItem(tryOutKey(id), JSON.stringify(marker))
    } catch {
      // kept for this session; the usual backup reminder still shows
    }
  }

  /** Forget a wallet's marker (it was removed). */
  async clear(identityKey: string): Promise<void> {
    const id = identityKey.toLowerCase()
    runInAction(() => this.active.delete(id))
    try {
      await AsyncStorage.removeItem(tryOutKey(id))
    } catch {
      // a stale marker names an Identifier that no longer exists here: harmless
    }
  }
}

const tryOutStore = new TryOutStore()
export default tryOutStore
