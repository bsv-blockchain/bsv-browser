/**
 * Android page and app actions (android/…/BrowserActionsModule.kt): Add to Home screen, Print /
 * Save as PDF, and the default browser. Each is unavailable (and its menu row hidden) on iOS, where
 * they belong to Safari, and in builds made before the module.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import { features } from '@/shared/features'

type Native = {
  canPinShortcut: () => boolean
  pinShortcut: (url: string, title: string, iconUrls: string[]) => Promise<boolean>
  printPage: (url: string, title: string) => boolean
  isDefaultBrowser: () => boolean
  requestDefaultBrowser: () => boolean
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('BrowserActions') : null

const safe = <T,>(run: () => T, fallback: T): T => {
  try {
    return run()
  } catch {
    return fallback
  }
}

/** Whether this phone's launcher takes pinned shortcuts. */
export const canAddToHomeScreen = (): boolean => !!native && safe(() => native.canPinShortcut(), false)

/** Ask the launcher to add the page; the site's own icons first, the app's icon otherwise. */
export async function addToHomeScreen(url: string, title: string): Promise<boolean> {
  if (!native) return false
  let origin = ''
  try {
    origin = new URL(url).origin
  } catch {
    return false
  }
  const icons = [`${origin}/apple-touch-icon.png`, `${origin}/apple-touch-icon-precomposed.png`, `${origin}/favicon.ico`]
  try {
    return await native.pinShortcut(url, title, icons)
  } catch {
    return false
  }
}

export const canPrint = !!native

/** The open page in Android's print dialog (its printers include Save as PDF). */
export const printPage = (url: string, title: string): boolean => !!native && safe(() => native.printPage(url, title), false)

// shared/features.ts: defaultBrowser
export const canSetDefaultBrowser = features.defaultBrowser && !!native

export const isDefaultBrowser = (): boolean => !!native && safe(() => native.isDefaultBrowser(), false)

/** Android's "Set as default browser?" prompt, or its default apps screen. */
export const requestDefaultBrowser = (): boolean => !!native && safe(() => native.requestDefaultBrowser(), false)
