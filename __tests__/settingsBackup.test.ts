import {
  buildSettingsBundle,
  mergeSettingsBundles,
  parseSettingsBundle,
  planSettingsRestore,
  type LocalSettings
} from '@bsv/expo-wallet-toolbox/core/backup/settingsBackup'
import { isEmptyAppData, mergeAppData } from '@bsv/expo-wallet-toolbox/core/backup/appData'

const empty: LocalSettings = { txNotes: {}, blockedApps: [], durations: {}, hideBalance: null }

describe('the notes and settings bundle in the cloud backup', () => {
  it('carries notes, blocked apps, approval choices, Hide balance and the colour', () => {
    const bundle = buildSettingsBundle(
      {
        txNotes: { tx1: 'Rent', tx2: '   ' },
        blockedApps: [{ origin: 'spam.example', blockedAt: 5 }, { origin: '', blockedAt: 1 }],
        durations: { protocol: 'days30', basket: null, certificate: 'nonsense' },
        hideBalance: true,
        profileColor: 'blue'
      },
      100
    )
    expect(bundle).toEqual({
      v: 1,
      savedAt: 100,
      txNotes: { tx1: 'Rent' },
      blockedApps: [{ origin: 'spam.example', blockedAt: 5 }],
      durations: { protocol: 'days30' },
      hideBalance: true,
      profileColor: 'blue'
    })
  })

  it('carries nothing when nothing is set', () => {
    expect(buildSettingsBundle(empty)).toBeUndefined()
  })

  it('reads a bundle without ever throwing', () => {
    expect(parseSettingsBundle(undefined)).toBeUndefined()
    expect(parseSettingsBundle('{')).toBeUndefined()
    expect(parseSettingsBundle(JSON.stringify({ v: 9 }))).toBeUndefined()
    expect(parseSettingsBundle(JSON.stringify({ v: 1, savedAt: 1, profileColor: 'nope', durations: { group: 'always' } }))).toEqual({
      v: 1,
      savedAt: 1,
      durations: { group: 'always' }
    })
  })

  it('merges two devices: everything from both, the newer bundle where both have it', () => {
    const older = JSON.stringify({
      v: 1,
      savedAt: 1,
      txNotes: { a: 'old note', b: 'only here' },
      blockedApps: [{ origin: 'x.example', blockedAt: 1 }],
      durations: { protocol: 'once', basket: 'always' },
      hideBalance: true,
      profileColor: 'green'
    })
    const newer = JSON.stringify({
      v: 1,
      savedAt: 2,
      txNotes: { a: 'new note' },
      blockedApps: [{ origin: 'https://x.example/path', blockedAt: 3 }, { origin: 'y.example', blockedAt: 2 }],
      durations: { protocol: 'days30' }
    })
    const merged = parseSettingsBundle(mergeSettingsBundles(newer, older))!
    expect(merged.savedAt).toBe(2)
    expect(merged.txNotes).toEqual({ a: 'new note', b: 'only here' })
    expect(merged.blockedApps).toEqual([
      { origin: 'https://x.example/path', blockedAt: 3 },
      { origin: 'y.example', blockedAt: 2 }
    ])
    expect(merged.durations).toEqual({ protocol: 'days30', basket: 'always' })
    expect(merged.hideBalance).toBe(true)
    expect(merged.profileColor).toBe('green')
    expect(mergeSettingsBundles(undefined, newer)).toBe(newer)
    expect(mergeSettingsBundles(older, undefined)).toBe(older)
  })

  it('restores by filling gaps and adding to lists, never wiping', () => {
    const bundle = parseSettingsBundle(
      JSON.stringify({
        v: 1,
        savedAt: 9,
        txNotes: { a: 'from backup', b: 'restored' },
        blockedApps: [{ origin: 'new.example', blockedAt: 4 }],
        durations: { protocol: 'days30', basket: 'once' },
        hideBalance: true,
        profileColor: 'purple'
      })
    )
    const plan = planSettingsRestore(bundle, {
      txNotes: { a: 'kept on this phone' },
      blockedApps: [{ origin: 'old.example', blockedAt: 1 }],
      durations: { protocol: 'always', basket: null },
      hideBalance: false,
      profileColor: 'blue'
    })
    expect(plan.addNotes).toEqual({ b: 'restored' })
    expect(plan.blockedApps?.map(app => app.origin)).toEqual(['new.example', 'old.example'])
    // a choice made on this phone stands
    expect(plan.durations).toEqual({ basket: 'once' })
    expect(plan.hideBalance).toBe(false)
    expect(plan.profileColor).toBeNull()
  })

  it('fills every gap on a fresh phone', () => {
    const bundle = parseSettingsBundle(JSON.stringify({ v: 1, savedAt: 1, hideBalance: true, profileColor: 'purple' }))
    const plan = planSettingsRestore(bundle, empty)
    expect(plan.hideBalance).toBe(true)
    expect(plan.profileColor).toBe('purple')
    expect(plan.blockedApps).toBeNull()
  })

  it('rides in the appData envelope beside the contacts', () => {
    expect(isEmptyAppData({ settings: '{}' })).toBe(false)
    const a = JSON.stringify({ v: 1, savedAt: 1, txNotes: { a: 'one' } })
    const b = JSON.stringify({ v: 1, savedAt: 2, txNotes: { b: 'two' } })
    expect(parseSettingsBundle(mergeAppData({ settings: a }, { settings: b }).settings)?.txNotes).toEqual({ a: 'one', b: 'two' })
  })
})
