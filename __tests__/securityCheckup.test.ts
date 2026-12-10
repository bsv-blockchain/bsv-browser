import { securityOverview } from '@/utils/securityCheckup'

describe('securityOverview', () => {
  it('counts done and to-do checks, ignoring info rows', () => {
    const overview = securityOverview([
      { id: 'backup', status: 'ok' },
      { id: 'cloud', status: 'info' },
      { id: 'app-lock', status: 'review' },
      { id: 'switcher', status: 'ok' }
    ])
    expect(overview).toEqual({ done: 2, total: 3, next: 'app-lock' })
  })

  it('picks the most important check to do next, whatever the order given', () => {
    const overview = securityOverview([
      { id: 'switcher', status: 'review' },
      { id: 'app-lock', status: 'review' },
      { id: 'backup', status: 'review' }
    ])
    expect(overview.next).toBe('backup')
    expect(overview.done).toBe(0)
    expect(overview.total).toBe(3)
  })

  it('has nothing next when everything counted is done', () => {
    expect(securityOverview([{ id: 'backup', status: 'ok' }, { id: 'vault', status: 'info' }])).toEqual({
      done: 1,
      total: 1,
      next: null
    })
  })

  it('handles no checks at all', () => {
    expect(securityOverview([])).toEqual({ done: 0, total: 0, next: null })
  })

  it('counts the yearly "Check your backup" as a row, next after backing up', () => {
    const overview = securityOverview([
      { id: 'app-lock', status: 'review' },
      { id: 'backup', status: 'ok' },
      { id: 'backup-check', status: 'review' }
    ])
    expect(overview).toEqual({ done: 1, total: 3, next: 'backup-check' })
  })
})
