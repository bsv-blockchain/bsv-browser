/**
 * Hardware keyboard shortcuts for iPad (see ios/KeyCommandsModule.swift).
 *
 * <KeyCommandsView commands={[...]} onKeyCommand={id => ...} />
 *
 * On Android, on the web, and in any build made before this native module was
 * added, it renders nothing: the shortcuts are simply not available there.
 */
import React from 'react'
import { Platform, findNodeHandle, type ViewProps } from 'react-native'
import { requireNativeView, requireOptionalNativeModule } from 'expo'
import { features } from '@/shared/features'

export type KeyModifier = 'command' | 'shift' | 'option' | 'control'

export interface KeyCommand {
  /** returned to onKeyCommand when the shortcut is pressed */
  id: string
  /** a character ("t", "[", "1") or a key name ("escape", "left", "tab") */
  input: string
  /** defaults to ["command"] */
  modifiers?: KeyModifier[]
  /** shown in the shortcut overlay iPadOS draws while ⌘ is held */
  title: string
}

type NativeProps = ViewProps & {
  commands: KeyCommand[]
  onKeyCommand: (event: { nativeEvent: { id: string } }) => void
}

const available = Platform.OS === 'ios' && requireOptionalNativeModule('KeyCommands') != null
const NativeKeyCommandsView: React.ComponentType<NativeProps> | null = available
  ? requireNativeView<NativeProps>('KeyCommands')
  : null

/**
 * Place once, anywhere in the screen: it renders nothing visible and does not
 * wrap content. The shortcuts attach to the app's root view controller.
 */
export function KeyCommandsView({
  commands,
  onKeyCommand
}: {
  commands: KeyCommand[]
  onKeyCommand: (id: string) => void
}) {
  if (!NativeKeyCommandsView) return null
  return (
    <NativeKeyCommandsView
      style={HIDDEN}
      pointerEvents="none"
      commands={commands}
      onKeyCommand={e => onKeyCommand(e.nativeEvent.id)}
    />
  )
}

const HIDDEN = { position: 'absolute' as const, width: 0, height: 0 }

/**
 * Clear all website cookies (iOS). Resolves false where the native function
 * isn't available (Android, or a build made before it was added).
 */
export async function clearWebsiteCookies(): Promise<boolean> {
  const native =
    Platform.OS === 'ios' ? requireOptionalNativeModule<{ clearCookies?: () => Promise<boolean> }>('KeyCommands') : null
  if (!native?.clearCookies) return false
  try {
    return await native.clearCookies()
  } catch {
    return false
  }
}

export const canClearCookies = Platform.OS === 'ios' && !!requireOptionalNativeModule('KeyCommands')

/* -------------------------------- content blocking -------------------------------- */

type ContentNative = {
  setContentRules?: (json: string | null) => Promise<boolean>
  applyContentRules?: () => void
}
const contentNative: ContentNative | null =
  Platform.OS === 'ios' ? (requireOptionalNativeModule('KeyCommands') as ContentNative | null) : null

/** Tracker blocking needs the native module (iOS builds from this version on). */
// shared/features.ts: trackerBlocking
export const canBlockContent = features.trackerBlocking && !!contentNative?.setContentRules

/** Compile and install WebKit content rules (JSON), or remove them with null. */
export async function setContentRules(json: string | null): Promise<void> {
  await contentNative?.setContentRules?.(json)
}

/** Attach the installed rules to any web view that doesn't have them yet. */
export function applyContentRules(): void {
  contentNative?.applyContentRules?.()
}

/* -------------------------------- background audio -------------------------------- */

/**
 * iOS: keep a page's audio and video playing in the background (AVAudioSession playback
 * category). Does nothing on Android or in a build made before it was added.
 */
export function setBackgroundAudio(enabled: boolean) {
  if (Platform.OS !== 'ios') return
  const native = requireOptionalNativeModule<{ setBackgroundAudio?: (on: boolean) => void }>('KeyCommands')
  try {
    native?.setBackgroundAudio?.(enabled)
  } catch {}
}

/* ----------------------------------- page tools ----------------------------------- */

type PageToolsNative = {
  presentFind?: (tag: number, url: string) => Promise<boolean>
  setPageZoom?: (tag: number, url: string, zoom: number) => Promise<boolean>
  evaluateIsolated?: (tag: number, url: string, js: string) => Promise<string | null>
}

function pageTools(): PageToolsNative | null {
  return Platform.OS === 'ios' ? requireOptionalNativeModule<PageToolsNative>('KeyCommands') : null
}

function tagOf(webview: unknown): number | null {
  try {
    const tag = findNodeHandle(webview as any)
    return typeof tag === 'number' ? tag : null
  } catch {
    return null
  }
}

/** iOS has the native page tools (find bar, page zoom, isolated reading) in this build. */
export const hasNativePageTools = !!pageTools()?.presentFind

/** iOS: Safari's own find bar for this web view. Resolves false where it isn't available. */
export async function presentNativeFind(webview: unknown, url = ''): Promise<boolean> {
  const native = pageTools()
  if (!native?.presentFind) return false
  try {
    return await native.presentFind(tagOf(webview) ?? 0, url)
  } catch {
    return false
  }
}

/** iOS: text size as WebKit page zoom (percent, 100 = the page's own size). */
export async function setNativePageZoom(webview: unknown, percent: number, url = ''): Promise<boolean> {
  const native = pageTools()
  if (!native?.setPageZoom) return false
  try {
    return await native.setPageZoom(tagOf(webview) ?? 0, url, percent / 100)
  } catch {
    return false
  }
}

/**
 * iOS: run a function body in an isolated script world (the page can't see it; Apple Pay stays
 * available) and return what it returns, as a string. Null where unavailable or on failure.
 */
export async function evaluateIsolated(webview: unknown, body: string, url = ''): Promise<string | null> {
  const native = pageTools()
  if (!native?.evaluateIsolated) return null
  try {
    return await native.evaluateIsolated(tagOf(webview) ?? 0, url, body)
  } catch {
    return null
  }
}
