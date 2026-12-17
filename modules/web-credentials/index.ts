/**
 * Android: passwords and passkeys in web pages through the user's password manager (see
 * android/…/WebCredentialsModule.kt). Call applyWebCredentials() as each page starts loading; it
 * configures any web view it hasn't seen yet. Does nothing on iOS, where saving and filling
 * other sites' logins needs Apple's browser entitlement, and in builds made before the module.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import { features } from '@/shared/features'

type Native = { applyToAll: (passkeyMode: number) => boolean; isPasskeySupported: () => boolean; openProviderSettings: () => boolean }

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('WebCredentials') : null

/**
 * Passkeys in web pages: 0 off, 1 the app's own linked sites, 2 every site (browser mode).
 * Off for now: with WebAuthn on, Android System WebView 150 crashed the page's renderer on any
 * site that checks for passkeys as it loads (webauthn.io, github.com/login), on the emulator.
 */
export const PASSKEY_MODE: 0 | 1 | 2 = 0

export function applyWebCredentials() {
  try {
    native?.applyToAll(PASSKEY_MODE)
  } catch {}
}

/** Whether this phone's WebView can pass passkey requests to the password manager. */
export function passkeysSupported(): boolean {
  try {
    return !!native?.isPasskeySupported()
  } catch {
    return false
  }
}

/** Whether this build has the module (Android only). */
// shared/features.ts: passwordManager
export const hasWebCredentials = features.passwordManager && !!native

/** Open the system screen for choosing the password manager. */
export function openPasswordManagerSettings(): boolean {
  try {
    return !!native?.openProviderSettings()
  } catch {
    return false
  }
}
