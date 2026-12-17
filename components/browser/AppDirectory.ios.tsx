/**
 * iOS build: no app directory (shared/features.ts, appDirectory: App Store Review Guideline
 * 3.2.2(i)). Metro picks this file on iOS, so the directory's UI isn't in the iOS bundle.
 * Same exports as AppDirectory.tsx; the type annotations keep the two in step.
 */
import type * as Real from './AppDirectory'

export const AppIcon: typeof Real.AppIcon = (() => null) as unknown as typeof Real.AppIcon
export const isConnectedTo: typeof Real.isConnectedTo = () => false
export const AppDirectory: typeof Real.AppDirectory = (() => null) as unknown as typeof Real.AppDirectory
