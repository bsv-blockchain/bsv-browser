import { makeAutoObservable } from 'mobx'

/**
 * The launch: the spinning logo (components/LaunchCover) until the browser is ready, then the
 * interface comes in, staggered (components/LaunchReveal).
 *
 *   cover      the logo spins; nothing behind it shows
 *   revealing  the logo has faded; the address bar, the start page's sections and the toolbar
 *              come in one after another
 *   done       everything is in; anything mounted from now on just appears
 */
export type LaunchPhase = 'cover' | 'revealing' | 'done'

class LaunchStore {
  phase: LaunchPhase = 'cover'
  /** the browser screen has its tabs and has drawn (app/index.tsx): the logo can go */
  browserReady = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
  }

  markBrowserReady() {
    this.browserReady = true
  }

  reveal() {
    if (this.phase !== 'cover') return
    this.phase = 'revealing'
    // the longest stagger (about eight steps) and its fade have finished by then
    setTimeout(() => this.finish(), 900)
  }

  finish() {
    this.phase = 'done'
  }
}

const launchStore = new LaunchStore()
export default launchStore
