# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Ali Emre Kundak's (darciarch) portfolio, deployed as a Cloudflare Worker with static assets. There is no build step, no package.json, no framework, no tests and no linter: the files in `public/` are served exactly as written, and browsers load the JavaScript directly as ES modules.

## Commands

- `npx wrangler dev`: serves `public/` together with the Worker's `/api/*` routes on http://localhost:8787. A GitHub token in `.dev.vars` (`GITHUB_TOKEN=...`, gitignored) is optional and only raises the rate limit for `/api/repos`.
- `npx wrangler deploy`: deploys (config in `wrangler.jsonc`).
- `python3 -m http.server -d public 8000`: quick static preview without the Worker. Everything that needs `/api/*` then falls back or fails: the repository list keeps the copy written into the HTML, and the Python projects cannot fetch their source.
- `node --check <file>`: the only syntax check available for a JS file.

## Architecture

### Worker (`index.js`)
Answers only `/api/*`; every other path goes to `env.ASSETS` (`run_worker_first: ["/api/*"]`, unknown pages get `public/404.html`). Every route is cached in `caches.default`:
- `/api/repos`: the public, non-fork repositories of `darciarch` from the GitHub API.
- `/api/source/<repo>.zip`: the current source of a repository, for the projects that run Python in the browser. Only repos listed in `SOURCES` are allowed.
- `/api/candles?symbol=&range=&interval=`: price history from Yahoo Finance, falling back to Binance for `*-USD` crypto. Raptor uses it in place of yfinance.

### Shared frame (`public/js/bar.js`, `public/css/site.css`)
Every page has the same `<header class="bar deep">` containing `.home` and `.out`. `bar.js` builds the rest of the bar: the nav, the Projects dropdown, and the colour picker. On project pages it also adds the carpet edge under the bar and the previous and next project links. `public/js/projects.js` sets the order of the projects in the menu and in those links. To add a live project, add an entry there and create `public/live/<slug>/index.html` following an existing project page (same bar, `canvas.edge`, `header.title`, `section.stage`, `live.css`).

### Colours: five yarns per carpet
Every colour on the site is one of `--field`, `--deep`, `--light`, `--accent`, `--second`. They are defined in `site.css` once per carpet (`:root[data-carpet="indigo" | "weld" | "cochineal"]`, with madder as the default). Sections pick a band with `.deep` or `.light`, which remap `--bg`, `--ink` and `--hi`. Never hard-code a colour outside the five yarns.
- `carpets.js` (a classic script in `<head>`) applies the saved carpet from `localStorage` before the first paint.
- The colour picker in `bar.js` sets `data-carpet`, saves it, and dispatches a `dye` event on `document`.
- Canvases read the yarns with `getComputedStyle` and must repaint on `dye`; see the listener at the end of `home.js` and the `Edge` in `bar.js`. `traffic-sim.js` redraws every frame and picks up the change on its own. SVG charts (`chart.js`) use `var(--hi)` and need nothing.

### Home page (`public/index.html`, `css/home.css`, `js/home.js`)
- `scrolly.js` runs one `requestAnimationFrame` loop for everything tied to the scroll position. `track(el, update)` calls `update(rect, viewportHeight)` only while `el` is near the screen. `reveal(el)` adds the `seen` class once the element is in view, `words(el)` wraps each word in a span for the rising headlines, and `count(el)` counts a number up from zero.
- Motion respects `prefers-reduced-motion`. `home.js` adds the class `moving` to `<html>` only when motion is allowed, and every animated state needs a still end state for when it is absent.
- `loom.js`: `Loom` is the interactive carpet at the top. It is mirrored on both axes, so an edit stores only the distance from the centre. `Edge` is the border and fringe of the same carpet, used under the bar on project pages and as the footer fringe.
- Each project chapter has a large picture with a row of `.part` buttons under it. `partsOf()` lights up the current part and fills its progress line. The shell video drives its parts through `currentTime`. KnotVision and traffic use `takeTurns()`, which steps through the parts automatically while they are on screen and stops when a part is clicked.
- `traffic-sim.js` and `design.js` are shared with the live pages.

### Python projects running in the browser
`python.js` (`Python` class) → `py-worker.js` in a module Worker → Pyodide from jsDelivr (version pinned in `pyodide.js`). The worker loads the Pyodide packages and micropip wheels, unpacks `/api/source/<repo>.zip` into `/repo/<folder>`, sets the globals `REPO` and `ORIGIN`, and runs the page's `harness.py`. The page then calls harness functions by name: `await python.call("backtest", options)`.
- Each harness runs the upstream repository's code unchanged and patches only what cannot work in a browser.
- Raptor (`live/raptor/`) runs its whole Flask app. The service worker `live/raptor/app/sw.js` catches every request under `/live/raptor/app/`, posts it to the host page, and the page answers through the harness's `handle()` using Flask's test client. The service worker also rewrites the app's absolute URLs so they stay below that path. The harness replaces `yfinance` with `/api/candles` and switches SQLite's journal to memory.
- `bar.js` starts downloading Raptor's files (`warmRaptor()`) when the pointer rests on a link to `/live/raptor/`.

## Conventions

- Comments and copy are plain British English ("colours", "dye"), in full sentences, and say why rather than what.
- Use absolute asset paths (`/js/...`, `/css/...`), because the same modules are loaded from `/` and from `/live/<slug>/`.
- Fonts are self-hosted woff2 files in `public/fonts/`, with their licences in `LICENSES.txt`. Cache headers for the fonts, images and video are set in `public/_headers`.
