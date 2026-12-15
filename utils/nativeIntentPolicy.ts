/**
 * Which incoming links the app means to handle (app/+native-intent.ts). Any web page can open
 * `bsv-browser://anything`, and Expo Router would match the path to an internal screen (Pay, Vault,
 * Settings...), so only the links below are let through; everything else goes to the Browser.
 * Pure, so it is tested without a device (__tests__/nativeIntentPolicy.test.ts).
 */
import { isExternalBrowserUrl } from '@/utils/externalUrlRouter'
import { isInviteLinkUrl, pairingSchemeOf } from '@/utils/deepLinkSchemes'
import { quickActionFromUrl } from '@/utils/quickActions'

export type NativePathKind =
  /** the widget's and icon's actions (bsv-browser://quick/pay): queued, run once unlocked */
  | 'quick'
  /** a copy-from-desktop code: opens the app's own scanner, never acts on the code */
  | 'copy'
  /** test builds only: a copy screen at a step, with sample data */
  | 'copy-preview'
  /** a workspace invite or a channel link: useDeepLinking opens the Join screen */
  | 'invite'
  /** peerpay: payment links: the Pay screen, which confirms */
  | 'peerpay'
  /** a wallet pairing code (bsv-browser://pair?..., bsv-wallet://pair?...) */
  | 'pairing'
  /** http and https: opened in the Browser by useDeepLinking */
  | 'web'
  /** development builds: the art gallery */
  | 'dev-art'
  /** anything else: not a link the app handles */
  | 'other'

export function classifyNativePath(path: string | null | undefined, opts: { testLinks: boolean; dev: boolean }): NativePathKind {
  const url = (path ?? '').trim()
  if (!url) return 'other'
  if (quickActionFromUrl(url)) return 'quick'
  if (/^bsv-browser:\/\/copy\?/i.test(url)) return 'copy'
  if (opts.testLinks && /^bsv-browser:\/\/copy-preview\?/i.test(url)) return 'copy-preview'
  if (isInviteLinkUrl(url)) return 'invite'
  if (url.toLowerCase().startsWith('peerpay:')) return 'peerpay'
  if (pairingSchemeOf(url) && /^(?:bsv-browser|bsv-wallet):\/\/pair(?:[?/#]|$)/i.test(url)) return 'pairing'
  if (isExternalBrowserUrl(url)) return 'web'
  if ((opts.dev || opts.testLinks) && /^bsv-browser:\/\/dev-art\/?$/i.test(url)) return 'dev-art'
  return 'other'
}
