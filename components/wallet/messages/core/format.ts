/**
 * Message formatting, shared by the desktop and phone apps: a small, safe subset of Markdown
 * (what the composer's toolbar writes) and mentions.
 *
 * Written as: **bold**, _italic_ (or *italic*), ~~strike~~, `code`, ``` code blocks ```,
 * > quotes, "- " / "1. " lists, [text](https://…) links, bare https:// links, and mentions as
 * <@03…> (a wallet identity). Nothing else is interpreted: no HTML, no images, no headings.
 *
 * `parse` turns a message into blocks of inline pieces that each app draws with its own
 * components; `plain` gives the text for previews, notifications and the `body` older apps show.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'bold' | 'italic' | 'strike'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'mention'; who: string }

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'quote'; c: Block[] }
  | { t: 'code'; v: string }
  | { t: 'list'; ordered: boolean; start: number; items: Inline[][] }

const MENTION = /<@(0[23][0-9a-fA-F]{64})>/g
const SAFE_URL = /^https?:\/\/[^\s<>"]+$/i

export const safeUrl = (href: string): string | undefined => (SAFE_URL.test(href) ? href : undefined)

/** Mentioned people, in order, once each: the mentions the message shows (not a token inside code). */
export function mentionsOf (source: string): string[] {
  const out: string[] = []
  const walk = (pieces: Inline[]) => { for (const p of pieces) if (p.t === 'mention') { if (!out.includes(p.who)) out.push(p.who) } else if ('c' in p) walk(p.c) }
  const visit = (blocks: Block[]) => { for (const b of blocks) if (b.t === 'p') walk(b.c); else if (b.t === 'quote') visit(b.c); else if (b.t === 'list') b.items.forEach(walk) }
  visit(parse(source))
  return out
}

/** Writes a mention for the composer. */
export const mentionToken = (who: string): string => `<@${who.toLowerCase()}>`

// ── Inline ──────────────────────────────────────────────────────────────────

const PAIRS: Array<[string, 'bold' | 'italic' | 'strike']> = [['**', 'bold'], ['~~', 'strike'], ['__', 'bold'], ['_', 'italic'], ['*', 'italic'], ['~', 'strike']]

/** The host a link's text names ("paypal.com", "https://paypal.com/x"), when the text reads as an address. */
const namedHost = (text: string): string | undefined =>
  /^\s*(?:https?:\/\/)?((?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]{2,})(?:[/:?#]\S*)?\s*$/iu.exec(text)?.[1].toLowerCase()
const hostOf = (href: string): string => /^https?:\/\/(?:[^@/?#]*@)?([^/:?#]+)/i.exec(href)?.[1].toLowerCase() ?? ''

function inline (src: string, depth = 0): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = '' } }
  // Where the current line ends, found once per line (the caret only moves forward).
  let lineEnd = -1
  const endOfLine = (at: number) => { if (at > lineEnd) { const n = src.indexOf('\n', at); lineEnd = n < 0 ? src.length : n } return lineEnd }
  // Per marker: from `from` to the end of that line, no closing marker exists. Whether a marker
  // closes depends only on its own place, so a later opener on the same line needn't look again
  // (without this, unclosed markers cost cubic time: 20 000 characters took seconds).
  const unclosed = new Map<string, { from: number; to: number }>()
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    // `code`
    if (ch === '`') {
      const end = src.indexOf('`', i + 1)
      if (end > i + 1) { flush(); out.push({ t: 'code', v: src.slice(i + 1, end) }); i = end + 1; continue }
    }
    // <@mention>
    if (ch === '<' && src.startsWith('<@', i)) {
      const m = /^<@(0[23][0-9a-fA-F]{64})>/.exec(src.slice(i, i + 69))
      if (m) { flush(); out.push({ t: 'mention', who: m[1].toLowerCase() }); i += m[0].length; continue }
    }
    // [text](https://…)
    if (ch === '[' && depth < 3) {
      const m = /^\[([^\]\n]{1,500})\]\((https?:\/\/[^\s)<>"]{1,2000})\)/i.exec(src.slice(i, i + 2520))
      if (m && safeUrl(m[2])) {
        flush()
        // Text that reads as another address than the link's ("[paypal.com](https://evil.example)") shows the real one.
        const named = namedHost(m[1])
        out.push({ t: 'link', href: m[2], c: named && named !== hostOf(m[2]) ? [{ t: 'text', v: m[2] }] : inline(m[1], depth + 1) })
        i += m[0].length
        continue
      }
    }
    // bare https:// link
    if ((ch === 'h' || ch === 'H') && /^https?:\/\//i.test(src.slice(i, i + 8)) && (i === 0 || /[\s(]/.test(src[i - 1]))) {
      const m = /^https?:\/\/[^\s<>"]{1,2000}/i.exec(src.slice(i, i + 2008))
      if (m) {
        // Trailing punctuation belongs to the sentence.
        const href = m[0].replace(/[.,;:!?)\]]+$/, '')
        if (safeUrl(href)) { flush(); out.push({ t: 'link', href, c: [{ t: 'text', v: href }] }); i += href.length; continue }
      }
    }
    // **bold**, _italic_, ~~strike~~: a closing marker on the same line, not right after a space.
    if (depth < 4 && (ch === '*' || ch === '_' || ch === '~')) {
      const pair = PAIRS.find(([mark]) => src.startsWith(mark, i))
      if (pair) {
        const [mark, kind] = pair
        const openOk = i + mark.length < src.length && !/\s/.test(src[i + mark.length]) && (i === 0 || !/[\p{L}\p{N}]/u.test(src[i - 1]) || mark === '**' || mark === '~~')
        if (openOk) {
          const to = endOfLine(i)
          const from = i + mark.length
          const known = unclosed.get(mark)
          const settled = !!known && known.to === to && from >= known.from
          let j = from
          let close = -1
          while (!settled && j < to) {
            const k = src.indexOf(mark, j)
            if (k < 0 || k >= to) break
            const after = src[k + mark.length]
            if (!/\s/.test(src[k - 1]) && (mark === '**' || mark === '~~' || after === undefined || !/[\p{L}\p{N}]/u.test(after))) { close = k; break }
            j = k + 1
          }
          if (close < 0 && !settled) unclosed.set(mark, { from, to })
          if (close > i + mark.length) {
            flush()
            out.push({ t: kind, c: inline(src.slice(i + mark.length, close), depth + 1) })
            i = close + mark.length
            continue
          }
        }
      }
    }
    // A backslash keeps the next marker as text.
    if (ch === '\\' && i + 1 < src.length && /[*_~`[\]\\<>]/.test(src[i + 1])) { buf += src[i + 1]; i += 2; continue }
    buf += ch
    i++
  }
  flush()
  return out
}

// ── Blocks ──────────────────────────────────────────────────────────────────

export function parse (source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  const endPara = () => { if (para.length) { blocks.push({ t: 'p', c: inline(para.join('\n')) }); para = [] } }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trimStart().startsWith('```')) {
      endPara()
      const body: string[] = []
      const first = line.trimStart().slice(3)
      if (first.trim() && first.trimEnd().endsWith('```') && first.trim().length > 3) { blocks.push({ t: 'code', v: first.trimEnd().slice(0, -3) }); continue }
      if (first.trim()) body.push(first)
      i++
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) { body.push(lines[i]); i++ }
      blocks.push({ t: 'code', v: body.join('\n') })
      continue
    }
    if (/^\s*>\s?/.test(line) && depth < 3) {
      endPara()
      const body: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { body.push(lines[i].replace(/^\s*>\s?/, '')); i++ }
      i--
      blocks.push({ t: 'quote', c: parse(body.join('\n'), depth + 1) })
      continue
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const numbered = /^\s*(\d{1,6})[.)]\s+(.*)$/.exec(line)
    if (bullet || numbered) {
      endPara()
      const ordered = !bullet
      const start = numbered ? Number(numbered[1]) : 1
      const items: Inline[][] = []
      while (i < lines.length) {
        const b = /^\s*[-*•]\s+(.*)$/.exec(lines[i])
        const n = /^\s*(\d{1,6})[.)]\s+(.*)$/.exec(lines[i])
        if (ordered ? !n : !b) break
        items.push(inline((ordered ? n![2] : b![1])))
        i++
      }
      i--
      blocks.push({ t: 'list', ordered, start, items })
      continue
    }
    if (!line.trim()) { endPara(); continue }
    para.push(line)
  }
  endPara()
  return blocks
}

/** Whether a message uses any formatting (else apps can draw it as plain text, faster). */
export const hasFormatting = (source: string): boolean => /[*_~`>[\]<]|^\s*(?:[-•]|\d+[.)])\s|https?:\/\//m.test(source)

// ── Plain text ──────────────────────────────────────────────────────────────

const inlinePlain = (pieces: Inline[], nameOf: (who: string) => string): string => pieces.map(p => {
  switch (p.t) {
    case 'text': case 'code': return p.v
    case 'mention': return `@${nameOf(p.who)}`
    case 'link': { const t = inlinePlain(p.c, nameOf); return t === p.href ? t : `${t} (${p.href})` }
    default: return inlinePlain(p.c, nameOf)
  }
}).join('')

/** The message as plain text: for previews, notifications and older apps. */
export function plain (source: string, nameOf: (who: string) => string = who => who.slice(0, 8)): string {
  const blockPlain = (blocks: Block[]): string => blocks.map(b => {
    switch (b.t) {
      case 'p': return inlinePlain(b.c, nameOf)
      case 'code': return b.v
      case 'quote': return blockPlain(b.c).split('\n').map(l => `> ${l}`).join('\n')
      case 'list': return b.items.map((it, n) => `${b.ordered ? `${b.start + n}.` : '•'} ${inlinePlain(it, nameOf)}`).join('\n')
    }
  }).join('\n')
  return blockPlain(parse(source))
}

// ── Composer helpers ────────────────────────────────────────────────────────

export type FormatAction = 'bold' | 'italic' | 'strike' | 'code' | 'codeblock' | 'quote' | 'bullets' | 'numbers' | 'link'

/**
 * Applies a toolbar action to the composer's text and selection; returns the new text and
 * selection. Inline marks wrap the selection (or insert an empty pair with the caret inside);
 * line actions prefix each selected line.
 */
export function applyFormat (value: string, start: number, end: number, action: FormatAction, href?: string): { value: string; start: number; end: number } {
  const sel = value.slice(start, end)
  const wrap = (open: string, close = open) => {
    const next = value.slice(0, start) + open + sel + close + value.slice(end)
    return { value: next, start: start + open.length, end: end + open.length }
  }
  switch (action) {
    case 'bold': return wrap('**')
    case 'italic': return wrap('_')
    case 'strike': return wrap('~~')
    case 'code': return sel.includes('\n') ? wrap('```\n', '\n```') : wrap('`')
    case 'codeblock': return wrap('```\n', '\n```')
    case 'link': {
      const url = href && safeUrl(href) ? href : 'https://'
      const label = sel || url
      const piece = `[${label}](${url})`
      const next = value.slice(0, start) + piece + value.slice(end)
      return { value: next, start: start + piece.length, end: start + piece.length }
    }
    default: {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1
      const lineEndAt = value.indexOf('\n', end)
      const lineEnd = lineEndAt < 0 ? value.length : lineEndAt
      const lines = value.slice(lineStart, lineEnd).split('\n')
      const prefixed = lines.map((l, n) => (action === 'quote' ? `> ${l}` : action === 'bullets' ? `- ${l}` : `${n + 1}. ${l}`)).join('\n')
      const next = value.slice(0, lineStart) + prefixed + value.slice(lineEnd)
      const added = prefixed.length - (lineEnd - lineStart)
      return { value: next, start: start + (action === 'numbers' ? 3 : 2), end: end + added }
    }
  }
}

/** The @word being typed just before the caret, for the mention picker. */
export function mentionQuery (value: string, caret: number): { from: number; query: string } | undefined {
  const before = value.slice(0, caret)
  const m = /(^|\s)@([\p{L}\p{N}_.-]{0,30})$/u.exec(before)
  if (!m) return undefined
  return { from: caret - m[2].length - 1, query: m[2] }
}

/**
 * Replaces the typed @word with "@Name " (what the composer shows). Keep the picked people and
 * turn the names into mention tokens on sending, with `encodeMentions`.
 */
export function insertMention (value: string, caret: number, name: string): { value: string; caret: number } {
  const q = mentionQuery(value, caret)
  const from = q ? q.from : caret
  const piece = `@${name} `
  return { value: value.slice(0, from) + piece + value.slice(caret), caret: from + piece.length }
}

/** On sending: each "@Name" of a person picked in the composer becomes their mention token (longest names first). */
export function encodeMentions (value: string, picked: Array<{ name: string; who: string }>): string {
  let out = value
  for (const { name, who } of [...picked].sort((a, b) => b.name.length - a.name.length)) {
    if (!name) continue
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])@${escaped}(?![\\p{L}\\p{N}])`, 'gu'), `$1${mentionToken(who)}`)
  }
  return out
}

/** For editing a sent message's text again: tokens back to "@Name". */
export const decodeMentions = (source: string, nameOf: (who: string) => string): string => source.replace(MENTION, (_m, who: string) => `@${nameOf(who.toLowerCase())}`)
