/**
 * Netscape bookmark file format (bookmarks.html): what Chrome, Safari, Firefox
 * and Edge export and import. Pure functions, no I/O.
 *
 * Our bookmarks have at most one folder name, so on import nested folders are
 * flattened into one name joined with " / " ("Work / Tools"); the browser's own
 * root folders (Bookmarks bar, Other bookmarks, Favorites…) are dropped, so
 * their contents land at the top level.
 */

import { BRAND_COLORS, BRAND_FONT_STACK, BRAND_NAME, brandMarkSvg } from '@/utils/brand'

export interface HtmlBookmark {
  title: string
  url: string
  folder?: string
  /** ms since epoch */
  added?: number
}

const FOLDER_SEPARATOR = ' / '

/* ------------------------------- entities -------------------------------- */

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m
      try {
        return String.fromCodePoint(code)
      } catch {
        return m
      }
    }
    const named = NAMED[body.toLowerCase()]
    return named ?? m
  })
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/* -------------------------------- urls ----------------------------------- */

/** Only web pages: http(s) with a host. Rejects javascript:, data:, file:, place: and the like. */
export function isImportableUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname
  } catch {
    return false
  }
}

/* ------------------------------ serialise -------------------------------- */

/**
 * How the file looks when it's opened in a browser rather than imported: the
 * app's mark and name over a clean list, each link with its address under it.
 * CSS only, on the standard tags, so the Netscape structure every importer
 * reads is unchanged; importers ignore the <STYLE> block.
 */
function brandedStyle(): string {
  const mark = `url("data:image/svg+xml,${encodeURIComponent(brandMarkSvg(44))}")`
  const c = BRAND_COLORS
  return [
    '<STYLE>',
    `  body { margin: 0 auto; max-width: 720px; padding: 40px 24px 64px; font-family: ${BRAND_FONT_STACK}; color: ${c.ink}; background: ${c.paper}; -webkit-font-smoothing: antialiased; }`,
    `  h1 { display: flex; align-items: center; gap: 14px; margin: 0 0 28px; padding-bottom: 20px; border-bottom: 2px solid ${c.ink}; font-size: 28px; letter-spacing: -0.02em; }`,
    `  h1::before { content: ""; width: 44px; height: 44px; flex: none; background: ${mark} center / contain no-repeat; }`,
    `  h1::after { content: "Exported from ${BRAND_NAME}"; margin-left: auto; font-size: 13px; font-weight: 400; letter-spacing: 0; color: ${c.muted}; }`,
    '  dl { margin: 0; padding: 0; }',
    '  dl p { display: none; }',
    '  dt { margin: 0; }',
    `  dt > a { display: block; padding: 12px 16px; border-radius: 12px; color: ${c.ink}; text-decoration: none; font-size: 16px; font-weight: 500; }`,
    `  dt > a:hover { background: ${c.panel}; }`,
    `  dt > a::after { content: attr(href); display: block; margin-top: 2px; font-size: 13px; font-weight: 400; color: ${c.muted}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
    `  dt > h3 { margin: 28px 0 6px; padding: 0 16px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: ${c.muted}; }`,
    `  dl dl { margin-bottom: 8px; padding: 4px 0; border-radius: 16px; background: ${c.panel}; }`,
    `  dl dl dt > a:hover { background: ${c.hairline}; }`,
    '</STYLE>\n'
  ].join('\n')
}

export function serializeBookmarksHtml(bookmarks: HtmlBookmark[], title = 'Bookmarks'): string {
  const line = (b: HtmlBookmark, indent: string) => {
    const added = b.added ? ` ADD_DATE="${Math.floor(b.added / 1000)}"` : ''
    return `${indent}<DT><A HREF="${escapeHtml(b.url)}"${added}>${escapeHtml(b.title || b.url)}</A>\n`
  }
  const top = bookmarks.filter(b => !b.folder)
  const folders: string[] = []
  for (const b of bookmarks) if (b.folder && !folders.includes(b.folder)) folders.push(b.folder)

  let out =
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n' +
    '<!-- This is an automatically generated file.\n     It will be read and overwritten.\n     DO NOT EDIT! -->\n' +
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n' +
    `<TITLE>${escapeHtml(title)}</TITLE>\n` +
    brandedStyle() +
    `<H1>${escapeHtml(title)}</H1>\n` +
    '<DL><p>\n'
  for (const b of top) out += line(b, '    ')
  for (const f of folders) {
    out += `    <DT><H3>${escapeHtml(f)}</H3>\n    <DL><p>\n`
    for (const b of bookmarks) if (b.folder === f) out += line(b, '        ')
    out += '    </DL><p>\n'
  }
  out += '</DL><p>\n'
  return out
}

/* -------------------------------- parse ---------------------------------- */

/** Root folders browsers add around everything; their contents count as top level. */
function isRootFolder(attrs: string, name: string): boolean {
  if (/PERSONAL_TOOLBAR_FOLDER|UNFILED_BOOKMARKS_FOLDER/i.test(attrs)) return true
  return /^(bookmarks bar|bookmarks toolbar|bookmarks menu|other bookmarks|mobile bookmarks|favorites bar|favorites|favourites)$/i.test(
    name.trim()
  )
}

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs)
  if (!m) return undefined
  return decodeEntities(m[1] ?? m[2] ?? m[3] ?? '')
}

function textOf(inner: string): string {
  return decodeEntities(inner.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Read a bookmarks.html. Returns valid web bookmarks in file order, each URL
 * once (the first occurrence wins). Anything that isn't http(s) is skipped.
 */
export function parseBookmarksHtml(html: string): HtmlBookmark[] {
  const out: HtmlBookmark[] = []
  const seen = new Set<string>()
  // one entry per open <DL>: the folder name it belongs to, or null for "no folder of its own"
  const stack: (string | null)[] = []
  let pending: string | null | undefined // set by an <H3>, claimed by the next <DL>

  const token = /<h3\b([^>]*)>([\s\S]*?)<\/h3\s*>|<a\b([^>]*)>([\s\S]*?)<\/a\s*>|<dl\b[^>]*>|<\/dl\s*>/gi
  let m: RegExpExecArray | null
  while ((m = token.exec(html))) {
    if (m[2] !== undefined) {
      const name = textOf(m[2] ?? '')
      pending = isRootFolder(m[1] ?? '', name) || !name ? null : name
    } else if (m[3] !== undefined) {
      const url = (attr(m[3], 'href') ?? '').trim()
      if (!url || !isImportableUrl(url) || seen.has(url)) continue
      seen.add(url)
      const path = stack.filter((f): f is string => !!f)
      const secs = Number(attr(m[3], 'add_date'))
      const b: HtmlBookmark = { title: textOf(m[4] ?? '') || url, url }
      if (path.length) b.folder = path.join(FOLDER_SEPARATOR)
      // ADD_DATE is seconds; some exporters write microseconds or milliseconds
      if (Number.isFinite(secs) && secs > 0) {
        b.added = secs > 1e14 ? Math.floor(secs / 1000) : secs > 1e11 ? secs : secs * 1000
      }
      out.push(b)
    } else if (m[0][1] === '/') {
      stack.pop()
      pending = undefined
    } else {
      stack.push(pending ?? null)
      pending = undefined
    }
  }
  return out
}

/** The parsed bookmarks whose URL isn't already among `existingUrls`. */
export function newBookmarksOnly(parsed: HtmlBookmark[], existingUrls: Iterable<string>): HtmlBookmark[] {
  const have = new Set(existingUrls)
  return parsed.filter(b => !have.has(b.url))
}
