/**
 * The home-screen widget's data (see ios/WidgetBridgeModule.swift and
 * android/.../WidgetBridgeModule.kt): one small JSON snapshot in storage the widget
 * can read (the App Group's UserDefaults on iOS, SharedPreferences on Android), and a
 * nudge so the widget redraws. The snapshot is built in utils/widgetSnapshot.ts and
 * never holds a key or anything secret.
 *
 * Every function is a safe no-op returning false in a build made before this native
 * module was added.
 */
import { requireOptionalNativeModule } from 'expo'

interface WidgetBridgeNative {
  setSnapshot(json: string): Promise<boolean>
  clearSnapshot(): Promise<void>
}

let cached: WidgetBridgeNative | null | undefined
function native(): WidgetBridgeNative | null {
  if (cached === undefined) {
    try {
      cached = requireOptionalNativeModule<WidgetBridgeNative>('WidgetBridge')
    } catch {
      cached = null
    }
  }
  return cached
}

export function isWidgetBridgeAvailable(): boolean {
  return native() != null
}

/** Store the snapshot and redraw the widgets. Resolves false if it couldn't. */
export async function setWidgetSnapshot(json: string): Promise<boolean> {
  const mod = native()
  if (!mod) return false
  try {
    return (await mod.setSnapshot(json)) !== false
  } catch {
    return false
  }
}

/** Forget the snapshot (signed out), so the widget shows its empty state. */
export async function clearWidgetSnapshot(): Promise<boolean> {
  const mod = native()
  if (!mod) return false
  try {
    await mod.clearSnapshot()
    return true
  } catch {
    return false
  }
}
