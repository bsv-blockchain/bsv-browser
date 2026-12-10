import {
  arrangeProfiles,
  hideProfile,
  hideRefusal,
  isProfileHidden,
  moveProfile,
  showProfile,
  visibleProfiles
} from '@bsv/expo-wallet-toolbox/core/profiles/profileLayout'
import {
  __resetProfilesForTests,
  appendProfile,
  getProfilesState,
  loadProfiles,
  parseProfilesState,
  setActiveProfile,
  setProfileLayout,
  updateProfile,
  PROFILES_STORAGE_KEY
} from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import {
  applyOverridesPatch,
  effectiveAppLockTimeout,
  parseProfileSettings
} from '@/utils/profileSettings'

const mockStored = new Map<string, string>()
jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn((k: string, v: string) => {
    mockStored.set(k, v)
    return Promise.resolve()
  }),
  getItem: jest.fn((k: string) => Promise.resolve(mockStored.get(k) ?? null)),
  removeItem: jest.fn((k: string) => {
    mockStored.delete(k)
    return Promise.resolve()
  })
}))

const P = (index: number, deleted = false) => ({ index, ...(deleted ? { deleted: true as const } : {}) })
const four = [P(0), P(1), P(2), P(3)]
const ids = (list: { index: number }[]) => list.map(p => p.index)

describe('profile layout (desktop services/profileOrder.ts)', () => {
  it('arranges by the order, the rest by index, removed ones left out', () => {
    expect(ids(arrangeProfiles(four, { order: [2, 0] }))).toEqual([2, 0, 1, 3])
    expect(ids(arrangeProfiles([P(0), P(1, true), P(2)], { order: [1, 2] }))).toEqual([2, 0])
    expect(ids(arrangeProfiles(four))).toEqual([0, 1, 2, 3])
  })

  it('leaves hidden ones out of the switcher, never the open one, and keeps at least one', () => {
    expect(ids(visibleProfiles(four, { order: [3], hidden: [1, 2] }, 0))).toEqual([3, 0])
    expect(ids(visibleProfiles(four, { hidden: [1] }, 1))).toEqual([0, 1, 2, 3])
    expect(isProfileHidden(P(1), { hidden: [1] }, 1)).toBe(false)
    expect(ids(visibleProfiles([P(0), P(1)], { hidden: [0, 1] }))).toEqual([0])
  })

  it('refuses to hide the open profile or the last visible one', () => {
    expect(hideRefusal(four, {}, 0, 0)).toBe('active')
    expect(hideRefusal([P(0), P(1)], { hidden: [0] }, 1)).toBe('last')
    expect(hideRefusal(four, {}, 9, 0)).toBe('unknown')
    expect(hideRefusal(four, {}, 2, 0)).toBeNull()
    expect(() => hideProfile({}, four, 0, 0)).toThrow()
    expect(hideProfile({ order: [], hidden: [] }, four, 2, 0).hidden).toEqual([2])
    expect(showProfile({ order: [], hidden: [2, 3] }, four, 2, 0).hidden).toEqual([3])
  })

  it('moves within the full list, hidden ones included, and ignores out-of-range moves', () => {
    const layout = { order: [], hidden: [1] }
    expect(moveProfile(layout, four, 2, -1, 0)).toEqual({ order: [0, 2, 1, 3], hidden: [1] })
    expect(moveProfile(layout, four, 0, -1, 0)).toBe(layout)
    expect(moveProfile(layout, four, 3, 1, 0)).toBe(layout)
  })
})

describe('profile store: order and hidden', () => {
  beforeEach(() => {
    mockStored.clear()
    __resetProfilesForTests()
  })

  it('reads a store written before order and hidden as wallet order, nothing hidden', () => {
    const state = parseProfilesState(JSON.stringify({ active: 0, profiles: [{ index: 0, network: 'main' }, { index: 1, network: 'main' }] }))
    expect(state.order).toBeUndefined()
    expect(state.hidden).toBeUndefined()
    expect(state.profiles).toHaveLength(2)
  })

  it('drops bad, unknown and removed indices, and never hides the open profile', () => {
    const state = parseProfilesState(
      JSON.stringify({
        active: 1,
        profiles: [{ index: 0, network: 'main' }, { index: 1, network: 'main' }, { index: 2, network: 'main', deleted: true }],
        order: [1, 'x', 7, 1, 2, 0],
        hidden: [1, 2, 0, -1]
      })
    )
    expect(state.order).toEqual([1, 0])
    expect(state.hidden).toEqual([0])
  })

  it('saves the layout and reads it back; opening a hidden profile shows it again', async () => {
    await appendProfile('main')
    await appendProfile('main')
    await setProfileLayout({ order: [2, 1, 0], hidden: [1] })
    expect(JSON.parse(mockStored.get(PROFILES_STORAGE_KEY)!)).toMatchObject({ order: [2, 1, 0], hidden: [1] })

    __resetProfilesForTests()
    const loaded = await loadProfiles()
    expect(loaded.order).toEqual([2, 1, 0])
    expect(loaded.hidden).toEqual([1])

    await setActiveProfile(1)
    expect(getProfilesState().hidden).toBeUndefined()
    expect(getProfilesState().order).toEqual([2, 1, 0])
  })

  it('keeps the open profile visible, and forgets a removed one', async () => {
    await appendProfile('main')
    await appendProfile('main')
    await expect(setProfileLayout({ hidden: [0, 1, 2] })).resolves.toBeUndefined()
    // The open profile (0) can't be hidden, so 0 stays visible.
    expect(getProfilesState().hidden).toEqual([1, 2])
    await updateProfile(2, { deleted: true })
    expect(getProfilesState().hidden).toEqual([1])
  })
})

describe('per-profile settings (desktop utils/profileSettings.ts)', () => {
  const KEY = '02' + 'ab'.repeat(32)
  it('parses tolerantly', () => {
    expect(parseProfileSettings({ [KEY]: { appLockTimeout: '5m' }, nope: { appLockTimeout: '5m' }, ['03' + '1'.repeat(64)]: { appLockTimeout: '2h' } })).toEqual({
      [KEY]: { appLockTimeout: '5m' }
    })
    expect(parseProfileSettings(null)).toEqual({})
    expect(parseProfileSettings([1])).toEqual({})
  })

  it('applies patches and falls back to the app-wide choice', () => {
    const set = applyOverridesPatch({}, KEY, { appLockTimeout: 'immediately' })
    expect(effectiveAppLockTimeout('15m', set[KEY])).toBe('immediately')
    const cleared = applyOverridesPatch(set, KEY, { appLockTimeout: null })
    expect(cleared).toEqual({})
    expect(effectiveAppLockTimeout('15m', cleared[KEY])).toBe('15m')
    expect(applyOverridesPatch({}, 'bad', { appLockTimeout: '1m' })).toEqual({})
  })
})
