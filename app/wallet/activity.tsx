import React from 'react'
import { Redirect, useLocalSearchParams } from 'expo-router'

/**
 * Activity is the wallet's first screen now (app/wallet/index.tsx). Old links to
 * /wallet/activity, including the browser search's `?open=<txid>`, forward there.
 */
export default function ActivityRedirect() {
  const { open } = useLocalSearchParams<{ open?: string }>()
  return <Redirect href={typeof open === 'string' && open ? { pathname: '/wallet', params: { open } } : '/wallet'} />
}
