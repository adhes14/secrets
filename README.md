# Secrets

**Secrets** is a zero-knowledge, offline-first Progressive Web App (PWA) password manager with end-to-end encrypted Google Drive synchronization (`appDataFolder`), 3-way merge conflict resolution, encrypted `.vault.json` export/import, and a cryptographically secure password and passphrase generator.

---

## Key Features

- **Zero-Knowledge Cryptography**: Master passwords never leave your device or get persisted to disk. Encryption runs entirely in the browser via WebAssembly **Argon2id** (`64 MiB`, `3` iterations, `hash-wasm`) and **Web Crypto AES-256-GCM** with canonical Additional Authenticated Data (AAD).
- **Two-Tier Key Hierarchy (`KEK` + `DEK`)**: Your master password derives a Key Encryption Key (KEK) that wraps a random 256-bit Data Encryption Key (DEK). Changing your master password re-wraps only the DEK while preserving your vault identity and sync history.
- **100% Offline-First PWA**: Installable on desktop and mobile (`vite-plugin-pwa` + Workbox app-shell precaching). Encrypted vault envelopes and sync metadata live in **IndexedDB**.
- **Google Drive Sync & Offline Queue (`$0` Infrastructure)**: Stores a single opaque encrypted envelope (`vault.enc.json`) inside your private hidden Google Drive `appDataFolder`, plus rolling **7-day encrypted snapshots** (`backup-YYYY-MM-DD.enc.json`). Edits made offline are queued automatically and synchronized when connectivity returns or at least daily when unlocked.
- **Consistency & Conflict Safety**: Uses optimistic locking (`headRevisionId` / `md5Checksum`), soft-delete tombstones (`deletedAt`), and a **3-way merge engine**. Concurrent offline edits never overwrite data silently—the newer item remains primary while a flagged **Conflict Copy** is saved for side-by-side manual resolution.
- **Portable Encrypted Backups (`.vault.json`)**: Export your encrypted vault after master-password confirmation and import backups (even encrypted with a different master password) with a preview and duplicate-free merge or full replace mode.
- **Secure Password & Passphrase Generator**: Built strictly on `crypto.getRandomValues()` with rejection sampling (zero modulo bias), ambiguous-character exclusion, a 512-word offline passphrase dictionary, and real-time entropy & crack-time estimation.
- **In-Memory Security Controls**: Decrypted secrets reside only in RAM, purge automatically on inactivity or mobile background resume (`visibilitychange`), and copied secrets trigger an automatic clipboard clear countdown.

---

## Security Architecture

```text
Master Password + Random 16B Salt
        │
        ▼  Argon2id (64 MiB, t=3, p=1)
   KEK (AES-256-GCM, non-extractable)
        │  wraps (AAD = format, schemaVersion, vaultId, kdf)
        ▼
Random 256-bit DEK (AES-256-GCM)
        │  encrypts JSON VaultData (fresh 96-bit IV per save,
        │  AAD = format, schemaVersion, vaultId, kdf, keyWrap)
        ▼
VaultEnvelope (.vault.json / IndexedDB / Google Drive vault.enc.json)
```

---

## How 3-Way Merge & Conflict Resolution Works

1. IndexedDB keeps two encrypted envelopes: `current` (local working state) and `base` (last state confirmed with Google Drive).
2. Before uploading, `SyncManager` checks the remote file revision. If another device synced in the meantime, upload aborts and the remote envelope is downloaded instead.
3. `base`, `local`, and `remote` are decrypted in memory and merged item-by-item by UUID:
   - **Added on one side** → kept automatically.
   - **Edited on one side** → applied cleanly.
   - **Deleted on one side, untouched on the other** → soft-delete tombstone propagates so deleted items never resurrect from offline devices.
   - **Edited on both sides to different values** → the newer edit remains the primary item (merging `passwordHistory`), and the older edit is saved as a flagged **Conflict Copy**.
   - **Edited on one side, deleted on the other** → the live edit is preserved and a conflict copy is flagged so no data is lost.
4. Any flagged conflicts appear in the **Conflicts** section with a side-by-side comparison modal offering three actions: **Keep Primary & Discard Copy**, **Replace Primary with Copy**, or **Keep Both as Separate Items**.

---

## Installing as a PWA

- **Desktop (Chrome / Edge)**: Open the deployed HTTPS URL and click the **Install Secrets** icon in the address bar.
- **Android (Chrome)**: Tap the browser menu (`⋮`) → **Install app** / **Add to Home screen**.
- **iOS / iPadOS (Safari)**: Tap **Share** → **Add to Home Screen**.

---

## Setting Up Google Drive Sync (Free Google Cloud OAuth Client ID)

Because **Secrets** is a 100% static client-side app, you bring your own free Google Cloud OAuth 2.0 Web Client ID (no billing required):

1. Visit the [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
3. Open **APIs & Services → OAuth consent screen**:
   - Choose **External** and fill in the app name (`Secrets`) and your email.
   - Under **Scopes**, add `https://www.googleapis.com/auth/drive.appdata`.
   - Under **Test users**, add the Google account(s) you want to sync with.
4. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Under **Authorized JavaScript origins**, add your local origin (e.g. `http://localhost:5173`) and your production hosting origin (e.g. `https://secrets.pages.dev`).
5. Copy the generated Client ID (`*.apps.googleusercontent.com`) and either:
   - Paste it directly in **Secrets → Sync → Google OAuth 2.0 Web Client ID**, or
   - Set `VITE_GOOGLE_CLIENT_ID` in `.env` before running `npm run build`.

---

## Development, Testing & Deployment

### Prerequisites
- Node.js 20+ and npm 10+

### Commands

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run unit & integration test suite (Vitest)
npm test

# Type-check and build production PWA bundle (outputs to dist/)
npm run build

# Preview production PWA build locally
npm run preview
```

### Static Hosting (`$0` Cost)

Build the static bundle (`npm run build`) and deploy the `dist/` directory to any HTTPS static host:
- **Cloudflare Pages**: Build command `npm run build`, output directory `dist`.
- **Vercel**: Framework preset `Vite`, output directory `dist`.
- **GitHub Pages**: Serve `dist/` over HTTPS (note: if hosted under a subpath, configure `base` in `vite.config.ts`).

---

## Project Structure

```text
secrets/
├── public/                 # Favicon & generated PWA / Apple Touch PNG icons
├── scripts/                # Pure Node PNG icon generator
├── src/
│   ├── backup/             # Encrypted .vault.json export/import & preview
│   ├── components/         # Responsive English UI components
│   ├── crypto/             # Argon2id KDF, KEK/DEK wrapping, AES-256-GCM + AAD
│   ├── generator/          # Rejection-sampling CSPRNG generator & 512-word wordlist
│   ├── state/              # VaultContext (RAM session, auto-lock, clipboard, queue)
│   ├── storage/            # IndexedDB persistence (current, base, sync_meta, prefs)
│   ├── styles/             # Vanilla CSS light/dark theme tokens & responsive layout
│   ├── sync/               # Google OAuth, Drive appDataFolder client, 3-way merge & SyncManager
│   └── types/              # TypeScript domain contracts
└── vitest.config.ts
```
