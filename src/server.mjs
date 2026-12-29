import express from 'express';
import { randomBytes } from 'node:crypto';
import { footerHtml } from '@profullstack/footer';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderHome, renderCommands, renderNotFound, renderLlmsTxt, renderLegal, renderPricing } from './site.mjs';
import { renderBlogIndex, renderPost, renderFeed } from './blog.mjs';
import { POSTS_BY_SLUG, POSTS_NEWEST_FIRST } from './posts.mjs';
import { SITE, FOOTER_LINKS } from './content.mjs';
import { createCrawlGate, crawlMiddleware } from './crawl.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COMMANDS = JSON.parse(readFileSync(resolve(ROOT, 'data/commands.json'), 'utf8'));
// What app.moshcode.sh charges, written down by scripts/sync-pricing.mjs from
// the app's own constants. `bun run check` fails when it drifts.
const PRICING = JSON.parse(readFileSync(resolve(ROOT, 'data/pricing.json'), 'utf8'));
const VERSION = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version;

// The canonical installer lives with moshcoding and is the only one a human
// should ever pipe to a shell — the repo's raw install.sh is a *different*
// script that replaces ~/.moshcode wholesale. So this is a redirect, not a
// third copy: `curl -fsSL` follows it, and there is nothing here to drift.
const INSTALLER = 'https://moshcoding.com/install.sh';

// Static pages; every post is appended to this list when the sitemap is built,
// so publishing a post in src/posts.mjs is the whole job.
const PAGES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/commands', changefreq: 'weekly', priority: '0.8' },
  { path: '/blog', changefreq: 'weekly', priority: '0.8' },
  { path: '/pricing', changefreq: 'monthly', priority: '0.6' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.2' },
  { path: '/terms', changefreq: 'yearly', priority: '0.2' },
];

const PIT_FOOTER_URL = 'https://pit.world/snippets/footer.html?site=moshcode.sh';
const PIT_FOOTER_TTL_MS = 60 * 60 * 1000;
const pitCache = { html: '', fetchedAt: 0, pending: null };

async function refreshPitFooter() {
  try {
    const res = await fetch(PIT_FOOTER_URL, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return;
    const html = await res.text();
    if (html.includes('data-pit-footer')) pitCache.html = html;
  } catch {
    // keep the last good copy
  } finally {
    pitCache.fetchedAt = Date.now();
    pitCache.pending = null;
  }
}

async function pitFooter() {
  if (Date.now() - pitCache.fetchedAt > PIT_FOOTER_TTL_MS) {
    pitCache.pending ??= refreshPitFooter();
    // Only the very first render waits (bounded by the 3 s timeout).
    if (!pitCache.html) await pitCache.pending;
  }
  return pitCache.html;
}

export function createApp({ crawlGate = createCrawlGate() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong');

  // Training crawlers buy a day pass before anything else, and ahead of the
  // CSP below (its form-action 'self' would block the checkout redirect).
  if (crawlGate) app.use(crawlMiddleware(crawlGate));

  app.use((_req, res, next) => {
    // Per-response nonce for the one inline <style> the pit.world footer carries.
    res.locals.nonce = randomBytes(16).toString('base64');
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Content-Security-Policy':
        `default-src 'self'; script-src 'self' https://crawlproof.com https://cdn.jsdelivr.net; style-src 'self' 'nonce-${res.locals.nonce}'; img-src 'self' data: https://built.indie.pit.world https://pwamart.com; font-src 'self'; connect-src 'self' https://crawlproof.com; frame-src https://crawlproof.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    });
    next();
  });

  app.get('/healthz', (_req, res) =>
    res.json({ status: 'ok', version: VERSION, commands: COMMANDS.commands.length }),
  );

  // The shared Profullstack footer is the one site footer; it carries the
  // product links that used to live in site.mjs. The legacy network snippet
  // stays last in the HTML and is suppressed by the shared template.
  const withFooter = async (res, body) => {
    const [ring, pit] = await Promise.all([
      footerHtml({
        site: 'https://moshcode.sh/',
        name: 'moshcode',
        owner: { name: 'moshcode', url: 'https://moshcode.sh/' },
        tagline: 'MIT licensed CLI for agentic coding',
        links: FOOTER_LINKS,
        nonce: res.locals.nonce,
      }),
      pitFooter(),
    ]);
    const snippet = pit.replace(/<style>/g, `<style nonce="${res.locals.nonce}">`);
    return body.replace('<!--pfs-footer-->', () => ring).replace('<!--pit-footer-->', () => snippet);
  };

  const html = async (res, body) =>
    res
      .type('html')
      .set('Cache-Control', 'public, max-age=300, must-revalidate')
      .send(await withFooter(res, body));

  app.get('/', (_req, res) => html(res, renderHome(COMMANDS)));
  app.get('/commands', (_req, res) => html(res, renderCommands(COMMANDS)));
  app.get('/pricing', (_req, res) => html(res, renderPricing(PRICING)));

  // The command table as data, for anything that would rather not parse HTML.
  app.get('/commands.json', (_req, res) =>
    res.set('Cache-Control', 'public, max-age=300').json(COMMANDS),
  );

  app.get('/blog', (_req, res) => html(res, renderBlogIndex()));

  // Ahead of /blog/:slug, or the feed would be looked up as a post.
  app.get(['/blog/rss.xml', '/blog/feed.xml'], (_req, res) =>
    res
      .type('application/rss+xml; charset=utf-8')
      .set('Cache-Control', 'public, max-age=300')
      .send(renderFeed()),
  );

  app.get('/blog/:slug', (req, res, next) => {
    const post = POSTS_BY_SLUG.get(req.params.slug);
    if (!post) return next();
    return html(res, renderPost(post));
  });

  app.get('/privacy', (_req, res) => html(res, renderLegal('privacy')));
  app.get('/terms', (_req, res) => html(res, renderLegal('terms')));

  app.get(['/install.sh', '/install'], (_req, res) => res.redirect(302, INSTALLER));

  app.get('/llms.txt', (_req, res) =>
    res
      .type('text/plain; charset=utf-8')
      .set('Cache-Control', 'public, max-age=300')
      .send(renderLlmsTxt(COMMANDS)),
  );

  // OpenWebring descriptor: membership in the Profullstack ring on rssamplifier.com.
  app.get('/.well-known/openwebring.json', (_req, res) =>
    res.set('Cache-Control', 'public, max-age=3600').json({
      openwebring: '0.1',
      site: { url: 'https://moshcode.sh/', name: 'moshcode.sh' },
      made_by: 'both',
      rings: [{ ring: 'https://rssamplifier.com/ring/profullstack', slug: 'moshcode-sh' }],
    }),
  );

  app.get('/robots.txt', (_req, res) =>
    res
      .type('text/plain; charset=utf-8')
      .send(`User-agent: *\nAllow: /\n\nSitemap: https://${SITE.domain}/sitemap.xml\n`),
  );

  app.get('/sitemap.xml', (_req, res) => {
    const pages = [
      ...PAGES,
      ...POSTS_NEWEST_FIRST.map((p) => ({
        path: `/blog/${p.slug}`,
        changefreq: 'monthly',
        priority: '0.7',
      })),
    ];
    const urls = pages.map(
      (p) =>
        `  <url><loc>https://${SITE.domain}${p.path}</loc><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
    ).join('\n');
    res
      .type('application/xml')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  });

  app.use(
    express.static(resolve(ROOT, 'public'), {
      maxAge: '1h',
      setHeaders: (res) => res.set('Cache-Control', 'public, max-age=3600'),
    }),
  );

  app.use(async (_req, res) => res.status(404).type('html').send(await withFooter(res, renderNotFound())));
  return app;
}

const isMain = process.argv[1] && import.meta.url === `file://${resolve(process.argv[1])}`;
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  createApp().listen(port, host, () => console.log(`moshcode.sh listening on ${host}:${port}`));
  // PID 1 in the container: without a handler `docker stop` waits 10 s for SIGKILL.
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
}
