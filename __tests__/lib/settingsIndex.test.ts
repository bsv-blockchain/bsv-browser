jest.mock('@expo/vector-icons', () => ({}))

import { SETTINGS_INDEX, WALLET_SETTINGS_INDEX, searchSettings } from '@/components/settings/settingsIndex'

const words: Record<string, string> = {
  app_lock: 'App lock',
  app_lock_after: 'Lock after',
  settings_v2_network_title: 'Network',
  settings_v2_backup_title: 'Back up your wallet',
  search_engine: 'Search engine'
}
const t = (key: string) => words[key] ?? key

describe('settings index', () => {
  it('has unique keys', () => {
    const keys = SETTINGS_INDEX.map(e => e.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('finds a setting by a word start of its name or a synonym', () => {
    expect(searchSettings(WALLET_SETTINGS_INDEX, 'lock', t).map(e => e.key).slice(0, 2)).toEqual(['lockafter', 'applock'])
    expect(searchSettings(WALLET_SETTINGS_INDEX, 'face id', t).map(e => e.key)).toContain('applock')
    expect(searchSettings(WALLET_SETTINGS_INDEX, 'seed', t).map(e => e.key)).toContain('backup')
  })

  it('does not match inside words, and nothing until typed', () => {
    expect(searchSettings(WALLET_SETTINGS_INDEX, 'work', t).map(e => e.key)).not.toContain('network')
    expect(searchSettings(SETTINGS_INDEX, '  ', t)).toEqual([])
  })

  it('opens browser settings in their sheet', () => {
    expect(searchSettings(SETTINGS_INDEX, 'search engine', t)[0].target).toEqual({ kind: 'browser-settings' })
  })
})
