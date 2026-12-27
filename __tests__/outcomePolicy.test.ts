import {
  addressOutcome,
  completed,
  outcomeCopy,
  paymentState,
  splitShare,
  suggestion
} from '../components/wallet/outcome/outcomePolicy'

describe('payment outcomes', () => {
  it('reserves Paid for a merchant acknowledgement after delivery', () => {
    expect(paymentState({ direction: 'sent' })).toBe('sent')
    expect(paymentState({ direction: 'sent', merchantAccepted: true })).toBe('paid')
    expect(paymentState({ direction: 'sent', merchantAccepted: true, broadcast: false })).toBe('offline')
    expect(paymentState({ direction: 'sent', merchantAccepted: true, verification: 'pending' })).toBe('confirming')
    expect(paymentState({ direction: 'received', verification: 'not-credited' })).toBe('uncertain')
  })

  it('checks the broadcast result for the correct address transaction', () => {
    const state = (txid?: string, results?: { txid: string; status: string }[]) =>
      paymentState({ direction: 'sent', ...addressOutcome(txid, results) })
    expect(state()).toBe('uncertain')
    expect(state('ab')).toBe('sent')
    expect(state('ab', [{ txid: 'AB', status: 'unproven' }])).toBe('sent')
    expect(state('ab', [{ txid: 'ab', status: 'failed' }])).toBe('offline')
    expect(state('ab', [{ txid: 'ff', status: 'sending' }])).toBe('uncertain')
    expect(state('ab', [{ txid: 'ab', status: 'unknown' }])).toBe('uncertain')
  })

  it('only offers relevant actions on a completed payment', () => {
    const options = { backup: true, save: true, invite: true, split: true }
    for (const state of ['uncertain', 'confirming', 'offline', 'failed'] as const) {
      expect(completed(state)).toBe(false)
      expect(suggestion(state, options)).toBeNull()
    }
    expect(suggestion('received', options)).toBe('backup')
    expect(suggestion('sent', options)).toBe('save')
    expect(suggestion('paid', { ...options, merchant: true })).toBe('receipt')
    expect(suggestion('sent', { favourite: true, message: true })).toBe('favourite')
    expect(suggestion('sent', { invite: true, split: true })).toBe('invite')
  })

  it('leaves rounding with the payer and never requests a fractional or zero share', () => {
    expect(splitShare(101, 3)).toBe(33)
    expect(splitShare(2, 3)).toBeNull()
    expect(splitShare(100, 1)).toBeNull()
    expect(splitShare(1.5, 2)).toBeNull()
    expect(splitShare(100, 2.5)).toBeNull()
  })

  it('provides complete localized copy and handles language tags', () => {
    for (const language of ['en', 'es', 'de', 'fr', 'is', 'pt', 'zh', 'ja', 'hi', 'bn', 'ar', 'ru', 'id', 'pl']) {
      expect(Object.values(outcomeCopy(language)).every(Boolean)).toBe(true)
    }
    expect(outcomeCopy('pt-BR').sent).toBe('Enviado')
    expect(outcomeCopy('unknown')).toEqual(outcomeCopy('en'))
  })
})
