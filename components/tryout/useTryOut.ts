/**
 * Is the open wallet a try-out wallet that isn't backed up yet? And is it on test coins?
 * (desktop's components/tryout/useTryOut.ts). Re-read whenever a wallet screen comes into view,
 * so a backup made elsewhere ends it straight away. Use from an observer component.
 */
import { useCallback } from 'react'
import { useFocusEffect } from 'expo-router'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import tryOutStore from '@/stores/tryOutStore'

export function useTryOut(): { tryOut: boolean; testCoins: boolean; identityKey: string | undefined } {
  const { profiles, selectedNetwork, walletBuilt } = useWallet()
  // One phrase, many profiles: the try-out marker belongs to the phrase, i.e. its first profile.
  const identityKey = profiles.find(p => p.index === 0)?.identityKey
  useFocusEffect(
    useCallback(() => {
      if (walletBuilt && identityKey) void tryOutStore.refresh(identityKey)
    }, [walletBuilt, identityKey])
  )
  const tryOut = walletBuilt && tryOutStore.isTryOut(identityKey)
  return { tryOut, testCoins: tryOut && selectedNetwork !== 'main', identityKey }
}
