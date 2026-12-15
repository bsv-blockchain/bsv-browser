/**
 * Apply a site's text size to a web view.
 *
 *  - iOS: CSS zoom on the page's root element, set from an isolated script world (the page can't
 *    see it, and Apple Pay stays available: with Apple Pay on, injected script is refused). WebKit's
 *    pageZoom was tried first, but on iPad's desktop-style layout it pushed pages off to the side.
 *    Builds without the native function fall back to the CSS text-size-adjust script.
 *  - Android: the WebView's textZoom prop does it; the script is harmless there.
 */
import { Platform } from 'react-native'
import { evaluateIsolated, hasNativePageTools } from '@/modules/key-commands'
import { textSizeScript } from '@/stores/textSizeStore'

/** The isolated-world body that sets the page's zoom (100 clears it). */
export function zoomBody(percent: number): string {
  const value = percent === 100 ? '' : `${Math.round(percent)}%`
  return `document.documentElement.style.zoom = '${value}'; return true;`
}

export function applyTextSize(
  webview: { injectJavaScript?: (js: string) => void } | null | undefined,
  percent: number,
  url = ''
) {
  if (!webview) return
  if (Platform.OS === 'ios' && hasNativePageTools) {
    void evaluateIsolated(webview, zoomBody(percent), url)
    return
  }
  webview.injectJavaScript?.(textSizeScript(percent))
}
