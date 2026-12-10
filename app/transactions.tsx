/**
 * Legacy /transactions route.
 *
 * Activity is the wallet's Activity tab now. This stub keeps existing links and
 * deep links (and the toolbox's own `openActivity`) working by forwarding there.
 */
import { Redirect } from 'expo-router'

export default function TransactionsRedirect() {
  return <Redirect href="/wallet/activity" />
}
