/**
 * Settings → Keep playing in the background: what the app does with a page's MEDIA_STATE
 * (utils/webview/mediaScript.ts).
 *
 *  - iOS: the audio session's playback category (WebKit does the rest, including picture in
 *    picture from the video player).
 *  - Android: while the active tab plays, a foreground service with a "Playing in BSV Browser"
 *    notification keeps the sound going in the background; while it plays a fullscreen video,
 *    leaving the app shrinks it to picture in picture (Android 12+). The notification's Pause
 *    pauses the page.
 */
import i18n from '@/context/i18n/browserTranslations'
import browserPrefsStore from '@/stores/browserPrefsStore'
import tabStore from '@/stores/TabStore'
import { setBackgroundAudio } from '@/modules/key-commands'
import { addMediaActionListener, setAutoPip, setMediaPlaying } from '@/modules/media-session'
import { hostOf } from '@/utils/generalHelpers'

export interface MediaState {
  playing: boolean
  video: boolean
  fullscreen: boolean
  w: number
  h: number
  title: string
}

let playingTab: number | null = null
let serviceOn = false
let pipOn = false
let appFullscreen = false
let lastState: MediaState | null = null
let lastUrl = ''
let shownSite = ''

function apply() {
  const enabled = browserPrefsStore.prefs.backgroundPlay !== false
  const state = lastState
  const playing = enabled && !!state?.playing && playingTab != null
  const site = hostOf(lastUrl) || state?.title || ''
  // start or stop the service, or update its notification when another site plays
  if (playing !== serviceOn || (playing && site !== shownSite)) {
    serviceOn = playing
    shownSite = playing ? site : ''
    setMediaPlaying(playing, i18n.t('media_playing_title'), site, i18n.t('media_pause'))
  }
  const pip = enabled && !!state?.playing && !!state?.video && (state.fullscreen || appFullscreen)
  if (pip !== pipOn) {
    pipOn = pip
    setAutoPip(pip, state?.w || 16, state?.h || 9)
  }
}

/** A MEDIA_STATE message from a tab. */
export function onMediaState(tabId: number, data: Partial<MediaState>, url: string | undefined) {
  if (tabId !== tabStore.activeTabId && tabId !== playingTab) return
  const state: MediaState = {
    playing: !!data.playing,
    video: !!data.video,
    fullscreen: !!data.fullscreen,
    w: Number(data.w) || 0,
    h: Number(data.h) || 0,
    title: String(data.title || '')
  }
  if (state.playing) {
    playingTab = tabId
  } else if (tabId === playingTab) {
    playingTab = null
  } else return
  lastState = state
  lastUrl = url || ''
  apply()
}

/** The app's own fullscreen (iPhone-style polyfill and the page's fullscreen request). */
export function setAppFullscreen(on: boolean) {
  appFullscreen = on
  apply()
}

/** Settings changed, or the app started: set the audio session and drop anything playing. */
export function applyBackgroundPlayPref() {
  setBackgroundAudio(browserPrefsStore.prefs.backgroundPlay !== false)
  apply()
}

/** A tab closed or moved on: stop the service if it was the one playing. */
export function forgetMediaTab(tabId: number) {
  if (tabId !== playingTab) return
  playingTab = null
  lastState = null
  apply()
}

/** The open tabs changed: a closed tab can't be playing any more. */
export function syncMediaTabs(openIds: number[]) {
  if (playingTab != null && !openIds.includes(playingTab)) forgetMediaTab(playingTab)
}

/** Wire the notification's Pause to the playing page. Returns an unsubscribe. */
export function startBackgroundMedia(): () => void {
  applyBackgroundPlayPref()
  return addMediaActionListener(action => {
    if (action !== 'pause' || playingTab == null) return
    const tab = tabStore.tabs.find(t => t.id === playingTab)
    tab?.webviewRef.current?.injectJavaScript('window.__bsvPauseMedia && window.__bsvPauseMedia();true;')
    playingTab = null
    lastState = null
    serviceOn = false
    shownSite = ''
    pipOn = false
    setAutoPip(false)
  })
}
