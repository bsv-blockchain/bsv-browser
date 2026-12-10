// stores/onboardingStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

const STORAGE_KEY = 'onboardingDone_v2'

/**
 * The first-run tour (components/onboarding/Onboarding.tsx). Shown once on a
 * new install; Settings → Take the tour shows it again.
 */
class OnboardingStore {
  loaded = false
  done = true
  visible = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    let done = false
    try {
      done = (await AsyncStorage.getItem(STORAGE_KEY)) === '1'
      if (!done) {
        // People updating from a version without the tour skip it (Settings → Take the tour
        // still shows it). 'firstTouchDate' is written on first launch by app/_layout.tsx.
        const firstTouch = Date.parse((await AsyncStorage.getItem('firstTouchDate')) ?? '')
        if (firstTouch && Date.now() - firstTouch > 10 * 60 * 1000) {
          done = true
          AsyncStorage.setItem(STORAGE_KEY, '1').catch(() => {})
        }
      }
    } catch {}
    runInAction(() => {
      this.done = done
      this.visible = !done
      this.loaded = true
    })
  }

  finish() {
    this.done = true
    this.visible = false
    AsyncStorage.setItem(STORAGE_KEY, '1').catch(() => {})
  }

  replay() {
    this.visible = true
  }
}

const onboardingStore = new OnboardingStore()
export default onboardingStore
