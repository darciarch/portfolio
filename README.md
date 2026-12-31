# Portfolio

Live at [aliemrekundak.xyz](https://aliemrekundak.xyz).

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
- **The Quickshell and Waybar pages** start a real Linux machine in the visitor's browser: Alpine Linux on a PC emulated by [v86](https://github.com/copy/v86), with the two projects on it as they are on GitHub. Hyprland needs a graphics card, so [sway](https://swaywm.org) manages the windows and answers in Hyprland's protocol. A machine resumes from a snapshot with its desktop already open, and fetches its disk in pieces as it reads them.
- **The two languages**, English and German, are chosen in the bar. The pages are written in English, and `public/js/de.js` holds the German for each text. Switching does not reload the page, so whatever runs in it keeps running.
- **The colours** come from four carpet palettes, each made of five yarns. The colour picker in the bar switches between them and every page, canvas and chart repaints to match.

## The Linux machine

The files of the machine are too large for the repository. `vm/build.sh` makes them from the sources in `vm/` and puts them in `public/vm/`. It needs Docker and Node 22.15 or newer. `vm/release.sh` then uploads them to the [release "machine"](https://github.com/darciarch/portfolio/releases/tag/machine), and every deploy takes the one named in `vm/release` from there. Without them the two pages show a picture instead.

## Licence

The code is released under the [MIT Licence](LICENSE).

The changes to sway, Quickshell and Waybar in `vm/` are patches to those projects and fall under their licences. The machine itself is made of the packages of Alpine Linux, each under its own licence.

The fonts in `public/fonts/` are not covered by it: each keeps its own licence, listed in [`public/fonts/LICENSES.txt`](public/fonts/LICENSES.txt).
