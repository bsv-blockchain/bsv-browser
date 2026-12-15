/**
 * History bundles: a chat's messages, moved between a person's own devices (over the copy link,
 * through the server, or in a settings backup).
 *
 * A bundle is a list of parts. Each part is one chat's run of messages, as JSON, gzipped. Parts
 * come in two passes: first the newest RECENT messages of every chat (so the new device is useful
 * in seconds), then the older history in runs of PART_SIZE, newest first. Every message keeps
 * its id, so a part received twice merges instead of duplicating; that also makes a transfer
 * resumable (the receiver notes which parts it has and asks for the rest).
 */
import { Gunzip, gzipSync } from 'fflate'
import { fromUtf8, utf8 } from './kv'

export const RECENT = 200
export const PART_SIZE = 500
/** A part never unpacks to more than this (a guard against a bomb from a misbehaving device). */
const MAX_UNPACKED = 16 * 1024 * 1024

export interface HistoryMeta { name?: string; persons: string[]; createdBy: string; createdAt: string; readAt?: string; muted?: boolean; state?: string; myName?: string; names?: Record<string, string>; sp?: { x?: unknown; dir?: unknown; links?: unknown; pins?: unknown } }

export interface HistoryPart<M = unknown> {
  v: 1
  chat: string
  meta: HistoryMeta
  /** oldest first */
  messages: M[]
}

/** One step of the plan: messages [from, to) of a chat's history, counted from the oldest. */
export interface PlanStep { chat: string; from: number; to: number }

/** Two passes over chats with these message counts: newest RECENT of each, then older runs. */
export function planHistory (counts: Array<{ chat: string; count: number }>): PlanStep[] {
  const first: PlanStep[] = []
  const rest: PlanStep[] = []
  for (const { chat, count } of counts) {
    if (count <= 0) { first.push({ chat, from: 0, to: 0 }); continue }
    const recentFrom = Math.max(0, count - RECENT)
    first.push({ chat, from: recentFrom, to: count })
    for (let to = recentFrom; to > 0; to -= PART_SIZE) rest.push({ chat, from: Math.max(0, to - PART_SIZE), to })
  }
  return [...first, ...rest]
}

export function packPart<M> (part: HistoryPart<M>): Uint8Array {
  return gzipSync(utf8(JSON.stringify(part)), { level: 6 })
}

export function unpackPart<M = unknown> (bytes: Uint8Array): HistoryPart<M> | undefined {
  try {
    // Inflate in steps and stop at the cap: the size a gzip trailer states can't be trusted.
    if (bytes.length < 18) return undefined
    const chunks: Uint8Array[] = []
    let total = 0
    const inflate = new Gunzip(chunk => {
      total += chunk.length
      if (total > MAX_UNPACKED) throw new Error('history part too large')
      chunks.push(chunk)
    })
    for (let i = 0; i < bytes.length; i += 4096) inflate.push(bytes.subarray(i, Math.min(bytes.length, i + 4096)), i + 4096 >= bytes.length)
    const out = new Uint8Array(total)
    let at = 0
    for (const chunk of chunks) { out.set(chunk, at); at += chunk.length }
    const part = JSON.parse(fromUtf8(out)) as HistoryPart<M>
    if (!part || part.v !== 1 || typeof part.chat !== 'string' || !Array.isArray(part.messages) || !part.meta) return undefined
    return part
  } catch {
    return undefined
  }
}

export function toBase64 (bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), c => c.charCodeAt(0))
