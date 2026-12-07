// stores/appearanceStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Appearance } from 'react-native'
import { makeAutoObservable } from 'mobx'

export type AppearanceMode = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'appearanceMode'

/**
 * Settings → Appearance: follow the phone, or always light / always dark.
 *
 * Applied with Appearance.setColorScheme, which overrides the colour scheme for
 * the whole app — React's useColorScheme (and so the toolbox ThemeProvider),
 * native controls, the keyboard and the web pages' prefers-color-scheme all
 * follow it — so no screen needs to know a choice was made.
 */
class AppearanceStore {
  mode: AppearanceMode = 'system'

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  /** Restore the saved choice. Called once at startup, before first paint where possible. */
  load = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY)
      if (saved === 'light' || saved === 'dark' || saved === 'system') this.apply(saved)
    } catch {
      // keep following the phone
    }
  }

  setMode = (mode: AppearanceMode) => {
    this.apply(mode)
    AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => {})
  }

  private apply(mode: AppearanceMode) {
    this.mode = mode
    Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode)
  }
}

const appearanceStore = new AppearanceStore()
export default appearanceStore
