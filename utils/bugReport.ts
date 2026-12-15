import { Platform } from 'react-native'
import * as Device from 'expo-device'
import packageJson from '@/package.json'

const BUG_REPORT_URL = 'https://github.com/bsv-blockchain/bsv-browser/issues/new'

/**
 * A new GitHub issue with a template and the details needed to reproduce:
 * app version, platform, OS version and device model, plus the site's host
 * when reporting a problem with a page. Nothing personal (no wallet, full
 * URLs or logs); the person sees all of it before submitting.
 */
export function bugReportUrl(site?: string): string {
  const os = `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`
  const device = [Device.manufacturer, Device.modelName].filter(Boolean).join(' ')
  const body = [
    ...(site ? [`**Site:** ${site}`, ''] : []),
    '**What happened?**',
    '',
    '',
    '**What did you expect?**',
    '',
    '',
    '**Steps to reproduce**',
    '1. ',
    '',
    '---',
    `BSV Browser ${packageJson.version} · ${os}${device ? ` · ${device}` : ''}`
  ].join('\n')
  const title = site ? `&title=${encodeURIComponent(`Problem with ${site}`)}` : ''
  return `${BUG_REPORT_URL}?body=${encodeURIComponent(body)}${title}`
}
