import React, { useRef, useState } from 'react'
import { Button, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { WebView } from 'react-native-webview'
import * as Clipboard from 'expo-clipboard'
import * as SplashScreen from 'expo-splash-screen'

const page = 'http://127.0.0.1:17465/Browser.html'
type Quote = { id: string; amount: number; recipient: string; fee: number }

export default function PaymentScreen() {
  const signer = useRef<WebView>(null)
  const [url, setUrl] = useState('')
  const [pair, setPair] = useState('')
  const [code, setCode] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [quote, setQuote] = useState<Quote>()
  const [status, setStatus] = useState('Connect to the regtest session on this Mac.')
  const command = (data: object) =>
    signer.current?.injectJavaScript('window.epicCommand(' + JSON.stringify(data) + ');true;')
  function connect(value: string) {
    const token = value.trim().replace(page + '#', '')
    if (!/^[a-f0-9]{64}$/.test(token)) return setStatus('Paste the Browser pairing link from the session.')
    setUrl(page + '#' + token)
    setStatus('Opening regtest wallet…')
  }
  function decide(confirm: boolean) {
    if (!quote) return
    command({ action: 'decision', id: quote.id, confirm })
    setQuote(undefined)
    setStatus(confirm ? 'Signing and publishing…' : 'Cancelling…')
  }
  return (
    <SafeAreaView style={s.page} onLayout={SplashScreen.hide}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>BSV Browser · Local regtest</Text>
        <Text style={s.title}>Pay an invoice</Text>
        {!url ? (
          <View style={s.card}>
            <Text style={s.label}>Browser pairing link</Text>
            <TextInput
              testID="epic-pair"
              accessibilityLabel="Browser pairing link"
              autoCapitalize="none"
              autoCorrect={false}
              value={pair}
              onChangeText={setPair}
              style={s.input}
            />
            <Button title="Connect" onPress={() => connect(pair)} />
            <Button title="Paste pairing link" onPress={async () => connect(await Clipboard.getStringAsync())} />
          </View>
        ) : (
          <View style={s.card}>
            <Text style={s.label}>Invoice code</Text>
            <TextInput
              testID="epic-code"
              accessibilityLabel="Invoice code"
              value={code}
              editable={ready && !busy}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setCode}
              style={s.input}
            />
            <Button
              title="Paste invoice"
              disabled={!ready || busy}
              onPress={async () => setCode((await Clipboard.getStringAsync()).trim())}
            />
            <Button
              title="Review payment"
              disabled={!ready || busy || !code.trim()}
              onPress={() => {
                setBusy(true)
                setStatus('Checking invoice and funding…')
                command({ action: 'review', code })
              }}
            />
          </View>
        )}
        {quote && (
          <View style={s.card}>
            <Text style={s.title}>{quote.amount.toLocaleString()} sat</Text>
            <Text style={s.label}>Recipient public key</Text>
            <Text selectable>{quote.recipient}</Text>
            <Text style={s.label}>Network fee</Text>
            <Text>{quote.fee.toLocaleString()} sat</Text>
            <Button title="Confirm payment" onPress={() => decide(true)} />
            <Button title="Cancel" onPress={() => decide(false)} />
          </View>
        )}
        <Text accessibilityLiveRegion="polite" selectable>
          {status}
        </Text>
        {!!url && (
          <WebView
            ref={signer}
            source={{ uri: url }}
            style={s.engine}
            originWhitelist={['http://127.0.0.1:17465']}
            onShouldStartLoadWithRequest={r => r.url.split('#')[0] === page}
            onLoadStart={() => setStatus('Loading local wallet engine…')}
            onLoad={() =>
              setStatus(previous =>
                previous === 'Loading local wallet engine…' ? 'Initializing wallet storage…' : previous
              )
            }
            injectedJavaScriptBeforeContentLoaded={`
              window.addEventListener('error', e => window.ReactNativeWebView.postMessage(JSON.stringify({
                kind: 'unavailable', message: e.message || 'Unable to load wallet script'
              })), true);
              true;`}
            onHttpError={e => setStatus('Wallet service HTTP ' + e.nativeEvent.statusCode)}
            onError={e => {
              setReady(false)
              setStatus(e.nativeEvent.description)
            }}
            onMessage={e => {
              if (e.nativeEvent.url.split('#')[0] !== page) return
              const m = JSON.parse(e.nativeEvent.data)
              if (m.kind === 'ready') {
                setReady(true)
                setStatus(m.pending ? 'Resume the approved payment.' : 'Ready')
                if (m.pending) setCode(m.pending)
              }
              if (m.kind === 'review') {
                setQuote(m)
                setStatus('Review the amount, recipient and fee.')
              }
              if (['paid', 'error', 'unavailable'].includes(m.kind)) {
                setBusy(false)
                setQuote(undefined)
                setStatus(m.kind === 'paid' ? 'Payment confirmed · ' + m.txid : m.message)
              }
            }}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f8f6' },
  content: { padding: 24, gap: 18 },
  label: { fontWeight: '600', color: '#425b56' },
  title: { fontSize: 30, fontWeight: '700', color: '#18382f' },
  card: { backgroundColor: 'white', padding: 16, borderRadius: 12, gap: 12 },
  input: { borderWidth: 1, borderColor: '#829e93', borderRadius: 6, padding: 10, minHeight: 44 },
  engine: { width: 1, height: 1 }
})
