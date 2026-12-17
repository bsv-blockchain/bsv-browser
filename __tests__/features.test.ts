import fs from 'fs'
import path from 'path'
import { FEATURE_RULES, parseOverrides, resolveFeatures, type FeatureName, type FeatureRule } from '@/shared/features'

const root = path.join(__dirname, '..')
const names = Object.keys(FEATURE_RULES) as FeatureName[]
const rules = FEATURE_RULES as Record<FeatureName, FeatureRule>

describe('feature flags', () => {
  it('every feature says why', () => {
    for (const name of names) expect(rules[name].why.trim().length).toBeGreaterThan(20)
  })

  it('reads build overrides', () => {
    expect(parseOverrides('+a, -b c')).toEqual({ on: ['a'], off: ['b', 'c'] })
    expect(parseOverrides(undefined)).toEqual({ on: [], off: [] })
  })

  it('a build can turn the app directory off on Android, never on on iOS', () => {
    expect(resolveFeatures('android', undefined).appDirectory).toBe(true)
    expect(resolveFeatures('android', '-appDirectory').appDirectory).toBe(false)
    expect(resolveFeatures('ios', undefined).appDirectory).toBe(false)
    expect(resolveFeatures('ios', '+appDirectory').appDirectory).toBe(false)
  })

  it('every eas.json override names a known feature', () => {
    const eas = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'))
    for (const [profile, config] of Object.entries<any>(eas.build ?? {})) {
      const { on, off } = parseOverrides(config?.env?.EXPO_PUBLIC_FEATURES)
      for (const name of [...on, ...off])
        expect({ profile, name, known: names.includes(name as FeatureName) }).toEqual({ profile, name, known: true })
    }
  })

  // iOS has no app directory, so its UI modules have iOS stubs with the same exports.
  it.each([
    ['components/browser/AppDirectory.tsx', 'components/browser/AppDirectory.ios.tsx'],
    ['components/browser/AppDetailSheet.tsx', 'components/browser/AppDetailSheet.ios.tsx']
  ])('%s has an iOS stub with the same exports', (real, stub) => {
    const exportsOf = (file: string) =>
      [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(/^export (?:const|function) (\w+)/gm)]
        .map(m => m[1])
        .sort()
    expect(exportsOf(stub)).toEqual(exportsOf(real))
  })
})
