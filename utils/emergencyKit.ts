/**
 * The emergency kit (desktop's components/EmergencyKit/emergencyKitModel.ts, after 1Password's
 * Emergency Kit): one printable page for the recovery phrase, in the app's print look (the mark
 * and name from utils/brand.ts, as on the printed backup shares). Title, wallet name, the
 * Identifier (short, in full and as a QR code), the words in numbered boxes (12 or 24), the date,
 * how to restore, where to keep it, and a "Store safely" notice.
 *
 * Pure: it only builds the page's HTML from what it is given (the QR code arrives as SVG markup,
 * the words already translated), so it is tested directly (__tests__/emergencyKit.test.ts).
 * Nothing here keeps, logs or sends the secret; printEmergencyKit hands the page to the system
 * print sheet and keeps nothing.
 */
import { BRAND_COLORS, BRAND_FONT_STACK, BRAND_MONO_STACK, BRAND_NAME, brandMarkSvg } from '@/utils/brand'

/** Every visible word on the page, in the reader's language. */
export interface KitLabels {
  documentTitle: string
  title: string
  subtitle: string
  created: string
  walletName: string
  identityKey: string
  identityHint: string
  identityQr: string
  secretHeading: string
  secretHint: string
  restoreHeading: string
  restoreBody: string
  whereHeading: string
  whereTips: string[]
  storeTitle: string
  storeBody: string
}

export interface KitInput {
  /** the UI language (lang attribute) and its direction */
  lang: string
  dir: 'ltr' | 'rtl'
  labels: KitLabels
  walletName: string
  identityKey: string
  /** the Identifier as a QR code, SVG markup; empty to leave it out */
  identityQrSvg: string
  phrase: string
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Text made safe to place in HTML, in content or in an attribute. */
export function escapeHtml(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ESCAPES[char])
}

/** A long key shortened for comparing at a glance: "02a1b2c3…e5f6a7b8". */
export function shortIdentityKey(key: string): string {
  const trimmed = (key || '').trim()
  return trimmed.length > 20 ? `${trimmed.slice(0, 8)}…${trimmed.slice(-8)}` : trimmed
}

/** The phrase as numbered words, in order (1-based). */
export function phraseBoxes(phrase: string): { n: number; word: string }[] {
  return phrase
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) => ({ n: index + 1, word }))
}

/** Only SVG markup from our own QR renderer goes in as markup; anything else is left out. */
export function safeSvg(markup: string): string {
  const svg = (markup || '').replace(/^<\?xml[^>]*>\s*/i, '').trim()
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg)) return ''
  if (/<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(svg)) return ''
  return svg
}

const C = BRAND_COLORS

/** Ink on paper, one page, nothing that needs colour to be read. */
const STYLE = `
  @page { size: auto; margin: 14mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: ${C.paper}; color: ${C.ink}; }
  body { font: 11pt/1.45 ${BRAND_FONT_STACK}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .mono { font-family: ${BRAND_MONO_STACK}; }
  header { display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 0.4mm solid ${C.ink}; padding-bottom: 10px; margin-bottom: 16px; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .mark svg { width: 11mm; height: 11mm; display: block; }
  .app-name { font-size: 10pt; font-weight: 700; color: ${C.muted}; letter-spacing: 0.01em; }
  h1 { font-size: 22pt; line-height: 1.1; margin: 0; letter-spacing: -0.01em; }
  .subtitle { margin: 4px 0 0; font-size: 11pt; color: ${C.muted}; }
  .created { margin: 0; font-size: 9pt; color: ${C.muted}; white-space: nowrap; }
  .facts { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 16px; }
  .facts dl { flex: 1; margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; }
  .facts dt { font-weight: 600; }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .key-full { display: block; font-size: 8pt; color: ${C.muted}; margin-top: 2px; }
  .hint { font-size: 9pt; color: ${C.muted}; margin: 2px 0 0; }
  .qr { flex-shrink: 0; text-align: center; font-size: 8pt; color: ${C.muted}; }
  .qr svg { display: block; width: 26mm; height: 26mm; margin: 0 auto 2px; }
  section { break-inside: avoid; page-break-inside: avoid; margin-bottom: 14px; }
  h2 { font-size: 13pt; margin: 0 0 6px; }
  ol.words { list-style: none; padding: 0; margin: 8px 0 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  ol.words li { display: flex; align-items: baseline; gap: 8px; background: ${C.panel}; border-radius: 2mm; padding: 7px 10px; min-height: 34px; }
  ol.words .n { font-size: 9pt; color: ${C.muted}; min-width: 1.6em; text-align: end; }
  ol.words .word { font-size: 13pt; font-weight: 600; letter-spacing: 0.02em; }
  ul.tips { margin: 4px 0 0; padding-inline-start: 18px; }
  ul.tips li { margin-bottom: 3px; }
  .notice { background: ${C.ink}; color: ${C.paper}; border-radius: 2.5mm; padding: 10px 14px; }
  .notice h2 { display: flex; align-items: center; gap: 8px; }
  .notice p { margin: 0; }
  footer { margin-top: 10px; padding-top: 6px; border-top: 0.2mm solid ${C.hairline}; font-size: 8pt; color: ${C.muted}; }
`

/** The kit as one HTML document, ready for the print sheet. */
export function emergencyKitHtml(input: KitInput): string {
  const { labels } = input
  const e = escapeHtml
  const identityQr = safeSvg(input.identityQrSvg)
  const words = phraseBoxes(input.phrase)
    .map(({ n, word }) => `<li><span class="n">${n}</span><span class="word mono">${e(word)}</span></li>`)
    .join('')
  return `<!doctype html>
<html lang="${e(input.lang)}" dir="${input.dir === 'rtl' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${e(labels.documentTitle)}</title>
<style>${STYLE}</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="mark">${brandMarkSvg(64)}</div>
    <div>
      <div class="app-name">${e(BRAND_NAME)}</div>
      <h1>${e(labels.title)}</h1>
    </div>
  </div>
  <p class="created">${e(labels.created)}</p>
</header>
<p class="subtitle">${e(labels.subtitle)}</p>
<div class="facts">
  <dl>
    <dt>${e(labels.walletName)}</dt><dd>${e(input.walletName)}</dd>
    <dt>${e(labels.identityKey)}</dt><dd><span class="mono">${e(shortIdentityKey(input.identityKey))}</span><span class="key-full mono">${e(input.identityKey)}</span><p class="hint">${e(labels.identityHint)}</p></dd>
  </dl>
  ${identityQr ? `<div class="qr">${identityQr}<div>${e(labels.identityQr)}</div></div>` : ''}
</div>
<section>
  <h2>${e(labels.secretHeading)}</h2>
  <p class="hint">${e(labels.secretHint)}</p>
  <ol class="words" lang="en">${words}</ol>
</section>
<section>
  <h2>${e(labels.restoreHeading)}</h2>
  <p>${e(labels.restoreBody)}</p>
</section>
<section>
  <h2>${e(labels.whereHeading)}</h2>
  <ul class="tips">${labels.whereTips.map(tip => `<li>${e(tip)}</li>`).join('')}</ul>
</section>
<section class="notice" role="note">
  <h2><span aria-hidden="true">&#9888;</span> ${e(labels.storeTitle)}</h2>
  <p>${e(labels.storeBody)}</p>
</section>
<footer>${e(BRAND_NAME)} · ${e(labels.created)}</footer>
</body>
</html>`
}
