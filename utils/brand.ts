/**
 * The app's look for anything that leaves the app as a file or a printout:
 * printed key slices, the saved recovery phrase, exported bookmarks.
 *
 * The mark is the app icon drawn as SVG: eight points on a circle, every pair
 * joined, white on a black rounded square. Generated rather than inlined so it
 * stays crisp at any print size and costs a few hundred bytes.
 */
export const BRAND_NAME = 'BSV Browser'

/** Ink, muted text, hairlines and the soft panel, matching the app's light theme. */
export const BRAND_COLORS = {
  ink: '#141414',
  muted: '#6B6B6B',
  hairline: '#E4E4E4',
  panel: '#F4F4F4',
  paper: '#FFFFFF'
} as const

export const BRAND_FONT_STACK = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif`
export const BRAND_MONO_STACK = `"SF Mono", ui-monospace, Menlo, "Roboto Mono", Consolas, "Courier New", monospace`

/** The app icon as an SVG string, `size` px square. */
export function brandMarkSvg(size = 40): string {
  const points = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4
    return [50 + 30 * Math.cos(a), 50 + 30 * Math.sin(a)].map(n => Math.round(n * 100) / 100)
  })
  const lines: string[] = []
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const [x1, y1] = points[i]
      const [x2, y2] = points[j]
      lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`)
    }
  }
  const dots = points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2"/>`).join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${BRAND_NAME}">` +
    `<rect width="100" height="100" rx="22" fill="${BRAND_COLORS.ink}"/>` +
    `<g stroke="#fff" stroke-width="1.1" stroke-opacity="0.92">${lines.join('')}</g>` +
    `<g fill="#fff">${dots}</g>` +
    `</svg>`
  )
}
