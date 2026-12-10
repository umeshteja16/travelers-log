# Traveler’s Log

A private Markdown journal for one person. Host your own copy and open it from any device with a browser and an internet connection. Sign in with a username and password you choose. The journal asks for no email address, phone number, or social login. You can also run it entirely on your own computer without a cloud account.

**Who can read my journal?** The public GitHub repository contains the app code. Your entries and credentials stay in your own deployment. Someone who finds the repository or opens your hosted URL in a fresh browser still needs your journal login to read your notes. A browser where you are already signed in can reopen the journal, so sign out when using a shared device.

**Will the visit appear in browser history?** It can. Signing out clears the journal’s private offline cache on that browser. The browser can still retain the site address in its history, downloaded backups remain on the device, and a hosting provider may keep request logs.

Want your own named copy on GitHub and Vercel? Follow the [beginner setup and deployment guide](SETUP.md). It includes a prompt you can give a coding agent.

## Start a local journal

Install Git and Node.js 24 with npm. The initial install and Next.js font downloads require internet access. Run these commands in a terminal:

```sh
git clone https://github.com/umeshteja16/travelers-log.git
cd travelers-log
npm ci
node -e "require('node:fs').copyFileSync('.env.local.example','.env.local',require('node:fs').constants.COPYFILE_EXCL)"
```

Open `.env.local` in a text editor. Set `AUTH_USERNAME` to your login name and `AUTH_PASSWORD` to a unique password. A password manager can generate a long alphanumeric value that works without dotenv escaping. Keep `STORAGE_DRIVER=local`. Leave `AUTH_SECRET=` blank for the next command, which fills it with a random session-signing key without displaying it:

```sh
node -e "const fs=require('node:fs'),p='.env.local';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/^AUTH_SECRET=$/m,'AUTH_SECRET='+require('node:crypto').randomBytes(32).toString('hex')))"
npm run dev -- --hostname 127.0.0.1
```

Open the local URL printed by Next.js (usually `http://127.0.0.1:3000`). Enter your username and password and select **Unlock journal**. Choose **Open today’s page**, or **New Note** in the library. Give the note a title, type some Markdown, and wait for **Saved**. Reload and select the note in the library to reopen it.

`LOCAL_STORAGE_DIR` defaults to `.travelers-log` under the directory where you start the server. It contains `manifest.json`, Markdown bodies in `notes/`, and uploaded PDFs in `files/`. To use another location, set an absolute path outside the checkout and restart the server. To move an existing library, stop the server and copy the whole storage directory first. Keep this folder and `.env.local` private. Use the same browser origin to retain access to device-local drafts.

For a local production run, stop the development server, run `npm run build`, then `npm start -- --hostname 127.0.0.1`. Restart after changing server environment variables.

## Back up and restore

1. Wait until your changes show **Saved**. In the library, expand **Library tools** and choose **Download ZIP backup**. The ZIP contains saved entries and PDFs. Drafts waiting to sync stay on the device.
2. Store the ZIP somewhere private. To restore it, sign in to the destination journal, open **Library tools**, select **Import files or restore ZIP**, and choose the original ZIP.
3. Review the preview. **Add** imports a missing entry, **Already here** skips a match, and **Keep both** preserves a changed version as a separate copy. Confirm the restore, select **Done**, and open an entry to check its contents.

## Optional Vercel Blob storage

For a Vercel deployment, connect a dedicated **private** Blob store to the project. Configure its `BLOB_READ_WRITE_TOKEN` in the deployment environment, set `STORAGE_DRIVER=blob`, and configure `AUTH_USERNAME`, `AUTH_PASSWORD`, and a fresh random `AUTH_SECRET` there. Redeploy and sign in over HTTPS. To transfer an existing local journal, export its ZIP and restore it in the hosted instance. Use a separate store and credentials for each person. Multi-user support is deferred pending decisions about authentication, data ownership, and isolation.

## Rename your journal

| What to change | Where to edit |
| --- | --- |
| Journal cover title and inscription | Edit the heading and paragraph in `components/JournalCover.tsx`. |
| Login heading and library name | Edit the headings or brand text in `app/login/page.tsx` and `components/Sidebar.tsx`. |
| Browser tab and Apple home-screen title | Edit `metadata.title` and `metadata.appleWebApp.title` in `app/layout.tsx`. |
| Installed app name | Edit `name` and `short_name` in `public/manifest.webmanifest`. |
| Branded restore message | Edit the missing-manifest error text in `components/RestoreDialog.tsx`. |
| Icons and illustrations | Replace the PNGs under `public/icons/` at their existing sizes: 192×192, 512×512, maskable 512×512, and Apple touch 180×180. Keep the maskable artwork centered with padding. The manifest and layout reference these paths. The inline logo lives in `components/Icons.tsx` and the cover illustration in `components/WindowPrint.tsx`. |

Rebuild, reload, and reinstall the app to check its launcher name and icon. Keep the storage path, object names, IndexedDB database name in `lib/client-db.ts`, and browser cache, lock, channel, and session identifiers stable across a cosmetic rename. Preserve the ZIP’s `manifest.json`, entry fields, and filename mapping in `lib/backup.ts` so existing backups restore.

## Contributions and license

See [CONTRIBUTING.md](CONTRIBUTING.md) for the checks and pull-request workflow. The [MIT license](LICENSE) permits using, modifying, redistributing, and selling copies, including renamed versions. Include the copyright and permission notice in copies or substantial portions. Dependencies retain their own licenses. The app uses Caprasimo, Figtree, and JetBrains Mono under the [bundled font licenses](public/licenses/).
