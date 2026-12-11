/**
 * Reading a copy failure, for the copy screens (app/auth/copy-from-desktop, app/copy-to-computer).
 */

/**
 * The error's code. Read from the object, not with instanceof: in the app's build a subclass of
 * Error (CopyTransportError, CopyError, CopyFileError) can lose its prototype, so instanceof says
 * no and every failure would read as "something went wrong".
 */
export function errorCode (error: unknown, fallback: string): string {
  const e = error as { name?: unknown, code?: unknown, reason?: unknown } | null
  if (e?.name === 'CopyFileError' && typeof e.reason === 'string') return `file-${e.reason}`
  return (e?.name === 'CopyTransportError' || e?.name === 'CopyError') && typeof e?.code === 'string' ? e.code : fallback
}

/** Test builds show what actually failed under the message, to tell causes apart on a device. */
export const rawDetail = (error: unknown): string | undefined => process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1'
  ? `${(error as Error)?.name}: ${(error as { code?: unknown })?.code ?? ''} ${(error as Error)?.message ?? String(error)}`.slice(0, 300)
  : undefined

/** What went wrong connecting, in words (a translation key). */
export function connectErrorKey (code: string): string {
  return code === 'unavailable' ? 'copyd_error_update' : code === 'not-found' ? 'copyd_error_not_found' : code === 'not-local' ? 'copyd_error_not_local' : 'copyd_error_generic'
}
