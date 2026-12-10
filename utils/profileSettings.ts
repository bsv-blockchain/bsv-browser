/**
 * Per-profile settings (desktop utils/profileSettings.ts): a profile can lock after a different
 * time away than the rest of the app ("Use for this profile only" in Manage profiles). Nothing
 * set means the profile follows the app-wide "Lock after", which is the default.
 *
 * Desktop also lets notifications differ per profile; this app has no app-wide notifications
 * switch to override, so only the lock time is kept here.
 *
 * Kept on this phone in AsyncStorage, one JSON map keyed by the profile's identity key (public,
 * like the profile colours). Memory is authoritative and synchronous (AppLockGate reads it when
 * the app comes back); writes are persisted best-effort. Call loadProfileSettings() early.
 */
import { useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { isAppLockTimeout, type AppLockTimeout } from '@/utils/appLockTiming'

export const PROFILE_SETTINGS_KEY = 'profile_settings_v1'

export interface ProfileOverrides {
  /** How long this profile may sit in the background before the app locks. Missing: the app-wide choice. */
  appLockTimeout?: AppLockTimeout
}

/** A change: a value sets the override, null removes it (back to the app-wide choice). */
export interface ProfileOverridesPatch {
  appLockTimeout?: AppLockTimeout | null
}

const IDENTITY_KEY = /^0[23][0-9a-f]{64}$/
const MAX_PROFILES = 200

function cleanOverrides(raw: unknown): ProfileOverrides {
  const r = raw as Partial<ProfileOverrides> | null | undefined
  if (!r || typeof r !== 'object') return {}
  return isAppLockTimeout(r.appLockTimeout) ? { appLockTimeout: r.appLockTimeout } : {}
}

/** Tolerant parse of the stored map: unknown keys, bad values and empty entries drop out. */
export function parseProfileSettings(raw: unknown): Record<string, ProfileOverrides> {
  const out: Record<string, ProfileOverrides> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!IDENTITY_KEY.test(key)) continue
    const clean = cleanOverrides(value)
    if (Object.keys(clean).length > 0) out[key] = clean
    if (Object.keys(out).length >= MAX_PROFILES) break
  }
  return out
}

/** The map with one profile's patch applied (a profile left with nothing set drops out). */
export function applyOverridesPatch(
  all: Record<string, ProfileOverrides>,
  identityKey: string,
  patch: ProfileOverridesPatch
): Record<string, ProfileOverrides> {
  if (!IDENTITY_KEY.test(identityKey)) return all
  const next: ProfileOverrides = { ...all[identityKey] }
  if (patch.appLockTimeout === null) delete next.appLockTimeout
  else if (isAppLockTimeout(patch.appLockTimeout)) next.appLockTimeout = patch.appLockTimeout
  const out = { ...all }
  if (Object.keys(next).length > 0) out[identityKey] = next
  else delete out[identityKey]
  return out
}

/** The profile's own lock time when it has one, else the app-wide one. */
export function effectiveAppLockTimeout(appWide: AppLockTimeout, overrides: ProfileOverrides | undefined): AppLockTimeout {
  return isAppLockTimeout(overrides?.appLockTimeout) ? overrides!.appLockTimeout! : appWide
}

// ---- The store ----------------------------------------------------------------------------

let all: Record<string, ProfileOverrides> = {}
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()

function publish(next: Record<string, ProfileOverrides>) {
  all = next
  listeners.forEach(listener => listener())
}

/** Read the stored map into memory (once; later calls share the first read). */
export function loadProfileSettings(): Promise<void> {
  if (!loaded) {
    loaded = AsyncStorage.getItem(PROFILE_SETTINGS_KEY)
      .then(raw => {
        // A write made before the read finished wins over what was stored.
        const stored = raw ? parseProfileSettings(JSON.parse(raw)) : {}
        publish({ ...stored, ...all })
      })
      .catch(() => {})
  }
  return loaded
}

/** This profile's own settings (empty: it follows the app everywhere). */
export function readProfileOverrides(identityKey: string | null | undefined): ProfileOverrides {
  if (!identityKey || !IDENTITY_KEY.test(identityKey)) return {}
  return { ...all[identityKey] }
}

/** Sets or clears this profile's own settings. */
export async function writeProfileOverrides(identityKey: string, patch: ProfileOverridesPatch): Promise<void> {
  const next = applyOverridesPatch(all, identityKey, patch)
  if (next === all) return
  publish(next)
  try {
    if (Object.keys(next).length === 0) await AsyncStorage.removeItem(PROFILE_SETTINGS_KEY)
    else await AsyncStorage.setItem(PROFILE_SETTINGS_KEY, JSON.stringify(next))
  } catch {
    /* the choice lasts until the app restarts */
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const snapshot = () => all

/** One profile's overrides, following changes. */
export function useProfileOverrides(identityKey: string | null | undefined): ProfileOverrides {
  const map = useSyncExternalStore(subscribe, snapshot, snapshot)
  return identityKey ? (map[identityKey] ?? {}) : {}
}

/** Test-only: forget memory. */
export function __resetProfileSettingsForTests(): void {
  all = {}
  loaded = null
  listeners.clear()
}
