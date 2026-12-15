/**
 * What the merged permission sheet shows (deriveActive): upstream's unverified-site wording and
 * token prompts, read through this branch's redesign, which shows `summary` and `reason`.
 */
import { deriveActive } from '@bsv/expo-wallet-toolbox/ui/components/ui/PermissionSheet'
import { mintGrantTag, unverifiedOriginator } from '@bsv/expo-wallet-toolbox/core/bridge/unverifiedOriginator'

const sats = (n: number) => ({ value: String(n), unit: 'sats' })
const ctx = (over: Record<string, any>) => ({
  protocolRequests: [],
  basketRequests: [],
  certificateRequests: [],
  spendingRequests: [],
  groupRequests: [],
  btmsRequests: [],
  mandalaRequests: [],
  protocolAccessModalOpen: false,
  basketAccessModalOpen: false,
  certificateAccessModalOpen: false,
  spendingAuthorizationModalOpen: false,
  ...over
})

describe('the permission sheet', () => {
  it('shows an unverified site by its hostname, flagged, and keeps its own words as a quote', () => {
    const forged = unverifiedOriginator('good.example', mintGrantTag())
    const active = deriveActive(
      ctx({ basketAccessModalOpen: true, basketRequests: [{ requestID: 'b1', originator: forged, basket: 'todo', reason: 'Trust me' }] }),
      sats
    )
    expect(active?.originator).toBe('good.example')
    expect(active?.unverified).toBe(true)
    // the wallet's own sentence, never the site's, is the description
    expect(active?.description).toBe('wants to access a transaction basket')
    expect(active?.siteSays).toBe('Trust me')
    expect(active?.reason).toBe('Trust me')
  })

  it('keeps a verified site as it is', () => {
    const active = deriveActive(
      ctx({ basketAccessModalOpen: true, basketRequests: [{ requestID: 'b1', originator: 'good.example', basket: 'todo', reason: 'Your list' }] }),
      sats
    )
    expect(active?.originator).toBe('good.example')
    expect(active?.unverified).toBe(false)
    expect(active?.reason).toBe('Your list')
  })

  it('blocks a token prompt it cannot read, and says so where the redesign shows it', () => {
    const active = deriveActive(ctx({ mandalaRequests: [{ originator: 'app.example', message: 'not json' }] }), sats)
    expect(active?.kind).toBe('mandala')
    expect(active?.approvalBlocked).toBe(true)
    expect(active?.summary).toMatch(/could not be read/)
  })
})
