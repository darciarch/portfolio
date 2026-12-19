# Portfolio

The personal portfolio of Ali Emre Kundak ([darciarch](https://github.com/darciarch)). Every project on it runs live in the browser, the Python ones included.

It is a Cloudflare Worker with static assets. There is no build step, no framework and no `package.json`: the files in `public/` are served exactly as written, and browsers load the JavaScript directly as ES modules.

## Projects

| Page | Project |
| --- | --- |
| `/live/shell/` | [Quickshell dotfiles](https://github.com/darciarch/darciarch-quickshell-dotfiles), a desktop shell for Hyprland |
| `/live/knotvision/` | [KnotVision](https://github.com/darciarch/KnotVision_v3), from a carpet design to a loom file |
| `/live/traffic/` | [Traffic simulation](https://github.com/darciarch/traffic-simulation), cars, a bike and one fuel station |
| `/live/raptor/` | [Raptor DCA Engine](https://github.com/darciarch/Raptor-DCA-Engine), backtests for DCA and grid strategies |
| `/live/dca/` | [S&P 500 DCA strategy](https://github.com/darciarch/dca-sp500-strategy), does buying the dip pay off? |
| `/live/crypto/` | [Crypto tracker](https://github.com/darciarch/crypto-tracker), live prices for any Binance pair |
| `/live/waybar/` | [Waybar config](https://github.com/darciarch/Waybar-Config), the status bar before the shell |

## How it works

- **The Worker** (`index.js`) answers only `/api/*` and hands every other path to the static files in `public/`. It serves the list of public repositories from the GitHub API, with how many commits each has, the source of the Python projects as a zip, and price history from Yahoo Finance with Binance as a fallback for crypto. Every answer is cached.
- **The Python projects** run in a Web Worker on [Pyodide](https://pyodide.org). The page downloads the project's current source from its own repository and runs it unchanged, patching only what cannot work in a browser. Raptor runs its whole Flask app behind a service worker.
- **The colours** come from four carpet palettes, each made of five yarns. The colour picker in the bar switches between them and every page, canvas and chart repaints to match.

## Running it locally

You need [Node.js](https://nodejs.org) for Wrangler, Cloudflare's command-line tool.

```sh
npx wrangler dev
```

This serves the site and the `/api/*` routes on http://localhost:8787. A GitHub token is optional and only raises the rate limit for the repository list: put `GITHUB_TOKEN=...` in a `.dev.vars` file, which git ignores.

For a quick look without the Worker:

```sh
python3 -m http.server -d public 8000
```

Open the home page at http://localhost:8000/home.html: on Cloudflare it is served at `/home`, and `/` leads there. The pages work, but anything that needs `/api/*` does not: the repository list keeps the copy written into the HTML, and the Python projects cannot fetch their source.

## Deploying

```sh
npx wrangler deploy
```

The configuration is in `wrangler.jsonc`.

## Licence

The code is released under the [MIT Licence](LICENSE).

The fonts in `public/fonts/` are not covered by it: each keeps its own licence, listed in [`public/fonts/LICENSES.txt`](public/fonts/LICENSES.txt).
