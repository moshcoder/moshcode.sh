import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/server.mjs';
import { POSTS } from '../src/posts.mjs';
import { parseCommands, extractTable } from '../scripts/sync-commands.mjs';
import { buildPricing, parsePacks, parseChannelCost, parseSignupBonus, parseBuyPath } from '../scripts/sync-pricing.mjs';
import { buys, paidTiers, usd } from '../src/site.mjs';

const COMMANDS = JSON.parse(readFileSync(new URL('../data/commands.json', import.meta.url), 'utf8'));
const PRICING = JSON.parse(readFileSync(new URL('../data/pricing.json', import.meta.url), 'utf8'));

/** Boots the app on an ephemeral port for one request. */
async function get(path, { redirect = 'manual' } = {}) {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { redirect });
    return { status: res.status, headers: res.headers, body: await res.text() };
  } finally {
    server.close();
  }
}

test('healthz reports ok and the command count', async () => {
  const res = await get('/healthz');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.status, 'ok');
  assert.equal(body.commands, COMMANDS.commands.length);
});

test('home page renders the install line and every engine', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.match(res.body, /curl -fsSL https:\/\/moshcode\.sh\/install\.sh \| sh/);
  assert.match(res.body, /<link rel="canonical" href="https:\/\/moshcode\.sh\/">/);
  for (const engine of ['opencode', 'claude', 'codex', 'kimi', 'openagents'])
    assert.match(res.body, new RegExp(`<code>${engine}</code>`));
});

test('home page states the real command count', async () => {
  const res = await get('/');
  assert.match(res.body, new RegExp(`All ${COMMANDS.commands.length} commands`));
  // The stats strip too: it said 51 while the table had 54.
  assert.match(
    res.body,
    new RegExp(`<strong>${COMMANDS.commands.length}</strong><span>commands`),
  );
});

test('commands page lists every command exactly once', async () => {
  const res = await get('/commands');
  assert.equal(res.status, 200);
  for (const command of COMMANDS.commands) {
    const hits = res.body.split(`moshcode ${command.name}</code>`).length - 1;
    assert.equal(hits, 1, `${command.name} appeared ${hits} times`);
  }
});

test('install.sh redirects to the canonical installer, never serves a copy', async () => {
  const res = await get('/install.sh');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://moshcoding.com/install.sh');
});

test('llms.txt is plain text and carries the commands', async () => {
  const res = await get('/llms.txt');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.match(res.body, /moshcode swarm/);
});

test('robots and sitemap point at the canonical host', async () => {
  const robots = await get('/robots.txt');
  assert.match(robots.body, /Sitemap: https:\/\/moshcode\.sh\/sitemap\.xml/);
  const sitemap = await get('/sitemap.xml');
  assert.match(sitemap.body, /<loc>https:\/\/moshcode\.sh\/commands<\/loc>/);
});

test('unknown paths 404 with the styled page', async () => {
  const res = await get('/nope');
  assert.equal(res.status, 404);
  assert.match(res.body, /Nothing at that name/);
});

test('security headers are set on every response', async () => {
  const res = await get('/');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('terminal content is escaped, not injected', async () => {
  const res = await get('/');
  assert.match(res.body, /show &lt;n&gt;/);
  assert.doesNotMatch(res.body, /<n>/);
});

test('the command parser reads the README block the CLI generates', () => {
  const table = extractTable(`x
<!-- COMMANDS:START -->
| command | group | what it does |
|---|---|---|
| \`moshcode ps\` <br>\`where\` | system | show things |
<!-- COMMANDS:END -->
y`);
  const parsed = parseCommands(table);
  assert.deepEqual(parsed, [
    { name: 'ps', aliases: ['where'], group: 'system', summary: 'show things' },
  ]);
});

test('blog index lists the post and links the feed', async () => {
  const res = await get('/blog');
  assert.equal(res.status, 200);
  assert.match(res.body, /<link rel="canonical" href="https:\/\/moshcode\.sh\/blog">/);
  for (const post of POSTS) assert.match(res.body, new RegExp(`/blog/${post.slug}`));
  assert.match(res.body, /application\/rss\+xml/);
});

test('every post renders with a canonical url and its own schema', async () => {
  for (const post of POSTS) {
    const res = await get(`/blog/${post.slug}`);
    assert.equal(res.status, 200);
    assert.match(res.body, new RegExp(`<link rel="canonical" href="https://moshcode.sh/blog/${post.slug}">`));
    assert.match(res.body, /"@type":"BlogPosting"/);
  }
});

test('the feed is rss, not a post lookup', async () => {
  const res = await get('/blog/rss.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/rss\+xml/);
  assert.match(res.body, /<rss version="2.0"/);
  for (const post of POSTS)
    assert.match(res.body, new RegExp(`<link>https://moshcode.sh/blog/${post.slug}</link>`));
});

test('an unknown post slug 404s instead of rendering an empty page', async () => {
  const res = await get('/blog/no-such-post');
  assert.equal(res.status, 404);
  assert.match(res.body, /Nothing at that name/);
});

test('the sitemap carries the blog index and every post', async () => {
  const res = await get('/sitemap.xml');
  assert.match(res.body, /<loc>https:\/\/moshcode\.sh\/blog<\/loc>/);
  for (const post of POSTS)
    assert.match(res.body, new RegExp(`<loc>https://moshcode.sh/blog/${post.slug}</loc>`));
});

test('the nav reaches the Moshpit Manager from every page', async () => {
  for (const path of ['/', '/commands', '/blog']) {
    const res = await get(path);
    assert.match(res.body, /href="https:\/\/app\.moshcode\.sh\/pit"/);
    assert.match(res.body, /href="\/blog"/);
  }
});

test('nav section links are absolute, so they work off the home page', async () => {
  const res = await get('/commands');
  assert.match(res.body, /href="\/#herd"/);
  assert.doesNotMatch(res.body, /href="#herd"/);
});

test('the homepage and the pricing page carry no ad unit', async () => {
  for (const path of ['/', '/pricing']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(res.body, /api\/ads\/frame|data-cp-ad/, path);
  }
});

test('every other public page carries exactly one CrawlProof ad frame, allowed by the CSP', async () => {
  for (const path of ['/commands', '/blog']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    const frames = res.body.match(/crawlproof\.com\/api\/ads\/frame\?slot=71955dcb-8cb9-46fe-8df5-e870d973a8e2&amp;format=text_link/g) ?? [];
    assert.equal(frames.length, 1, `${path} has one ad frame`);
    assert.match(res.headers.get('content-security-policy'), /frame-src https:\/\/crawlproof\.com/);
  }
});

test('home page server-renders the Profullstack webring row', async () => {
  const res = await get('/');
  // The ring verifier reads raw HTML and never runs script.
  assert.match(res.body, /rssamplifier\.com\/ring\/profullstack/);
  assert.doesNotMatch(res.body, /<!--pfs-footer-->/);
});

test('legal pages render without an ad, and the footer links them', async () => {
  for (const [path, heading] of [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service']]) {
    const res = await get(path);
    assert.equal(res.status, 200);
    assert.match(res.body, new RegExp(`<h1>${heading}</h1>`));
    assert.match(res.body, new RegExp(`<title>${heading}`));
    assert.match(res.body, /Effective date: November 11, 2026/);
    assert.doesNotMatch(res.body, /cp-ad/);
    assert.doesNotMatch(res.body.replace(/<footer[\s\S]*$/, ''), /[–—]/);
  }
  assert.match((await get('/privacy')).body, /app\.moshcode\.sh\/mcp/);
  const home = await get('/');
  assert.match(home.body, /href="\/privacy"/);
  assert.match(home.body, /href="\/terms"/);
});

// ── pricing ─────────────────────────────────────────────────────────

const count = (n) => n.toLocaleString('en-US');

test('pricing page answers a signed-out visitor with every pack, its price and what it buys', async () => {
  const res = await get('/pricing');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.body, /<link rel="canonical" href="https:\/\/moshcode\.sh\/pricing">/);
  assert.ok(PRICING.packs.length > 0);
  for (const pack of PRICING.packs) {
    const row = res.body.split(`<tr id="pack-${pack.id}">`)[1]?.split('</tr>')[0];
    assert.ok(row, `${pack.id} has a row`);
    assert.ok(row.includes(`<td class="price">${usd(pack.usd)}</td>`), `${pack.id} shows ${usd(pack.usd)}`);
    assert.ok(row.includes(`${count(pack.credits)} credits`), `${pack.id} shows its credits`);
    const enough = buys(pack.credits, PRICING.channelCost);
    assert.ok(enough.endsWith(' notifications'));
    assert.ok(row.includes(enough), `${pack.id} shows what it buys`);
  }
});

test('pricing page states what is free and what each channel costs, from the app\'s constants', async () => {
  const { body } = await get('/pricing');
  assert.ok(body.includes(`starts with <strong>${count(PRICING.signupBonus)} credits</strong>`));
  assert.match(body, /MIT licensed, free to install and use/);
  const table = body.split('<h2 id="credits">')[1].split('</table>')[0];
  const names = { push: 'push', webhook: 'webhook', email: 'email', slack: 'Slack', telegram: 'Telegram', sms: 'SMS' };
  for (const [kind, cost] of Object.entries(PRICING.channelCost)) {
    const cell = cost === 0 ? 'free' : `${count(cost)} ${cost === 1 ? 'credit' : 'credits'}`;
    assert.match(
      table,
      new RegExp(`<td>${names[kind] ?? kind}</td>\\s*<td>${cell}</td>`),
      `${kind} costs ${cell}`,
    );
  }
  const free = Object.keys(PRICING.channelCost).filter((k) => PRICING.channelCost[k] === 0);
  if (free.length) assert.match(body, /<li>[A-Z][^<]* notifications cost 0 credits\.<\/li>/);
});

test('pricing page has one button, and it starts the purchase on the app', async () => {
  const { body } = await get('/pricing');
  assert.deepEqual(PRICING.buy, { page: '/dashboard', action: '/credits/buy' });
  const buttons = body.match(/<a class="btn" href="[^"]*"/g) ?? [];
  assert.deepEqual(buttons, ['<a class="btn" href="https://app.moshcode.sh/dashboard"']);
  assert.match(body, /Buy credits on app\.moshcode\.sh/);
  // The CSP allows forms to post to this origin only, so the button is a link.
  assert.doesNotMatch(body.split('<main id="main">')[1].split('</main>')[0], /<form/);
});

test('pricing copy carries no em or en dash, and no ad frame', async () => {
  const { body } = await get('/pricing');
  const main = body.split('<main id="main">')[1].split('</main>')[0];
  assert.doesNotMatch(main, /[–—]/);
  assert.doesNotMatch(body, /crawlproof\.com\/api\/ads\/frame/);
});

test('the nav, the footer, the sitemap and llms.txt all reach /pricing', async () => {
  for (const path of ['/', '/commands', '/blog', '/pricing']) {
    const { body } = await get(path);
    const nav = body.split('<nav aria-label="Primary">')[1].split('</nav>')[0];
    assert.match(nav, /<a href="\/pricing">pricing<\/a>/, `${path} nav`);
    const footer = body.split('</main>')[1];
    assert.match(footer, /href="\/pricing"/, `${path} footer`);
  }
  assert.match((await get('/sitemap.xml')).body, /<loc>https:\/\/moshcode\.sh\/pricing<\/loc>/);
  assert.match((await get('/llms.txt')).body, /Pricing: https:\/\/moshcode\.sh\/pricing/);
});

test('what a pack buys is worked out from the channel costs', () => {
  const cost = { push: 0, email: 1, webhook: 0, slack: 4, telegram: 4, sms: 12 };
  assert.deepEqual(paidTiers(cost), [[1, ['email']], [4, ['slack', 'telegram']], [12, ['sms']]]);
  assert.equal(buys(1000, cost), '1,000 email, 250 Slack or Telegram, or 83 SMS notifications');
  assert.equal(buys(1000, { push: 0, email: 1 }), '1,000 email notifications');
  assert.equal(buys(1000, { email: 1, sms: 12 }), '1,000 email or 83 SMS notifications');
  assert.equal(buys(1000, { push: 0 }), '');
  assert.equal(usd(5), '$5');
  assert.equal(usd(7.5), '$7.50');
});

const APP_CREDITS_ROUTE = `// credit packs: { credits, usd }
export const PACKS = {
  starter: { credits: 1000, usd: 5 },
  pro: { credits: 5000, usd: 20 }, // the popular one
};
creditsRouter.post("/credits/buy", requireAuth, async (req, res) => {});
`;
const APP_CREDITS_LIB = `export const CHANNEL_COST = { push: 0, email: 1, sms: 12 };
export const SIGNUP_BONUS = 100; // free credits to start moshing
`;
const APP_PAGES = `pagesRouter.get("/dashboard", requireAuth, dashboardHandler);
const body = \`<form method="post" action="/credits/buy" style="margin-top:14px">\`;
`;

test('the pricing sync reads the constants the app charges by', () => {
  assert.deepEqual(parsePacks(APP_CREDITS_ROUTE), [
    { id: 'starter', credits: 1000, usd: 5 },
    { id: 'pro', credits: 5000, usd: 20 },
  ]);
  assert.deepEqual(parseChannelCost(APP_CREDITS_LIB), { push: 0, email: 1, sms: 12 });
  assert.equal(parseSignupBonus(APP_CREDITS_LIB), 100);
  assert.deepEqual(parseBuyPath({ packs: APP_CREDITS_ROUTE, pages: APP_PAGES }), {
    page: '/dashboard',
    action: '/credits/buy',
  });
  const built = buildPricing({ packs: APP_CREDITS_ROUTE, credits: APP_CREDITS_LIB, pages: APP_PAGES });
  assert.deepEqual(Object.keys(built), ['source', 'signupBonus', 'channelCost', 'packs', 'buy']);
  // The committed file has the same shape the sync writes.
  assert.deepEqual(Object.keys(PRICING), Object.keys(built));
  assert.deepEqual(PRICING.source, built.source);
});

test('the pricing sync refuses to guess when the app\'s source changes shape', () => {
  assert.throws(() => parsePacks('export const PACKS = { starter: { credits: 1000, usd: 5 * 2 } };'), /plain object literal/);
  assert.throws(() => parsePacks('export const PACKS = { starter: { credits: 1000 } };'), /expected \{ credits, usd \}/);
  assert.throws(() => parsePacks('export const PACKS = { starter: { credits: 0, usd: 5 } };'), /positive integer/);
  assert.throws(() => parsePacks('export const PACKS = {};'), /PACKS is empty/);
  assert.throws(() => parsePacks('const PACKS = loadPacks();'), /no `export const PACKS/);
  assert.throws(() => parseChannelCost('export const CHANNEL_COST = { email: 1.5 };'), /whole number/);
  assert.throws(() => parseSignupBonus('export const SIGNUP_BONUS = bonus();'), /SIGNUP_BONUS/);
});

test('the pricing sync fails when the purchase path is gone, so the button cannot outlive it', () => {
  assert.throws(
    () => parseBuyPath({ packs: 'export const PACKS = {};', pages: APP_PAGES }),
    /no longer serves POST \/credits\/buy/,
  );
  assert.throws(
    () => parseBuyPath({ packs: APP_CREDITS_ROUTE, pages: 'pagesRouter.get("/settings", requireAuth, x);' }),
    /no longer serves GET \/dashboard/,
  );
  assert.throws(
    () => parseBuyPath({ packs: APP_CREDITS_ROUTE, pages: 'pagesRouter.get("/dashboard", requireAuth, x);' }),
    /no longer carry the form/,
  );
});
