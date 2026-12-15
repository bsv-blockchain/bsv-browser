import { leaveWallet } from '@/components/wallet/BackToBrowserButton'

/**
 * The wallet's way into the app's settings sheet, which belongs to the Browser screen
 * (its SheetProvider is there, not above the wallet). The Browser screen stays mounted under
 * the wallet and listens here; asking leaves the wallet and opens the sheet on the way back.
 */
let listener: (() => void) | null = null

/** Called once by the Browser screen: how to open its settings sheet. */
export function listenForAppSettings(open: () => void): () => void {
  listener = open
  return () => {
    if (listener === open) listener = null
  }
}

/** From the wallet: back to the Browser, with its settings sheet open. */
export function openAppSettings() {
  leaveWallet()
  listener?.()
}
