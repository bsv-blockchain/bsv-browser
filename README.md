<div align="center">

<br/>

<a href="https://github.com/bsv-blockchain/bsv-browser"><img src="assets/images/icon.png" alt="BSV Browser icon" width="160" height="160"></a>

# BSV Browser

**Identity, micropayments, and BSV websites, in one mobile browser.**

A React Native + Expo app for iOS and Android.<br/>
Its WebView substrate lets web apps talk to an on-device BSV wallet.

<br/>

<a href="https://github.com/bsv-blockchain/bsv-browser/releases"><img src="https://img.shields.io/github/v/release/bsv-blockchain/bsv-browser?include_prereleases&style=flat-square&logo=github&color=black" alt="Release"></a>
<a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/github/languages/top/bsv-blockchain/bsv-browser?style=flat-square&logo=typescript&logoColor=white&color=3178C6" alt="TypeScript"></a>
<a href="#-installation"><img src="https://img.shields.io/badge/platform-iOS%20%7C%20Android-000000?style=flat-square&logo=expo&logoColor=white" alt="Platform"></a>
<a href="https://github.com/bsv-blockchain/bsv-browser/blob/master/LICENSE"><img src="https://img.shields.io/github/license/bsv-blockchain/bsv-browser?style=flat-square&color=blue&v=2" alt="License"></a>

<br/>

<table align="center" border="0">
  <tr>
    <td align="right">
       <code>CI / CD</code> &nbsp;&nbsp;
    </td>
    <td align="left">
       <a href="https://github.com/bsv-blockchain/bsv-browser/actions/workflows/publish-apk.yml"><img src="https://img.shields.io/github/actions/workflow/status/bsv-blockchain/bsv-browser/publish-apk.yml?label=apk&logo=github&style=flat-square" alt="Publish APK"></a>
       <a href="https://github.com/bsv-blockchain/bsv-browser/commits/master"><img src="https://img.shields.io/github/last-commit/bsv-blockchain/bsv-browser?style=flat-square&logo=git&logoColor=white&label=last%20update" alt="Last commit"></a>
    </td>
    <td align="right">
       &nbsp;&nbsp;&nbsp;&nbsp; <code>Community</code> &nbsp;&nbsp;
    </td>
    <td align="left">
       <a href="https://github.com/bsv-blockchain/bsv-browser/graphs/contributors"><img src="https://img.shields.io/github/contributors/bsv-blockchain/bsv-browser?style=flat-square&color=orange" alt="Contributors"></a>
    </td>
  </tr>
</table>

</div>

<br/>
<br/>

<div align="center">

### <code>Project Navigation</code>

</div>

<table align="center">
  <tr>
    <td align="center" width="33%">
       🚀&nbsp;<a href="#-installation"><code>Installation</code></a>
    </td>
    <td align="center" width="33%">
       ⚡&nbsp;<a href="#-quick-start"><code>Quick&nbsp;Start</code></a>
    </td>
    <td align="center" width="33%">
       ✨&nbsp;<a href="#-features"><code>Features</code></a>
    </td>
  </tr>
  <tr>
    <td align="center">
       🧭&nbsp;<a href="#-how-it-works"><code>How&nbsp;It&nbsp;Works</code></a>
    </td>
    <td align="center">
       📚&nbsp;<a href="#-documentation"><code>Documentation</code></a>
    </td>
    <td align="center">
       🧰&nbsp;<a href="#-development"><code>Development</code></a>
    </td>
  </tr>
  <tr>
    <td align="center">
       🧪&nbsp;<a href="#-examples--tests"><code>Examples&nbsp;&&nbsp;Tests</code></a>
    </td>
    <td align="center">
       🔐&nbsp;<a href="#-security"><code>Security</code></a>
    </td>
    <td align="center">
       🌐&nbsp;<a href="#-supported-languages"><code>Languages</code></a>
    </td>
  </tr>
  <tr>
    <td align="center">
       🤝&nbsp;<a href="#-contributing"><code>Contributing</code></a>
    </td>
    <td align="center">
       👥&nbsp;<a href="#-maintainers"><code>Maintainers</code></a>
    </td>
    <td align="center">
       ⚖️&nbsp;<a href="#-license"><code>License</code></a>
    </td>
  </tr>
</table>

<br/>
<br/>

**BSV Browser is a mobile browser for people who want ordinary browsing and a self-custodial BSV wallet in the same app.** It runs on iOS and Android. On first launch it is a normal browser. Creating or importing a wallet switches it into Web3 mode, where BSV-enabled sites can use identity, micropayments, and the on-device wallet through a permission prompt.

The wallet is built with React Native and Expo. A WebView substrate lets web apps communicate with that wallet. Keys stay on the device. The same app also pays peers over MessageBox, pays nearby phones over Bluetooth Low Energy, and pays traditional P2PKH addresses.

<br/>

## 🚀 Installation

You need a development build (Expo dev-client), not Expo Go. Create that build before the dev server can connect. See [Building for devices](#building-for-devices).

### Prerequisites

| Tool               | Notes                                                     |
| ------------------ | --------------------------------------------------------- |
| **Node.js**        | LTS recommended (the project has no `engines` constraint) |
| **npm**            | Ships with Node                                           |
| **Expo CLI**       | Installed automatically via `npx expo`                    |
| **EAS CLI**        | `npm i -g eas-cli` -- needed for device builds            |
| **Xcode**          | Required for iOS simulator / device builds (macOS only)   |
| **Android Studio** | Required for Android emulator / device builds             |
| **Watchman**       | Recommended on macOS (`brew install watchman`)            |

<br>

### Install

```bash
# 1. Clone the repo
git clone https://github.com/bsv-blockchain/bsv-browser.git
cd bsv-browser

# 2. Install dependencies
npm install

# 3. (Optional) Create a .env.local for API keys -- see "Environment variables" below
#    The app works without one; defaults are defined in context/config.tsx

# 4. Start the dev server
npm start                    # opens Expo dev-client menu
```

`npm install` runs `patch-package` (`postinstall`), so patches in `patches/` are applied before the first start.

<br/>

## ⚡ Quick Start

On first launch the app starts in **Web2 mode** -- a normal browser with no wallet. To enable Web3 features:

1. Open the menu and tap **Create New Wallet** or **Import Existing Wallet**
2. If creating: the app generates a 12-word BIP-39 mnemonic -- back it up securely
3. If importing: paste an existing mnemonic phrase, a 64-character hex private key, or scan Shamir backup shares via QR code

Once a wallet is active the app switches to **Web3 mode** and BSV-enabled web apps will work inside the browser.

> **Note:** The app uses a **development build** (Expo dev-client), not Expo Go.
> You must create a dev build first -- see [Building for devices](#building-for-devices).

<br/>

## ✨ Features

- Self-custodial BSV wallet (BIP-39 mnemonic) with local SQLite storage
- Web2/Web3 dual mode -- browse normally or with wallet identity and payments
- CWI (Computing With Integrity) provider for web apps (BRC-100 compliant)
- Permission-gated access for web apps requesting wallet operations
- Peer-to-peer payments via MessageBox with identity resolution
- Local Payments -- BLE (Bluetooth Low Energy) peer-to-peer transfers between nearby phones
- Paying to, and getting paid at, traditional P2PKH addresses
- Trust and identity management (BRC-68 certifiers)
- Shamir's Secret Sharing backup -- split your key into printable QR shares
- Database import/export for full wallet backup and migration
- Multi-network support (mainnet, testnet, teratest)
- Background transaction monitoring via ARC SSE (Server-Sent Events)
- Deep linking for `http` / `https` URLs
- 10 languages supported

Language codes and how to add another are in [Supported languages](#-supported-languages).

<br/>

## 🧭 How It Works

The app boots through `index.js`, which installs `react-native-quick-crypto` as a global `crypto` polyfill before any BSV SDK code runs. Expo Router then takes over.

The root layout (`app/_layout.tsx`) nests context providers in this order:

```
GestureHandlerRootView
  └─ ErrorBoundary
       └─ LanguageProvider (i18n)
            └─ LocalStorageProvider
                 └─ UserContextProvider
                      └─ ExchangeRateContextProvider
                           └─ WalletContextProvider
                                └─ DirectPayProvider
                                     └─ BrowserModeProvider
                                          └─ ThemeProvider
                                               └─ WalletConnectionProvider
                                                    └─ VaultProvider
```

`LanguageProvider` and `BrowserModeProvider` live in this repo (`context/i18n/browserTranslations.ts`, `context/BrowserModeContext.tsx`). The wallet, user, exchange-rate, theme, storage, direct-pay, and vault providers are imported from `@bsv/expo-wallet-toolbox`.

**State management** uses MobX for browser-level state (tabs, bookmarks) and React Context for wallet, user, and UI state.

**Wallet** is fully self-custodial. Keys are derived from a BIP-39 mnemonic at path `m/0'/0'` (hardened). The mnemonic is stored in `expo-secure-store`. The wallet is built using `@bsv/wallet-toolbox-mobile`'s `SimpleWalletManager`. The same derivation and construction are written up in [`docs/NOWAB_IMPLEMENTATION.md`](docs/NOWAB_IMPLEMENTATION.md).

**Wallet storage** is backed by `expo-sqlite`. There is no `storage/README.md` in this checkout. The schema module the app and its storage tests import is `@bsv/expo-wallet-toolbox/core/storage/schema/createTables`.

**CWI Provider** (`utils/webview/cwiProvider.ts`) exposes `window.CWI` to web apps inside the browser, including embedded child frames. Frame calls are attributed to the native-reported frame URL and responses are posted back only to that origin. This implements the BRC-100 wallet interface, including `createAction`, `signAction`, `listActions`, `getPublicKey`, `encrypt`/`decrypt`, `createSignature`/`verifySignature`, `acquireCertificate`/`listCertificates`, and identity discovery methods. All operations go through a permission system with user-facing approval modals.

**WebView communication** happens via injected polyfills (`utils/webview/`) that bridge web-app wallet requests to the native wallet layer through a message router. Custom user-agent spoofing and media polyfills ensure compatibility with sites that use bot detection or advanced media APIs.

**Background monitoring** -- a `Monitor` instance subscribes to ARC SSE (Server-Sent Events) for real-time transaction status updates. Missed events are fetched when the app returns from the background.

**Web2/Web3 dual mode** -- the app starts in Web2 mode (a plain browser). Creating or importing a wallet automatically switches to Web3 mode, enabling the CWI provider, payments, and identity features. Users can toggle modes manually.

**Metro** is configured with crypto polyfills (`react-native-quick-crypto`, `stream-browserify`, `buffer`) and special COOP/COEP headers for SharedArrayBuffer support (required by `expo-sqlite` on web). See `metro.config.js`.

<br/>

## 📚 Documentation

| Doc                                                                                  | What it covers                                                                                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| [`docs/README.md`](docs/README.md)                                                   | GitHub Pages marketing site. Enable Pages with the `docs` directory as the source.                                                   |
| [`docs/NOWAB_IMPLEMENTATION.md`](docs/NOWAB_IMPLEMENTATION.md)                       | Self-custodial wallet: BIP-39 / BIP-32, derivation path `m/0'/0'`, `SimpleWalletManager`, Shamir shares, and database import/export. |
| [`docs/402_PAYMENTS.md`](docs/402_PAYMENTS.md)                                       | HTTP 402 micropayments inside the WebView.                                                                                           |
| [`docs/WALLET_PERFORMANCE_ARCHITECTURE.md`](docs/WALLET_PERFORMANCE_ARCHITECTURE.md) | Wallet performance architecture.                                                                                                     |
| [`docs/TIER3-ENGINE-DESIGN.md`](docs/TIER3-ENGINE-DESIGN.md)                         | Native transaction engine design.                                                                                                    |
| [`docs/vault-script-compression.md`](docs/vault-script-compression.md)               | Vault script template compression.                                                                                                   |

Design notes and implementation plans also live under `docs/superpowers/`. Defaults for chain, MessageBox, and the reserved WAB and storage URLs are in [`context/config.tsx`](context/config.tsx).

<br/>

## 🧰 Development

### Available scripts

| Script                 | Description                                                         |
| ---------------------- | ------------------------------------------------------------------- |
| `npm start`            | Start the Expo dev server (`expo start --dev-client`)               |
| `npm run android`      | Start on a connected Android device / emulator                      |
| `npm run ios`          | Start on a connected iOS device / simulator                         |
| `npm run ios-run`      | Build (RN from source) + launch the iOS dev-client on the simulator |
| `npm run web`          | Start the web version                                               |
| `npm run lint`         | Run ESLint                                                          |
| `npm run lint:fix`     | Run ESLint with auto-fix                                            |
| `npm run format`       | Format all files with Prettier                                      |
| `npm run format:check` | Check formatting without writing                                    |
| `npm run fix`          | Run `format` then `lint:fix`                                        |
| `npm run clean`        | Delete generated caches and build artifacts                         |
| `npm run version`      | Bump version in package.json + app.json, commit and tag             |
| `npm test`             | Run Jest (`jest`, preset `jest-expo`)                               |

<br>

### Device / store builds

| Script                                 | Description                          |
| -------------------------------------- | ------------------------------------ |
| `npm run android-dev-build`            | Local EAS dev-client build (Android) |
| `npm run android-apk`                  | Local EAS preview APK build          |
| `npm run android-build-for-play-store` | Local EAS production AAB build       |
| `npm run ios-dev-build`                | Local EAS dev-client build (iOS)     |
| `npm run ios-build-for-app-store`      | Local EAS production build (iOS)     |

`npm run android-dev-physical` and `npm run ios-dev-physical` are the matching local EAS builds for a physical device (`dev-physical` profile). `npm run ios-dev-device` starts the dev server with a tunnel.

<br>

### Project structure

```
bsv-browser/
├── app/                    # Expo Router screens (file-based routing)
│   ├── _layout.tsx         #   Root layout -- context providers + Stack navigator
│   ├── index.tsx           #   Home / browser screen
│   ├── auth/               #   Mnemonic & recovery-share auth flows
│   ├── pay.tsx             #   Pay / Get paid -- one screen over three rails
│   ├── wallet.tsx          #   Balance, the three destinations, and Activity
│   ├── payments.tsx        #   Retired -> redirects into /pay (MessageBox handles)
│   ├── local-payments.tsx  #   Retired -> redirects into /pay (nearby, BLE)
│   ├── legacy-payments.tsx #   Retired -> redirects into /pay (to an address)
│   ├── transactions.tsx    #   Retired -> redirects to /wallet, where Activity now lives
│   ├── settings.tsx        #   Settings screen
│   ├── trust.tsx           #   Trust management
│   └── wallet-config.tsx   #   Network / wallet config picker
├── components/
│   ├── browser/            #   Address bar, tabs, bookmarks, history, permissions
│   └── onboarding/         #   Web3 benefits modal (default-browser launch is handled in hooks/)
├── context/                # React context that stays in this app
│   ├── config.tsx          #   Default configuration constants
│   ├── i18n/               #   Browser strings on top of the toolbox catalogue (10 languages)
│   ├── BrowserModeContext.tsx # Web2/Web3 mode toggle (auto-switches on auth)
│   └── SheetContext.tsx    #   Sheets
├── hooks/                  # Custom React hooks (deep linking, history, permissions, etc.)
├── stores/                 # MobX stores (bookmarks, tabs)
├── utils/                  # Helpers -- crypto, permissions, logging, webview injection
│   ├── localpay/           #   Nearby-payment transport
│   ├── webview/            #   Injected polyfills, message router, CWI provider, download handler
│   └── exportDataToFile.ts #   Export helper used by the browser
├── shared/                 # Shared constants and types (search engines, default bookmarks)
├── types/                  # Global TypeScript declarations
├── scripts/                # Shell / Node helper scripts (configure, version)
├── patches/                # patch-package patches, applied on postinstall
├── docs/                   # GitHub Pages marketing site + design docs (NOWAB_IMPLEMENTATION.md and others)
├── funding-app/            # Standalone Vite app for funding (builds into docs/)
├── assets/                 # App icons, splash screens, favicons
└── __tests__/              # Jest tests
```

Shared UI primitives (Sheet, GroupedList, ErrorBoundary, and the rest), wallet components (balance, amount input, authorization modals), SQLite storage, theme tokens, mnemonic helpers, Shamir shares, and the pay rails are imported from `@bsv/expo-wallet-toolbox` rather than checked in under `components/ui/`, `components/wallet/`, `storage/`, or `utils/ble/`. Android signing material under `credentials/` is gitignored. The official build's keystore path is described under [Publishing your own version](#publishing-your-own-version).

<br>

### Environment variables

Create a `.env.local` file in the project root. The app reads `EXPO_PUBLIC_*` variables at build time.

| Variable                             | Purpose                                  | Default                                 |
| ------------------------------------ | ---------------------------------------- | --------------------------------------- |
| `EXPO_PUBLIC_DEFAULT_WAB_URL`        | Reserved for future WAB support          | `noWAB` (self-custodial, hardcoded)     |
| `EXPO_PUBLIC_DEFAULT_STORAGE_URL`    | Reserved for future remote storage       | `local` (local-only, hardcoded)         |
| `EXPO_PUBLIC_DEFAULT_MESSAGEBOX_URL` | MessageBox service URL                   | `https://messagebox.bsvblockchain.tech` |
| `EXPO_PUBLIC_DEFAULT_CHAIN`          | Network: `main`, `test`, or `teratest`   | `main`                                  |
| `EXPO_PUBLIC_DEFAULT_HOMEPAGE`       | Default browser homepage URL             | --                                      |
| `EXPO_PUBLIC_ADMIN_ORIGINATOR`       | Admin originator identifier              | `admin.com`                             |
| `EXPO_PUBLIC_ARC_URL`                | ARC transaction processor URL (mainnet)  | --                                      |
| `EXPO_PUBLIC_CHAINTRACKS_URL`        | Chaintracks block explorer URL (mainnet) | --                                      |
| `EXPO_PUBLIC_WOC_API_KEY`            | WhatsOnChain API key                     | --                                      |
| `EXPO_PUBLIC_TAAL_API_KEY`           | TAAL API key                             | --                                      |

Testnet variants use `_TEST_` infix (e.g. `EXPO_PUBLIC_TEST_ARC_URL`). Teratest uses `_TERATEST_` infix.

Production values are set in `eas.json` under the `production` build profile and override `.env.local`.

<br>

### Code style

The project uses **ESLint** (v9, flat config) with `eslint-config-expo` and **Prettier** for formatting. The flat config is `eslint.config.js`.

Key Prettier rules (`.prettierrc`):

- No semicolons
- Single quotes
- No trailing commas
- 120-character line width
- 2-space indentation
- LF line endings

Run `npm run fix` before committing to auto-format and auto-fix lint issues.

<br>

### Building for devices

The app uses **EAS Build** to create native binaries locally. You need the EAS CLI installed (`npm i -g eas-cli`).

#### iOS (macOS only)

```bash
# Create a development build (EAS local — simulator dev-client)
npm run ios-dev-build

# The build produces a .tar.gz archive. Double-click it to extract the .app,
# then drag the .app onto the iOS Simulator window to install it.

# Start the dev server and connect
npm run ios
```

For a faster local iterate-on-native loop (compiles, installs, and launches on a booted simulator in one step, without the EAS packaging), use:

```bash
npm run ios-run
```

> **Why `RCT_USE_PREBUILT_RNCORE=0`?** This repo defaults to Expo's **prebuilt React-Core** (`ios/Podfile`) for faster release builds. The prebuilt framework omits the RN dev-support symbols that **`expo-dev-client`** / `expo-dev-menu` link against (packager connection, Hermes inspector), so a dev-client build against the prebuilt core **fails to link**. Dev-client builds must therefore build React Native **from source**:
>
> - `npm run ios-run` sets `RCT_USE_PREBUILT_RNCORE=0` for you.
> - `npm run ios-dev-build` / `ios-dev-physical` inherit it from the matching EAS profile in `eas.json` (`env.RCT_USE_PREBUILT_RNCORE = "0"`).
> - Production builds keep the prebuilt core (they don't ship the dev menu), so release build times are unaffected.
>
> If you run `npx expo run:ios` or `pod install` directly, export `RCT_USE_PREBUILT_RNCORE=0` first, or the dev-client link will fail with `Undefined symbols … RCTPackagerConnection / inspector_modern`.

#### Android

```bash
# Create a development build
npm run android-dev-build

# The APK will be output locally -- install it via adb
adb install build-*.apk

# Start the dev server and connect
npm run android
```

#### Production builds

```bash
npm run ios-build-for-app-store
npm run android-build-for-play-store
```

<br>

### Native rebuild requirements

Some features use native libraries that require a full native rebuild (not just a Metro restart). After adding or updating these dependencies, run:

```bash
# iOS
npx expo prebuild --platform ios --clean
npx expo run:ios --device

# Android
npx expo prebuild --platform android --clean
npx expo run:android --device
```

The `--clean` flag regenerates the native projects from scratch, ensuring all native modules, `patch-package` patches, and `app.json` plugin configs are picked up.

**Features requiring native rebuilds:**

| Feature              | Native dependencies                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local Payments (BLE) | `@bsv/react-native-localpay-transport`, `react-native-nitro-modules`, `@react-native-community/netinfo`. Earlier notes also named `munim-bluetooth` and `react-native-ble-plx`; those packages are not in `package.json`. |
| Wallet storage       | `expo-sqlite`                                                                                                                                                                                                             |
| Secure key storage   | `expo-secure-store`                                                                                                                                                                                                       |
| Crypto polyfill      | `react-native-quick-crypto`                                                                                                                                                                                               |

Nearby BLE transfers are the local-payments rail. The transport implementation in this repo is `utils/localpay/`, backed by `@bsv/react-native-localpay-transport`. The previous write-up at `docs/LOCAL_PAYMENTS.md` is not in this tree. Nearby-payment design notes are under `docs/superpowers/`.

**When is a rebuild needed?**

- After `npm install` adds a package with native code
- After modifying files in `patches/` (applied via `patch-package` postinstall)
- After changing `app.json` plugin configurations (e.g. BLE permissions, Expo plugins)

**When is a rebuild NOT needed?**

- Changes to JS/TS source files only -- Metro hot-reload is sufficient
- Changes to translations, styles, or React component logic

<br>

### Publishing your own version

If you want to fork this project and release your own version on the Apple App Store and Google Play Store, you need to create your own Expo project, generate signing credentials, and replace the identifiers in the config files.

#### 1. Create an Expo account and project

1. Sign up at [expo.dev](https://expo.dev).
2. Create a new project in the Expo dashboard. This gives you an **EAS project ID** and an **owner** slug.

#### 2. Replace identifiers in `app.json`

Open `app.json` and change the following fields to match your own project:

| Field                       | Current value                            | What to change it to                                         |
| --------------------------- | ---------------------------------------- | ------------------------------------------------------------ |
| `expo.name`                 | `"BSV Browser"`                          | Your app's display name                                      |
| `expo.slug`                 | `"bsv-browser"`                          | Your Expo project slug (must match the dashboard)            |
| `expo.scheme`               | `["bsv-browser", "bsv-wallet"]`          | Your app's URI schemes for deep links                        |
| `expo.owner`                | `"bsvb"`                                 | Your Expo account username or organization slug              |
| `expo.extra.eas.projectId`  | `"435e9e20-dd2a-4be5-8684-af5809f913bb"` | Your EAS project ID from the Expo dashboard                  |
| `expo.android.package`      | `"org.bsvassociation.browser"`           | Your Android application ID (e.g. `com.yourcompany.browser`) |
| `expo.ios.bundleIdentifier` | `"org.bsvassociation.browser"`           | Your iOS bundle identifier (e.g. `com.yourcompany.browser`)  |

The Android package and iOS bundle identifier must be unique across the Play Store and App Store respectively. Once published, they cannot be changed.

#### 3. Set up iOS credentials

EAS can manage iOS credentials for you. Run:

```bash
eas credentials -p ios
```

This will walk you through:

- **Apple Developer account** -- you need a paid [Apple Developer Program](https://developer.apple.com/programs/) membership ($99/year).
- **Distribution certificate** -- EAS will create one or let you upload an existing `.p12`.
- **Provisioning profile** -- EAS generates this automatically, tied to your bundle identifier.

For App Store submissions, EAS handles code signing automatically during `eas build --profile production`. You do not need to manually manage certificates unless you prefer to.

#### 4. Set up Android credentials

For Android you need a **keystore** to sign your APK/AAB. EAS can generate one for you:

```bash
eas credentials -p android
```

This will either:

- **Generate a new keystore** -- EAS creates and securely stores it for you, or
- **Let you upload an existing keystore** -- if you already have a `.jks` or `.keystore` file.

The official BSV Browser build is signed with `credentials/android/keystore.jks`. That directory is gitignored, so it is not part of a fresh clone. **Do not use this keystore for your own release.** Generate your own and keep it safe -- if you lose your upload keystore, you cannot update your app on the Play Store.

To upload to the Play Store you also need a [Google Play Developer account](https://play.google.com/console/) ($25 one-time fee) and must create your app listing in the Play Console before your first submission.

#### 5. Update production environment variables

Edit the `production` env block in `eas.json` to point to your own infrastructure:

```jsonc
// eas.json → build → production → env
{
  "EXPO_PUBLIC_DEFAULT_MESSAGEBOX_URL": "https://your-messagebox.example.com",
  "EXPO_PUBLIC_DEFAULT_CHAIN": "main",
  "EXPO_PUBLIC_ADMIN_ORIGINATOR": "yourdomain.com",
  "EXPO_PUBLIC_DEFAULT_HOMEPAGE": "https://your-homepage.example.com"
}
```

#### 6. Build and submit

```bash
# iOS -- builds an IPA and submits to App Store Connect
eas build --profile production --platform ios
eas submit -p ios

# Android -- builds an AAB and submits to Google Play
eas build --profile production --platform android
eas submit -p android
```

The `eas submit` commands will prompt you for your App Store Connect / Google Play credentials on first use. You can also run builds locally with the `--local` flag (which is what the npm scripts in this repo do).

#### Summary of files you need to touch

| File        | Fields to change                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `app.json`  | `name`, `slug`, `scheme`, `owner`, `extra.eas.projectId`, `android.package`, `ios.bundleIdentifier` |
| `eas.json`  | `production.env.*` values (messagebox URL, chain, homepage, etc.)                                   |
| Credentials | Run `eas credentials` for both platforms -- do **not** reuse the included keystore                  |

<br>

### GitHub Actions

[`.github/workflows/publish-apk.yml`](.github/workflows/publish-apk.yml) is the only workflow. It runs on tags matching `v*`, on `ubuntu-latest`, with Node `22.23.4`. It builds an Android APK with EAS profile `production-apk` (needs the `EXPO_TOKEN` secret) and uploads `bsv-browser-<tag>.apk` to the GitHub release. It does not run on pull requests or on ordinary pushes to `master`.

<br/>

## 🧪 Examples & Tests

### EPIC fixed-key invoice regtest

Use `codex/epic-fixed-key-regtest` here and `codex/epic-desktop-wallets` in the companion Metanet checkout. Keep `bsv-browser`, `metanet-client-desktop` and `ts-stack` in the same parent directory. Follow `qa/epic-regtest/README.md` in Metanet for the linked dependencies, isolated node and simulator pairing steps.

Run `npm run epic:regtest` from Metanet for the automated transfer. For the iOS simulator, start `npm run epic:native` there, then launch this app’s debug build with `EXPO_PUBLIC_EPIC_REGTEST=1` set for Metro. The payment screen uses a disposable regtest wallet. Leave the flag unset for normal app development.

### Wallet tests

Tests live in `__tests__/` and run locally with Jest (`jest-expo` preset):

```bash
npm test
npm run lint
npm run format:check
```

`npm run fix` formats the tree and applies ESLint auto-fixes. There is no separate examples package. The device flows in [Quick Start](#-quick-start) and [Building for devices](#building-for-devices) are how you exercise the app.

<br/>

## 🔐 Security

The wallet is self-custodial. The BIP-39 mnemonic is stored in `expo-secure-store`, and keys are derived on the device at `m/0'/0'`. Web apps reach the wallet only through `window.CWI`, and every operation goes through a permission prompt.

Use your own Android upload keystore for a fork. The official keystore path is `credentials/android/keystore.jks` (gitignored). Reusing it would publish an app you cannot update independently. Details are in [Publishing your own version](#publishing-your-own-version).

This repository has no `SECURITY.md`. Questions about the wallet model are answered in [`docs/NOWAB_IMPLEMENTATION.md`](docs/NOWAB_IMPLEMENTATION.md).

<br/>

## 🌐 Supported Languages

The app is localised into the following languages using `react-i18next`:

| Code | Language             |
| ---- | -------------------- |
| `en` | English              |
| `zh` | Chinese (Simplified) |
| `hi` | Hindi                |
| `es` | Spanish              |
| `fr` | French               |
| `ar` | Arabic               |
| `pt` | Portuguese           |
| `bn` | Bengali              |
| `ru` | Russian              |
| `id` | Indonesian           |

Browser-only strings live in `context/i18n/browserTranslations.ts`. The shared catalogue is `@bsv/expo-wallet-toolbox/core/i18n/translations`, which `browserTranslations.ts` extends. The device locale is detected automatically via `expo-localization` and falls back to English.

To add a new language, add a new key to the translations object and include it in the language table above.

<br/>

## 🤝 Contributing

Contributions are welcome. Here's how to get started:

1. **Fork** the repository and create a feature branch from `master`.
2. **Install** dependencies with `npm install`.
3. **Make your changes.** Follow the existing code style -- run `npm run fix` before committing.
4. **Test on-device.** Create a dev build (`npm run ios-dev-build` or `npm run android-dev-build`) and verify your changes work on a real device or emulator.
5. **Open a pull request** against `master` with a clear description of what you changed and why.

There is no separate `CONTRIBUTING.md`. This section is the guide.

<br>

### Commit style

Keep commit messages short and imperative, lowercase, and focused on the change:

```
add new permission modal for camera access
fix balance display rounding on transactions screen
refactor tab store to use async initialization
```

<br>

### Where to look

| Area                     | Key files                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adding a new screen      | `app/` -- add a new `.tsx` file; Expo Router picks it up automatically                                                                                                       |
| Modifying browser chrome | `components/browser/`                                                                                                                                                        |
| Wallet logic             | `@bsv/expo-wallet-toolbox/core/context/WalletContext`, mounted from `app/_layout.tsx`. Schema: `core/storage/schema/createTables`                                            |
| Auth / mnemonic          | `app/auth/mnemonic.tsx`, `@bsv/expo-wallet-toolbox/core/mnemonicWallet`                                                                                                      |
| CWI provider             | `utils/webview/cwiProvider.ts`                                                                                                                                               |
| WebView bridge           | `utils/webview/messageRouter.ts`, `utils/webview/injectedPolyfills.ts`                                                                                                       |
| Permissions              | `utils/permissionsManager.ts`, `hooks/usePermissions.ts`                                                                                                                     |
| Payments                 | `app/pay.tsx` over the three rails -- handle (P2P), nearby (BLE), address (P2PKH). Retired routes call `legacyRedirectTarget` from `@bsv/expo-wallet-toolbox/core/pay/rails` |
| Backup / recovery        | `@bsv/expo-wallet-toolbox/ui/backupShares`, `app/auth/scan-shares.tsx`                                                                                                       |
| DB import/export         | `utils/importDatabases.ts`, `utils/exportDatabases.ts`. Those two files are not in this checkout. `utils/exportDataToFile.ts` is the export helper that is.                  |
| Translations             | `context/i18n/browserTranslations.ts` and the toolbox catalogue it extends -- add your language code to the table                                                            |
| Theming                  | `@bsv/expo-wallet-toolbox/core/theme/tokens`, `@bsv/expo-wallet-toolbox/core/theme/ThemeContext`                                                                             |
| State (tabs/bookmarks)   | `stores/TabStore.tsx`, `stores/BookmarkStore.tsx`                                                                                                                            |

<br/>

## 👥 Maintainers

| [<img src="https://github.com/bsv-blockchain.png" height="50" alt="BSV Association" />](https://github.com/bsv-blockchain) |
| :------------------------------------------------------------------------------------------------------------------------: |
|                                    [BSV Association](https://github.com/bsv-blockchain)                                    |

`package.json` names BSV Association as the author. Copyright is in [NOTICE](NOTICE).

<br/>

## ⚖️ License

The code in this repository is licensed under the [Apache License 2.0](LICENSE). Software and derivatives may only be used on the BSV blockchain and its test networks.

Copyright 2025-2026 BSV Association ([NOTICE](NOTICE)). Patent language is in [PATENTS](PATENTS).

<br/>

[![License](https://img.shields.io/github/license/bsv-blockchain/bsv-browser.svg?style=flat&v=2)](LICENSE)
