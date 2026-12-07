// stores/securityStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as LocalAuthentication from 'expo-local-authentication'
import { makeAutoObservable, runInAction } from 'mobx'
import { isAppLockTimeout, type AppLockTimeout } from '@/utils/appLockTiming'

export type { AppLockTimeout } from '@/utils/appLockTiming'

const STORAGE_KEY = 'securityPrefs'

interface PersistedSecurity {
  appLockEnabled: boolean
  appLockTimeout: AppLockTimeout
  hideInAppSwitcher: boolean
}

const DEFAULTS: PersistedSecurity = {
  appLockEnabled: false,
  appLockTimeout: '1m',
  hideInAppSwitcher: true
}

export type AppLockAvailability = 'ok' | 'unavailable'

/**
 * Settings → Security: app lock and the app-switcher cover.
 * The lock screen itself is <AppLockGate /> (components/security/AppLockGate.tsx).
 */
class SecurityStore {
  /** ask for Face ID / Touch ID / passcode to open the app */
  appLockEnabled = DEFAULTS.appLockEnabled
  /** how long the app may sit in the background before it locks */
  appLockTimeout: AppLockTimeout = DEFAULTS.appLockTimeout
  /** cover the screen while the app is inactive or in the background */
  hideInAppSwitcher = DEFAULTS.hideInAppSwitcher

  loaded = false
  /** the lock screen is up (not persisted: decided at launch from appLockEnabled) */
  locked = false
  /**
   * A system authentication prompt is on screen. It makes the app 'inactive' on
   * iOS, and on Android the passcode screen is another activity (so 'background');
   * AppLockGate ignores those transitions while this is set.
   */
  authInFlight = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : {}
      runInAction(() => {
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.appLockEnabled === 'boolean') this.appLockEnabled = parsed.appLockEnabled
          if (isAppLockTimeout(parsed.appLockTimeout)) this.appLockTimeout = parsed.appLockTimeout
          if (typeof parsed.hideInAppSwitcher === 'boolean') this.hideInAppSwitcher = parsed.hideInAppSwitcher
        }
        // Cold start: locked from the first frame.
        this.locked = this.appLockEnabled
        this.loaded = true
      })
    } catch {
      runInAction(() => (this.loaded = true))
    }
  }

  private persist() {
    const data: PersistedSecurity = {
      appLockEnabled: this.appLockEnabled,
      appLockTimeout: this.appLockTimeout,
      hideInAppSwitcher: this.hideInAppSwitcher
    }
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {})
  }

  /** Is there anything to unlock with? (Face ID, Touch ID, fingerprint or a device passcode.) */
  async checkAvailability(): Promise<AppLockAvailability> {
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync()
      if (level !== LocalAuthentication.SecurityLevel.NONE) return 'ok'
    } catch {
      // fall through to the older checks
    }
    try {
      const [hasHardware, enrolled] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync()
      ])
      return hasHardware && enrolled ? 'ok' : 'unavailable'
    } catch {
      return 'unavailable'
    }
  }

  /** Face ID / Touch ID / fingerprint, with the device passcode as the fallback. */
  async authenticate(promptMessage: string): Promise<boolean> {
    if (this.authInFlight) return false
    this.authInFlight = true
    try {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false })
      return result.success
    } catch {
      return false
    } finally {
      runInAction(() => (this.authInFlight = false))
    }
  }

  /**
   * Turning the lock on has to pass an unlock first, so nobody can lock
   * themselves out of a device with nothing to unlock with.
   */
  async enableAppLock(promptMessage: string): Promise<'enabled' | 'unavailable' | 'cancelled'> {
    if ((await this.checkAvailability()) !== 'ok') return 'unavailable'
    if (!(await this.authenticate(promptMessage))) return 'cancelled'
    runInAction(() => {
      this.appLockEnabled = true
      this.persist()
    })
    return 'enabled'
  }

  disableAppLock() {
    this.appLockEnabled = false
    this.locked = false
    this.persist()
  }

  setAppLockTimeout(timeout: AppLockTimeout) {
    this.appLockTimeout = timeout
    this.persist()
  }

  setHideInAppSwitcher(value: boolean) {
    this.hideInAppSwitcher = value
    this.persist()
  }

  lock() {
    if (this.appLockEnabled) this.locked = true
  }

  unlock() {
    this.locked = false
  }
}

const securityStore = new SecurityStore()
export default securityStore
