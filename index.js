// The pages are static files in public/. This Worker only answers /api/*:
//   /api/repos               the public repositories, straight from GitHub, with how many commits each has
//   /api/source/<repo>.zip   the current source of a Python project, run in the visitor's browser
//   /api/candles             daily or minute prices for the Raptor backtests

const OWNER = "darciarch";
const SOURCES = new Set(["KnotVision_v3", "Raptor-DCA-Engine", "dca-sp500-strategy"]);
const AGENT = { "User-Agent": "portfolio-site" };
const SPANS = { d: 86400, mo: 30.5 * 86400, y: 365.25 * 86400 };

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
        if (request.method !== "GET") return json({ error: "Only GET is supported" }, 405);

        const route = match(url, env);
        if (!route) return json({ error: "Not found" }, 404);

        const key = new Request(`${url.origin}/api/${route.key}`);
        const cached = await caches.default.match(key);
        if (cached) return cached;

        try {
            const response = await route.load();
            response.headers.set("Cache-Control", `public, max-age=${route.seconds}`);
            ctx.waitUntil(caches.default.put(key, response.clone()));
            return response;
        } catch (error) {
            console.error(route.key, error);
            return json({ error: error.message }, 502);
        }
    }
};

function match(url, env) {
    if (url.pathname === "/api/repos") {
        return { key: "repos", seconds: 1800, load: () => repos(env) };
    }

    const source = url.pathname.match(/^\/api\/source\/([\w-]+)\.zip$/);
    if (source && SOURCES.has(source[1])) {
        return { key: `source/${source[1]}`, seconds: 1800, load: () => archive(source[1]) };
    }

    if (url.pathname === "/api/candles") {
        const symbol = (url.searchParams.get("symbol") || "").toUpperCase();
        const range = (url.searchParams.get("range") || "1mo").match(/^(\d{1,4})(d|mo|y)$/);
        const interval = url.searchParams.get("interval") || "1d";
        if (!/^[A-Z0-9.^=-]{1,15}$/.test(symbol) || !range || !["1d", "1m"].includes(interval)) return null;
        return {
            key: `candles/${encodeURIComponent(symbol)}/${range[0]}/${interval}`,
            seconds: interval === "1d" ? 900 : 60,
            load: () => candles(symbol, range[1] * SPANS[range[2]], interval)
        };
    }
    return null;
}

async function repos(env) {
    const headers = { ...AGENT, Accept: "application/vnd.github+json" };
    if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    const list = (await getJson(`https://api.github.com/users/${OWNER}/repos?per_page=100&sort=pushed`, headers))
        .filter((repo) => !repo.private && !repo.fork);
    // A count that GitHub refuses is left out as null rather than failing the whole list
    const commits = await Promise.all(list.map((repo) => commitsIn(repo.name, headers).catch(() => null)));
    return json(list.map((repo, i) => ({
        name: repo.name,
        description: repo.description,
        language: repo.language,
        stars: repo.stargazers_count,
        pushed: repo.pushed_at,
        url: repo.html_url,
        commits: commits[i]
    })));
}

// The commits on a repository's default branch. GitHub has no field for it, so this asks for one commit per page:
// the link to the last page then says how many pages, and so how many commits, there are.
async function commitsIn(name, headers) {
    const response = await fetch(`https://api.github.com/repos/${OWNER}/${name}/commits?per_page=1`, { headers });
    if (response.status === 409) return 0; // GitHub's answer for a repository without any commits
    if (!response.ok) throw new Error(`api.github.com answered ${response.status} for ${name}`);
    const last = response.headers.get("Link")?.match(/[?&]page=(\d+)>; rel="last"/);
    if (!last) return (await response.json()).length;
    await response.body?.cancel();
    return Number(last[1]);
}

async function archive(name) {
    const response = await fetch(`https://codeload.github.com/${OWNER}/${name}/zip/HEAD`, { headers: AGENT });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${name}`);
    return new Response(response.body, { headers: { "Content-Type": "application/zip" } });
}

// [[seconds, open, high, low, close, volume], ...] adjusted for splits and dividends.
// Yahoo first, as in the original app; crypto falls back to Binance when Yahoo refuses.
async function candles(symbol, span, interval) {
    const end = Math.floor(Date.now() / 1000);
    const start = Math.floor(end - span);
    try {
        return json({ source: "Yahoo Finance", candles: await yahoo(symbol, start, end, interval) });
    } catch (error) {
        const coin = symbol.match(/^([A-Z0-9]+)-USD$/);
        if (!coin) throw error;
        return json({ source: "Binance", candles: await binance(`${coin[1]}USDT`, start, end, interval) });
    }
}

async function yahoo(symbol, start, end, interval) {
    const query = new URLSearchParams({ period1: start, period2: end, interval, events: "div,splits" });
    const data = await getJson(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`,
        { "User-Agent": "Mozilla/5.0" }
    );
    const result = data.chart?.result?.[0];
    if (!result?.timestamp?.length) throw new Error(`No prices for ${symbol}`);
    const quote = result.indicators.quote[0];
    const adjusted = result.indicators.adjclose?.[0]?.adjclose;
    return result.timestamp.flatMap((time, i) => {
        const close = quote.close[i];
        if (close == null) return [];
        const factor = adjusted?.[i] ? adjusted[i] / close : 1;
        const price = (value) => (value ?? close) * factor;
        return [[time, price(quote.open[i]), price(quote.high[i]), price(quote.low[i]), close * factor, quote.volume[i] ?? 0]];
    });
}

async function binance(symbol, start, end, interval) {
    const rows = [];
    let from = start * 1000;
    while (from < end * 1000 && rows.length < 5000) {
        const query = new URLSearchParams({ symbol, interval, startTime: from, limit: 1000 });
        const page = await getJson(`https://data-api.binance.vision/api/v3/klines?${query}`, AGENT);
        if (!page.length) break;
        rows.push(...page.map((row) => [row[0] / 1000, ...row.slice(1, 6).map(Number)]));
        from = page.at(-1)[6] + 1;
    }
    if (!rows.length) throw new Error(`No prices for ${symbol}`);
    return rows;
}

async function getJson(url, headers) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
    return response.json();
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8" }
    });
}
