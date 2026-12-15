# Sign in on desktop: staying connected on Android

Status: draft for review. App and toolbox only; no changes to `@bsv/wallet-relay`, `@bsv/sdk` or any website, and no push service.

## The problem

"Sign in on desktop" lets a website on a computer use the phone's wallet: the site shows a QR code, the phone scans it and pairs, and from then on the site's wallet calls (`getPublicKey`, `createSignature`, `createAction`, …) are forwarded to the phone over an end-to-end encrypted WebSocket relay run by the website's backend.

That only works while BSV Browser is open:

- The phone drops the session itself 12 minutes after going to the background (`APP_STATE_TIMEOUT_MS`, `WalletConnectionContext.tsx:50, 342-358`), and Android may stop the app's network work sooner.
- Once the socket is gone the relay marks the session `disconnected` and refuses every request ("Session is disconnected"); it doesn't hold them for the phone.
- Reconnecting is manual: Sign in on desktop, Reconnect, confirm. There is no automatic retry.

So a request sent while the phone is in a pocket fails, and the person has to reconnect by hand and ask the website to try again.

## Design

Keep the connection open on Android for as long as a desktop session is active, and tell the person about each request with a notification the phone builds itself.

### Foreground service while signed in on desktop

- When a desktop session connects, the app starts an Android foreground service with an ongoing notification: "Signed in on desktop: <site>", with a Disconnect action. While it runs, Android keeps the app's process and its WebSocket alive in the background.
- The 12-minute background timeout doesn't apply while the service runs.
- The service stops when the session ends, the person taps Disconnect (in the notification or the app), or the session expires (24 h).
- Service type `remoteMessaging` (Android 14+ needs a declared type); permissions `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_REMOTE_MESSAGING` and `POST_NOTIFICATIONS`.

### A notification for each request

- Each incoming request posts a high-priority notification built on the phone from the decrypted request: "<site> is asking to sign in", "<site> is asking to pay <amount>", "<site> is asking to use your wallet keys". Tapping it brings the app to the front, where the permission sheet is already open.
- Requests answered automatically (within the site's grants or auto-pay limit) post nothing.
- In front, no notification: the sheet shows as today.
- The relay's 30-second request timeout still applies, so a request needs answering within 30 s of the notification; the website can ask again after that.

### Reconnect by itself

- If the socket drops while the service runs (network change, relay restart), the app reconnects with back-off (1, 2, 5, 10, 30 s, then every 30 s) through the existing `reconnect()` path, without the confirmation dialog, until the session ends or the person disconnects.
- The ongoing notification says "Reconnecting…" meanwhile.
- When the app comes to the front with a session that dropped unintentionally, it reconnects the same way.

### Permission

- Notification permission is asked the first time the person pairs with a desktop site, with one line saying why: "So BSV Browser can tell you when a website on your computer asks for something."
- If refused, the service still runs (Android shows foreground-service notifications in the task manager regardless) but requests post nothing; the person sees them when they open the app.

## What the person sees

1. Pair with a desktop site; allow notifications.
2. A quiet ongoing notification: "Signed in on desktop: starcanum.com".
3. Phone in a pocket, the site asks to sign in: a notification, "starcanum.com is asking to sign in". Tap it, approve in the sheet.
4. Disconnect from the notification or the app ends it all.

iOS is unchanged: requests reach the phone while BSV Browser is open.

## Security and privacy

- No push service: notifications are built on the phone after it decrypts the request; nothing leaves the relay except the encrypted request itself.
- A notification never approves anything; approval happens in the permission sheet, with the fingerprint check for payments.
- The ongoing notification makes an active desktop session visible, with Disconnect one tap away.
- App lock still applies: if App lock is due when the notification is tapped, the lock screen comes first.

## Open questions

1. Battery: a WebSocket with a 30-second heartbeat costs little, but a session left paired for a day keeps it running. End the service after a period with no requests (for example 2 hours), keeping the pairing so Reconnect works?
2. More than one session: the phone holds one desktop session at a time. Keep that?

## Work list

Toolbox (`@bsv/expo-wallet-toolbox`, via this repo's patch until released):
- `WalletConnectionProvider` callbacks: `onSessionState(state, origin)` and `onIncomingRequest({ method, origin, amount? })`.
- Skip the 12-minute background timeout while the host says it's keeping the session alive.
- Automatic reconnect with back-off; no confirmation for an unintended drop.

BSV Browser:
- A small native module (next to `modules/browser-actions`) for the foreground service and its notification, with the Disconnect action.
- Request notifications and the tap into the app.
- Permission prompt at first desktop pairing.
- Wording in 12 languages.
