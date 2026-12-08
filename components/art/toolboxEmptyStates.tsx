/**
 * The browser's empty states on the toolbox's own screens: wallet activity
 * (nothing yet / nothing matches the search), Connections and payment requests. Registered once
 * from app/_layout.tsx through the toolbox's emptyStateSlot hook (added in the
 * browser's patch), so the art lives here with the rest of the illustrations.
 */
import React from 'react'
import { useTranslation } from 'react-i18next'
import { setEmptyStateRenderer, type EmptyStateSlot } from '@bsv/expo-wallet-toolbox/ui/components/ui/emptyStateSlot'
import { EmptyState } from './EmptyState'
import { ActivityArt } from './ActivityArt'
import { ConnectionsArt } from './ConnectionsArt'
import { NoMatchArt } from './NoMatchArt'
import { CertifiersArt } from './CertifiersArt'
import { RequestsArt } from './RequestsArt'

function ToolboxEmptyState({ slot }: { slot: EmptyStateSlot }) {
  const { t } = useTranslation()
  switch (slot.kind) {
    case 'wallet-activity':
      return (
        <EmptyState
          art={<ActivityArt />}
          title={slot.ticker ? t('wallet_activity_empty_asset', { ticker: slot.ticker }) : t('no_transactions')}
          body={t('activity_empty_body')}
        />
      )
    case 'wallet-activity-no-match':
      return (
        <EmptyState
          art={<NoMatchArt />}
          title={t('activity_filter_no_match')}
          body={t('activity_no_match_body')}
          action={{ label: t('activity_search_clear'), onPress: slot.onClear }}
        />
      )
    case 'certifiers':
      return slot.searching ? (
        <EmptyState
          compact
          art={<NoMatchArt />}
          title={t('find_in_page_no_matches')}
          body={t('certifiers_no_match_body')}
        />
      ) : (
        <EmptyState compact art={<CertifiersArt />} title={t('no_certifiers')} body={t('certifiers_empty_body')} />
      )
    case 'payment-requests':
      return slot.disconnected ? (
        <EmptyState art={<RequestsArt disconnected />} title={t('payy_not_connected')} body={t('payy_not_connected_body')} />
      ) : (
        <EmptyState art={<RequestsArt />} title={t('payy_no_requests')} body={t('payy_no_requests_body')} />
      )
    case 'connections':
      return <EmptyState art={<ConnectionsArt />} title={t('no_connections_yet')} body={t('no_connections_subtitle')} />
    default:
      return null
  }
}

export function registerToolboxEmptyStates() {
  setEmptyStateRenderer(slot => <ToolboxEmptyState slot={slot} />)
}
