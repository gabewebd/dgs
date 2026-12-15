# Growth Hub pages: one GHL page each (no GHL blog)

Same setup as Faith Works (`fw/poc/ghl-cms-pages`): the content lives in JSON, a build script turns
each item into one full HTML file, and you paste that file into its own GHL page.

| File | What |
| --- | --- |
| `data/growth-hub.json` | Every article, resource and event: card fields (title, excerpt, image, category, pillar, status) and either `page` (SEO title, description, dek, read time, date) or `redirect` (events that forward to a registration page). Order = order on the hub, newest first per pillar. |
| `content/growth-hub/<slug>.html` | The article body. Every `<h2>` becomes an "On This Page" entry (`data-toc="..."` sets a shorter label). The 18 posts moved from the GHL blog keep their own `<style>`, exactly as they are live. `_template.html` is the starting point for a new article. |
| `scripts/build-growth-hub.js` | `npm run build:growth-hub`. Writes everything below and refreshes the hub's cards. |
| `html-templates/growth-hub/<slug>.html` | **Paste file** for each article / event redirect. |
| `html-templates/growth-hub/_preview/` | The same pages with local css/js. They open straight from disk. |
| `html-templates/growth-hub/GHL-SETTINGS.md` | The path and SEO fields to type into each GHL page. |
| `ghl-upload/growth-hub/<slug>/` | **Ready-to-copy folder** for each published article and resource (like Faith Works' `ghl-upload`): `page.html` to paste, `settings.txt` with the path, SEO title, description and social image (the cover link, already on GHL) in the order you fill them. Rebuilt every time. |
| `ghl-upload/growth-hub/<slug>/` | **Ready-to-copy folder** for each published article and resource (like Faith Works' `ghl-upload`): `page.html` to paste, `settings.txt` with the path, SEO title, description and social image (the cover link, already on GHL) in the order you fill them. Rebuilt every time. |

The hub's Insights & Resources list (articles and resources together, newest first, with a search box,
All / Articles / Resources tabs and page numbers) and every article's Keep reading cards come
from `data/growth-hub.json`. `main.js` loads it from dgs-omega on every visit, so **a new item shows
up everywhere without editing any GHL page.**

## Move the existing posts (one time)

For each item in `GHL-SETTINGS.md`:
1. Create a GHL page at `growth-hub/<slug>`, paste `html-templates/growth-hub/<slug>.html` into one
   Custom Code element, fill the SEO settings, publish.
2. In `data/growth-hub.json`, delete that item's `"href": "/post/<slug>"` line. Run the build and push.
   The cards and links inside other posts now point to `/growth-hub/<slug>`.
3. In GHL, redirect `/post/<slug>` to `/growth-hub/<slug>` (301), so old links and Google keep working.

Until step 2, cards keep pointing at the live `/post/` page, so nothing breaks halfway.

## Publish a new article

1. Copy `content/growth-hub/_template.html` to `content/growth-hub/<slug>.html` and write the body.
2. Add an entry at the top of its pillar in `data/growth-hub.json`: `slug`, `status: "published"`,
   `pillar`, `category`, `title`, `excerpt`, `image`, `image_alt`, and `page` with `seo_title`,
   `description`, `dek`, `read_time`, `date` (YYYY-MM-DD) and optional `faqs` (`[{ "q": "", "a": "" }]`).
   No `href`.
3. `npm run build:growth-hub`, commit, push.
4. In GHL, duplicate an article page, set the path to `growth-hub/<slug>`, paste the new file, fill the
   SEO settings from `GHL-SETTINGS.md`, publish.

`status: "draft"` builds the page but keeps it off the hub and Keep reading.
An event that only forwards to a registration page: give it `"redirect": "https://..."` and no `page`.

## One-time setup on the live site

- Push `data/`, `js/main.js`, `css/styles.css`, `.vercelignore` (it now ships `data/`) and `vercel.json`
  (lets GHL pages read `/data/`).
- Growth Hub page: paste the whole of `html-templates/growth-hub.html` (head tags into the page's
  head, the rest into one Custom Code element), replacing the old code boxes and the two native GHL
  Blog widgets. There is no separate library page: the hub's search covers everything.

The `learn/`, `implement/` and `connect/` folders here are older hand-built pages, not part of this build.
