import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Sheet routes for the unified bottom sheet system.
 * Replaces 8+ boolean drawer states from the old Browser component.
 */
export type SheetRoute =
  | 'closed'
  | 'browser-menu'
  | 'bookmarks'
  | 'history'
  | 'menu'
  | 'identity'
  | 'trust'
  | 'permissions'
  | 'settings'
  | 'quicklinks'
  | 'security-checkup'
  | 'wallet-access'
  | 'wallet-access-site'
  | 'blocked-apps'
  | 'site'
  | 'clear-data'
  | 'start-customise'
  | 'bookmark-edit'
  | 'downloads'
  | 'tabs'
  // the start page's app directory: one app's page (params: { app: AppCard, connected: boolean })
  | 'app-detail'

export interface SheetContextType {
  route: SheetRoute
  params: Record<string, any>
  history: SheetRoute[]
  push: (route: SheetRoute, params?: Record<string, any>) => void
  pop: () => void
  close: () => void
  isOpen: boolean
}

const SheetContext = createContext<SheetContextType>({
  route: 'closed',
  params: {},
  history: [],
  push: () => {},
  pop: () => {},
  close: () => {},
  isOpen: false
})

export const useSheet = () => useContext(SheetContext)

export const SheetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<SheetRoute>('closed')
  const [params, setParams] = useState<Record<string, any>>({})
  const [history, setHistory] = useState<SheetRoute[]>([])

  const push = useCallback((nextRoute: SheetRoute, nextParams?: Record<string, any>) => {
    setRoute(prev => {
      if (prev !== 'closed') {
        setHistory(h => [...h, prev])
      }
      return nextRoute
    })
    setParams(nextParams || {})
  }, [])

  const pop = useCallback(() => {
    setHistory(h => {
      const next = [...h]
      const prev = next.pop()
      setRoute(prev || 'closed')
      return next
    })
    setParams({})
  }, [])

  const close = useCallback(() => {
    setRoute('closed')
    setParams({})
    setHistory([])
  }, [])

  const value = useMemo<SheetContextType>(() => ({
    route,
    params,
    history,
    push,
    pop,
    close,
    isOpen: route !== 'closed'
  }), [route, params, history, push, pop, close])

  return (
    <SheetContext.Provider value={value}>
      {children}
    </SheetContext.Provider>
  )
}
