/**
 * GIC — სტატიკური საიტის აწყობა.
 * კითხულობს content/projects.json და data/site.json-ს (Pages CMS-იდან),
 * ქმნის dist/ საქაღალდეს: ქართული — /, ინგლისური — /en/.
 * გაშვება: node src/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://www.gic.com.ge').replace(/\/$/, '');
const LANGS = ['ka', 'en'];
const PREFIX = { ka: '', en: '/en' };
const HTML_LANG = { ka: 'ka', en: 'en' };
const OG_LOCALE = { ka: 'ka_GE', en: 'en_US' };

const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/site.json'), 'utf8'));
const rawProjects = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/projects.json'), 'utf8'));
const ASSET_V = Date.now().toString(36);

/* ---------------- helpers ---------------- */
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>')
  .replace(/"/g, '"').replace(/'/g, ''');

const t = (key, lang) => {
  const s = site.strings || {};
  const val = s[`${key}_${lang}`];
  if (val && String(val).trim()) return String(val);
  if (s[key] && typeof s[key] === 'object' && s[key][lang]) return s[key][lang];
  return s[`${key}_ka`] || s[`${key}_en`] || key;
};

const pick = (obj, base, lang) => {
  if (!obj) return '';
  const v = obj[`${base}_${lang}`];
  return v && String(v).trim() ? v : obj[`${base}_ka`] || obj[`${base}_en`] || '';
};

const paragraphs = (text) => String(text || '')
  .split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p>${esc(p)}</p>`).join('\n');

const trimWords = (s, n) => {
  const w = String(s || '').replace(/\s+/g, ' ').trim().split(' ');
  return w.length > n ? w.slice(0, n).join(' ') + '…' : w.join(' ');
};

const slugify = (s) => String(s || '').toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const url = (lang, p) => `${PREFIX[lang]}${p}`;
const abs = (p) => SITE_URL + p;
const telHref = () => 'tel:' + String((site.contact && site.contact.phone) || '').replace(/[^0-9+]/g, '');

function write(rel, content) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

/* ---------------- video renderer ---------------- */
function parseEmbedUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (!u) return null;
  const ytMatch = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  const vimeoMatch = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  return null;
}

function renderVideoPlayer(src) {
  const clean = String(src || '').trim();
  if (!clean) return '';
  const embed = parseEmbedUrl(clean);
  if (embed) {
    return `<div class="video-box video-box--embed"><iframe src="${esc(embed)}" title="Video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
  }
  const safeSrc = clean.startsWith('http') || clean.startsWith('/') ? clean : `/${clean}`;
  return `<div class="video-box"><video controls playsinline preload="metadata" src="${esc(safeSrc)}"></video></div>`;
}

function collectVideos(item) {
  const list = [];
  if (item && item.video_file && String(item.video_file).trim()) list.push(String(item.video_file).trim());
  if (item && item.video_url && String(item.video_url).trim()) list.push(String(item.video_url).trim());
  if (item && Array.isArray(item.videos)) {
    for (const v of item.videos) {
      if (v && String(v).trim() && !list.includes(String(v).trim())) list.push(String(v).trim());
    }
  }
  return list;
}

/* ---------------- projects ---------------- */
function normalizeProjects() {
  const used = new Set();
  const list = (Array.isArray(rawProjects) ? rawProjects : [])
    .map((p, i) => ({ ...p, _i: i }))
    .filter((p) => p && !p.hidden && (p.title_ka || p.title_en));
  list.sort((a, b) => String(b.date || '9999').localeCompare(String(a.date || '9999')) || a._i - b._i);
  for (const p of list) {
    let s = slugify(p.slug) || slugify(p.title_en) || slugify(p.title_ka) || `project-${p._i + 1}`;
    const base = s;
    let n = 2;
    while (used.has(s)) s = `${base}-${n++}`;
    used.add(s);
    p._slug = s;
    p.gallery = (Array.isArray(p.gallery) ? p.gallery : []).filter(Boolean);
    p._videos = collectVideos(p);
  }
  return list;
}
const projects = normalizeProjects();

/* ---------------- images (optional resize with sharp) ---------------- */
const thumbs = new Map();
async function makeThumbs() {
  let sharp;
  try { sharp = require('sharp'); } catch (e) { console.log('sharp not installed — original images are used'); return; }
  const wanted = new Set();
  for (const p of projects) {
    if (p.image) wanted.add(p.image);
    p.gallery.forEach((g) => wanted.add(g));
  }
  for (const f of (site.films || [])) {
    if (f.image) wanted.add(f.image);
  }
  for (const n of (site.news || [])) {
    if (n.image) wanted.add(n.image);
  }
  for (const src of wanted) {
    if (!/^\/images\//.test(src) || !/\.(jpe?g|png|webp)$/i.test(src)) continue;
    const input = path.join(ROOT, decodeURIComponent(src));
    if (!fs.existsSync(input)) continue;
    const name = path.basename(src).replace(/\.[^.]+$/, '');
    for (const w of [800, 1600]) {
      const rel = `/images/_w/${name}-${w}.webp`;
      try {
        fs.mkdirSync(path.join(OUT, 'images/_w'), { recursive: true });
        await sharp(input).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(OUT, rel));
        thumbs.set(`${src}|${w}`, rel);
      } catch (e) { console.warn('resize failed:', src, e.message); }
    }
  }
}
const img = (src, w = 800) => thumbs.get(`${src}|${w}`) || src;

/* ---------------- layout ---------------- */
const NAV = [
  ['services', '/services/'],
  ['films', '/films/'],
  ['projects', '/projects/'],
  ['news', '/news/'],
  ['contact', '/contact/'],
];

const NAV_MAP = Object.fromEntries(NAV);
const DEFAULT_NAV_ORDER = ['projects', 'services', 'films', 'news', 'contact'];

function getNavItems() {
  const rawOrder = Array.isArray(site.header_nav) && site.header_nav.length
    ? site.header_nav
    : DEFAULT_NAV_ORDER;
  const seen = new Set();
  const ordered = [];

  for (const key of rawOrder) {
    if (NAV_MAP[key] && !seen.has(key)) {
      seen.add(key);
      ordered.push([key, NAV_MAP[key]]);
    }
  }
  for (const [key, href] of NAV) {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push([key, href]);
    }
  }
  return ordered;
}

function layout(lang, o) {
  const other = lang === 'ka' ? 'en' : 'ka';
  const canonical = abs(url(lang, o.path));
  const heroTitle = pick(site.hero, 'title', lang) || 'GIC';
  const heroDesc = pick(site.hero, 'text', lang) || '';
  const title = o.title ? `${o.title} — GIC` : `GIC — ${heroTitle}`;
  const desc = trimWords(o.description || heroDesc, 30);
  const ogImage = abs(o.image || (site.hero && site.hero.image) || '/assets/hero.jpg');
  const activeNav = getNavItems();
  const navItems = activeNav.map(([k, p]) =>
    `<li class="${o.section === k ? 'is-current' : ''}"><a href="${url(lang, p)}">${esc(t(k, lang))}</a></li>`).join('');
  const langSwitch = LANGS.map((l) =>
    `<li class="${l === lang ? 'is-active' : ''}"><a href="${url(l, o.path)}" hreflang="${l}" lang="${l}">${l.toUpperCase()}</a></li>`).join('');

  const c = site.contact || {};
  const socialLinks = [
    c.facebook ? `<li><a href="${esc(c.facebook)}" target="_blank" rel="noopener">Facebook</a></li>` : '',
    c.instagram ? `<li><a href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram</a></li>` : '',
    c.linkedin ? `<li><a href="${esc(c.linkedin)}" target="_blank" rel="noopener">LinkedIn</a></li>` : '',
    c.whatsapp ? `<li><a href="${esc(c.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a></li>` : '',
  ].filter(Boolean).join('');

  const fConf = site.footer || {};
  const fLogo = (fConf.logo && String(fConf.logo).trim()) || '/assets/logo-gic-white.png';
  const fCols = {
    about: `<div>
        <img class="footer-logo" src="${esc(fLogo)}" alt="GIC" width="160" height="89">
        <p>${esc(t('footer_about', lang))}</p>
      </div>`,
    pages: `<div>
        <h4>${esc(t('pages', lang))}</h4>
        <ul>${activeNav.map(([k, p]) => `<li><a href="${url(lang, p)}">${esc(t(k, lang))}</a></li>`).join('')}</ul>
      </div>`,
    contact: `<div>
        <h4>${esc(t('contact', lang))}</h4>
        <ul>
          <li><a href="${telHref()}">${esc(c.phone || '')}</a></li>
          <li><a href="mailto:${esc(c.email || '')}">${esc(c.email || '')}</a></li>
          <li><a href="${esc(c.map || '#')}" target="_blank" rel="noopener">${esc(pick(c, 'address', lang))}</a></li>
          ${socialLinks}
        </ul>
      </div>`
  };
  const validCols = ['about', 'pages', 'contact'];
  const requestedOrder = String(fConf.layout || 'about-pages-contact')
    .split('-')
    .map((x) => x.trim())
    .filter((k) => validCols.includes(k));
  const finalOrder = requestedOrder.concat(validCols.filter((k) => !requestedOrder.includes(k)));
  const renderedCols = finalOrder.map((k) => fCols[k]).join('');

  return `<!DOCTYPE html>
<html lang="${HTML_LANG[lang]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="ka" href="${abs(url('ka', o.path))}">
<link rel="alternate" hreflang="en" href="${abs(url('en', o.path))}">
<link rel="alternate" hreflang="x-default" href="${abs(url('ka', o.path))}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="GIC">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:locale:alternate" content="${OG_LOCALE[other]}">
<link rel="icon" type="image/png" href="/assets/favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;600;700;800&display=swap">
<link rel="stylesheet" href="/assets/styles.css?v=${ASSET_V}">
${o.head || ''}
</head>
<body>
<a class="screen-reader-text" href="#content">Skip to content</a>
<header class="site-header">
  <div class="container site-header__inner">
    <a class="site-logo" href="${url(lang, '/')}" rel="home"><img src="/assets/logo-gic.png" alt="GIC — Georgian Import Company" width="200" height="111"></a>
    <nav class="main-nav" id="main-nav" aria-label="${esc(t('menu', lang))}"><ul>${navItems}</ul></nav>
    <div class="header-tools">
      <a class="header-phone" href="${telHref()}">${esc(c.phone || '')}</a>
      <ul class="lang-switch">${langSwitch}</ul>
      <button class="nav-toggle" aria-controls="main-nav" aria-expanded="false" aria-label="${esc(t('menu', lang))}"><span></span><span></span><span></span></button>
    </div>
  </div>
</header>
<main id="content">
${o.body}
</main>
<footer class="site-footer">
  <div class="container">
    <div class="footer-grid">
      ${renderedCols}
    </div>
    <div class="footer-bottom">© ${new Date().getFullYear()} ${esc(t('company', lang))}. ${esc(t('rights', lang))}</div>
  </div>
</footer>
<script src="/assets/main.js?v=${ASSET_V}" defer></script>
</body>
</html>
`;
}

/* ---------------- components ---------------- */
function pageHero(lang, title, crumbs = []) {
  const trail = [`<a href="${url(lang, '/')}">${esc(t('home', lang))}</a>`]
    .concat(crumbs.map(([label, href]) => (href ? `<a href="${url(lang, href)}">${esc(label)}</a>` : esc(label))))
    .join(' / ');
  return `<section class="page-hero"><div class="container"><div class="breadcrumbs">${trail}</div><h1>${esc(title)}</h1></div></section>`;
}

function projectMeta(p, lang) {
  const parts = [];
  const ft = pick(p, 'film_type', lang);
  if (ft) parts.push(ft);
  if (p.area) parts.push(`${p.area} ${t('m2', lang)}`);
  if (p._videos && p._videos.length) parts.push(lang === 'ka' ? 'ვიდეოთი' : 'Video');
  return parts.join(' · ');
}

function projectCard(p, lang) {
  const title = pick(p, 'title', lang);
  const meta = projectMeta(p, lang);
  const media = p.image
    ? `<img src="${esc(img(p.image, 800))}" alt="${esc(title)}" loading="lazy">`
    : `<div class="project-card__placeholder">${esc(title)}</div>`;
  return `<a class="project-card" href="${url(lang, `/projects/${p._slug}/`)}">
  <div class="project-card__media">${media}</div>
  <div class="project-card__body">
    ${meta ? `<div class="project-card__meta">${esc(meta)}</div>` : ''}
    <h3>${esc(title)}</h3>
    <p>${esc(trimWords(pick(p, 'description', lang), 20))}</p>
  </div>
</a>`;
}

function ctaBand(lang) {
  const cta =
