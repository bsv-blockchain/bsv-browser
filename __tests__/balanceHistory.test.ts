import {
  HISTORY_DAYS,
  actionTimes,
  addLocalDays,
  buildBalanceHistory,
  chartCoords,
  nearestPoint,
  smoothPath,
  startOfLocalDay,
  worthDrawing
} from '@bsv/expo-wallet-toolbox/core/balanceHistory'

const NOW = new Date(2026, 11, 8, 15, 0).getTime()
const daysAgo = (n: number, hour = 12) => {
  const d = new Date(NOW)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, hour).getTime()
}
const txid = (n: number) => n.toString(16).padStart(64, '0')
const action = (n: number, sats: number, when: number, status = 'completed') => ({
  txid: txid(n),
  satoshis: sats,
  status,
  created_at: new Date(when).toISOString()
})

describe('30-day balance chart model (desktop home/balanceHistory.ts)', () => {
  it('reads times from the actions themselves', () => {
    const times = actionTimes([action(1, 5, daysAgo(1)), { txid: txid(2), satoshis: 1, status: 'completed' }])
    expect(times.get(txid(1))).toBe(daysAgo(1))
    expect(times.has(txid(2))).toBe(false)
  })

  it('works the balance out backwards from today', () => {
    // Newest first: +500 yesterday, -200 three days ago, +1000 five days ago; everything is loaded.
    const actions = [action(3, 500, daysAgo(1)), action(2, -200, daysAgo(3)), action(1, 1000, daysAgo(5))]
    const history = buildBalanceHistory({ balance: 1300, actions, times: actionTimes(actions), now: NOW })!
    expect(history).not.toBeNull()
    // The line starts the day before the first action, at zero.
    expect(history.points[0]).toEqual({ day: startOfLocalDay(daysAgo(6)), balance: 0 })
    const at = (n: number) => history.points.find(p => p.day === startOfLocalDay(daysAgo(n)))!.balance
    expect(at(5)).toBe(1000)
    expect(at(3)).toBe(800)
    expect(at(1)).toBe(1300)
    expect(history.points[history.points.length - 1].balance).toBe(1300)
    expect(history.change).toBe(1300)
    expect(history.full).toBe(false)
    expect(worthDrawing(history)).toBe(true)
  })

  it('leaves out money that never moved (failed, still sending)', () => {
    const actions = [action(2, -999, daysAgo(1), 'failed'), action(1, 100, daysAgo(2))]
    const history = buildBalanceHistory({ balance: 100, actions, times: actionTimes(actions), now: NOW })!
    expect(history.steps).toBe(1)
    expect(worthDrawing(history)).toBe(false)
  })

  it('draws nothing without times or a balance', () => {
    expect(buildBalanceHistory({ balance: 100, actions: [], times: new Map(), now: NOW })).toBeNull()
    const actions = [action(1, 100, daysAgo(2))]
    expect(buildBalanceHistory({ balance: null, actions, times: actionTimes(actions), now: NOW })).toBeNull()
  })

  it('starts at the oldest loaded day when the list is capped', () => {
    const actions = [action(2, 50, daysAgo(2)), action(1, 25, daysAgo(10))]
    const history = buildBalanceHistory({ balance: 1000, actions, times: actionTimes(actions), totalActions: 500, now: NOW })!
    expect(history.points[0].day).toBe(startOfLocalDay(daysAgo(10)))
    expect(history.points[0].balance).toBe(950)
  })

  it('never covers more than 30 days', () => {
    const actions = [action(2, 50, daysAgo(2)), action(1, 25, daysAgo(80))]
    const history = buildBalanceHistory({ balance: 1000, actions, times: actionTimes(actions), now: NOW })!
    expect(history.points).toHaveLength(HISTORY_DAYS)
    expect(history.full).toBe(true)
    expect(history.points[0].day).toBe(addLocalDays(startOfLocalDay(NOW), -(HISTORY_DAYS - 1)))
  })

  it('lays the points across the box and finds the nearest day to a finger', () => {
    const actions = [action(3, 500, daysAgo(1)), action(2, -200, daysAgo(3)), action(1, 1000, daysAgo(5))]
    const history = buildBalanceHistory({ balance: 1300, actions, times: actionTimes(actions), now: NOW })!
    const pts = chartCoords(history, 290, 64)
    expect(pts[pts.length - 1].x).toBeCloseTo(290, 5)
    // Low at the bottom, high at the top (inside the padding).
    expect(Math.max(...pts.map(p => p.y))).toBeCloseTo(60, 5)
    expect(Math.min(...pts.map(p => p.y))).toBeCloseTo(4, 5)
    expect(nearestPoint(pts, 289)).toBe(pts.length - 1)
    expect(nearestPoint(pts, -50)).toBe(0)
    expect(smoothPath(pts).startsWith(`M${Math.round(pts[0].x * 100) / 100},`)).toBe(true)
  })
})
