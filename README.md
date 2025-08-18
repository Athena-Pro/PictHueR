# PictHueR

Turn images into sound — an Image→Audio instrument built with Vite + React + TypeScript.

## Quickstart

1. Install dependencies:
   ```sh
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set `VITE_GEMINI_API_KEY`.
3. Start the dev server:
   ```sh
   npm run dev
   ```

## Live Demo

[View the demo](https://<username>.github.io/PictHueR/)

## Deploy

Push to `main` to build and deploy to GitHub Pages using the included workflow.
The action sets the proper `BASE_PATH` and copies `dist/index.html` to `dist/404.html` so SPA routes work.
