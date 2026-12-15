/**
 * The User-Agent strings pages and downloads see: a current mobile browser on
 * each platform, and the desktop ones for "Request desktop site". Some servers
 * (Wikimedia, many CDNs) refuse requests without a browser-like agent.
 */
import { Platform } from 'react-native'

export const MOBILE_UA_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'
export const MOBILE_UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
export const DESKTOP_UA_IOS =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15'
export const DESKTOP_UA_ANDROID =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** the agent the page itself is using (mobile) */
export const BROWSER_UA = Platform.OS === 'ios' ? MOBILE_UA_IOS : MOBILE_UA_ANDROID
