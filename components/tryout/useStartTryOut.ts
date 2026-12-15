/**
 * "Try out BSV Browser first" and "Try with free test coins" (desktop's Greeter try-out): a real
 * wallet made now, its backup left for later. The same path as Create (core/recovery/createWallet:
 * the phrase is stored, the backup reminder armed, the wallet built), plus the try-out marker
 * (utils/tryOut.ts). With test coins the new wallet then moves to the test network, where coins
 * are free and worth nothing.
 *
 * Never replaces a wallet: with one already on this phone it does nothing and says so.
 */
import { useCallback, useRef, useState } from 'react'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { generateMnemonicWallet } from '@bsv/expo-wallet-toolbox/core/mnemonicWallet'
import { backupAttestation } from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { createNewWallet, type CreateOutcome } from '@bsv/expo-wallet-toolbox/core/recovery/createWallet'
import tryOutStore from '@/stores/tryOutStore'

export type TryOutKind = 'main' | 'test'
export const TEST_COINS_NETWORK = 'test' as const

export function useStartTryOut() {
  const { buildWalletFromMnemonic, switchNetwork, getWalletBuilt, walletBuilding } = useWallet()
  const { createMnemonic, hasStoredIdentity, secretsReady } = useLocalStorage()
  const [starting, setStarting] = useState<TryOutKind | null>(null)
  const busy = useRef(false)

  const start = useCallback(
    async (kind: TryOutKind): Promise<CreateOutcome['kind'] | 'busy'> => {
      if (busy.current || !secretsReady || walletBuilding) return 'busy'
      busy.current = true
      setStarting(kind)
      try {
        const outcome = await createNewWallet(
          {
            generate: generateMnemonicWallet,
            hasStoredIdentity,
            createMnemonic,
            markPending: identityKey => backupAttestation.markPending(identityKey),
            buildWalletFromMnemonic: mnemonic => buildWalletFromMnemonic(mnemonic),
            isWalletBuilt: getWalletBuilt
          },
          {
            // marked as soon as the phrase is stored, so the chip is there when Home opens
            onStored: ({ identityKey }) => void tryOutStore.mark(identityKey, kind === 'test' ? TEST_COINS_NETWORK : 'main')
          }
        )
        if (outcome.kind === 'created' && kind === 'test') await switchNetwork(TEST_COINS_NETWORK)
        return outcome.kind
      } finally {
        busy.current = false
        setStarting(null)
      }
    },
    [secretsReady, walletBuilding, hasStoredIdentity, createMnemonic, buildWalletFromMnemonic, getWalletBuilt, switchNetwork]
  )

  return { start, starting }
}
