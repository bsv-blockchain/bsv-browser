// utils/secureClipboard.ts
/**
 * Copying secrets (the recovery phrase, keys) and keeping them off screenshots.
 *
 * copySecret prefers the native SecureSurface module: on iOS the copy is
 * local-only (never sent to other devices through Universal Clipboard) and
 * expires; on Android it is marked sensitive so the clipboard preview hides it,
 * then cleared. Without the native module (a build made before it was added)
 * it falls back to expo-clipboard and a JS timer that empties the clipboard.
 */
import { useEffect } from 'react'
import { Platform } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { setSecureWindow, setSensitiveString } from '@/modules/secure-surface'

const DEFAULT_CLEAR_AFTER_MS = 60_000

let fallbackTimer: ReturnType<typeof setTimeout> | null = null

export async function copySecret(text: string, opts?: { clearAfterMs?: number }): Promise<boolean> {
  const clearAfterMs = Math.max(1000, opts?.clearAfterMs ?? DEFAULT_CLEAR_AFTER_MS)

  try {
    if (await setSensitiveString(text, Math.round(clearAfterMs / 1000))) return true
  } catch {
    // fall back below
  }

  try {
    await Clipboard.setStringAsync(text)
  } catch {
    return false
  }

  if (fallbackTimer) clearTimeout(fallbackTimer)
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null
    void (async () => {
      try {
        // Android: only clear if the person hasn't copied something else since.
        // iOS: reading would raise the system paste prompt, so just clear.
        if (Platform.OS === 'android' && (await Clipboard.getStringAsync()) !== text) return
        await Clipboard.setStringAsync('')
      } catch {
        // nothing more we can do
      }
    })()
  }, clearAfterMs)
  return true
}

/** screens currently asking for FLAG_SECURE; it stays on until the last one lets go */
let secureWindowUsers = 0

/**
 * While `active`, block screenshots and screen recording of this screen
 * (Android FLAG_SECURE; a no-op on iOS). Turned off again on unmount.
 */
export function useSecureWindow(active: boolean): void {
  useEffect(() => {
    if (!active) return
    if (secureWindowUsers++ === 0) void setSecureWindow(true)
    return () => {
      if (--secureWindowUsers === 0) void setSecureWindow(false)
    }
  }, [active])
}
