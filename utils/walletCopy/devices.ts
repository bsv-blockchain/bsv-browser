/**
 * Your devices (Settings → Your devices): the computers this wallet was copied to or from, on this
 * phone only. A list, not a pairing: every copy scans a fresh code. Same shape as BSV Desktop's
 * `walletCopy.devices.v1:<identityKey>` list.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

export interface CopiedDevice {
  name: string
  platform: string
  /** 'to': this phone sent its wallet there; 'from': this phone got the wallet from there */
  direction: 'to' | 'from'
  lastCopiedAt: number
}

const devicesKey = (identityKey: string) => `walletCopy.devices.v1:${identityKey}`

export async function readDevices (identityKey: string): Promise<CopiedDevice[]> {
  if (!identityKey) return []
  try {
    const list = JSON.parse((await AsyncStorage.getItem(devicesKey(identityKey))) || '[]')
    return Array.isArray(list)
      ? list.filter(d => typeof d?.name === 'string' && Number.isFinite(d?.lastCopiedAt)).map(d => ({
          name: String(d.name).slice(0, 32),
          platform: typeof d.platform === 'string' ? d.platform : '',
          direction: d.direction === 'to' ? 'to' : 'from',
          lastCopiedAt: Number(d.lastCopiedAt),
        }))
      : []
  } catch { return [] }
}

export async function rememberDevice (identityKey: string, device: CopiedDevice): Promise<void> {
  if (!identityKey) return
  const others = (await readDevices(identityKey)).filter(d => d.name !== device.name)
  try { await AsyncStorage.setItem(devicesKey(identityKey), JSON.stringify([device, ...others].slice(0, 20))) } catch { /* only a convenience */ }
}

/** A device's name kept on one line (non-breaking spaces): balanced titles shouldn't split "MacBook / Pro". */
export const keepTogether = (name: string): string => name.replace(/ /g, ' ')
