/**
 * Try-out wallets (desktop's services/walletCheck/tryOutMarker.ts and LeaveTryOutDialog.tsx):
 * a wallet opened with "Try out BSV Browser first" or "Try with free test coins", made now with
 * its backup left for later.
 *
 * On the phone one recovery phrase holds every profile, so a try-out wallet is the phrase made
 * by that button: it's marked by its first profile's Identifier,
 *   tryOutWallet_<identityKey> → { v: 1, at, chain }
 * in AsyncStorage, beside the backup record that ends it (backupAttestation): once it's backed
 * up, it's simply the person's wallet. Existing wallets have no marker, so nothing changes for
 * them. Leaving a try-out wallet removes its marker with it.
 *
 * Leaving it never strands money:
 *   - empty (or only a few sats that can't pay their own fee, or test coins): removed after one
 *     confirmation, and the app opens on Create or Restore;
 *   - holds money, going to create: it already is a new wallet, so the way on is to keep it;
 *   - holds money, going to a wallet you have: move it there first (Pay's Max, to that wallet's
 *     Identifier), then come back.
 * A phrase with other profiles added is kept the same way: removing it would remove them too.
 *
 * The rules are pure, so they are tested directly (__tests__/tryOut.test.ts).
 */

export const TRY_OUT_KEY_PREFIX = 'tryOutWallet_'
export const FAUCET_URL = 'https://bsvblockchain.com/faucet'

/**
 * A try-out wallet with no more than this counts as empty: a few sats are hardly worth moving and
 * barely cover the fee (desktop's TRY_OUT_FEE_ALLOWANCE).
 */
export const TRY_OUT_FEE_ALLOWANCE = 500

export const tryOutKey = (identityKey: string): string => `${TRY_OUT_KEY_PREFIX}${identityKey.toLowerCase()}`

export interface TryOutMarker {
  v: 1
  at: number
  /** the network it was made on: 'main' for a real try-out, a test network for test coins */
  chain: string
}

export function parseTryOutMarker(raw: string | null | undefined): TryOutMarker | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.v === 1 && Number.isFinite(parsed.at) && typeof parsed.chain === 'string') return parsed as TryOutMarker
  } catch {
    // unreadable: not a try-out wallet
  }
  return null
}

/** An Identifier: a compressed public key in hex. */
export const IDENTITY_KEY_RE = /^0[23][0-9a-f]{64}$/i

export type LeaveTarget = 'create' | 'import'

export type LeavePlan =
  /** the balance is still being read */
  | { kind: 'checking' }
  /** nothing to lose: remove it after one confirmation */
  | { kind: 'remove'; leftover: number }
  /** it holds money (or other profiles): keep it by backing it up */
  | { kind: 'keep'; balance: number; reason: 'funded' | 'profiles' }
  /** it holds money and you have a wallet: move the money there first */
  | { kind: 'move'; balance: number }

export interface LeaveInputs {
  /** spendable sats; null while reading (or when it couldn't be read) */
  balance: number | null
  /** on a test network: test coins are worth nothing */
  testCoins: boolean
  /** live profiles other than the try-out one (they share its phrase) */
  otherProfiles: number
  target?: LeaveTarget
}

export function leaveTryOutPlan({ balance, testCoins, otherProfiles, target }: LeaveInputs): LeavePlan {
  if (balance === null || !Number.isFinite(balance)) return { kind: 'checking' }
  const funded = !testCoins && balance > TRY_OUT_FEE_ALLOWANCE
  if (funded) return target === 'import' ? { kind: 'move', balance } : { kind: 'keep', balance, reason: 'funded' }
  if (otherProfiles > 0) return { kind: 'keep', balance, reason: 'profiles' }
  return { kind: 'remove', leftover: Math.max(0, balance) }
}

/** Where "Move my money" goes: Pay, to that Identifier, with everything it can send (Max). */
export function moveMoneyPath(identityKey: string, sendMax: string): string | null {
  const key = identityKey.trim()
  if (!IDENTITY_KEY_RE.test(key)) return null
  return `/pay?identityKey=${encodeURIComponent(key.toLowerCase())}&sats=${sendMax}`
}
