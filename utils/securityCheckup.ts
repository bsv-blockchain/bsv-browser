/**
 * The security check-up's arithmetic, kept pure so it can be tested: which checks count,
 * how many are done, and the one thing to do next (desktop's settingsHub.securityOverview,
 * with the phone's own checks).
 *
 *   'ok'      done
 *   'review'  something to do
 *   'info'    shown for context, never counted (an opt-out, or a state still loading)
 */
export type CheckStatus = 'ok' | 'review' | 'info'

/**
 * The phone's checks, most important first: the order "next" is picked in. Desktop's two app
 * rows join them: 'stale-spending' (sites that can still spend but haven't been used for three
 * months) counts; 'identity-apps' (sites that can see your identity certificates) is shown for
 * information only, as on desktop (often on purpose), so it is always 'info'. 'backup-check' is
 * desktop's yearly "Check your backup": counted once there is a backup, to do when it's more than
 * a year old (utils/backupCheck.ts backupCheckDue).
 */
export const CHECK_PRIORITY = [
  'backup',
  'backup-check',
  'vault',
  'app-lock',
  'switcher',
  'stale-spending',
  'cloud',
  'identity-apps'
] as const
export type CheckId = (typeof CHECK_PRIORITY)[number]

export interface Check {
  id: CheckId
  status: CheckStatus
}

export interface SecurityOverview {
  /** Checks that are done. */
  done: number
  /** Checks that count (done or to do). */
  total: number
  /** The most important check still to do; null when every counted check is done. */
  next: CheckId | null
}

export function securityOverview(checks: readonly Check[]): SecurityOverview {
  const counted = checks.filter(c => c.status !== 'info')
  const done = counted.filter(c => c.status === 'ok').length
  const todo = new Set(counted.filter(c => c.status === 'review').map(c => c.id))
  const next = CHECK_PRIORITY.find(id => todo.has(id)) ?? null
  return { done, total: counted.length, next }
}
