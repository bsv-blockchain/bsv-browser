// stores/contentBlockingStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, reaction, runInAction } from 'mobx'
import { canBlockContent, setContentRules } from '@/modules/key-commands'

/**
 * Well-known ad, analytics and cross-site tracking domains. Blocked only when
 * a page loads them from another site (third-party), so visiting one of these
 * services directly still works.
 */
export const TRACKER_DOMAINS = [
  // ad networks and exchanges
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'amazon-adsystem.com',
  'adnxs.com',
  'criteo.com',
  'criteo.net',
  'taboola.com',
  'outbrain.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'casalemedia.com',
  'indexww.com',
  'smartadserver.com',
  'adsrvr.org',
  'adform.net',
  'teads.tv',
  'yieldmo.com',
  'sharethrough.com',
  '3lift.com',
  'bidswitch.net',
  'media.net',
  'zedo.com',
  'serving-sys.com',
  'contextweb.com',
  'spotxchange.com',
  'ads.yahoo.com',
  'advertising.com',
  'adroll.com',
  'quantserve.com',
  'moatads.com',
  'adsafeprotected.com',
  'doubleverify.com',
  // analytics and session recording
  'google-analytics.com',
  'analytics.google.com',
  'googletagmanager.com',
  'googletagservices.com',
  'scorecardresearch.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.io',
  'cdn.segment.com',
  'amplitude.com',
  'fullstory.com',
  'mouseflow.com',
  'crazyegg.com',
  'clarity.ms',
  'nr-data.net',
  'chartbeat.com',
  'chartbeat.net',
  'mc.yandex.ru',
  'js.hs-analytics.net',
  'heapanalytics.com',
  'kissmetrics.com',
  'luckyorange.com',
  'smartlook.com',
  'inspectlet.com',
  // social tracking pixels
  'connect.facebook.net',
  'pixel.facebook.com',
  'ads-twitter.com',
  'analytics.twitter.com',
  'ads.linkedin.com',
  'px.ads.linkedin.com',
  'snap.licdn.com',
  'analytics.tiktok.com',
  'ads.tiktok.com',
  'ct.pinterest.com',
  'sc-static.net',
  'bat.bing.com',
  // data brokers and identity sync
  'demdex.net',
  'omtrdc.net',
  'everesttech.net',
  'krxd.net',
  'bluekai.com',
  'exelator.com',
  'rlcdn.com',
  'agkn.com',
  'tapad.com',
  'mathtag.com',
  'adsymptotic.com',
  'crwdcntrl.net'
]

const escape = (domain: string) => domain.replace(/\./g, '\\\\.')

/** WebKit content-rule JSON: block each domain third-party, except on sites the person exempted. */
export function buildRules(exceptions: string[]): string {
  const unless = exceptions.map(host => `*${host.replace(/^www\./, '')}`)
  const rules = TRACKER_DOMAINS.map(domain => ({
    trigger: {
      'url-filter': `^[^:]+://+([^:/]+\\\\.)?${escape(domain)}[:/]`,
      'load-type': ['third-party'],
      ...(unless.length ? { 'unless-domain': unless } : {})
    },
    action: { type: 'block' }
  }))
  // the JSON for WebKit, with the regex backslashes single-escaped
  return JSON.stringify(rules).replace(/\\\\\\\\/g, '\\\\')
}

const STORAGE_KEY = 'contentBlocking_v1'

/** Settings → Block trackers and ads, plus per-site exceptions (Site settings). */
class ContentBlockingStore {
  enabled = true
  exceptions: string[] = []
  loaded = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
    // reinstall the rules whenever the switch or the exceptions change
    reaction(
      () => [this.loaded, this.enabled, this.exceptions.join(',')],
      () => void this.install(),
      { fireImmediately: false }
    )
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const p = raw ? JSON.parse(raw) : null
      runInAction(() => {
        if (p) {
          this.enabled = p.enabled ?? true
          this.exceptions = Array.isArray(p.exceptions) ? p.exceptions : []
        }
        this.loaded = true
      })
    } catch {
      runInAction(() => (this.loaded = true))
    }
  }

  private save() {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: this.enabled, exceptions: this.exceptions })).catch(
      () => {}
    )
  }

  private async install() {
    if (!canBlockContent || !this.loaded) return
    try {
      await setContentRules(this.enabled ? buildRules(this.exceptions) : null)
    } catch (e) {
      console.warn('[content blocking] rules failed to compile', e)
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on
    this.save()
  }

  isBlockedOn(host: string) {
    const h = host.replace(/^www\./, '')
    return this.enabled && !this.exceptions.includes(h)
  }

  /** turn blocking off (or back on) for one site */
  setSite(host: string, block: boolean) {
    const h = host.replace(/^www\./, '')
    this.exceptions = block ? this.exceptions.filter(x => x !== h) : [...new Set([...this.exceptions, h])]
    this.save()
  }
}

const contentBlockingStore = new ContentBlockingStore()
export default contentBlockingStore
