# Church Fundraising Reconciliation by Rayner Abang Yanna

A mobile-friendly local-first accounting app for church fundraising events. It records sales, donations, expenses, physical cash counts, claims, bank deposits, receipt images, and reconciliation reports.

## Tech

- React + TypeScript + Vite
- IndexedDB via Dexie for events and receipt image blobs
- Local-first, no login required
- PDF export via jsPDF
- CSV export for spreadsheet review
- Capacitor wrapper for Android and iOS native projects
- Optional Supabase cloud sync
- GitHub Actions for test/build and GitHub Pages deployment

## Setup

```bash
pnpm install
pnpm dev
```

Run tests:

```bash
pnpm test
```

Build:

```bash
pnpm build
```

## Supabase Cloud Sync

The app still works offline with IndexedDB. Supabase is optional and is used for shared cloud backup/restore.

1. Create a Supabase project.
2. Open Supabase SQL Editor.
3. Run the SQL in `supabase/schema.sql`.
4. Copy `.env.example` to `.env`.
5. Fill in:

```bash
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

6. Restart the dev server:

```bash
pnpm dev --host 0.0.0.0 --port 5173
```

In the app, open `Reports`, then use:

- `Upload local data` to push this browser's records and receipt images to Supabase.
- `Restore cloud data` to replace this browser's local records with the Supabase backup.

Security note: `supabase/schema.sql` enables anonymous read/write policies for the simple no-login version. Before using this publicly, add proper login and role-based policies.

## GitHub

Files are included for GitHub CI and GitHub Pages:

- `.github/workflows/ci.yml`
- `.github/workflows/pages.yml`

To push this project to GitHub from a machine with Git installed:

```bash
git init
git add .
git commit -m "Initial church fundraising app"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

For GitHub Pages deployment:

1. Go to the GitHub repository.
2. Open `Settings` -> `Secrets and variables` -> `Actions`.
3. Add repository secrets:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Open `Settings` -> `Pages`.
5. Set source to `GitHub Actions`.
6. Push to `main`, or run the `Deploy GitHub Pages` workflow manually.

## Capacitor Mobile Wrapper

The app is wrapped with Capacitor.

Native project folders:

- `android/`
- `ios/`

After changing the React app, rebuild and sync the mobile projects:

```bash
pnpm cap:build
```

Open Android project:

```bash
pnpm cap:open:android
```

Open iOS project:

```bash
pnpm cap:open:ios
```

Important iOS note:

- The iOS project files can exist on Windows.
- Final iOS build, simulator testing, signing, and App Store/TestFlight packaging require macOS with Xcode and CocoaPods.
- On a Mac, run `pnpm install`, then `pnpm cap:build`, then `pnpm cap:open:ios`.

Important Android note:

- Android build requires Android Studio and a configured Android SDK.
- On Windows, open the `android/` project in Android Studio and build an APK/AAB from there.

## Notes

- Currency is formatted as Malaysian Ringgit, for example `RM 1,234.00`.
- Dates are displayed as `DD/MM/YYYY`.
- Receipt images are stored as Blob records in IndexedDB, with thumbnails stored separately.
- The storage services are isolated under `src/services` and `src/storage` so Supabase Storage or a database API can replace IndexedDB later.
