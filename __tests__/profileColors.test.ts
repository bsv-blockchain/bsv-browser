import {
  PROFILE_COLORS,
  PROFILE_COLOR_IDS,
  contrastRatio,
  defaultProfileColor,
  isProfileColorId,
  mixColor,
  profileAvatarPalette,
  resolveProfileColor,
  textOnProfileColor
} from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { marbleElements, marbleHash, marbleTransform } from '@bsv/expo-wallet-toolbox/core/profiles/marble'
import {
  __resetProfilesForTests,
  getProfilesState,
  parseProfilesState,
  profileColorOf,
  setProfileColor,
  updateProfile
} from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'

jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
  removeItem: jest.fn(() => Promise.resolve())
}))

const KEY_A = '02' + 'ab'.repeat(32)
const KEY_B = '03' + '5c'.repeat(32)

describe('profile colours (desktop services/walletColors.ts)', () => {
  it('has the eight desktop swatches', () => {
    expect(PROFILE_COLOR_IDS).toEqual(['blue', 'teal', 'green', 'amber', 'orange', 'red', 'pink', 'purple'])
    expect(PROFILE_COLORS.blue).toBe('#2F6FDB')
    expect(PROFILE_COLORS.purple).toBe('#7356D9')
    expect(new Set(Object.values(PROFILE_COLORS)).size).toBe(8)
  })

  it('picks the same default as desktop: FNV-1a of the identity key, mod 8', () => {
    // Vectors from desktop's own defaultProfileColor.
    expect(defaultProfileColor(KEY_A)).toBe('purple')
    expect(defaultProfileColor(KEY_B)).toBe('orange')
    expect(defaultProfileColor('')).toBe('red')
    expect(defaultProfileColor(undefined)).toBe('red')
    expect(defaultProfileColor(KEY_A.toUpperCase())).toBe(defaultProfileColor(KEY_A))
  })

  it('spreads keys across the whole palette', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) seen.add(defaultProfileColor('02' + i.toString(16).padStart(64, '0')))
    expect(seen.size).toBe(8)
  })

  it('every swatch stands out from light and dark pages (3:1) and carries text at 4.5:1', () => {
    for (const id of PROFILE_COLOR_IDS) {
      for (const background of ['#FFFFFF', '#1C1C1E', '#000000']) {
        expect(contrastRatio(PROFILE_COLORS[id], background)).toBeGreaterThanOrEqual(3)
      }
      expect(contrastRatio(PROFILE_COLORS[id], textOnProfileColor(id))).toBeGreaterThanOrEqual(4.5)
    }
    expect(PROFILE_COLOR_IDS.map(textOnProfileColor)).toEqual([
      '#FFFFFF',
      '#000000',
      '#000000',
      '#000000',
      '#000000',
      '#000000',
      '#FFFFFF',
      '#FFFFFF'
    ])
  })

  it('computes contrast and mixes as desktop does', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(mixColor('#000000', '#FFFFFF', 0.5)).toBe('#808080')
  })

  it('draws the avatar palette from kin of the colour, matching desktop', () => {
    expect(profileAvatarPalette('blue')).toEqual(['#2F6FDB', '#A1BEEF', '#1C4383', '#6393E4', '#285EBA'])
    for (const id of PROFILE_COLOR_IDS) expect(profileAvatarPalette(id)[0]).toBe(PROFILE_COLORS[id])
  })

  it('a chosen colour wins; anything else falls back to the default', () => {
    expect(resolveProfileColor('teal', KEY_A)).toBe('teal')
    expect(resolveProfileColor('#ff0000', KEY_A)).toBe('purple')
    expect(resolveProfileColor(undefined, KEY_A)).toBe('purple')
    expect(isProfileColorId('pink')).toBe(true)
    expect(isProfileColorId('magenta')).toBe(false)
  })
})

describe('the marble (boring-avatars 2.0.4)', () => {
  const palette = profileAvatarPalette('blue')

  it('hashes like the library', () => {
    expect(marbleHash('')).toBe(0)
    expect(marbleHash('a')).toBe(97)
  })

  it('places its shapes exactly as the library does', () => {
    // Vectors from the library's own marble generator.
    const [a, b, c] = marbleElements('Savings', palette)
    expect([a.color, b.color, c.color]).toEqual(['#1C4383', '#6393E4', '#285EBA'])
    expect([a.translateX, a.translateY, a.rotate]).toEqual([-7, -7, -127])
    expect([b.translateX, b.translateY, b.rotate]).toEqual([6, -6, 254])
    expect([c.translateX, c.translateY, c.rotate]).toEqual([-5, -5, -21])
    expect(c.scale).toBeCloseTo(1.3, 10)
    expect(marbleTransform(b, c.scale)).toBe(`translate(6 -6) rotate(254 40 40) scale(${c.scale})`)
  })

  it('is the same picture for the same name, and another for another', () => {
    expect(marbleElements('Savings', palette)).toEqual(marbleElements('Savings', palette))
    expect(marbleElements('Spending', palette)).not.toEqual(marbleElements('Savings', palette))
  })
})

describe('a colour per profile (profileStore)', () => {
  beforeEach(() => __resetProfilesForTests())

  it('old data without a colour still loads, and reads the default', () => {
    const state = parseProfilesState(JSON.stringify({ active: 0, profiles: [{ index: 0, network: 'main', identityKey: KEY_A }] }))
    expect(state.profiles[0].color).toBeUndefined()
    expect(profileColorOf(state.profiles[0])).toBe('purple')
  })

  it('keeps a known colour and drops an unknown one', () => {
    const state = parseProfilesState(
      JSON.stringify({
        active: 0,
        profiles: [
          { index: 0, network: 'main', color: 'teal' },
          { index: 1, network: 'main', color: 'chartreuse' }
        ]
      })
    )
    expect(state.profiles[0].color).toBe('teal')
    expect(state.profiles[1].color).toBeUndefined()
  })

  it('choosing the default forgets the choice', async () => {
    await updateProfile(0, { identityKey: KEY_A })
    await setProfileColor(0, 'green')
    expect(getProfilesState().profiles[0].color).toBe('green')
    expect(profileColorOf(getProfilesState().profiles[0])).toBe('green')
    await setProfileColor(0, 'purple')
    expect(getProfilesState().profiles[0].color).toBeUndefined()
    expect(profileColorOf(getProfilesState().profiles[0])).toBe('purple')
  })
})
