/**
 * "3 months ago", "yesterday", "last year": a past moment in the reader's
 * language, in the largest unit that fits. Undefined where the runtime has no
 * Intl.RelativeTimeFormat, so callers can fall back to a date.
 */
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60]
]

export function relativeTime(atMs: number, locale?: string, nowMs = Date.now()): string | undefined {
  if (typeof Intl === 'undefined' || typeof Intl.RelativeTimeFormat !== 'function') return undefined
  try {
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    const seconds = Math.max(0, (nowMs - atMs) / 1000)
    for (const [unit, size] of UNITS) {
      if (seconds >= size) return format.format(-Math.floor(seconds / size), unit)
    }
    return format.format(0, 'minute')
  } catch {
    return undefined
  }
}

/**
 * "in 72 hours", "in 4 days", "in 5 minutes": a coming moment in the reader's language. Hours up to
 * three days (so a 72-hour expiry reads as it was written), days beyond, minutes under an hour and a
 * half. Undefined without Intl.RelativeTimeFormat, as relativeTime is.
 */
export function timeUntil(atMs: number, locale?: string, nowMs = Date.now()): string | undefined {
  if (typeof Intl === 'undefined' || typeof Intl.RelativeTimeFormat !== 'function') return undefined
  try {
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'always' })
    const seconds = Math.max(0, (atMs - nowMs) / 1000)
    const hours = Math.round(seconds / 3600)
    if (hours > 72) return format.format(Math.round(seconds / 86400), 'day')
    if (seconds >= 90 * 60) return format.format(hours, 'hour')
    return format.format(Math.max(1, Math.ceil(seconds / 60)), 'minute')
  } catch {
    return undefined
  }
}
