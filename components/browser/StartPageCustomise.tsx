import React from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { SwitchRow } from '@/components/settings/SwitchRow'
import startPagePrefsStore, { START_SECTIONS, type StartSection } from '@/stores/startPagePrefsStore'
import { DetentSheet } from './DetentSheet'

/** Customise start page (Safari's pattern): each section on or off. */
export const StartPageCustomise = observer(function StartPageCustomise({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const label: Record<StartSection, string> = {
    stats: t('start_section_stats'),
    favourites: t('favourites'),
    frequent: t('frequently_visited'),
    recent: t('recently_closed'),
    apps: t('a11y_page_apps'),
    background: t('start_section_background')
  }
  const icon: Record<StartSection, React.ComponentProps<typeof SwitchRow>['icon']> = {
    stats: 'stats-chart-outline',
    favourites: 'pin-outline',
    frequent: 'time-outline',
    recent: 'arrow-undo-outline',
    apps: 'apps-outline',
    background: 'color-palette-outline'
  }
  return (
    <DetentSheet visible={visible} onClose={onClose} title={t('start_customise')} description={t('start_customise_hint')}>
      <GroupedSection>
        {START_SECTIONS.map((s, i) => (
          <SwitchRow
            key={s}
            label={label[s]}
            icon={icon[s]}
            value={startPagePrefsStore.shows(s)}
            onChange={v => startPagePrefsStore.set(s, v)}
            isLast={i === START_SECTIONS.length - 1}
          />
        ))}
      </GroupedSection>
    </DetentSheet>
  )
})

/** The sheet, opened from the start page's button (startPagePrefsStore.openCustomise) */
export const StartPageCustomiseHost = observer(function StartPageCustomiseHost() {
  return <StartPageCustomise visible={startPagePrefsStore.customising} onClose={startPagePrefsStore.closeCustomise} />
})
