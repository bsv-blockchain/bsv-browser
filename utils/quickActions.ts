/**
 * The phone's answer to desktop's tray menu (PR #158): the app-icon quick actions
 * (long-press the icon) and the home-screen widget's buttons. Both name the same few
 * actions; this file says where each one goes. Pure, so it is tested without a device
 * (__tests__/quickActions.test.ts).
 *
 * The widget's buttons open `bsv-browser://quick/<action>`. +native-intent hands those
 * to `queueQuickAction` instead of letting Expo Router treat them as a route, and
 * hooks/useQuickActions runs them once the app is unlocked, the same as a long-press.
 */

/** Long-press actions, in the order the menu shows them. */
export const QUICK_ACTION_IDS = ['pay', 'get_paid', 'scan', 'copy_link'] as const
export type QuickActionId = (typeof QUICK_ACTION_IDS)[number] | 'wallet'

/**
 * What a `bsv-browser://quick/…` link may ask for. Copy payment link is left out on
 * purpose: any web page can open this scheme, and it shouldn't be able to put your
 * payment link on the clipboard. Opening Pay, Get paid or the scanner is harmless:
 * nothing moves until you confirm.
 */
const LINKABLE: Record<string, QuickActionId> = {
  pay: 'pay',
  'get-paid': 'get_paid',
  scan: 'scan',
  wallet: 'wallet'
}

const QUICK_LINK = /^(?:bsv-browser|bsv-wallet):\/\/quick\/([a-z-]+)\/?(?:[?#].*)?$/i

/** The action a widget link asks for, or null when the URL is not one. */
export function quickActionFromUrl(url: string | null | undefined): QuickActionId | null {
  if (!url) return null
  const match = QUICK_LINK.exec(url.trim())
  if (!match) return null
  return LINKABLE[match[1].toLowerCase()] ?? null
}

/** The link a widget button opens for an action (the widgets hard-code the same strings). */
export function quickActionUrl(id: Exclude<QuickActionId, 'copy_link'>): string {
  const slug = Object.keys(LINKABLE).find(key => LINKABLE[key] === id)
  return `bsv-browser://quick/${slug}`
}

/** Where an action lands. Copy payment link has no screen of its own. */
export function quickActionRoute(id: QuickActionId): string | null {
  switch (id) {
    case 'pay':
      return '/pay'
    case 'get_paid':
      return '/pay?direction=get'
    // The scanner Pay opens with (the balance card's Scan tile does the same).
    case 'scan':
      return '/pay?cell=pay-nearby'
    case 'wallet':
      return '/wallet'
    default:
      return null
  }
}

export function isQuickActionId(value: unknown): value is QuickActionId {
  return value === 'wallet' || (QUICK_ACTION_IDS as readonly unknown[]).includes(value)
}

/* ── hand-over from +native-intent to the runner ─────────────────────────── */

let pending: QuickActionId[] = []
const listeners = new Set<() => void>()

/** Remember an action until the runner (hooks/useQuickActions) can take it. */
export function queueQuickAction(id: QuickActionId): void {
  // A link delivered twice (cold start reads it through two paths) runs once.
  if (pending[pending.length - 1] === id) return
  pending.push(id)
  listeners.forEach(listener => listener())
}

/** Everything waiting, oldest first; the queue is left empty. */
export function takeQueuedQuickActions(): QuickActionId[] {
  const out = pending
  pending = []
  return out
}

export function subscribeQueuedQuickActions(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Test-only. */
export function __resetQuickActionsForTests(): void {
  pending = []
  listeners.clear()
}
