import React from 'react'
import { Redirect } from 'expo-router'

/** Collectibles is pushed over the wallet now (app/collectibles/index.tsx); old links forward there. */
export default function CollectiblesRedirect() {
  return <Redirect href="/collectibles" />
}
