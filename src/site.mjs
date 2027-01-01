// Server-side rendering for moshcode.sh. Every page is a string — no client
// framework, no hydration, one stylesheet and ~1KB of JS for the copy buttons.

import { SITE, NAV, ENGINES, STATS, SECTIONS, PRICING } from './content.mjs';
import { LEGAL_EFFECTIVE, PRIVACY_HTML, TERMS_HTML } from './legal.mjs';

// head/foot/terminal/installBox/esc are exported for src/blog.mjs, which builds
// the blog pages out of the same chrome rather than a second set of markup.
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** A terminal pane. `raw` is verbatim output; `lines` is a prompt-aware script. */
export function terminal(t) {
  const body = t.raw
    ? esc(t.raw)
    : t.lines
        .map((l) => {
          if (l.p) return `<span class="tl-p">$</span> <span class="tl-cmd">${esc(l.text)}</span>`;
          const cls = l.dim ? ' class="tl-dim"' : l.warn ? ' class="tl-warn"' : '';
          return l.text ? `<span${cls}>${esc(l.text)}</span>` : '';
        })
        .join('\n');
  return `<div class="term${t.wide ? ' term-wide' : ''}">
  <div class="term-bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="term-title">${esc(t.title)}</span></div>
  <pre class="term-body${t.lang ? ` lang-${esc(t.lang)}` : ''}"><code>${body}</code></pre>
</div>`;
}

function section(s, i) {
  return `<section class="band${i % 2 ? ' band-alt' : ''}" id="${esc(s.id)}">
  <div class="wrap band-grid${s.terminal?.wide ? ' band-stack' : ''}">
    <div class="band-copy">
      <div class="band-head">
        <p class="kicker">${esc(s.kicker)}</p>
        <h2>${esc(s.title)}</h2>
      </div>
      <div class="band-body">
        ${s.body.map((p) => `<p>${p}</p>`).join('\n        ')}
      </div>
    </div>
    <div class="band-term">${terminal(s.terminal)}</div>
  </div>
</section>`;
}

export function head({ title, description, path, extraHead = '', ad = true }) {
  const canonical = `https://${SITE.domain}${path}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="#0a0a0a">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="moshcode">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="https://${SITE.domain}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="https://${SITE.domain}/og.png">
<link rel="icon" href="/mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="/tokens.css">
<link rel="stylesheet" href="/style.css">
<script src="/pwa-register.js" defer></script>
<script data-site="7fdf1cb0-2240-4709-8896-63262cb35f7f" src="https://crawlproof.com/stats.js" async></script>
<script type="module" data-webmcp src="https://cdn.jsdelivr.net/npm/@profullstack/webmcp@0/src/embed.js" data-pages='{"home":"/","commands":"/commands","blog":"/blog","pricing":"/pricing"}'></script>
${extraHead}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <div class="wrap nav-grid">
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true">▚</span> moshcode</a>
    <nav aria-label="Primary">${NAV.map(
      (n) =>
        `<a href="${esc(n.href)}"${n.external ? ' rel="noopener"' : ''}>${esc(n.label)}${n.external ? '&nbsp;↗' : ''}</a>`,
    ).join('')}</nav>
    <a class="nav-cta" href="${esc(SITE.repo)}">GitHub&nbsp;↗</a>
  </div>
</header>
<main id="main">
${NO_AD_PATHS.has(path) || !ad ? '' : adUnit()}`;
}

// One CrawlProof ad unit (slot 71955dcb, https://crawlproof.com/ads/slots) on
// every public page except the homepage and /pricing, at the top of the content (never
// against the footer). This site's CSP allows no inline style
// and only 'self' images, and ad.js renders into a srcdoc iframe that would
// inherit that policy, so it uses the script-free cross-origin frame instead:
// one frame-src entry, no third-party JS, nothing written to localStorage.
// text_link is the only fluid format (40px at any width, its own "Sponsored"
// mark), so it never crops on a phone and needs no viewport measurement.
export const NO_AD_PATHS = new Set(['/', '/pricing']);
export const AD_SLOT = '71955dcb-8cb9-46fe-8df5-e870d973a8e2';
export const AD_FRAME_SRC = `https://crawlproof.com/api/ads/frame?slot=${AD_SLOT}&format=text_link`;

export function adUnit() {
  return `<aside class="cp-ad wrap" aria-label="Advertisement">
  <iframe src="${esc(AD_FRAME_SRC)}" title="Advertisement" height="40" loading="lazy" scrolling="no" sandbox="allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"></iframe>
</aside>`;
}

export function foot() {
  return `</main>
<!--pfs-footer-->
<script src="/app.js" defer></script>
<!--pit-footer-->
</body>
</html>`;
}

export function installBox(extraClass = '') {
  return `<div class="install ${extraClass}">
  <code id="install-cmd">${esc(SITE.install)}</code>
  <button class="copy" data-copy="#install-cmd" type="button">copy</button>
</div>`;
}

export function renderHome(data) {
  return `${head({
    title: 'moshcode — a metal wrapper CLI for agentic coding',
    description: SITE.description,
    path: '/',
  })}
<section class="hero">
  <div class="wrap">
    <p class="kicker">${esc(SITE.creed)}</p>
    <h1>Drive every coding agent<br><span class="lime">from one CLI.</span></h1>
    <p class="lede">${esc(SITE.description)}</p>
    ${installBox('install-hero')}
    <p class="muted small">Zero-dependency ESM — all it needs is Node.js 18+. Later: <code>… | sh -s -- update</code> to upgrade, <code>… | sh -s -- remove</code> to uninstall.</p>
    <ul class="stats">
      ${STATS.map((s) => `<li><strong>${esc(s.key === 'commands' ? data.commands.length : s.value)}</strong><span>${esc(s.label)}</span></li>`).join('\n      ')}
    </ul>
  </div>
</section>

<section class="strip">
  <div class="wrap">
    <p class="strip-label">installs and drives</p>
    <ul class="engines">
      ${ENGINES.map((e) => `<li><code>${esc(e.name)}</code></li>`).join('\n      ')}
    </ul>
  </div>
</section>

${SECTIONS.map(section).join('\n')}

<section class="cta">
  <div class="wrap">
    <h2>Push code. Start pits.</h2>
    <p class="lede">One line, and every agent on this machine answers to the same verbs.</p>
    ${installBox()}
    <p class="muted small"><a href="/commands">All ${data.commands.length} commands</a> · <a href="${esc(SITE.repo)}">Read the source</a> · <a href="${esc(SITE.pit)}">Claim a Moshpit name</a></p>
  </div>
</section>
${foot()}`;
}

export function renderCommands(data) {
  const { groups, commands } = data;
  const rows = (group) =>
    commands
      .filter((c) => c.group === group)
      .map(
        (c) => `<tr>
        <td><code class="verb">moshcode ${esc(c.name)}</code>${
          c.aliases.length
            ? `<span class="aliases">${c.aliases.map((a) => `<code>${esc(a)}</code>`).join(' ')}</span>`
            : ''
        }</td>
        <td>${esc(c.summary)}</td>
      </tr>`,
      )
      .join('\n');
  return `${head({
    title: 'Commands — moshcode',
    description: `All ${commands.length} moshcode commands, generated from the table the CLI itself dispatches from.`,
    path: '/commands',
  })}
<section class="page-head">
  <div class="wrap">
    <p class="kicker">reference</p>
    <h1>${commands.length} commands.</h1>
    <p class="lede">This table is generated from the command table the CLI dispatches from, so it cannot describe a verb that does not exist or miss one that does. <code>moshcode help &lt;command&gt;</code> drills into any of them — flags, examples and all. <code>moshcode help --json</code> is the same thing for a machine.</p>
    ${installBox()}
  </div>
</section>
<section class="band">
  <div class="wrap cmd-groups">
    ${groups
      .map(
        (g) => `<div class="cmd-group" id="group-${esc(g)}">
      <h2 class="cmd-head">${esc(g)}</h2>
      <table class="cmds"><tbody>
${rows(g)}
      </tbody></table>
    </div>`,
      )
      .join('\n    ')}
  </div>
</section>
${foot()}`;
}

export function renderNotFound() {
  return `${head({
    title: 'Not found — moshcode',
    description: 'No such page.',
    path: '/404',
  })}
<section class="page-head">
  <div class="wrap">
    <p class="kicker">404</p>
    <h1>Nothing at that name.</h1>
    <p class="lede">The page you asked for is not here. Try the <a href="/">home page</a> or the <a href="/commands">command reference</a>.</p>
  </div>
</section>
${foot()}`;
}

/** A plain-text brief for agents — same facts, no markup to strip. */
export function renderLlmsTxt(data) {
  return `# moshcode

> ${SITE.tagline} ${SITE.description}

Install: ${SITE.install}
Source: ${SITE.repo}
Registry (Moshpit names): ${SITE.pit}
Moshpit Manager (claim a name): ${SITE.manager}
Account: ${SITE.app}
Pricing: https://${SITE.domain}/pricing
Blog: https://${SITE.domain}/blog (RSS: https://${SITE.domain}/blog/rss.xml)

## What it is

moshcode does not implement a coding agent. It installs and drives the ones that
already exist, and adds a runtime around them:

- the herd — agent sessions that outlive the terminal, with a state per session
  (working, blocked, done, idle, unknown). "blocked" means a human decision is
  the only thing missing.
- swarm — one task split into pieces that do not touch the same files, each run
  in its own herd session, then folded into one answer.
- fleet — every swarm recorded as OpenFleet: who started what, under whose
  approval, and what was refused.
- cost — read from the engines' own session logs; "burn" is the same figure per
  time window, so it says whether the next hour will cost what the last one did.
- billing — timer, client, rate, billing, payments.
- moshscript — .mosh files are real JavaScript with the command vocabulary
  injected as globals.

## Engines it installs

${ENGINES.map((e) => `- ${e.name}`).join('\n')}

## Commands

${data.commands.map((c) => `- moshcode ${c.name}${c.aliases.length ? ` (${c.aliases.join(', ')})` : ''} [${c.group}] — ${c.summary}`).join('\n')}

Every command has help: moshcode help <command>, or moshcode help --json.
`;
}

/* ── pricing ─────────────────────────────────────────────────────── */

const count = (n) => Number(n).toLocaleString('en-US');
/** "$5" for whole dollars, "$7.50" otherwise. */
export const usd = (n) => (Number.isInteger(n) ? `$${n}` : `$${Number(n).toFixed(2)}`);
const channelName = (kind) => PRICING.channels[kind] ?? kind;
/** "push", "push and webhook", "push, webhook and email". */
const listOf = (words, last = 'and') =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}`;
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Paid channels grouped by price, cheapest first: [[1, ['email']], [4, ['slack', 'telegram']], …]. */
export function paidTiers(channelCost) {
  const tiers = new Map();
  for (const [kind, cost] of Object.entries(channelCost)) {
    if (cost > 0) tiers.set(cost, [...(tiers.get(cost) ?? []), kind]);
  }
  return [...tiers.entries()].sort((a, b) => a[0] - b[0]);
}

/** What a number of credits delivers: "1,000 email, 250 Slack or Telegram, or 83 SMS notifications". */
export function buys(credits, channelCost) {
  const parts = paidTiers(channelCost).map(
    ([cost, kinds]) => `${count(Math.floor(credits / cost))} ${listOf(kinds.map(channelName), 'or')}`,
  );
  if (!parts.length) return '';
  return `${parts.length > 2 ? `${parts.slice(0, -1).join(', ')}, or ${parts.at(-1)}` : parts.join(' or ')} notifications`;
}

/**
 * /pricing. `pricing` is data/pricing.json: the app's own constants, written
 * down by scripts/sync-pricing.mjs. Nothing on the page is a number typed here.
 */
export function renderPricing(pricing) {
  const { signupBonus, channelCost, packs, buy } = pricing;
  const free = Object.keys(channelCost).filter((k) => channelCost[k] === 0);
  const buyUrl = `${SITE.app}${buy.page}`;
  const channelRows = Object.entries(channelCost)
    .sort((a, b) => a[1] - b[1])
    .map(
      ([kind, cost]) => `<tr>
        <td>${esc(channelName(kind))}</td>
        <td>${cost === 0 ? 'free' : `${count(cost)} ${cost === 1 ? 'credit' : 'credits'}`}</td>
      </tr>`,
    )
    .join('\n');
  const packRows = packs
    .map(
      (p) => `<tr id="pack-${esc(p.id)}">
        <td><code class="verb">${esc(p.id)}</code></td>
        <td class="price">${usd(p.usd)}</td>
        <td>${count(p.credits)} credits<span class="per">${((p.usd / p.credits) * 100).toFixed(2)}¢ per credit</span></td>
        <td>${esc(buys(p.credits, channelCost))}</td>
      </tr>`,
    )
    .join('\n');
  return `${head({
    title: PRICING.title,
    description: `moshcode is free and MIT licensed. Notification credits on app.moshcode.sh start at ${usd(
      Math.min(...packs.map((p) => p.usd)),
    )}, and a new account starts with ${count(signupBonus)} free credits.`,
    path: '/pricing',
  })}
<section class="page-head">
  <div class="wrap">
    <p class="kicker">pricing</p>
    <h1>${esc(PRICING.heading)}</h1>
    <p class="lede">${PRICING.lede}</p>
  </div>
</section>
<section class="band">
  <div class="wrap prose pricing">
    <h2 id="free">Free</h2>
    <ul class="prose-list">
      <li>The moshcode CLI: MIT licensed, free to install and use.</li>
      <li>A new account on app.moshcode.sh starts with <strong>${count(signupBonus)} credits</strong>.</li>
      ${free.length ? `<li>${esc(sentence(listOf(free.map(channelName))))} notifications cost 0 credits.</li>` : ''}
      <li>If your balance cannot cover the paid channels you have switched on, the notification goes out on your free channels only.</li>
    </ul>

    <h2 id="credits">What a credit buys</h2>
    <p>Each notification is charged for the channels it was delivered on, and only those.</p>
    <table class="cmds price-table">
      <thead><tr><th scope="col">Channel</th><th scope="col">Per notification</th></tr></thead>
      <tbody>
${channelRows}
      </tbody>
    </table>

    <h2 id="packs">Credit packs</h2>
    <table class="cmds price-table">
      <thead><tr><th scope="col">Pack</th><th scope="col">Price</th><th scope="col">Credits</th><th scope="col">Enough for</th></tr></thead>
      <tbody>
${packRows}
      </tbody>
    </table>
    <p class="price-buy"><a class="btn" href="${esc(buyUrl)}" rel="noopener">${esc(PRICING.buyLabel)}&nbsp;↗</a></p>
    <p class="muted small">Buying needs an account with an email address. The button opens your dashboard on app.moshcode.sh. If you are signed out, you sign in or create an account first and are then taken to the dashboard, where each pack has its own button. Payment runs through CoinPay's hosted checkout, and the credits are added to your balance when CoinPay confirms the payment. Each pack is a one-time payment.</p>
  </div>
</section>
${foot()}`;
}

/** /privacy and /terms: the moshcode product's policy, shared with app.moshcode.sh. No ad. */
export function renderLegal(kind) {
  const privacy = kind === 'privacy';
  const title = privacy ? 'Privacy Policy' : 'Terms of Service';
  const other = privacy ? '<a href="/terms">Terms of Service</a>' : '<a href="/privacy">Privacy Policy</a>';
  return `${head({
    title: `${title} · moshcode`,
    description: `${title} for moshcode.sh, app.moshcode.sh and the moshcode MCP server.`,
    path: `/${kind}`,
    ad: false,
  })}
<section class="page-head">
  <div class="wrap">
    <p class="kicker">legal · Effective date: ${LEGAL_EFFECTIVE} · ${other}</p>
    <h1>${title}</h1>
  </div>
</section>
<section class="band">
  <div class="wrap prose">
    ${privacy ? PRIVACY_HTML : TERMS_HTML}
  </div>
</section>
${foot()}`;
}
