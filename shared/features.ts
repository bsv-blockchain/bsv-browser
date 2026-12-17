/**
 * Product features that differ by platform or by build, in one place, each with the reason.
 *
 * - Check a feature with `features.appDirectory`, not with Platform.OS, so the reason stays here.
 * - Technical platform workarounds (keyboard handling, WebView quirks) stay as Platform.OS checks.
 * - A build can turn features on or off with EXPO_PUBLIC_FEATURES in its eas.json profile, e.g.
 *   "-appDirectory" or "+someFeature,-other". Unknown names fail __tests__/shared/features.test.ts.
 * - `locked` platforms can't be overridden. When a store's rules forbid a feature, its UI module
 *   also has a `.ios.tsx` / `.android.tsx` stub beside it, so that platform's bundle leaves the
 *   code out entirely (Metro picks the platform file).
 */
import { Platform } from 'react-native'

type Platformed = 'ios' | 'android'

export interface FeatureRule {
  ios: boolean
  android: boolean
  /** why it's on or off where it is: one or two short sentences */
  why: string
  /** platforms whose value no build override may change */
  locked?: Platformed[]
}

export const FEATURE_RULES = {
  appDirectory: {
    ios: false,
    android: true,
    locked: ['ios'],
    why:
      'The start page app directory (listings with Get / Open, an app page each, apps in address bar search). ' +
      'Off on iOS: App Store Review Guideline 3.2.2(i) rejects an interface that presents third-party apps ' +
      'like an app store. The listings still feed the Verified check in approval prompts on both platforms.'
  },
  defaultBrowser: {
    ios: false,
    android: true,
    locked: ['ios'],
    why:
      "Settings row to make this the default browser (Android role). Off on iOS: it needs Apple's " +
      "default web browser entitlement, which this app doesn't have."
  },
  desktopKeepAlive: {
    ios: false,
    android: true,
    locked: ['ios'],
    why:
      'Keeps a "Sign in on desktop" session connected in the background with a foreground service and ' +
      'its notification. Off on iOS: iOS has no foreground services, so requests wait until the app opens.'
  },
  darkPages: {
    ios: false,
    android: true,
    locked: ['ios'],
    why: "Darkens pages that have no dark theme, using Android WebView's force-dark. Off on iOS: WKWebView has no equivalent."
  },
  passwordManager: {
    ios: false,
    android: true,
    locked: ['ios'],
    why:
      'Settings row to choose the password and passkey manager (Android Credential Manager). Off on iOS: ' +
      'the system fills passwords and passkeys itself, so there is nothing to set here.'
  },
  trackerBlocking: {
    ios: true,
    android: false,
    locked: ['android'],
    why:
      "Blocks trackers with WKWebView's content rule lists (the iOS key-commands module). Off on Android: " +
      'not built there yet; turning it on needs a request-blocking WebView layer first.'
  }
} satisfies Record<string, FeatureRule>

export type FeatureName = keyof typeof FEATURE_RULES

/** "+name" turns a feature on, "-name" (or a bare name) turns it off; commas or spaces between. */
export function parseOverrides(raw: string | undefined): { on: string[]; off: string[] } {
  const on: string[] = []
  const off: string[] = []
  for (const token of (raw ?? '').split(/[\s,]+/).filter(Boolean)) {
    if (token.startsWith('+')) on.push(token.slice(1))
    else off.push(token.replace(/^-/, ''))
  }
  return { on, off }
}

export function resolveFeatures(platform: string, raw: string | undefined): Record<FeatureName, boolean> {
  const { on, off } = parseOverrides(raw)
  const out = {} as Record<FeatureName, boolean>
  for (const name of Object.keys(FEATURE_RULES) as FeatureName[]) {
    const rule: FeatureRule = FEATURE_RULES[name]
    const base = platform === 'ios' ? rule.ios : platform === 'android' ? rule.android : false
    const locked = rule.locked?.includes(platform as Platformed)
    out[name] = locked ? base : on.includes(name) ? true : off.includes(name) ? false : base
  }
  return out
}

// EXPO_PUBLIC_ variables are inlined at build time, so this must stay a literal property access.
export const features: Readonly<Record<FeatureName, boolean>> = Object.freeze(
  resolveFeatures(Platform.OS, process.env.EXPO_PUBLIC_FEATURES)
)
