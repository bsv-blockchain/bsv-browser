/**
 * iOS build: no app pages (shared/features.ts, appDirectory: App Store Review Guideline 3.2.2(i)).
 * Metro picks this file on iOS, so the app page isn't in the iOS bundle.
 */
import type * as Real from './AppDetailSheet'

export const AppDetailSheet: typeof Real.AppDetailSheet = () => null
