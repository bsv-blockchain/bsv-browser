// stores/uiStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable } from 'mobx'

const ADDRESS_BAR_AT_TOP_KEY = 'addressBarAtTop'

/**
 * Cross-cutting nav-chrome UI flags shared between the AddressBar subsystem and
 * the Browser shell. These two booleans used to be `useState` inside the
 * 2000-line Browser observer, so flipping them (focus the address bar, move the
 * bar top<->bottom) re-rendered the whole shell + WebView tree. Promoting them
 * to a tiny MobX store makes them a single source of truth that AddressBar
 * writes and Browser reads as an observer — only the components that actually
 * read a flag re-render when it changes.
 *
 * Mirrors the singleton pattern in stores/TabStore.tsx.
 */
export class UIStore {
  // True while the address-bar input is focused (user is typing a URL). Browser
  // reads this for the KeyboardAvoidingView `enabled` prop; AddressBar + the
  // useAddressBarAnimation hook read/write it for the focus-driven bar position.
  addressFocused = false

  // JS-thread mirror of the address bar's vertical position (top vs bottom),
  // flipped by useAddressBarAnimation. Browser reads it for the WebView bottom
  // inset (bottomReservedHeight) and the SwitchLoadingOverlay placement.
  addressBarAtTop = false

  // A move asked for from outside the gesture (the Settings switch). The
  // address-bar hook owns the animation, so Settings only files the request
  // and the hook animates to it. `id` makes a repeat of the same value fire.
  addressBarPositionRequest: { top: boolean; id: number } | null = null

  // Brave-style: scrolling down a page shrinks the chrome to a small site
  // label and hides the toolbar; scrolling up (or a tap on the label) brings
  // it back. Set by the active WebView's scroll position.
  chromeCompact = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  setAddressFocused = (v: boolean) => {
    this.addressFocused = v
  }

  setAddressBarAtTop = (v: boolean) => {
    this.addressBarAtTop = v
    // Remember the user's choice, but not the temporary drop to the bottom
    // while typing in the address bar (the hook restores it on blur).
    if (!this.addressFocused) {
      AsyncStorage.setItem(ADDRESS_BAR_AT_TOP_KEY, v ? 'true' : 'false').catch(() => {})
    }
  }

  setChromeCompact = (v: boolean) => {
    if (this.chromeCompact !== v) this.chromeCompact = v
  }

  requestAddressBarPosition = (top: boolean) => {
    this.addressBarPositionRequest = { top, id: (this.addressBarPositionRequest?.id ?? 0) + 1 }
  }

  loadSavedAddressBarAtTop = async (): Promise<boolean> => {
    try {
      return (await AsyncStorage.getItem(ADDRESS_BAR_AT_TOP_KEY)) === 'true'
    } catch {
      return false
    }
  }
}

const uiStore = new UIStore()
export default uiStore
