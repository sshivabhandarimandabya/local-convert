# Deploy LocalConvert Studio

LocalConvert Studio is a static site. It has no server, database, or environment variables. You can run it on your computer or publish it on a free HTTPS host.

## 1. Install the tools

You need:

- **Node.js 22 LTS** (minimum 20.19 or 22.12) and **npm**, which comes with Node.js. Get it from [nodejs.org](https://nodejs.org/).
- A tool to unzip the download (Windows, macOS, and most Linux desktops open `.zip` files by default).
- For online hosting: a free account on Vercel, Netlify, or GitHub.

Check your versions in a terminal:

```bash
node -v
npm -v
```

## 2. Run it locally

1. Download `localconvert-studio-1.0.0-source.zip` and unzip it. You get a folder named `localconvert-studio`.
2. Open a terminal in that folder.
3. Install the packages:

   ```bash
   npm install
   ```

   This also copies the FFmpeg engine (about 34 MB) into `public/ffmpeg/`, copies the RAR engine, and creates the app icons.
4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open <http://localhost:3000> in your browser. Press `Ctrl+C` in the terminal to stop it.

The development server is for editing. The service worker, offline mode, and app install are active only in the production build.

### Test the production build locally

```bash
npm run build
npm run preview
```

Open <http://localhost:3000>. This serves the same files you will upload online.

- Wait a few seconds for the "ready to work offline" toast. The first load caches about 40 MB.
- Test offline mode: open DevTools (F12) → **Network** → set **Offline** → reload the page. The studios still open.
- Test install: in Chrome or Edge, click the install icon in the address bar. It can take a moment to appear.
- Press `Ctrl+C` to stop the preview server.

If port 3000 is busy, use another port: `npm run dev -- --port 3001` or `npx vite preview --port 3001`.

## 3. Build the files for the web

```bash
npm run build
```

The site is written to `dist/`. Upload the **contents** of `dist/` (not the project folder). The prebuilt `localconvert-studio-site-dist.zip` already has `index.html` at its root, ready to upload.

`dist/` has 61 files and is about 41 MB. The largest file is `ffmpeg/ffmpeg-core.wasm` (34.7 MB, 33.1 MiB).

## 4. Publish online for free

You need HTTPS for the offline service worker and app install. All options below give you HTTPS for free.

### Option A: Vercel Drop (no Git, easiest)

Vercel's free Hobby plan allows files up to 100 MB and a drop up to 1 GB. It includes 100 GB of transfer per month. The Hobby plan is for personal, non-commercial projects.

1. Go to <https://vercel.com/drop> and sign in (or create a free account).
2. Drag `localconvert-studio-site-dist.zip` (or the unzipped `dist` folder) onto the page.
3. Choose your team, enter a project name such as `localconvert-studio`, and click **Deploy**.
4. Open the `https://<your-project>.vercel.app` link when it finishes.

The build includes `vercel.json` with the single-page-app rewrite. After deploy, open the live site, go to `/docforge`, and reload the page. If that returns 404, Vercel Drop did not apply the rewrite. In that case, import the full project from Git at <https://vercel.com/new> instead. Vercel detects Vite, serves `dist/`, and reads the `vercel.json` in the project root.

To publish a new build, run `npm run build` again and drop the new `dist` folder or zip on the project dashboard.

### Option B: Netlify with the CLI (free, handles the large FFmpeg file)

The Netlify Drop page warns that files over 10 MB may stall in the browser, and the FFmpeg engine is 34.7 MB. The Netlify CLI uploads large files reliably. The free plan is credit-based (300 credits a month, about 15 GB of transfer or 20 production deploys); check Netlify's pricing page for current limits.

1. In the project folder, build the site if you have not already:

   ```bash
   npm install
   npm run build
   ```

2. Log in. This opens your browser:

   ```bash
   npx netlify-cli login
   ```

3. Deploy the `dist` folder:

   ```bash
   npx netlify-cli deploy --prod --dir=dist
   ```

   On the first run, choose **Create & configure a new site**, pick your team, and accept or change the site name.
4. Netlify prints the live URL, such as `https://<your-site>.netlify.app`. Open it.

Netlify reads `dist/_redirects` (the single-page-app fallback) and `dist/_headers` (long cache for hashed assets, short cache for `index.html` and `sw.js`). To publish a new build, run `npm run build` and the deploy command again.

### Option C: GitHub Pages (free, public repository)

GitHub Pages gives 1 GB of site storage and a soft limit of 100 GB of transfer per month. Files can be up to 100 MB, so the 34.7 MB FFmpeg file fits. Use Git on your computer: the GitHub website upload form rejects files above 25 MiB.

The app expects to be served from the root of a domain (`/assets/...`, `/sw.js`). On GitHub Pages, use a repository named **`<your-username>.github.io`**, so the site URL is `https://<your-username>.github.io/`. A repository with any other name puts the site under `/<repo>/`, which breaks routes and the service worker unless you add a custom domain.

1. Create an **empty** public repository on GitHub named `<your-username>.github.io`. Do not tick **Add a README**, **Add .gitignore**, or **Choose a license**. Extra files in the new repository make the first push fail.
2. Build the site, then push the contents of `dist/` to the repository:

   ```bash
   npm install
   npm run build
   cd dist
   git init
   git add .
   git commit -m "Deploy LocalConvert Studio"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-username>.github.io.git
   git push -u origin main
   ```

   GitHub will ask you to sign in. Use a personal access token or GitHub CLI if Git asks for credentials.
3. On GitHub, open the repository → **Settings** → **Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, branch **main**, folder **/ (root)**, and click **Save**.
4. Wait one to two minutes, then open `https://<your-username>.github.io/`.

To publish a new build, run `npm run build`, then commit and push the changed files in `dist/`.

### Do not use Cloudflare Pages for this build

Cloudflare Pages limits each file to 25 MiB. `ffmpeg/ffmpeg-core.wasm` is 33.1 MiB, so the upload fails. Use one of the options above.

## 5. Check the live site

1. Open the HTTPS link on a computer and on a phone.
2. Open Universal Morph, DocForge, and PixelLab. Reload the page while on `/docforge` to confirm deep links work.
3. Wait for the "ready to work offline" toast. Turn on airplane mode, reload, and open a studio.
4. Install the app: use the install button in the desktop sidebar or mobile header when it appears, or the browser menu ("Install app" on desktop, "Add to Home Screen" on mobile).
5. To test an update, run `npm run build`, redeploy, and open the site in a tab that already has the old version. A notice says "A new version is ready." Click **Reload** after saving your work; reloading clears files kept only in the tab.

### If something fails

- **`npm install` or `npm run build` fails with a Node version error:** install Node.js 22 LTS and open a new terminal.
- **`git commit` asks for your name and email, or says "Author identity unknown":** run the two commands below once, then run `git commit` again:

  ```bash
  git config --global user.name "Your Name"
  git config --global user.email "you@example.com"
  ```

- **`git push` is rejected on GitHub Pages (non-fast-forward):** the repository was created with a README, license, or `.gitignore`. Create a new empty repository without those files, or pull its first commit and merge it before you push again.
- **Refreshing `/docforge` shows 404:** the SPA rewrite is missing. Use the included `_redirects` (Netlify), `vercel.json` (Vercel), or the root GitHub Pages setup above.
- **Offline mode or install does not appear:** open the site over `https://` (or `http://localhost:3000`), not a LAN IP or plain HTTP link. Wait for the first cache to finish.
- **Audio, video, or RAR tools fail after upload:** check that `dist/ffmpeg/ffmpeg-core.wasm` and `dist/unrar/unrar.wasm` were uploaded. Both are in the prebuilt `dist` zip.

## 6. License note

The app code is MIT. The bundled FFmpeg engine is GPL-2.0-or-later, and RAR extraction uses the UnRAR freeware terms. If you publish the site, read the license section in [README.md](README.md) and the in-app Privacy & licenses page.
