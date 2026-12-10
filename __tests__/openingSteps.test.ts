import { openingProgress } from '@/utils/openingSteps'

describe('opening progress from the wallet lifecycle', () => {
  it('starts on the keys, then looks for the backup once the build runs', () => {
    expect(openingProgress({ phase: 'idle', chunks: 0, total: 0, building: false }).current).toBe(0)
    expect(openingProgress({ phase: 'idle', chunks: 0, total: 0, building: true }).current).toBe(1)
    expect(openingProgress({ phase: 'checking', chunks: 0, total: 0, building: true }).current).toBe(1)
  })

  it('brings back the history chunk by chunk, then connects', () => {
    expect(openingProgress({ phase: 'restoring', chunks: 3, total: 10, building: true })).toEqual({
      current: 2,
      failed: false,
      history: { chunks: 3, total: 10 }
    })
    expect(openingProgress({ phase: 'no-backup', chunks: 0, total: 0, building: true }).current).toBe(3)
    expect(openingProgress({ phase: 'restored', chunks: 10, total: 10, building: true }).current).toBe(3)
  })

  it('stops on the step that failed', () => {
    expect(openingProgress({ phase: 'failed', chunks: 2, total: 10, building: false })).toMatchObject({ current: 2, failed: true })
    expect(openingProgress({ phase: 'failed', chunks: 0, total: 0, building: false })).toMatchObject({ current: 1, failed: true })
  })
})
