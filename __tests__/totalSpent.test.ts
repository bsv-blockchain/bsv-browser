import { addToTotalSpent, EMPTY_TOTAL_SPENT, readTotalSpent } from '@bsv/expo-wallet-toolbox/core/activity/totalSpent'

describe('total spent', () => {
  it('adds what went out, only for actions that moved money, and keeps the oldest time', () => {
    const total = addToTotalSpent(EMPTY_TOTAL_SPENT, [
      { satoshis: -1200, status: 'completed', created_at: '2026-12-07T10:00:00Z' },
      { satoshis: 5000, status: 'completed', created_at: '2026-12-01T10:00:00Z' },
      { satoshis: -300, status: 'unproven', created_at: Date.parse('2026-12-05T10:00:00Z') },
      { satoshis: -999, status: 'failed', created_at: '2026-11-01T10:00:00Z' },
      { satoshis: -50, status: 'sending' }
    ])
    expect(total.satoshis).toBe(1500)
    expect(total.actions).toBe(5)
    // the failed one still says when the wallet began
    expect(total.since).toBe(Date.parse('2026-11-01T10:00:00Z'))
  })

  it('pages through every action until a short page', async () => {
    const all = Array.from({ length: 450 }, (_, i) => ({ satoshis: i % 2 ? -10 : 20, status: 'completed' }))
    const listPage = jest.fn(async (offset: number, limit: number) => ({ actions: all.slice(offset, offset + limit) }))
    const total = await readTotalSpent(listPage, { pageSize: 200 })
    expect(listPage).toHaveBeenCalledTimes(3)
    expect(total.actions).toBe(450)
    expect(total.satoshis).toBe(225 * 10)
  })

  it('handles an empty wallet and a missing answer', async () => {
    expect(await readTotalSpent(async () => null)).toEqual({ satoshis: 0, since: null, actions: 0 })
  })
})
