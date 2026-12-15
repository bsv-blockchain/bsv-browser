import React from 'react'
import { usePathname } from 'expo-router'
import { observer } from 'mobx-react-lite'
import { ToastHost } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ADDRESS_BAR_HEIGHT, TOOLBAR_HEIGHT } from '@/shared/constants'
import uiStore from '@/stores/uiStore'

/** The gap between a toast and the chrome under it. */
const GAP = 12

/**
 * The toolbox's toast host, placed bottom centre as on desktop but above this screen's
 * bottom chrome: the Browser's toolbar (and its address bar, when that sits at the bottom),
 * or a wallet tab bar everywhere else.
 */
function AppToastHostBase() {
  const pathname = usePathname()
  const browser = pathname === '/'
  const offset = browser
    ? TOOLBAR_HEIGHT + (uiStore.addressBarAtTop ? 0 : ADDRESS_BAR_HEIGHT) + GAP
    : undefined
  return <ToastHost bottomOffset={offset} />
}

export const AppToastHost = observer(AppToastHostBase)
