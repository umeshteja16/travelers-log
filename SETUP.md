# Set up your own Traveler’s Log

Start with a local journal. If you want to open it from another device, the remaining steps put the app code in your GitHub account and the journal entries in a dedicated private Vercel Blob store. Each deployment serves one person.

## Give the setup to a coding agent

Open this repository in your coding agent and paste the following. Replace the bracketed choices or ask the agent to walk you through them.

> Follow SETUP.md for my own copy. My journal name is [name or keep Traveler’s Log]. I want [local only / GitHub and Vercel]. My GitHub destination is [owner/repository, private or public] and my Vercel team is [team]. Inspect my current folder and remotes first. Reuse completed steps and preserve my existing changes, journal and credentials. Run the local setup and checks, then customize the display name. For the hosted option, confirm the target accounts and visibility with me before the first push or deployment. Guide me through any account sign-ins and let me enter secrets privately in my editor, password manager or Vercel dashboard. Use sample data for verification. Finish with the local address, any repository and deployment URLs, the deployed commit, checks that passed, and anything I still need to do.

## 1. Open a working copy and save a note

Install Git and Node.js 24 with npm. In a terminal, check that `git --version`, `node --version`, and `npm --version` work. Follow [Start a local journal](README.md#start-a-local-journal) to clone, install, configure the login, and save a sample note. If you already have a checkout, start with `npm ci` inside it. Keep an existing `.env.local` when resuming setup. The sample configuration selects local disk storage.

For a local-only setup, you can stop after the note survives a reload. Use **Library tools → Download ZIP backup** to keep a portable copy.

## 2. Personalize and check the app

Use the [rename table](README.md#rename-your-journal) to update the cover, login screen, sidebar, browser tab and installed app name. Keep the internal storage names and ZIP format intact. Retain the MIT notice and font licenses. Restart the app and check the cover and browser title. Run the [contributor checks](CONTRIBUTING.md), including the production build.

## 3. Push the code to your GitHub account

1. In GitHub, select **New repository**, choose your account and a name, and choose the visibility you want. **Private** is a good default for a personal copy. Leave README, license and gitignore initialization unchecked so the new repository is empty. Copy its HTTPS URL.
2. In your local checkout run `git remote -v`, `git branch --show-current` and `git status --short`. A fresh clone has the original project as `origin`. In that case, keep it as a reference with `git remote rename origin upstream`, then run `git remote add origin YOUR_REPOSITORY_URL`, replacing the placeholder with the copied URL. If `origin` already points to your own repository, keep it. Inspect any other existing remote or destination history before changing it.
3. Stage only the files you customized, for example `git add -- components/JournalCover.tsx`. Run `git diff --cached --name-only` and `git diff --cached` to review them. Keep credentials, journal files and backups on your device. Commit staged edits with `git commit -m "Personalize journal branding"`. An unchanged clone is already committed.
4. On the fresh clone’s `main` branch, run `git remote get-url --push origin` and confirm your own destination. Run `git push -u origin main` and complete GitHub’s sign-in prompt. If Git rejects the push because the destination has work, inspect that repository before continuing. Open your GitHub repository and compare its latest commit with `git rev-parse HEAD`.

## 4. Import the project into Vercel

Sign in to Vercel, select the intended team, and choose **Add New → Project**. Connect GitHub, grant access to your copy, and import it. Use the repository root, the **Next.js** framework preset, Node.js **24.x**, and the default build and output settings. Select `main` as the production branch. [Vercel’s GitHub guide](https://vercel.com/docs/git/vercel-for-github)

Set the following environment variables for **Production**. You can enter them during import or under **Project Settings → Environment Variables**. Generate the password and signing key privately in your password manager. Keep them separate from the local journal’s credentials.

| Variable | Production value |
| --- | --- |
| `STORAGE_DRIVER` | `blob` |
| `AUTH_USERNAME` | The username you will enter on the journal login screen |
| `AUTH_PASSWORD` | A unique generated password, saved in your password manager |
| `AUTH_SECRET` | A separate random signing key, for example 64 randomly generated hexadecimal characters |
| `BLOB_READ_WRITE_TOKEN` | The private store credential for this project, connected in the next step |

Choose **Deploy** to create the project. Complete the storage connection and redeploy before using the journal. Keep production credentials scoped to Production. If you enable functional previews, give them a separate private store and disposable login credentials. [Vercel environment variables](https://vercel.com/docs/environment-variables)

## 5. Connect private storage and verify the deployment

1. In the project’s **Storage** tab, create a **Blob** store, choose **Private** access, and give it a recognizable name. Connect the store to the intended project and Production environment. Review the store’s access setting and connection before saving any notes. [Private Blob setup](https://vercel.com/docs/vercel-blob/private-storage)
2. In the project environment settings, check for the name `BLOB_READ_WRITE_TOKEN`. For this app’s locked SDK, if the connection did not add the variable, use the private store’s read-write token from its settings and enter it directly as a sensitive Production variable. Keep the token out of source files, terminal output, and chat. [Blob SDK authentication](https://vercel.com/docs/vercel-blob/using-blob-sdk)
3. Under **Deployments**, redeploy the latest production commit. Wait for **Ready**. Open the production HTTPS domain in a fresh browser profile. Sign in, create a sample Markdown note, and wait for **Saved**. Open the same domain in another fresh profile, sign in and reopen the note. This checks server persistence independently of the first browser’s cache.
4. Expand **Library tools** and download a sample ZIP. To bring over an existing local journal, export it locally, then choose **Import files or restore ZIP** in the hosted journal. Review the preview and verify the restored contents before relying on the hosted copy. [Backup and restore](README.md#back-up-and-restore)

If login fails, check the Production username and password and redeploy after editing them. If login works but saving fails, check the private store connection, token scope and `STORAGE_DRIVER`. If a note seems missing, check the domain and deployment environment before changing any storage settings. Future pushes to the connected production branch trigger a new deployment.

## Optional pull-request reviews

CodeRabbit reviews changes to the source repository. Enabling it is a separate repository-owner step after the first push. Follow the [maintainer setup](CONTRIBUTING.md#enable-coderabbit-after-the-first-push) if you want reviews on your copy.
