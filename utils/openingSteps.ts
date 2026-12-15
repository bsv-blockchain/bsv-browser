/**
 * Opening a restored wallet, as steps (desktop's Greeter "Opening your wallet" progress, driven by
 * the wallet service's lifecycle). On the phone the lifecycle that can be watched is the build
 * and its backup replay (WalletContext's walletBuilding and backupRestore):
 *
 *   keys      the phrase is checked and stored, the keys made        (nothing building yet)
 *   backup    looking for the encrypted backup                       (building, 'idle' / 'checking')
 *   history   bringing back the history, chunk by chunk              ('restoring', n of m)
 *   connect   the restored (or empty) wallet opens on the network    ('restored' / 'no-backup')
 *
 * A failed replay stops on the step it failed at; the screen then asks what to do (Try again, or
 * open without the history). Pure, so it's tested directly (__tests__/openingSteps.test.ts).
 */
export const OPENING_STEPS = ['keys', 'backup', 'history', 'connect'] as const
export type OpeningStep = (typeof OPENING_STEPS)[number]

export interface OpeningInputs {
  phase: 'idle' | 'checking' | 'restoring' | 'restored' | 'no-backup' | 'failed'
  chunks: number
  total: number
  building: boolean
}

export interface OpeningProgress {
  /** index into OPENING_STEPS of the step under way */
  current: number
  failed: boolean
  /** the history step's progress, when its size is known */
  history: { chunks: number; total: number } | null
}

export function openingProgress({ phase, chunks, total, building }: OpeningInputs): OpeningProgress {
  const history = total > 0 ? { chunks: Math.min(chunks, total), total } : null
  switch (phase) {
    case 'checking':
      return { current: 1, failed: false, history: null }
    case 'restoring':
      return { current: 2, failed: false, history }
    case 'restored':
    case 'no-backup':
      return { current: 3, failed: false, history }
    case 'failed':
      return { current: total > 0 ? 2 : 1, failed: true, history }
    default:
      return { current: building ? 1 : 0, failed: false, history: null }
  }
}
