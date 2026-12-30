<<<<<<< HEAD
# LocalConvert Studio

One private, local-first file workshop in the browser. LocalConvert Studio combines three tools that used to live apart:

- **Universal Morph** — convert images, documents, spreadsheets, audio, video frames, code, and archives. Smart defaults suggest the output format from the input file.
- **DocForge Editor** — open a PDF, Word document, Markdown/HTML/text file, CSV/XLSX grid, or image; edit text and layout directly on the page; annotate PDFs; export a fresh PDF, HTML, spreadsheet, or JSON.
- **PixelLab Ultimate** — 26 PDF and image tools, including a visual page board for merging PDFs, an images-to-PDF board, three-mode PDF compression with a live size estimate, a draw/type/upload signature pad, watermarking, batch image resizing, and a favicon kit.

Everything runs in the tab. There is no backend, no account, no analytics, and no upload endpoint. Files live in browser memory until you close or reload the tab; the only thing stored on disk is the installable app shell and its bundled engines.

## Screenshots

| Dashboard | DocForge editor |
| --- | --- |
| ![Dashboard with drop zone and smart suggestions](docs/screenshots/dashboard.webp) | ![DocForge sample document with editable layers](docs/screenshots/docforge-editor.webp) |
| **Universal Morph** | **PixelLab page board** |
| ![Image conversion with live preview](docs/screenshots/morph-image.webp) | ![Merge PDFs visual page manager](docs/screenshots/pixellab-merge.webp) |
| **DocForge with a PDF text layer** | **DocForge on a phone** |
| ![PDF text rebuilt as editable blocks](docs/screenshots/docforge-pdf-edit.webp) | ![Mobile DocForge editor](docs/screenshots/mobile-docforge.webp) |

More captures live in [`docs/screenshots`](docs/screenshots): the full [dashboard with four suggested files](docs/screenshots/dashboard-suggestions.webp) and the [PixelLab tool catalog](docs/screenshots/pixellab-catalog.webp).

## Quick start

Requirements: Node.js 20.19 or newer (or 22.12+) and npm.

```bash
npm install        # also copies the FFmpeg core and generates PWA icons
npm run dev        # dev server on http://localhost:3000
npm run build      # type-check, bundle, and precache the PWA
npm run preview    # serve dist/ on http://localhost:3000
npm run typecheck  # TypeScript only
```

`npm install` runs `scripts/copy-ffmpeg-core.mjs` (copies the local FFmpeg WebAssembly build into `public/ffmpeg/`) and `scripts/generate-icons.mjs` (writes the PWA icons from `public/icon.svg` using `sharp`).

## Build, deploy, and updates

`npm run build` writes a static site to `dist/`. Production notes:

- Serve `dist/` over HTTPS at the domain root. The app routes use History API paths (`/docforge`, `/pixellab/watermark`), so the host must return `index.html` for unknown paths. `public/_redirects` contains the Netlify-style rule `/* /index.html 200` and is copied to `dist/`; `vercel.json` (repo root and `public/`, kept identical) adds the same single-page-app rewrite for Vercel. Add the same rewrite on other hosts.
- Keep `index.html` and `sw.js` on a short cache lifetime so browsers see new builds quickly. Hashed files under `assets/` can be cached for a long time. `public/_headers` sets these cache headers for Netlify-style hosts and is copied to `dist/`.
- Step-by-step instructions for local setup and free online hosting (Vercel Drop, Netlify CLI, GitHub Pages) are in [DEPLOY.md](DEPLOY.md).
- The first visit loads a small entry bundle (about 75 KB gzipped). DocForge, Universal Morph, and PixelLab load as separate chunks on first use, and the service worker precaches every chunk and takes control on first install. After the first visit finishes caching, every studio opens offline without a reload.
- The service worker never swaps files underneath an open tab. When a new build is ready, a notice offers a **Reload** button. Open edits and running jobs stay untouched until the user accepts.
- `npm run preview` is for local checks only. Use a static host or reverse proxy for real traffic.

The build output is self-contained. It has no server code, no environment variables, and no third-party runtime URLs.

## Browser support

Use a current browser: recent Chrome, Edge, Firefox, or Safari on desktop, tablet, or phone.

The PDF engine is `pdfjs-dist` 6, which needs newer JavaScript built-ins in its worker. Chromium 131 and older fail when opening a PDF. Newer builds, such as Chromium 161 used during verification, work. Image work runs in a module Worker with `OffscreenCanvas`; audio and video use WebAssembly.

## How local processing works

- **Image worker** — `src/workers/image.worker.ts` does resize, crop, rotate, filters, pixelation, borders, contact sheets, favicon sets, and format conversion with `OffscreenCanvas` / `createImageBitmap`. Previews use the same worker and settings as the export, so the preview matches the saved file.
- **PDF** — `pdf-lib` builds, merges, splits, signs, watermarks, and rewrites PDFs; `pdf.js` renders previews, extracts text, and backs the DocForge PDF text layer.
- **Audio and video** — `@ffmpeg/ffmpeg` runs a single-thread WebAssembly build served from this app's own origin (`/ffmpeg/`). Nothing is fetched from a CDN. The roughly 34 MB core is cached with the app shell during the first visit, so audio and video jobs start from local storage and work offline. Loudness leveling uses EBU R128 (`-16 LUFS`).
- **Archives** — `@zip.js/zip.js` extracts and creates ZIP files, including AES-256 passwords; `node-unrar-js` extracts RAR archives locally through `public/unrar/unrar.wasm`; TAR is handled in-app.
- **Code formatting** — Prettier formats supported source files before export; highlight.js renders the syntax-colored preview.
- **Queue** — a Zustand store keeps every job for the current tab. One drawer shows combined progress and per-job status; finished jobs expose "Save" links and appear under Recent exports. Reloading clears the queue on purpose.

## Modules

### Universal Morph (`/morph`)

- **Images**: PNG, JPG, WebP, GIF, BMP, AVIF input and PNG/JPG/WebP/AVIF output with quality control and live output preview.
- **Documents**: PDF, DOCX, Markdown, HTML, and text. Outputs adapt to the input: DOCX, Markdown, and HTML can become PDF, HTML, Markdown, or plain text; PDF extracts to text. Remote images in Markdown or HTML are replaced by a plain-text notice and never fetched; embedded data images stay.
- **Spreadsheets**: CSV, TSV, and XLSX convert to XLSX, CSV, JSON, or TSV, with a cell preview.
- **Audio**: MP3, WAV, OGG, M4A, FLAC, AAC, and OPUS input; MP3, WAV, or OGG output; bitrate selection (128–320k); optional volume leveling to −16 LUFS.
- **Video**: extract a PNG or JPG frame at a chosen second, or pull the soundtrack as MP3, WAV, or OGG.
- **Code**: format with Prettier, inspect the highlighted result, export source or a standalone HTML view, or copy the result.
- **Archives**: unpack ZIP, RAR, or TAR; inspect the contents; repack as ZIP (optionally AES-256 encrypted) or TAR. Encrypted ZIP/RAR files open with a password. RAR is extract-only.

### DocForge (`/docforge`)

- Load PDF, DOCX, Markdown, HTML, TXT, CSV, TSV, XLSX, or an image, or start from the sample document.
- **WYSIWYG editor**: each page is a logical 720 px sheet with movable, resizable text and image blocks. Edit text in place, drag blocks by their handle, change font family, size, weight, color, alignment, and line height in the inspector, add text blocks, add image blocks, and add blank pages. Pages grow when content overflows.
- **PDF modes**: *Rebuild text* turns the PDF text layer into editable blocks; *Annotate original* keeps the original page image and puts annotations on top. Both export a PDF that carries your edits forward.
- **Annotations**: highlight, draw ink strokes, and pin sticky notes. Marks are drawn on the page and carried into the PDF export.
- **Page thumbnails**: a sidebar for multi-page documents, plus a button to add blank pages; undo and redo for edits.
- **CSV/XLSX grid editor**: edit cells in a spreadsheet grid, add rows and columns, paste TSV blocks, then export XLSX, CSV, or JSON.
- **Exports**: PDF and a self-contained HTML file from the document editor; all exports go through the shared queue.

### PixelLab Ultimate (`/pixellab`)

26 tools in four groups. Image tools and PDF compression update a live preview, the page-board tools show page cards, and the remaining PDF tools show a first-page preview. Every tool exports through the shared queue:

| Group | Tools |
| --- | --- |
| Organize | Merge PDFs, Split PDF, Extract PDF pages, Delete PDF pages, Rotate PDF, Images to PDF |
| Optimize | Compress PDF, Compress images, Resize images |
| Convert | PDF to images, PDF to text, Convert images, Image to data URI, Favicon kit, Contact sheet, Split image grid |
| Edit | Crop PDF margins, Add page numbers, PDF metadata, Watermark, Sign PDF, Crop image, Rotate & flip images, Image filters, Add border & frame, Pixelate image |

Highlights:

- **Visual page manager** for Merge PDFs and Images to PDF: page cards or image cards can be dragged or moved with arrows, and pages can be removed individually. Page previews are rendered locally.
- **Compress PDF**: choose *Small size* (100 dpi JPEG pages), *Balanced* (144 dpi JPEG pages), or *Lossless* (structural rebuild that keeps text and vectors), and watch a live size estimate sampled from the first and last pages. Small size and Balanced flatten pages to JPEG and remove selectable text. If a mode would make a tiny PDF larger, the estimate says so.
- **Signature pad**: draw with the pointer, type a name rendered in the bundled Caveat handwriting face, or upload a signature image. Pick pages and position for PDFs, or add the signature to images. Signatures bake to transparent PNGs before placement.
- **Watermark**: text or image watermark with placement, opacity, rotation, size, color, and tiling controls. Image watermarks preview live; PDF watermarks show a live page-1 overlay that follows the settings.
- **Batch resizing**: resize by percentage or exact pixels with aspect-ratio lock; previews update through the image worker.

## Project structure

```text
.
├── index.html
├── DEPLOY.md                   Local setup and free online hosting steps
├── package.json
├── vercel.json                 SPA rewrite for Vercel when the repo is imported from Git
├── vite.config.ts              Vite, React, Tailwind v4, PWA manifest and Workbox precache
├── scripts/
│   ├── copy-ffmpeg-core.mjs    Copies FFmpeg wasm into public/ffmpeg on install
│   └── generate-icons.mjs      Generates PWA icons from public/icon.svg
├── public/
│   ├── _redirects              SPA fallback rule for Netlify-style static hosts
│   ├── _headers                Cache headers for index.html, sw.js, and hashed assets
│   ├── vercel.json             SPA rewrite copied into dist/ for Vercel Drop
│   ├── ffmpeg/                 Local FFmpeg core (generated by postinstall)
│   ├── unrar/unrar.wasm        Lazy-loaded RAR extractor
│   └── icons, favicon, manifest assets
└── src/
    ├── main.tsx                Entry, fonts, error boundary
    ├── App.tsx                 Routes, lazy studio chunks, loading fallback
    ├── index.css               Tailwind theme, glass surfaces, motion
    ├── pages/
    │   ├── Dashboard.tsx       Unified drop hub and smart suggestions
    │   ├── MorphPage.tsx       Universal Morph workbench
    │   ├── PixelLabPage.tsx    Tool catalog and tool routes
    │   └── PrivacyPage.tsx     Local-only details and dependency licenses
    ├── features/
    │   ├── docforge/           DocForge loaders, editors, exporters, types
    │   └── pixellab/           Tool workbench, previews, page managers, signature pad, option forms
    ├── components/             AppShell, error boundary, service-worker notices, queue drawer, toasts, drop orbit, shared UI
    ├── hooks/                  Image preview worker hook, PWA install hook
    ├── lib/                    Engines: image, PDF, PDF tools, documents, spreadsheets, audio, code, archives, Morph, tool catalog, suggestions
    ├── store/                  Zustand job queue and toast stores
    └── workers/image.worker.ts OffscreenCanvas image engine
```

Routes: `/` dashboard, `/morph`, `/docforge`, `/pixellab`, `/pixellab/:toolId`, `/privacy`. Unknown paths return to the dashboard.

## Privacy and offline use

- No fetch calls to third-party services, no telemetry, no cookies, no accounts.
- Remote images inside Markdown and HTML documents are not loaded. Preview and export replace them with a short plain-text notice; only embedded data images are kept. DocForge treats them the same way.
- Files, edits, signatures, and passwords stay in page memory. The queue is not persisted.
- `vite-plugin-pwa` precaches the app shell, route chunks, fonts, PDF engine, image worker, FFmpeg core, and RAR extractor (about 40 MB across 56 precache entries), so the app and its engines work offline after the first visit. A toast confirms when the app is ready to run offline. When the browser offers installation, an install button appears in the desktop sidebar and in the mobile header.
- Updates use a waiting service worker: a new build shows a notice with a Reload button instead of reloading mid-edit. Reloading starts a fresh session and clears files kept only in the tab, so save finished files first. Old chunks stay cached until the user accepts the update.
- Clearing the site data or closing the tab removes all working files.

## Known limits

- Large files are bounded by available browser memory; there is no streaming pipeline for multi-gigabyte media.
- The first visit caches roughly 34 MB of FFmpeg WebAssembly along with the rest of the app (about 40 MB total). Audio conversion and video extraction are intentionally simple: conversion, loudness leveling, frames, and soundtracks.
- PDF compression is not OCR. *Small size* and *Balanced* rasterize pages to JPEG, so selectable text is lost; *Lossless* rebuilds the PDF structure and keeps text and vectors, but a very small or already optimized PDF may not shrink. The live estimate warns you before you run it.
- Scanned PDFs have no text layer; use *Annotate original* in DocForge or the image tools in PixelLab for those.
- TAR has no password support. RAR files can be extracted, not created.

## License and third-party terms

The project's own code is released under the [MIT License](LICENSE).

Most dependencies are permissive: MIT (React, React Router, Zustand, pdf-lib, JSZip, marked, Turndown, Prettier, Vite, lucide-react under ISC), Apache-2.0 (pdf.js, sharp), BSD-2-Clause (mammoth), BSD-3-Clause (@zip.js/zip.js, highlight.js), Apache-2.0 / MPL-2.0 dual (DOMPurify, used under Apache-2.0), and SIL OFL 1.1 for the bundled fonts (Bricolage Grotesque, Manrope, JetBrains Mono, Caveat).

**Two bundled components are not permissive and are called out on purpose:**

- **`@ffmpeg/core` (FFmpeg WebAssembly core)** is **GPL-2.0-or-later**; it is compiled with `--enable-gpl` and includes GPL codecs. The `@ffmpeg/ffmpeg` and `@ffmpeg/util` wrappers are MIT. It powers audio conversion and video extraction. If you redistribute a built copy of this app, comply with GPL-2.0-or-later for that component and make its corresponding source available (see the [ffmpeg.wasm project](https://github.com/ffmpegwasm/ffmpeg.wasm)).
- **UnRAR extraction** inside `node-unrar-js` is under the **UnRAR freeware terms**, not an OSI-approved license. The wrapper is MIT. It is used only to extract RAR files, never to create them; do not use it to build a RAR compressor.

If your distribution must contain only permissive licenses, remove the audio/video features (FFmpeg core) and RAR extraction (UnRAR wasm) from your build. Everything else stays under permissive terms.

See the in-app Privacy & licenses page (`/privacy`) for the same table, and each package's own LICENSE file for exact terms.
=======
# local-convert
>>>>>>> a25de39e041dd5b99a40d99c13a0353299f356b7
