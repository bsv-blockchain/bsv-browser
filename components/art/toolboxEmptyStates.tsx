/**
 * The browser's empty states on the toolbox's own screens: wallet activity
 * (nothing yet / nothing matches the search), contacts, a contact's activity,
 * Connections, payment requests and who may send them, trusted certifiers,
 * anything that didn't load, and the wallet check's all-clear. Registered once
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
import { ContactsArt } from './ContactsArt'
import { ErrorArt } from './ErrorArt'
import { HealthyArt } from './HealthyArt'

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
    case 'contacts':
      return slot.searching ? (
        <EmptyState
          art={<NoMatchArt />}
          title={t('contacts_no_match')}
          body={t('contacts_no_match_body')}
          action={slot.onClear ? { label: t('activity_search_clear'), onPress: slot.onClear } : undefined}
        />
      ) : (
        <EmptyState art={<ContactsArt />} title={t('contacts_empty_title')} body={t('contacts_empty_body')} />
      )
    case 'contact-activity':
      return <EmptyState compact art={<ActivityArt scale={0.75} />} title={t('contact_activity_empty')} />
    case 'request-permissions':
      return (
        <EmptyState
          compact
          art={<RequestsArt scale={0.75} />}
          title={slot.anyone ? t('requests_who_empty_anyone') : t('requests_who_empty')}
        />
      )
    case 'load-failed':
      return (
        <EmptyState
          compact={slot.compact}
          art={<ErrorArt scale={slot.compact ? 0.75 : undefined} />}
          title={slot.title}
          body={slot.body}
          action={{ label: t('retry'), onPress: slot.onRetry }}
        />
      )
    case 'wallet-check-healthy':
      return <HealthyArt scale={0.7} />
    default:
      return null
  }
}

export function registerToolboxEmptyStates() {
  setEmptyStateRenderer(slot => <ToolboxEmptyState slot={slot} />)
}
