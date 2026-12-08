/**
 * The Browser's "Security check-up" sheet: the shared check-up card
 * (components/settings/SecurityCheckupCard), with its fixes reached from a sheet.
 * The wallet's Settings tab shows the same card at its top, so what is and isn't
 * protected reads the same in both places.
 */
import React from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useSheet } from '@/context/SheetContext'
import { SecurityCheckupCard } from '@/components/settings/SecurityCheckupCard'

export function SecurityCheckup() {
  const sheet = useSheet()
  const leaveTo = (path: string) => {
    sheet.close()
    router.push(path as never)
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SecurityCheckupCard
        onNavigate={leaveTo}
        onOpenWalletAccess={() => sheet.push('wallet-access')}
        onOpenAutoPay={() => leaveTo('/wallet-config')}
        onOpenCloudBackup={() => leaveTo('/wallet-config')}
        onOpenSitePermissions={() => sheet.push('permissions')}
      />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxl }
})
