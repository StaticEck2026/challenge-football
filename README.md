# NFL Challenge in the browser

This folder is a complete static website: the game runs entirely in the visitor's browser
(Python compiled to WebAssembly by Pyodide). There is no server-side code, so any static
host works.

## Try it locally

```bash
python3 serve.py          # then open http://localhost:8000
```

## Put it online

Upload the whole folder, keeping its layout, to any static host:

- **Netlify, Cloudflare Pages:** drag the folder in (or point the site at it). The `_headers`
  file sets the two headers the game needs.
- **GitHub Pages, S3, any plain web server:** upload as is. These hosts cannot send the
  headers, so `coi-sw.js` (a service worker) adds them; the page reloads itself once on the
  first visit to switch it on. The site must be served over HTTPS.
- **Your own nginx/Apache:** better still, send the headers yourself on every file:

  ```
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  ```

  and serve `.wasm` as `application/wasm` and `.mjs` as `text/javascript`.

Why the headers: the game runs in a background thread and reads your keys from memory it
shares with the page, which browsers allow only on "cross-origin isolated" pages.

The download is about 15 MB the first time (most of it is Python itself); the browser
caches it after that. Leagues, seasons and statistics are saved in the visitor's browser
(IndexedDB), separately for each visitor.

## The modern look

The page shows the game in a modern 16:9 style by default (`modern.js`, with the Inter
fonts in `fonts/`, under the SIL Open Font License). **Classic look** (or Ctrl+L) switches
to the original 1989 picture; the choice is remembered in the browser.

## Requirements

A desktop browser from the last few years (Chrome, Edge, Firefox, Safari) and a keyboard.
Phones and tablets load the game but have no way to type its keys.

## Before you make it public

The site contains NFL Challenge's original data files and code derived from the game
(`nfl_challenge.zip`). The game is still under copyright (XOR Corporation, 1989). Putting
it on a public website distributes it, which needs the rights holder's permission. For
personal use, keep it on your own machine or behind a password (for example Netlify's or
Cloudflare Access's password protection).
