import { Platform } from 'react-native'

/** What this phone calls itself in Messages ("iPhone", …), shown to the person who owns it. */
export const deviceLabel = (): string => (Platform.OS === 'ios' ? (Platform.isPad ? 'iPad' : 'iPhone') : Platform.OS === 'android' ? 'Android phone' : 'Phone')
