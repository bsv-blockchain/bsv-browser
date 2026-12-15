/**
 * The emoji picker's data and search, shared by the desktop and phone apps (emojiData.ts holds
 * the emoji). Frequently used emoji are counted per profile on this device, through the small
 * store each app passes in.
 */
import { EMOJI, EMOJI_GROUPS, type EmojiGroup, type EmojiRow } from './emojiData'

export { EMOJI_GROUPS, type EmojiGroup }

export interface Emoji { emoji: string; group: EmojiGroup; name: string }

const toEmoji = (row: EmojiRow): Emoji => ({ emoji: row[0], group: EMOJI_GROUPS[row[1]], name: row[2] })

let all: Emoji[] | null = null
/** Every emoji, in picker order. */
export const allEmoji = (): Emoji[] => (all ??= EMOJI.map(toEmoji))

let grouped: Map<EmojiGroup, Emoji[]> | null = null
export function emojiByGroup (): Map<EmojiGroup, Emoji[]> {
  if (grouped) return grouped
  grouped = new Map(EMOJI_GROUPS.map(g => [g, [] as Emoji[]]))
  for (const e of allEmoji()) grouped.get(e.group)!.push(e)
  return grouped
}

/** Emoji whose name or search words start with every word typed (":thumbs" works too). */
export function searchEmoji (query: string, limit = 120): Emoji[] {
  const words = query.toLowerCase().replace(/^:|:$/g, '').split(/[\s_:]+/).filter(Boolean)
  if (!words.length) return []
  const out: Array<{ e: Emoji; score: number }> = []
  for (const row of EMOJI) {
    const name = row[2].toLowerCase()
    const hay = ` ${name} ${row[3].toLowerCase().replace(/_/g, ' ')}`
    if (!words.every(w => hay.includes(` ${w}`))) continue
    const score = name.startsWith(words[0]) ? 0 : name.includes(` ${words[0]}`) ? 1 : 2
    out.push({ e: toEmoji(row), score })
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit).map(x => x.e)
}

export const nameOfEmoji = (emoji: string): string | undefined => EMOJI.find(r => r[0] === emoji)?.[2]

/** The first emoji shown before anyone has used any (Slack's defaults, near enough). */
export const DEFAULT_FREQUENT = ['👍', '🙂', '✅', '❤️', '👀', '🙏', '🙌', '✨', '😂', '🎉', '🔥', '👏']

export interface FrequentStore { get: () => Record<string, number> | null; set: (counts: Record<string, number>) => void }

/** The most used emoji first (topped up with the defaults). */
export function frequentEmoji (store: FrequentStore, n = 16): string[] {
  const counts = store.get() ?? {}
  const used = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([e]) => e)
  return [...new Set([...used, ...DEFAULT_FREQUENT])].slice(0, n)
}

/** Counts one use; old counts fade so recent habits win. */
export function noteEmojiUse (store: FrequentStore, emoji: string) {
  const counts = { ...(store.get() ?? {}) }
  counts[emoji] = (counts[emoji] ?? 0) + 1
  const entries = Object.entries(counts)
  if (entries.length > 60 || (counts[emoji] ?? 0) > 1000) {
    const kept = entries.sort((a, b) => b[1] - a[1]).slice(0, 40).map(([e, c]) => [e, Math.max(1, Math.floor(c / 2))] as const)
    store.set(Object.fromEntries(kept))
    return
  }
  store.set(counts)
}
