import { useEffect, useState } from 'react'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { readBackupAttestation } from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { backupCheckDue } from '@/utils/backupCheck'

/**
 * Whether this profile has something to do in its settings: no backup of it yet, or its yearly
 * backup check is due (the security check-up's first two rows, components/settings/
 * SecurityCheckupCard). The wallet bar's profile tab shows a dot for it. App-wide checks (app lock,
 * hide in app switcher) live in the app's settings, so they don't count here.
 *
 * Read again whenever `refresh` changes (the wallet bar passes a count of tab visits), so the dot
 * goes once the backup is done.
 */
export function useProfileToDo(refresh: number): boolean {
  const { managers, adminOriginator, walletBuilt, profilesSupported } = useWallet()
  const [todo, setTodo] = useState(false)
  useEffect(() => {
    const wallet = managers.permissionsManager
    if (!walletBuilt || !wallet) return
    let cancelled = false
    readBackupAttestation(wallet as never, adminOriginator).then(
      attestation => {
        if (cancelled) return
        setTodo(!attestation || (profilesSupported && backupCheckDue(attestation.at)))
      },
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [walletBuilt, managers.permissionsManager, adminOriginator, profilesSupported, refresh])
  // No wallet yet: nothing to back up
  return walletBuilt && !!managers.permissionsManager && todo
}
