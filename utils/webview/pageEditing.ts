import { Keyboard, Platform, TextInput } from 'react-native'
import uiStore from '@/stores/uiStore'

/**
 * Android: leaving the address bar by tapping the page doesn't close the keyboard (focus moves to
 * the web view without a blur that would). It mustn't close blindly either: the tap may have been
 * on one of the page's own fields, which keep the keyboard. So the page is asked; when nothing in
 * it is being typed in, the keyboard goes. No answer (a page too busy to reply) counts as nothing.
 */
export const EDITING_MESSAGE_TYPE = '__EDITING'

const ASK_JS = `(function(){try{var a=document.activeElement;var e=!!a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'${EDITING_MESSAGE_TYPE}',editing:e}))}catch(x){}})();true;`

let waiting: ReturnType<typeof setTimeout> | null = null

function dismissIfIdle() {
  if (uiStore.addressFocused || TextInput.State.currentlyFocusedInput()) return
  Keyboard.dismiss()
}

/** After the address bar's blur on a web page: close the keyboard unless the page is taking typing */
export function closeKeyboardUnlessPageEditing(webview: { injectJavaScript: (js: string) => void } | null | undefined) {
  if (Platform.OS !== 'android' || !webview) return
  if (waiting) clearTimeout(waiting)
  // a beat for the tap to land in the page, then ask
  setTimeout(() => {
    try {
      webview.injectJavaScript(ASK_JS)
    } catch {}
    waiting = setTimeout(() => {
      waiting = null
      dismissIfIdle()
    }, 500)
  }, 150)
}

/** The page's answer (from the web view's message handler); true when it was one */
export function onPageEditingAnswer(data: string): boolean {
  if (!data.startsWith(`{"type":"${EDITING_MESSAGE_TYPE}"`)) return false
  if (waiting) clearTimeout(waiting)
  waiting = null
  try {
    if (!JSON.parse(data).editing) dismissIfIdle()
  } catch {}
  return true
}
