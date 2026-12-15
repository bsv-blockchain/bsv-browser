/**
 * "Sign in on desktop" on Android (android/…/DesktopSessionModule.kt): a foreground service that
 * keeps the relay connection open while a desktop session is connected, its ongoing notification
 * with Disconnect, and a notification when a request needs approval while the app is away.
 * Unavailable on iOS and in builds made before the module; every call is then a no-op.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

type Native = {
  start: (title: string, text: string, disconnect: string, channelName: string) => boolean
  update: (title: string, text: string, disconnect: string, channelName: string) => boolean
  stop: () => boolean
  notifyRequest: (title: string, body: string, channelName: string) => boolean
  clearRequest: () => boolean
  addListener: (event: 'onDisconnect', listener: () => void) => { remove: () => void }
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('DesktopSession') : null

const safe = <T,>(run: () => T, fallback: T): T => {
  try {
    return run()
  } catch {
    return fallback
  }
}

export const desktopSessionAvailable = (): boolean => !!native

export interface OngoingText {
  title: string
  text: string
  disconnect: string
  channelName: string
}

export const startDesktopSession = (o: OngoingText): boolean =>
  !!native && safe(() => native.start(o.title, o.text, o.disconnect, o.channelName), false)

export const updateDesktopSession = (o: OngoingText): boolean =>
  !!native && safe(() => native.update(o.title, o.text, o.disconnect, o.channelName), false)

export const stopDesktopSession = (): boolean => !!native && safe(() => native.stop(), false)

export const notifyDesktopRequest = (title: string, body: string, channelName: string): boolean =>
  !!native && safe(() => native.notifyRequest(title, body, channelName), false)

export const clearDesktopRequest = (): boolean => !!native && safe(() => native.clearRequest(), false)

/** The ongoing notification's Disconnect was tapped. */
export function onDesktopDisconnect(listener: () => void): () => void {
  if (!native) return () => {}
  const sub = safe(() => native.addListener('onDisconnect', listener), null)
  return () => sub?.remove()
}
