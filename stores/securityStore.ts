// stores/securityStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as LocalAuthentication from 'expo-local-authentication'
import { makeAutoObservable, reaction, runInAction } from 'mobx'
import { isAppLockTimeout, type AppLockTimeout } from '@/utils/appLockTiming'
import {
  DEFAULT_PAYMENT_AUTH_THRESHOLD,
  isPaymentAuthThreshold,
  requiresPaymentAuth,
  type PaymentAuthThreshold
} from '@/utils/paymentAuth'
import {
  setPaymentAuthGate,
  type PaymentAuthArgs
} from '@bsv/expo-wallet-toolbox/ui/components/ui/paymentAuthGate'
import { clearSessionGrants, setSessionEnd } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import { setSecretAuthGate } from '@bsv/expo-wallet-toolbox/ui/components/ui/secretAuthGate'
import { setTrustAuthGate } from '@bsv/expo-wallet-toolbox/ui/components/ui/trustAuthGate'
import { reauthenticate, reauthMemory } from '@/utils/reauth'
import i18n from '@/context/i18n/browserTranslations'

export type { AppLockTimeout } from '@/utils/appLockTiming'

const STORAGE_KEY = 'securityPrefs'

interface PersistedSecurity {
  appLockEnabled: boolean
  appLockTimeout: AppLockTimeout
  hideInAppSwitcher: boolean
  paymentAuthEnabled: boolean
  paymentAuthThresholdSats: PaymentAuthThreshold
}

const DEFAULTS: PersistedSecurity = {
  appLockEnabled: false,
  appLockTimeout: '1m',
  hideInAppSwitcher: true,
  paymentAuthEnabled: false,
  paymentAuthThresholdSats: DEFAULT_PAYMENT_AUTH_THRESHOLD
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
  /**
   * Face ID / passcode before a payment at or over paymentAuthThresholdSats
   * (the wallet UI awaits the gate registered below). Like app lock, this is a
   * UI gate from expo-local-authentication, not a key unlock: the key is already
   * in memory (see core/services/secrets/policy.ts). It stops someone holding an
   * unlocked phone from paying in a tap, not malware.
   */
  paymentAuthEnabled = DEFAULTS.paymentAuthEnabled
  /** 0 = every payment */
  paymentAuthThresholdSats: PaymentAuthThreshold = DEFAULTS.paymentAuthThresholdSats

  loaded = false
  /** settles once the saved preferences are read, so the payment gate never sees defaults */
  private readonly ready: Promise<void>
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
    this.ready = this.load()
    // What "Until I lock" on a permission prompt means: until the app locks, or with app
    // lock off, until the app is closed or away longer than "Lock after".
    reaction(
      () => this.appLockEnabled,
      enabled => setSessionEnd(enabled ? 'lock' : 'leave'),
      { fireImmediately: true }
    )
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
          if (typeof parsed.paymentAuthEnabled === 'boolean') this.paymentAuthEnabled = parsed.paymentAuthEnabled
          if (isPaymentAuthThreshold(parsed.paymentAuthThresholdSats))
            this.paymentAuthThresholdSats = parsed.paymentAuthThresholdSats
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
      hideInAppSwitcher: this.hideInAppSwitcher,
      paymentAuthEnabled: this.paymentAuthEnabled,
      paymentAuthThresholdSats: this.paymentAuthThresholdSats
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

  /** Turning it on has to pass an authentication first, like app lock. */
  async enablePaymentAuth(promptMessage: string): Promise<'enabled' | 'unavailable' | 'cancelled'> {
    if ((await this.checkAvailability()) !== 'ok') return 'unavailable'
    if (!(await this.authenticate(promptMessage))) return 'cancelled'
    runInAction(() => {
      this.paymentAuthEnabled = true
      this.persist()
    })
    return 'enabled'
  }

  /**
   * Turning it off also asks, or it protects nothing against whoever holds the
   * phone. With nothing left to authenticate with (passcode removed), it just
   * turns off, so payments are never stuck behind a prompt that cannot pass.
   */
  async disablePaymentAuth(promptMessage: string): Promise<boolean> {
    if ((await this.checkAvailability()) === 'ok' && !(await this.authenticate(promptMessage))) return false
    runInAction(() => {
      this.paymentAuthEnabled = false
      this.persist()
    })
    return true
  }

  /** Raising the threshold (asking less often) asks first; lowering it does not. */
  async setPaymentAuthThreshold(sats: PaymentAuthThreshold, promptMessage: string): Promise<boolean> {
    if (sats > this.paymentAuthThresholdSats && this.paymentAuthEnabled) {
      if ((await this.checkAvailability()) === 'ok' && !(await this.authenticate(promptMessage))) return false
    }
    runInAction(() => {
      this.paymentAuthThresholdSats = sats
      this.persist()
    })
    return true
  }

  /** The gate the wallet UI awaits before money moves. */
  async authorizePayment({ satoshis, originator }: PaymentAuthArgs): Promise<boolean> {
    await this.ready
    if (
      !requiresPaymentAuth({
        enabled: this.paymentAuthEnabled,
        thresholdSats: this.paymentAuthThresholdSats,
        satoshis
      })
    )
      return true
    const amount = i18n.t('payment_auth_amount', { amount: Number.isFinite(satoshis) ? satoshis.toLocaleString() : '?' })
    const prompt = originator
      ? i18n.t('payment_auth_prompt_site', { amount, site: originator })
      : i18n.t('payment_auth_prompt', { amount })
    return this.authenticate(prompt)
  }

  /**
   * Before a site is trusted ("Approve everything from this site"): the fingerprint or Face ID,
   * every time. With nothing to check on this phone, it goes straight on.
   */
  async authorizeTrust({ originator }: { originator: string }): Promise<boolean> {
    if ((await this.checkAvailability()) !== 'ok') return true
    return this.authenticate(i18n.t('trust_auth_prompt', { site: originator }))
  }

  /**
   * Before a secret (the recovery phrase or key, backup shares, the emergency kit, removing the
   * wallet): Face ID or the passcode, then not again for five minutes (utils/reauth.ts). Locking
   * forgets it. With nothing to check on this phone, it goes straight on.
   */
  async reauthenticate(promptMessage: string): Promise<boolean> {
    return reauthenticate(promptMessage, {
      memory: reauthMemory,
      available: async () => (await this.checkAvailability()) === 'ok',
      authenticate: prompt => this.authenticate(prompt)
    })
  }

  lock() {
    if (this.appLockEnabled) this.locked = true
    // "Until I lock" approvals end here (core/permissions/sessionGrants.ts).
    clearSessionGrants()
    // and the five minutes after confirming it's you (utils/reauth.ts)
    reauthMemory.clear()
  }

  /**
   * The app came back after longer away than "Lock after": with app lock off nothing locks,
   * but "Until I lock" approvals ("Until I leave the app") still end.
   */
  endSession() {
    clearSessionGrants()
    reauthMemory.clear()
  }

  unlock() {
    this.locked = false
  }
}

const securityStore = new SecurityStore()
setPaymentAuthGate(args => securityStore.authorizePayment(args))
setSecretAuthGate(reason => securityStore.reauthenticate(reason))
setTrustAuthGate(args => securityStore.authorizeTrust(args))
export default securityStore
