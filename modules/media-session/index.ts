/**
 * Android: keep a page's audio playing in the background (a foreground service with a
 * notification) and let a fullscreen video shrink to picture in picture (Android 12+).
 * See android/…/MediaSessionModule.kt. Everything here does nothing on iOS (WebKit and the
 * audio session handle it there: modules/key-commands setBackgroundAudio) and in builds made
 * before the module was added.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

type Native = {
  setPlaying: (playing: boolean, title: string, text: string, pauseLabel: string) => boolean
  setAutoPip: (enabled: boolean, width: number, height: number) => boolean
  addListener?: (event: string, fn: (e: { action: string }) => void) => { remove: () => void }
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('MediaSession') : null

export const hasMediaSession = !!native

export function setMediaPlaying(playing: boolean, title = '', text = '', pauseLabel = 'Pause') {
  try {
    native?.setPlaying(playing, title, text, pauseLabel)
  } catch {}
}

export function setAutoPip(enabled: boolean, width = 16, height = 9) {
  try {
    native?.setAutoPip(enabled, Math.round(width), Math.round(height))
  } catch {}
}

/** The notification's Pause. */
export function addMediaActionListener(fn: (action: string) => void): () => void {
  const sub = native?.addListener?.('onMediaAction', e => fn(e.action))
  return () => sub?.remove()
}
