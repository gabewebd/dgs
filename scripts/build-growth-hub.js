#!/usr/bin/env node
/*
  build-growth-hub.js: Growth Hub articles as their own GHL pages (no GHL blog / CMS).

    npm run build:growth-hub

  Reads
    data/growth-hub.json            every article, resource and event: card fields (title, excerpt,
                                    image, category, pillar, status) and either
                                      "page"     (SEO title, description, dek, read time, date, FAQs):
                                                 the article has its own page, body in content/, or
                                      "redirect" (a URL): the page only forwards there (events)
    content/growth-hub/<slug>.html  the article body. Every <h2> gets an "On This Page" entry
                                    (data-toc="..." sets a shorter label). A body may bring its own
                                    <style> (the posts moved over from the GHL blog do).
    includes/navbar.html, includes/footer.html

  Writes
    html-templates/growth-hub/<slug>.html          the GHL paste file: the whole page in ONE custom-code
                                                   element (head tags move into GHL's <head>)
    html-templates/growth-hub/_preview/*.html      the same pages as normal documents with local
                                                   css/js, to check from a local server
    html-templates/growth-hub/GHL-SETTINGS.md      path + SEO fields to type into each GHL page
    ghl-upload/growth-hub/<slug>/                  per published article / resource, ready to copy:
                                                   page.html (the paste file) + settings.txt (path, SEO
                                                   title, description, social image = the cover link)
    and refreshes the cards inside every [data-dgs-gh] list in the hub pages below.

  Live: js/main.js (growth-hub-live) loads data/growth-hub.json from dgs-omega on every visit and
  redraws any list whose cards changed. So after the first paste, publishing an article is: add it
  to the JSON, push, create its GHL page. The hub and Keep reading update by themselves.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const CDN = 'https://dgs-omega.vercel.app';
const OUT = path.join(ROOT, 'html-templates', 'growth-hub');
const PREVIEW = path.join(OUT, '_preview');
const UPLOAD = path.join(ROOT, 'ghl-upload', 'growth-hub'); // one folder per published article / resource
const HUB_FILES = [
  'index.html', // homepage Growth Hub rail (data-dgs-gh="home")
  'html-templates/index.html',
  'growth-hub.html',
  'html-templates/growth-hub.html',
  'docs/ghl-pages/growth-hub/block-3-hero-learn.html',
];
const PILLARS = { learn: 'Learn', implement: 'Implement', connect: 'Connect' };

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const write = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s.replace(/\r\n/g, '\n')); };

/* ---- The card renderer: the same code main.js runs in the browser ---- */
const mainJs = read('js/main.js');
const A = '/* dgs-gh-render:start */', B = '/* dgs-gh-render:end */';
if (mainJs.indexOf(A) < 0 || mainJs.indexOf(B) < 0) throw new Error('js/main.js: dgs-gh-render markers not found');
const GH = vm.runInNewContext(mainJs.slice(mainJs.indexOf(A) + A.length, mainJs.indexOf(B)) + '\nDGS_GH', {});
const esc = GH.esc;

/* ---- Content ---- */
const data = JSON.parse(read('data/growth-hub.json'));
const SITE = (data.site || 'https://digitalgrowthscale.com').replace(/\/$/, '');
const BY_SLUG = Object.fromEntries((data.articles || []).map((a) => [a && a.slug, a]));
const problems = [];
const seen = new Set();
(data.articles || []).forEach((a, i) => {
  const at = `articles[${i}]${a && a.slug ? ` (${a.slug})` : ''}`;
  if (!a || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug || '')) problems.push(`${at}: slug must be lowercase-with-dashes`);
  else if (seen.has(a.slug)) problems.push(`${at}: slug used twice`);
  else seen.add(a.slug);
  if (!a.title) problems.push(`${at}: no title`);
  if (!PILLARS[a.pillar]) problems.push(`${at}: pillar must be learn, implement or connect`);
  if (!['published', 'draft'].includes(a.status)) problems.push(`${at}: status must be published or draft`);
  if (!a.image) problems.push(`${at}: no image (the card needs one)`);
  if (a.page && a.redirect) problems.push(`${at}: has both "page" and "redirect"`);
  if (a.redirect && !/^https?:\/\//.test(a.redirect)) problems.push(`${at}: redirect must be a full https:// address`);
  if (a.page) {
    if (!a.page.description) problems.push(`${at}: page.description is empty (the SEO description)`);
    if (!fs.existsSync(path.join(ROOT, 'content/growth-hub', a.slug + '.html'))) problems.push(`${at}: has "page" but content/growth-hub/${a.slug}.html is missing`);
    if (a.page.date && !/^\d{4}-\d{2}-\d{2}$/.test(a.page.date)) problems.push(`${at}: page.date must be YYYY-MM-DD`);
  }
});
if (problems.length) { console.error('data/growth-hub.json:\n  ' + problems.join('\n  ')); process.exit(1); }

/* ---- [data-dgs-gh] lists: the cards between the element's tags ---- */
// Replaces the inside of each <div data-dgs-gh="name"> (nested divs counted) with the rendered
// cards, and sets data-dgs-gh-hash so main.js only redraws lists that changed.
function fillLists(html, file) {
  const open = /<div\b[^>]*\sdata-dgs-gh="([^"]+)"[^>]*>/g;
  let out = '', last = 0, m, n = 0;
  while ((m = open.exec(html))) {
    const name = m[1];
    const cards = GH.render(name, data);
    if (cards == null) throw new Error(`${file}: unknown list data-dgs-gh="${name}"`);
    const tag = /<(\/?)div\b[^>]*>/g;
    tag.lastIndex = open.lastIndex;
    let depth = 1, t;
    while (depth && (t = tag.exec(html))) depth += t[1] ? -1 : 1;
    if (depth) throw new Error(`${file}: data-dgs-gh="${name}" is never closed`);
    const close = t.index;
    const indent = (html.slice(0, m.index).match(/([ \t]*)$/) || ['', ''])[1];
    const openTag = m[0].replace(/\sdata-dgs-gh-hash="[^"]*"/, '').replace(/>$/, ` data-dgs-gh-hash="${GH.hash(cards)}">`);
    out += html.slice(last, m.index) + openTag + '\n' + indent + '  ' + cards + '\n' + indent;
    last = close;
    open.lastIndex = close;
    n++;
  }
  return { html: out + html.slice(last), lists: n };
}

/* ---- Shared page pieces ---- */
const ARROW_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>';
const ARROW_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
const flipBtn = (href, label, kind) => {
  const line = (hidden) => `<span class="dgs-btn-flip-line"${hidden ? ' aria-hidden="true"' : ''}>${label}${kind === 'primary' ? `<span class="dgs-btn-icon">${ARROW_R}</span>` : ''}</span>`;
  return `<a href="${href}" class="dgs-btn-saas dgs-btn-saas--${kind} dgs-btn-saas--lg"><span class="dgs-btn-flip"><span class="dgs-btn-flip-track">${line(false)}${line(true)}</span></span></a>`;
};
const strip = (s) => String(s).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim();
const slugify = (s) => strip(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-') || 'section';
const navbar = read('includes/navbar.html').replace(/\s+$/, '');
const footer = read('includes/footer.html').replace(/\s+$/, '');
const include = (name, html) => `<!-- dgs:include:${name}:start | AUTO-GENERATED from includes/${name}.html — edit that file, then run: npm run build:includes -->\n${html}\n<!-- dgs:include:${name}:end -->`;
const ORG = { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Digital GrowthScale', url: `${SITE}/`, logo: `${SITE}/images/favicon.svg` };
const ldScript = (graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
const HUB_HREF = '/growth-hub#learn'; // the hub's Insights & Resources section (search + all cards)

function headTags(mark, { title, description, url, image, type, ld }) {
  return [
    `<title${mark}>${esc(title)}</title>`,
    `<meta${mark} name="description" content="${esc(description)}">`,
    `<link${mark} rel="canonical" href="${url}">`,
    `<meta${mark} property="og:type" content="${type}">`,
    `<meta${mark} property="og:site_name" content="Digital GrowthScale">`,
    `<meta${mark} property="og:title" content="${esc(title)}">`,
    `<meta${mark} property="og:description" content="${esc(description)}">`,
    `<meta${mark} property="og:url" content="${url}">`,
    image ? `<meta${mark} property="og:image" content="${esc(image)}">` : '',
    `<meta${mark} name="twitter:card" content="summary_large_image">`,
    `<meta${mark} name="twitter:title" content="${esc(title)}">`,
    `<meta${mark} name="twitter:description" content="${esc(description)}">`,
    image ? `<meta${mark} name="twitter:image" content="${esc(image)}">` : '',
    ld,
  ].filter(Boolean).join('\n');
}

const CTA_SECTION = `  <section class="dgs-cta-banner dgs-section--darker dgs-sol-final-cta" id="dgs-final-cta">
    <div class="dgs-sol-final-bg dgs-il-4858a4af7d"></div>
    <h2>Ready to move from ideas to implementation?</h2>
    <p>See where AI can create measurable leverage inside your business.</p>
    <div class="dgs-sol-final-ctas">
      ${flipBtn('/audit', 'Get a Systems Audit', 'primary')}
      ${flipBtn('/contact', 'Book a Consultation', 'secondary')}
    </div>
  </section>`;

// Author + share, after the body. The share buttons are the site's existing component
// (.dgs-blog-share, wired in js/main.js: Facebook, LinkedIn, Instagram = copy, Copy Link).
const SHARE = `<div class="dgs-ga-end">
  <div class="dgs-ga-author">
    <div><div class="dgs-ga-author-name">Digital GrowthScale</div><div class="dgs-ga-author-role">Business Transformation &amp; AI Strategy</div></div>
  </div>
  <div class="dgs-blog-share" role="group" aria-label="Share this article">
    <div class="dgs-blog-share-inner">
      <span class="dgs-blog-share-label">Share</span>
      <div class="dgs-blog-share-actions">
        <button type="button" class="dgs-blog-share-btn" data-share-action="linkedin" aria-label="Share on LinkedIn"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg></button>
        <button type="button" class="dgs-blog-share-btn" data-share-action="facebook" aria-label="Share on Facebook"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg></button>
        <button type="button" class="dgs-blog-share-btn" data-share-action="instagram" aria-label="Copy link to share on Instagram"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg><span class="dgs-blog-share-tooltip" data-share-tooltip role="status" aria-live="polite"></span></button>
        <button type="button" class="dgs-blog-share-btn dgs-blog-share-btn--copy" data-share-action="copy" aria-label="Copy article link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07l-1.42 1.41"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.41-1.41"/></svg><span class="dgs-blog-share-btn-text" aria-live="polite">Copy Link</span></button>
      </div>
    </div>
  </div>
</div>`;

/* ---- Article page ---- */
function articleParts(a) {
  const p = a.page;
  const url = `${SITE}/growth-hub/${a.slug}`;
  const title = p.seo_title || a.title;
  const description = p.description;
  const image = p.social_image || a.image;
  const cover = p.cover || a.image;
  const coverAlt = p.cover_alt || a.image_alt || '';
  let body = read(`content/growth-hub/${a.slug}.html`).replace(/^\s*<!--[\s\S]*?-->\s*/, '').replace(/\s+$/, '');

  // Links to other Growth Hub items follow each item's current address (its /post/ page until it
  // moves, then /growth-hub/<slug>), so moving a post never leaves a link on the old address.
  body = body.replace(/href="(?:https?:\/\/(?:www\.)?digitalgrowthscale\.com)?\/(?:post|growth-hub)\/([a-z0-9-]+)\/?([?#][^"]*)?"/g, (all, slug, rest) => {
    const t = BY_SLUG[slug];
    return t && t.status === 'published' ? `href="${GH.href(t)}${rest || ''}"` : all;
  });

  // "On This Page": every h2, with an id (kept if given, else made from its text)
  const toc = [], used = new Set();
  body = body.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/g, (all, attrs, inner) => {
    let id = (attrs.match(/\sid="([^"]+)"/) || [])[1];
    const label = (attrs.match(/\sdata-toc="([^"]*)"/) || [])[1];
    let clean = attrs.replace(/\sdata-toc="[^"]*"/, '');
    if (!id) {
      const base = slugify(inner);
      id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      clean += ` id="${id}"`;
    }
    used.add(id);
    toc.push([id, label != null ? label : esc(strip(inner))]);
    return `<h2${clean}>${inner}</h2>`;
  });

  // Schema.org: the article, its breadcrumb, and its FAQs (unless the body carries its own)
  const graph = [
    ORG,
    Object.assign({ '@type': 'Article', '@id': `${url}#article`, headline: title, description, mainEntityOfPage: url, image, author: { '@id': ORG['@id'] }, publisher: { '@id': ORG['@id'] } }, p.date ? { datePublished: p.date } : {}),
    { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: 'Growth Hub', item: `${SITE}/growth-hub` },
      { '@type': 'ListItem', position: 3, name: a.title, item: url },
    ] },
  ];
  if (Array.isArray(p.faqs) && p.faqs.length && !/"FAQPage"/.test(body)) graph.push({ '@type': 'FAQPage', '@id': `${url}#faq`, mainEntity: p.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  const head = (mark) => headTags(mark, { title, description, url, image, type: 'article', ld: ldScript(graph) });

  const keep = GH.render(`keep-reading:${a.slug}`, data);
  const main = `<main data-dgs-js="growth-article" class="dgs-ga dgs-ga--hub" data-dgs-css="dgs-css-growth-article">
  <section class="dgs-ga-hero">
    <div class="dgs-ga-hero-inner">
      <a href="/growth-hub#${a.pillar}" class="dgs-ga-back">${ARROW_L}Back to Growth Hub</a>
      ${a.category ? `<span class="dgs-ga-cat">${esc(a.category)}</span>` : ''}
      <h1 class="dgs-ga-title">${esc(p.h1 || a.title)}</h1>
      ${p.dek ? `<p class="dgs-ga-dek">${esc(p.dek)}</p>` : ''}
      <div class="dgs-ga-meta"><span><strong>${esc(p.author || 'By Digital GrowthScale')}</strong></span>${p.date ? `<span>${new Date(p.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</span>` : ''}${p.read_time ? `<span>${esc(p.read_time)}</span>` : ''}</div>
    </div>
  </section>

  <div class="dgs-ga-cover">
    <img src="${esc(cover)}" alt="${esc(coverAlt)}" fetchpriority="high">
  </div>

  <div class="dgs-ga-layout">
${toc.length ? `    <aside class="dgs-ga-toc" data-ga-toc data-open="false">
      <button class="dgs-ga-toc-toggle" data-ga-toc-toggle aria-expanded="false">On This Page${CHEVRON}</button>
      <span class="dgs-ga-toc-label">On This Page</span>
      <ul class="dgs-ga-toc-list">
${toc.map(([id, label]) => `        <li><a href="#${id}">${label}</a></li>`).join('\n')}
      </ul>
    </aside>
` : ''}
    <article class="dgs-ga-body">
${body.split('\n').map((l) => (l ? '      ' + l : l)).join('\n')}

${SHARE.split('\n').map((l) => '      ' + l).join('\n')}
    </article>
  </div>

  <section class="dgs-ga-related">
    <div class="dgs-ga-related-inner">
      <div class="dgs-ga-related-head">
        <h2 class="dgs-ga-related-title">More perspectives from the Growth Hub.</h2>
        <a href="${HUB_HREF}" class="dgs-ga-related-viewall dgs-promise-link">Keep Reading<span class="dgs-btn-icon">${ARROW_R}</span></a>
      </div>
      <!-- Cards from data/growth-hub.json: main.js redraws them when the JSON changes -->
      <div class="dgs-ga-related-grid" data-dgs-gh="keep-reading:${a.slug}" data-dgs-gh-hash="${GH.hash(keep)}">
        ${keep}
      </div>
    </div>
  </section>

${CTA_SECTION}
</main>

<button class="dgs-ga-top" data-ga-top aria-label="Back to top"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg></button>`;

  return { url, title, description, image, head, main, progress: true };
}

/* ---- Documents ---- */
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">`;

// GHL: head tags marked data-dgs-head move into <head> (GHL's own title/description/share tags,
// from the page's SEO settings, win: ours are dropped). GHL also drops <body> classes, and the
// article CSS is scoped to them, so they go on <html> now and on <body> as soon as it exists.
const GHL_SCRIPT = `<script>
(function (d) {
  [].slice.call(d.querySelectorAll('[data-dgs-head]')).forEach(function (el) {
    if (el.parentNode === d.head) return;
    var p = el.getAttribute('property'), n = el.getAttribute('name'), r = el.getAttribute('rel'), t = el.tagName.toLowerCase();
    var key = p ? 'meta[property="' + p + '"]' : n ? 'meta[name="' + n + '"]' : r ? 'link[rel="' + r + '"]' : t === 'title' ? 'title' : null;
    var own = key && d.head.querySelector(key);
    if (own && !own.hasAttribute('data-dgs-head')) el.parentNode.removeChild(el);
    else d.head.appendChild(el);
  });
  var cls = ['dgs-page', 'dgs-css-growth-article'];
  cls.forEach(function (c) { d.documentElement.classList.add(c); });
  function body() { cls.forEach(function (c) { d.body.classList.add(c); }); }
  if (d.body) body(); else d.addEventListener('DOMContentLoaded', body);
})(document);
</script>`;

function pageBody(parts) {
  return `${parts.progress ? '<div class="dgs-ga-progress" data-ga-progress aria-hidden="true"></div>\n' : ''}${include('navbar', navbar)}

${parts.main}

${include('footer', footer)}`;
}
function pasteFile(name, label, parts, source) {
  return `<!--
  GROWTH HUB ${label}
  GHL page path: growth-hub/${name}    (SEO settings: html-templates/growth-hub/GHL-SETTINGS.md)
  Paste this WHOLE file into ONE Custom Code element on that page.
  Generated by scripts/build-growth-hub.js from ${source}.
  Do not edit here: edit the source, run npm run build:growth-hub, paste again.
-->
${parts.head(' data-dgs-head')}
${GHL_SCRIPT}
${FONTS}
<link rel="stylesheet" href="${CDN}/css/styles.css">

${pageBody(parts)}

<script src="${CDN}/js/main.js"></script>
`;
}
function previewFile(name, parts) {
  return `<!DOCTYPE html>
<!-- LOCAL PREVIEW of html-templates/growth-hub/${name}.html (local css/js and data/growth-hub.json).
     Open from a local server at the repo root. Generated by scripts/build-growth-hub.js. -->
<html lang="en" class="dgs-page dgs-css-growth-article">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${parts.head('')}
<link rel="icon" href="/favicon_io/favicon.ico" type="image/x-icon">
${FONTS}
<link rel="stylesheet" href="../../../css/styles.css">
</head>
<body class="dgs-page dgs-css-growth-article">
${pageBody(parts)}

<script src="../../../js/main.js"></script>
</body>
</html>
`;
}

/* ---- ghl-upload: one folder per published article / resource ---- */
function uploadSettings(a, p) {
  const kind = a.pillar === 'implement' ? 'Resource' : 'Article';
  return `GROWTH HUB ${kind.toUpperCase()}: ${strip(a.title)}
Generated by scripts/build-growth-hub.js from data/growth-hub.json. Do not edit: edit the source and build again.

1. In GHL, create a page (or duplicate a Growth Hub article page) with this path:

growth-hub/${a.slug}

2. Add ONE Custom Code element and paste the whole of page.html (in this folder) into it.

3. Page settings > SEO. Title:

${strip(p.title)}

   Description:

${strip(p.description)}

   Social image (link preview). It is the cover, already hosted on GHL, so paste the link:

${p.image}

4. Publish.${a.href ? `

5. Then, so the Growth Hub cards point here instead of the old blog post:
   - in data/growth-hub.json, delete the line  "href": "${a.href}"  of this item, run npm run build:growth-hub, push;
   - in GHL, add a 301 redirect from ${a.href} to /growth-hub/${a.slug}` : ''}
`;
}

/* ---- Build ---- */
const settings = [];
const built = new Set();
let pages = 0, redirects = 0, uploads = 0;
fs.mkdirSync(PREVIEW, { recursive: true });
fs.rmSync(UPLOAD, { recursive: true, force: true }); // generated: rebuilt from the JSON every time

for (const a of data.articles) {
  if (a.page) {
    const p = articleParts(a);
    const paste = pasteFile(a.slug, `ARTICLE: ${a.title.replace(/--/g, '-')}`, p, `data/growth-hub.json + content/growth-hub/${a.slug}.html`);
    write(path.join(OUT, `${a.slug}.html`), paste);
    write(path.join(PREVIEW, `${a.slug}.html`), previewFile(a.slug, p));
    settings.push(`## ${a.title}

- Status: ${a.status}${a.href ? ` · still listed at ${a.href}: once this page is live, delete "href" in data/growth-hub.json and redirect ${a.href} to /growth-hub/${a.slug} in GHL` : ''}
- Path: growth-hub/${a.slug}
- Paste: html-templates/growth-hub/${a.slug}.html
- SEO title: ${strip(p.title)}
- SEO description: ${strip(p.description)}
- Social image: ${p.image}
`);
    if (a.status === 'published' && (a.pillar === 'learn' || a.pillar === 'implement')) {
      write(path.join(UPLOAD, a.slug, 'page.html'), paste);
      write(path.join(UPLOAD, a.slug, 'settings.txt'), uploadSettings(a, p));
      uploads++;
    }
    pages++;
    built.add(a.slug);
    console.log(`article  growth-hub/${a.slug}  (${(Buffer.byteLength(paste) / 1024).toFixed(0)} KB)`);
  } else if (a.redirect) {
    const to = esc(a.redirect);
    write(path.join(OUT, `${a.slug}.html`), `<!--
  GROWTH HUB EVENT REDIRECT: ${a.title.replace(/--/g, '-')}
  GHL page path: growth-hub/${a.slug}
  Paste this whole snippet into a Custom Code element. It forwards visitors (and the Growth Hub
  cards) to the event's registration page. Generated by scripts/build-growth-hub.js from
  data/growth-hub.json ("redirect"): change the address there, build, paste again.
-->
<p style="text-align: center; padding: 40px; font-family: 'Inter', sans-serif; color: #64748b;">
  Redirecting you to the registration page... <br>
  <a href="${to}" style="color: #00B39F;">Click here if you are not redirected automatically.</a>
</p>
<script>
  window.location.replace(${JSON.stringify(a.redirect).replace(/</g, '\\u003c')});
</script>
`);
    settings.push(`## ${a.title} (event redirect)

- Status: ${a.status}${a.href ? ` · still listed at ${a.href}: once this page is live, delete "href" in data/growth-hub.json and redirect ${a.href} to /growth-hub/${a.slug} in GHL` : ''}
- Path: growth-hub/${a.slug}
- Paste: html-templates/growth-hub/${a.slug}.html
- Forwards to: ${a.redirect}
`);
    redirects++;
    built.add(a.slug);
    console.log(`redirect growth-hub/${a.slug}`);
  }
}
write(path.join(OUT, 'GHL-SETTINGS.md'), `# Growth Hub pages: GHL page settings

One GHL page per item. Create the page at the path, paste the file into one Custom Code element,
and fill the page's SEO settings with these values (GHL's own SEO fields are what link previews read).
Generated by scripts/build-growth-hub.js from data/growth-hub.json.

${settings.join('\n')}`);

// Generated files for items that no longer have a page (removed from the JSON, or no page/redirect)
for (const dir of [OUT, PREVIEW]) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.html') || built.has(f.slice(0, -5))) continue;
    const full = path.join(dir, f);
    if (/Generated by scripts\/build-growth-hub\.js/.test(fs.readFileSync(full, 'utf8').slice(0, 800))) {
      fs.unlinkSync(full);
      console.log(`removed  ${path.relative(ROOT, full)}`);
    }
  }
}

for (const rel of HUB_FILES) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { console.log(`skipped  ${rel} (not found)`); continue; }
  const before = fs.readFileSync(file, 'utf8');
  const crlf = before.includes('\r\n');
  const { html, lists } = fillLists(before.replace(/\r\n/g, '\n'), rel);
  const after = crlf ? html.replace(/\n/g, '\r\n') : html;
  if (after !== before) fs.writeFileSync(file, after);
  console.log(`hub      ${rel}: ${lists} list${lists === 1 ? '' : 's'}${after !== before ? ', updated' : ''}`);
}

console.log(`${data.articles.length} items (${GH.listed(data).length} published): ${pages} article pages, ${redirects} redirects, ${uploads} ghl-upload folders`);
