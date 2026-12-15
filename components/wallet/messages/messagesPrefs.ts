/**
 * Small per-profile choices Messages keeps on this phone (AsyncStorage, keyed by the profile's
 * identifier): the emoji used most, and the chip (Direct messages, Threads or a workspace) shown on the Messages tab. Memory is
 * authoritative and synchronous; writes are saved best-effort, and a profile's values are read once.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { frequentEmoji, noteEmojiUse, type FrequentStore } from './core/emoji'

const EMOJI_KEY = (profile: string) => `messages_emoji_v1:${profile}`
const NAME_PROMPT_KEY = (profile: string) => `messages_name_prompted_v1:${profile}`
const WORKSPACE_KEY = (profile: string) => `messages_workspace_v1:${profile}`

const emojiCounts = new Map<string, Record<string, number>>()
const workspaces = new Map<string, string>()
const loaded = new Set<string>()
/** profiles whose saved values have been read */
const ready = new Set<string>()
const prompted = new Set<string>()
let promptPending = false
let version = 0
const listeners = new Set<() => void>()
const changed = () => {
  version++
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const getVersion = () => version

/** Emoji counts from storage: only emoji keys with positive whole counts, at most 80. */
export function cleanEmojiCounts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [emoji, count] of Object.entries(raw as Record<string, unknown>).slice(0, 80)) {
    if (emoji.length <= 16 && typeof count === 'number' && Number.isFinite(count) && count >= 1) out[emoji] = Math.min(Math.floor(count), 100000)
  }
  return out
}

/** The store core/emoji.ts counts into, for one profile. */
export function emojiStore(profile: string): FrequentStore {
  return {
    get: () => emojiCounts.get(profile) ?? null,
    set: counts => {
      emojiCounts.set(profile, counts)
      changed()
      void AsyncStorage.setItem(EMOJI_KEY(profile), JSON.stringify(counts)).catch(() => {})
    }
  }
}

async function load(profile: string) {
  if (loaded.has(profile)) return
  loaded.add(profile)
  try {
    const [emoji, ws, asked] = await Promise.all([AsyncStorage.getItem(EMOJI_KEY(profile)), AsyncStorage.getItem(WORKSPACE_KEY(profile)), AsyncStorage.getItem(NAME_PROMPT_KEY(profile))])
    if (asked) prompted.add(profile)
    // What was used while loading wins over what was saved.
    if (emoji && !emojiCounts.has(profile)) emojiCounts.set(profile, cleanEmojiCounts(JSON.parse(emoji)))
    if (ws && !workspaces.has(profile)) workspaces.set(profile, ws)
    changed()
  } catch {
    // unreadable: start fresh
  }
  ready.add(profile)
  changed()
}

/** Someone started or joined a workspace: ask once for their name (if they have none). */
export function requestNamePrompt() {
  promptPending = true
  changed()
}

/** Whether to ask for a name now: asked for after starting or joining a workspace, with no name set, and never asked before on this phone. */
export function useNamePrompt(profile: string | undefined, hasName: boolean): { visible: boolean; dismiss: () => void } {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  useEffect(() => {
    if (profile) void load(profile)
  }, [profile])
  const visible = !!profile && promptPending && !hasName && ready.has(profile) && !prompted.has(profile)
  const dismiss = useCallback(() => {
    promptPending = false
    if (profile) {
      prompted.add(profile)
      void AsyncStorage.setItem(NAME_PROMPT_KEY(profile), '1').catch(() => {})
    }
    changed()
  }, [profile])
  return { visible, dismiss }
}

/** The emoji used most (topped up with the defaults) and a way to count a use. */
export function useFrequentEmoji(profile: string | undefined, n = 16): { frequent: string[]; note: (emoji: string) => void } {
  const v = useSyncExternalStore(subscribe, getVersion, getVersion)
  useEffect(() => {
    if (profile) void load(profile)
  }, [profile])
  const store = useMemo(() => emojiStore(profile ?? ''), [profile])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const frequent = useMemo(() => frequentEmoji(store, n), [store, n, v])
  const note = useCallback((emoji: string) => noteEmojiUse(store, emoji), [store])
  return { frequent, note }
}

/** The chip the Messages tab shows ('dms', 'threads' or a workspace's id), and a way to change it. */
export function useSelectedChip(profile: string | undefined): [string | undefined, (id: string) => void] {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  useEffect(() => {
    if (profile) void load(profile)
  }, [profile])
  const set = useCallback(
    (id: string) => {
      if (!profile) return
      workspaces.set(profile, id)
      changed()
      void AsyncStorage.setItem(WORKSPACE_KEY(profile), id).catch(() => {})
    },
    [profile]
  )
  return [profile ? workspaces.get(profile) : undefined, set]
}
