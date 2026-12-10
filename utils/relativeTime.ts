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
