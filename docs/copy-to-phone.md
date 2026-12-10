# Copy a wallet between BSV Desktop and BSV Browser (phone)

Status: spec v1, 9 December 2026. Applies to `bsv-desktop` and `bsv-browser`. The protocol
section is normative for both; keep the two implementations byte-compatible.

## 1. What and why

A person with a wallet on one device gets the same wallet, with its records and settings, on
the other by scanning a QR code, like Telegram's "Link desktop device". Decisions behind it:

| Decision | Choice |
|---|---|
| Model | **One-time copy.** Both devices then run on their own. "Copy again" refreshes and merges; it never wipes. |
| Who scans | **Always the phone.** Desktop always shows the code. Data flows from whichever device has the wallet. |
| Servers | **None.** No relay, MessageBox, STUN/TURN, DNS or analytics in the flow. |
| Transport | Plain TCP between the two devices, found with Bonjour (`_bsvcopy._tcp`) on the local network, or with no router over AWDL (Mac and iPhone). No IP address in the QR. |
| Crypto | **`Noise_NKpsk0_secp256k1_AESGCM_SHA256`**, with no new dependencies (§4). |
| Fallback | Desktop → phone only: an encrypted file the person moves themselves, holding records and settings. **The phrase travels in the QR itself.** |
| Wallets | Recovery-phrase wallets only. Wallets on the earlier key scheme, and phone-login (WAB) wallets, are told to use their original backup. |
| Profiles | The sender picks them from a checklist. |
| What moves | Wallet records (always), app permissions and app-related local data, contacts and payment notes, settings. Phone → desktop: bookmarks that are wallet apps become pinned apps. |
| Confirmation | A 4-digit code shown on both screens, approved on the sending device after Touch ID, Face ID or the password. Then both screens show the wallet's identity fingerprint. |
| Names | "Your devices", "Copy to phone", "Copy from phone". |
| Build order | Desktop → phone first. |

## 2. Threats and how each is closed

Benchmarked against bitchat (Bluetooth mesh, Noise XX) and the problems reported in it: an
identity-binding man-in-the-middle, a fragment that skipped verification, an unauthenticated
Bluetooth service, a flushable replay buffer, and no external review.

| Party | Could | Closed by |
|---|---|---|
| Our servers | — | None are involved. |
| Router, local network | See ciphertext, block the copy | Noise: confidentiality, integrity and forward secrecy. Blocking only stops the copy; the fallback file covers it. |
| Someone who sees the QR (camera, screen sharing, screen-recording malware) | Race the real phone | Content protection on the window while a code shows (screenshots and screen shares get black). The code renews every 60 s, and the session is single-use. The 4-digit code comes from the handshake hash, so a second phone gets a different code. The sender approves only a match. |
| Another device on the network | Probe desktop's port | The listener exists only while the screen is open (at most 120 s, one connection), and only peers on the same link may connect. The first frame must be a valid Noise message 1 under the QR's PSK, otherwise the connection is closed before anything is parsed. Raw framed TCP, no HTTP. |
| A fake desktop screen (phone → desktop, QR phishing) | Receive the phrase | The phone sends only to an instance it **discovers on the local network or over AWDL** by the QR's one-time instance name, at a private or link-local address. A web page or remote attacker can't advertise there. It fails safe. |
| Wallet swap (desktop → phone) | Hand you an attacker's wallet to deposit into | Before finishing, both screens show the identity fingerprint (avatar and `03a1…f28d`), and the phone asks "Is this your wallet?". |
| The fallback file's carrier (iCloud, Drive, AirDrop) | Hold the file | The file has no phrase. Its key and the phrase are in the QR, which is shown only after re-authentication, with content protection, for 60 s. That is the same exposure as "Show recovery phrase". |
| Standing trust | A stored pairing to abuse later | None stored. Every copy re-scans with fresh keys. "Your devices" is only a list. |
| Truncation or reordering | Cut the records short | Each transport message is AEAD-sealed with a counter nonce. The copy ends only on an explicit `done` carrying totals. The phone builds a fresh database and deletes it unless everything arrived. |

Release gate (bitchat's main lesson): the protocol code passes the official Noise vectors (§4.4)
and gets an outside review before it ships.

## 3. Experience

### 3.1 Desktop → phone (phase 1)

Desktop: Settings → **Your devices** → **Copy to phone**.
1. **Choose profiles**: a checklist, open profile first, all ticked. A wallet that isn't a
   recovery-phrase wallet stops here with: "This wallet uses an earlier sign-in method. To use it
   on your phone, restore it there with its original backup."
2. **Confirm it's you**: password or Touch ID (the existing re-authentication sheet).
3. **Scan with your phone**: the QR, with three steps beside it: get BSV Browser on your phone,
   open it and tap **I use BSV Desktop** (or, in the app, Settings → Your devices → **Copy from
   computer**), and point the phone at this screen. The code renews every 60 s. Screenshots and
   screen sharing show black.
4. **A phone is asking**: "iPhone wants a copy of your wallet. Does your phone show **4719**?"
   with **Send** and **Not my phone**. Not my phone ends the session.
5. **Copying**: progress per profile. Both screens show the wallet fingerprint.
6. **Done**: "Copied to iPhone." Your devices gains a row: "iPhone · last copied just now · Copy
   again".

Phone: a third option on the first screen, **I use BSV Desktop**. The Import screen gets **Scan
from BSV Desktop**, and Settings → Your devices gets **Copy from computer**. Then:
1. Scanner, with the hint "Scan the code on BSV Desktop".
2. "Looking for your computer…", then "Check that your computer shows **4719**", waiting for
   the desktop to approve.
3. "Is this your wallet?", showing the fingerprint and the profile names. **Yes, copy it** or
   **No**.
4. Face ID setup (the existing flow), then progress, then Home.

**When they can't connect** (20 s with the code up and no phone, or a connection error): desktop
offers **Can't connect? Use a file instead**. It seals the chosen profiles into `BSV wallet
copy.bsvcopy` (Save dialog, `.bsvcopy` only, written readable by the user only), then shows the
file-mode QR (it carries the phrase and the file's key; §5.3) for 60 s, with screen protection and
the warning that it holds the recovery phrase. Then the code hides; **Show the code again** asks
for the password or Touch ID first. **Show the file** opens it in Finder / Explorer (to AirDrop it),
**Delete the file** removes it (after which only Done is left). The phone scans the code, asks
for the file (the system file picker: Files / AirDrop / Drive), and after the copy says to delete
its copy too.

### 3.2 Phone → desktop (phase 2)

Desktop welcome screen: **I use BSV Browser on my phone**. Desktop shows the QR (`d=push`; it's
the receiver here). Phone: Settings → Your devices → **Copy to computer**, choose profiles, Face
ID, scan, "Does your computer show **4719**?", then **Send**. Desktop: "Is this your wallet?" with
the profiles, then each profile's records go straight into this computer's storage for that
identity (`syncFromReader` through the storage IPC), and the wallet opens on the phone's network
with the phone's profiles at the same indices and names (a gap gets a default-named profile).
Desktop asks for a password for this computer (the vault's enrollment), the same as importing a
phrase. The phone's settings come across per profile (notes, blocked apps, Hide balance, colour);
its bookmarks become pinned apps on every copied profile (`services/walletCopy/phoneBundle.ts`).
Implementation: `services/walletCopy/desktopReceiver.ts`, `pages/Greeter/CopyFromPhone.tsx`;
phone: `app/copy-to-computer.tsx`, `utils/walletCopy/phoneSender.ts`.

## 4. Protocol

### 4.1 Noise

`Noise_NKpsk0_secp256k1_AESGCM_SHA256`, per the Noise specification (rev 34), with:

- **DH**: secp256k1. Public keys are 33-byte compressed points (DHLEN = 32 for the output,
  public key length 33). `DH(priv, pub) = SHA-256(compressed(priv · pub))`, the BOLT 8 convention.
  A public key that isn't a valid curve point aborts the handshake.
- **Cipher**: AESGCM per Noise §12.4: 256-bit key, 96-bit nonce = 4 zero bytes followed by the
  64-bit big-endian counter, 128-bit tag, with associated data. Implemented with platform AES-GCM:
  WebCrypto (desktop), react-native-quick-crypto (phone). `@bsv/sdk`'s `AESGCM` has no associated
  data, so it isn't used. A follow-up is to add an AAD parameter upstream.
- **Hash**: SHA-256, with HMAC and HKDF per Noise §4.3, from `@bsv/sdk` (`Hash.sha256`,
  `Hash.sha256hmac`).
- **Pattern** (responder = the device that shows the QR):
  ```
  NKpsk0:
    <- s
    ...
    -> psk, e, es
    <- e, ee
  ```
  `ee` gives forward secrecy. `psk` proves the initiator scanned this QR. The responder's static
  key is a fresh key pair made for this QR, never the wallet key.
- **Prologue**: `"bsv-copy/1"` followed by the QR's instance name (UTF-8).
- **Matching code**: `code = (u32be(HKDF(h, "bsv-copy code")[0..4]) mod 10000)`, zero-padded to 4
  digits. `h` is the handshake hash after message 2. Each side computes it itself; it's never sent.

### 4.2 Transport

- TCP, frames = 4-byte big-endian length followed by the body (the same framing as Nearby's).
  The largest frame is 65,535 bytes (the Noise limit).
- Discovery: Bonjour service `_bsvcopy._tcp`, instance name = the QR's `i` (16 random bytes, b64url).
  iOS and macOS browse and listen with `includePeerToPeer` (AWDL); elsewhere plain mDNS.
- The initiator connects only to an address it **resolved by discovery**, and only one **on the
  same link**: inside one of its own interfaces' subnets (IPv4 or IPv6; loopback and point-to-point
  VPN tunnels don't count), or link-local (AWDL peers are). The listener applies the same rule to
  who connects. "Private" isn't the test: home networks often give devices global IPv6
  addresses, and a private address across a router isn't in the room.
- The listener accepts one connection, at most 120 s after the QR appears. A failed first message
  closes the connection and the listener stays up for the real phone, with at most 5 failures.

### 4.3 QR code

```
bsv-browser://copy?v=1&d=pull&i=<instance>&s=<responder static pub, b64url 33B>&k=<psk, b64url 32B>&x=<expiry unix s>&n=<device name, ≤ 32 chars>
```
- `d=pull`: the phone pulls from desktop (desktop → phone). `d=push`: the phone pushes (phase 2).
- File mode adds `m=f` and replaces `s` with `f=<file key b64url 32B>`, plus `w=<phrase, words joined with "-">`
  and `p=<profile indices, comma-separated>`.
- Only the copy scanners accept it (onboarding, Import, Your devices). The Pay scanner and the
  system camera say "This code copies a wallet. Open BSV Browser → Your devices to use it." Codes
  past `x` are refused.

### 4.4 Messages (inside Noise transport messages; UTF-8 JSON)

Handshake payloads:
- msg 1 (initiator): `{"v":1,"device":{"name":"iPhone","platform":"ios"}}`
- msg 2 (responder): `{"v":1,"device":{"name":"MacBook Pro","platform":"macos"}}`

Then, for `d=pull` (S = sender = desktop, R = receiver = phone):

| # | From | Message |
|---|---|---|
| 1 | S | `{"t":"approved"}`, once the person taps Send after comparing the code (or `{"t":"declined"}`, then close) |
| 2 | S | `{"t":"offer","identityKey":"03…","chain":"main","profiles":[{"index":0,"name":"main","identityKey":"03…","color":"gold","settings":TableSettings}],"includes":["records","settings","notes","contacts","apps"]}` |
| 3 | R | `{"t":"accept"}` after "Is this your wallet?" (or `{"t":"reject"}`) |
| 4 | S | `{"t":"secret","mnemonic":"…"}` |
| 5 | R | `{"t":"sync","profile":0,"args":RequestSyncChunkArgs}` |
| 6 | S | `{"t":"chunk","profile":0,"chunk":SyncChunk}` (5 and 6 repeat until the toolbox reports done) |
| 7 | R | `{"t":"local"}` |
| 8 | S | `{"t":"local","bundle":LocalDataBundle}` (desktop's settings-and-notes bundle format) |
| 9 | R | `{"t":"done","profiles":[{"index":0,"inserts":1234,"updates":0}]}` |
| 10 | S | `{"t":"bye"}`, then both close and erase the session keys |

- **Large messages.** A message larger than one frame is split as `{"t":"part","n":<total>,"i":<index>,"d":"<base64 slice>"}`.
  The receiver reassembles them in order and refuses gaps, duplicates and sizes over 64 MiB.
- **Wallet records.** These use the wallet toolbox's own storage sync. The receiver drives
  `WalletStorageManager.syncFromReader(identityKey, reader)` with a reader whose `getSyncChunk`
  sends message 5 and awaits message 6, and whose `makeAvailable` returns that profile's sender storage settings, which
  ride in the offer (`profiles[].settings`: desktop keeps one database per identity). The sender answers from its storage with `getSyncChunk`
  for that profile's identity. That gives checkpoints, merging, and "Copy again" for free. It is
  the same reader and writer contract the phone's backup restore already uses.
- **Errors.** Either side may send `{"t":"error","code":"…"}`, then close. The codes are
  `declined`, `rejected`, `expired`, `busy`, `version`, `wallet-type`, `storage` and `internal`.

### 4.5 Test vectors

The Noise core is generic over DH, cipher and hash. CI runs it on the official cacophony vector
`Noise_NKpsk0_25519_AESGCM_SHA256` (X25519 from Node's built-in `crypto`, in tests only) and must
reproduce every ciphertext and the handshake hash. The secp256k1 DH has its own tests: point
validation, and the BOLT 8 SHA-256 convention. The desktop and phone implementations are
tested against each other.

## 5. Implementation map

### 5.1 Desktop (`bsv-desktop`)

- `src/lib/services/walletCopy/noise.ts`: the generic Noise core and the secp256k1 and AES-GCM
  suite (WebCrypto).
- `src/lib/services/walletCopy/protocol.ts`: QR encode and parse, the matching code, framing,
  message parts, and the sender state machine.
- `electron/walletCopy/`: the main process is a **pipe only**. It never sees plaintext.
  - macOS: the `bsv-copy-helper` Swift tool (Network.framework `NWListener` with
    `includePeerToPeer`, Bonjour). It is spawned per session and speaks length-prefixed frames
    over stdio.
  - Windows and Linux: Node `net` plus mDNS advertisement (phase 1b).
  - IPC: `walletCopy:start`, then `{ instance }`; `walletCopy:send(frame)`; events
    `walletCopy:frame` and `walletCopy:closed`; `walletCopy:stop`. The window's content protection
    is on while a code shows.
- UI: `pages/Dashboard/Settings/YourDevices.tsx` (list and Copy to phone flow). Settings gets a
  row. "Your devices" holds `{ name, platform, lastCopiedAt }` per device in localStorage: a
  list, not a pairing.

### 5.2 Phone (`bsv-browser`)

- `services/walletCopy/noise.ts` and `protocol.ts`: the same core, with AES-GCM from
  react-native-quick-crypto. Kept byte-identical to desktop's; a test compares their hashes until
  both move to a shared package.
- `modules/wallet-copy-transport`: an Expo module. iOS uses `NWBrowser` and `NWConnection` with
  `includePeerToPeer`; Android uses `NsdManager` and a `Socket`. It exposes
  `connect(instance, timeoutMs) → session`, `send(session, frame)`, `onFrame`, `onClose`, `close`.
  It connects only to discovered, private addresses.
- `services/walletCopy/receive.ts` is the receiver state machine. It builds the wallet from the
  phrase (`initializeWallet(…, { restore: false })`), registers the chosen profiles, and for each
  one runs `storageManager.syncFromReader` with the desktop reader. Then it applies the bundle
  through `settingsBackup.applySettings`, plus contacts and blocked apps, and reviews coin
  spendability.
- Entry points: `app/auth/mnemonic.tsx` (the first screen and the Import screen), and Settings →
  Your devices.

### 5.3 File mode

`.bsvcopy` = `"BSVCOPY1"` followed by repeated frames (`services/walletCopy/copyFile.ts`, shared
byte for byte with the phone). Each frame is AES-256-GCM under the QR's
`f` key, with nonce = the counter and associated data = `"bsv-copy/file"` plus the counter. The
frames carry, in order: the offer (without the secret), every profile's sync chunks (as the
sender would answer a fresh receiver), the local bundle, and `done`. The phrase is never in the
file. The phone reads the frames in order and refuses gaps or a missing `done`.

The chunks are what a brand-new receiver would ask for: `readAllChunks` pages the sender's
`getSyncChunk` with offsets from zero, advanced by what each chunk carried, until one carries
nothing. The phone replays them in order (`replayReader`) into its own `syncFromReader`, then an
end chunk that reports every entity empty (the toolbox counts a missing entity as "not done").
The receiver's own sync decides what to merge, so a second copy of the same file adds nothing.
Tested end to end with the real toolbox (`test/walletCopyFile.test.ts`).

## 6. Phasing

1. Desktop → phone over the local network and AWDL (macOS desktop, iOS phone). The protocol
   core, the desktop sender, the phone receiver. **Built.**
2. File fallback (**built**). Windows and Linux desktop transport (Node `net` plus mDNS, **built**).
   Android phone (written, not yet compiled).
3. Phone → desktop (desktop receiver, the welcome screen entry, the phone's Settings → Your
   devices): **built**. Tested on one Mac with stand-in phones (`test/manual/`); not yet on a
   real iPhone.

## 7. Open follow-ups

- Upstream an AAD parameter to `@bsv/sdk` AES-GCM, then drop the platform AES-GCM call.
- Move the protocol core into a shared package (as with `@bsv/webrtpay`).
- An outside review of the protocol before release.
