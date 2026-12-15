import {
  GRANT_30_DAYS_SECONDS,
  grantParamsFor,
  supportsTimedGrant
} from '@bsv/expo-wallet-toolbox/ui/components/ui/grantDuration'

const NOW_MS = 1_700_000_000_500
const NOW_S = 1_700_000_000

describe('grantParamsFor', () => {
  it('"Just this time" is an ephemeral grant', () => {
    expect(grantParamsFor('once', NOW_MS)).toEqual({ ephemeral: true })
  })

  it('"For 30 days" persists a token that expires 30 days from now, in unix seconds', () => {
    expect(grantParamsFor('30d', NOW_MS)).toEqual({ expiry: NOW_S + 30 * 24 * 60 * 60 })
    expect(GRANT_30_DAYS_SECONDS).toBe(2_592_000)
  })

  it('"Always" keeps today\'s behaviour: a token with no expiry', () => {
    expect(grantParamsFor('always', NOW_MS)).toEqual({})
  })
})

describe('supportsTimedGrant', () => {
  it.each(['protocol', 'basket', 'certificate'])('offers 30 days for %s tokens', kind => {
    expect(supportsTimedGrant(kind)).toBe(true)
  })

  it.each(['spending', 'group', 'btms', 'mandala'])('does not offer 30 days for %s', kind => {
    expect(supportsTimedGrant(kind)).toBe(false)
  })
})
