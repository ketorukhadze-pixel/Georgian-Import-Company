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

const parseJsonLenient = (filePath) => {
  const src = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let out = '', inStr = false, escChar = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], code = ch.charCodeAt(0);
    if (escChar) { out += ch; escChar = false; continue; }
    if (ch === '\\' && inStr) { out += ch; escChar = true; continue; }
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (inStr && code < 32) {
      out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch === '\t' ? '\\t' : ' ';
      continue;
    }
    out += ch;
  }
  return JSON.parse(out);
};

const readJsonIfExists = (rel, fallback) => {
  const full = path.join(ROOT, rel);
  return fs.existsSync(full) ? parseJsonLenient(full) : fallback;
};

const baseSite = readJsonIfExists('data/site.json', {});
const homeData = readJsonIfExists('content/home.json', {});
const servicesData = readJsonIfExists('content/services.json', {});
const contactData = readJsonIfExists('content/contact.json', {});
const filmsData = readJsonIfExists('content/films.json', null);
const brandsData = readJsonIfExists('content/brands.json', null);
const newsData = readJsonIfExists('content/news.json', null);

const site = {
  ...baseSite,
  hero: homeData.hero || baseSite.hero || {},
  about: homeData.about || baseSite.about || {},
  services_section: { image: servicesData.image != null ? servicesData.image : (baseSite.services_section && baseSite.services_section.image) || '' },
  services: Array.isArray(servicesData.items) ? servicesData.items : (baseSite.services || []),
  films: Array.isArray(filmsData) ? filmsData : (baseSite.films || []),
  brands: Array.isArray(brandsData) ? brandsData : (baseSite.brands || []),
  news: Array.isArray(newsData) ? newsData : (baseSite.news || []),
  contact: contactData.contact || baseSite.contact || {},
  cta: contactData.cta || baseSite.cta || {},
  strings: baseSite.strings || {},
};

const rawProjects = readJsonIfExists('content/projects.json', []);
const ASSET_V = Date.now().toString(36);

/* ---------------- helpers ---------------- */
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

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

const formatInline = (s) => esc(s)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\*([^*]+)\*/g, '<em>$1</em>');

const renderRichText = (text) => {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      closeList();
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${formatInline(bullet[1])}</li>`);
      continue;
    }
    closeList();
    const heading = line.match(/^#{1,3}\s+(.*)$/);
    if (heading) {
      out.push(`<h3>${formatInline(heading[1])}</h3>`);
      continue;
    }
    out.push(`<p>${formatInline(line)}</p>`);
  }
  closeList();
  return out.join('\n');
};

const paragraphs = (text) => String(text || '')
  .split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p>${formatInline(p)}</p>`).join('\n');

const trimWords = (s, n) => {
  const w = String(s || '').replace(/\s+/g, ' ').trim().split(' ');
  return w.length > n ? w.slice(0, n).join(' ') + '…' : w.join(' ');
};

const slugify = (s) => String(s || '').toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const url = (lang, p) => `${PREFIX[lang]}${p}`;
const abs = (p) => SITE_URL + p;
const absMedia = (p) => {
  const s = String(p || '');
  if (!s) return SITE_URL + '/assets/hero.jpg';
  if (/^https?:\/\//i.test(s)) return encodeURI(s);
  return SITE_URL + encodeURI(s.startsWith('/') ? s : `/${s}`);
};
const ldScript = (obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`;
const breadcrumbLd = (lang, items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, p], idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name,
    item: abs(url(lang, p)),
  })),
});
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
  if (site.services_section && site.services_section.image) wanted.add(site.services_section.image);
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
const HEADER_NAV = [
  ['films', '/films/'],
  ['projects', '/projects/'],
  ['services', '/services/'],
];

const FOOTER_PAGES = [
  ['home', '/'],
  ['films', '/films/'],
  ['projects', '/projects/'],
  ['services', '/services/'],
  ['news', '/news/'],
  ['contact', '/contact/'],
];

function layout(lang, o) {
  const other = lang === 'ka' ? 'en' : 'ka';
  const canonical = abs(url(lang, o.path));
  const heroTitle = pick(site.hero, 'title', lang) || 'GIC';
  const heroDesc = pick(site.hero, 'text', lang) || '';
  const title = o.title ? `${o.title} — GIC` : `GIC — ${heroTitle}`;
  const desc = trimWords(o.description || heroDesc, 30);
  const ogImage = absMedia(o.image || (site.hero && site.hero.image) || '/assets/hero.jpg');
  const navItems = HEADER_NAV.map(([k, p]) =>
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

  return `<!DOCTYPE html>
<html lang="${HTML_LANG[lang]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${o.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="ka" href="${abs(url('ka', o.path))}">
<link rel="alternate" hreflang="en" href="${abs(url('en', o.path))}">
<link rel="alternate" hreflang="x-default" href="${abs(url('ka', o.path))}">
<meta property="og:type" content="${esc(o.ogType || 'website')}">
<meta property="og:site_name" content="GIC — Georgian Import Company">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:locale:alternate" content="${OG_LOCALE[other]}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(ogImage)}">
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
      <a class="header-phone header-phone--blue" href="${telHref()}">${esc(c.phone || '')}</a>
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
      <div>
        <img class="footer-logo" src="/assets/logo-gic-white.png" alt="GIC" width="160" height="89">
        <p>${esc(t('footer_about', lang))}</p>
      </div>
      <div>
        <h4>${esc(t('pages', lang))}</h4>
        <ul>${FOOTER_PAGES.map(([k, p]) => `<li><a href="${url(lang, p)}">${esc(t(k, lang))}</a></li>`).join('')}</ul>
      </div>
      <div>
        <h4>${esc(t('contact', lang))}</h4>
        <ul>
          <li><a href="${telHref()}">${esc(c.phone || '')}</a></li>
          <li><a href="mailto:${esc(c.email || '')}">${esc(c.email || '')}</a></li>
          <li><a href="${esc(c.map || '#')}" target="_blank" rel="noopener">${esc(pick(c, 'address', lang))}</a></li>
          ${socialLinks}
        </ul>
      </div>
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
  const cta = site.cta || {};
  if (cta.enabled === false) return '';
  const c = site.contact || {};
  return `<section class="section" style="padding-top:0"><div class="container"><div class="cta-band">
  <div><h2>${esc(pick(cta, 'title', lang))}</h2><p>${esc(pick(cta, 'text', lang))}</p></div>
  <div class="hero__actions" style="margin:0">
    <a class="btn btn--primary" href="${telHref()}">${esc(c.phone || '')}</a>
    <a class="btn btn--ghost" href="mailto:${esc(c.email || '')}">${esc(c.email || '')}</a>
  </div>
</div></div></section>`;
}

function renderFilmsGridAndModals(lang) {
  const films = site.films || [];
  const btnLabel = t('read_more', lang);
  const cards = [];
  const modals = [];

  films.forEach((f, idx) => {
    const slug = f.slug || `film-${idx}`;
    const filmTitle = f[lang] || f.ka || f.en || '';
    const shortDesc = pick(f, 'desc', lang);
    const fullDetails = pick(f, 'details', lang) || shortDesc;
    const rawImg = f.image || `/assets/film-${slug}.jpg`;
    const filmImg = img(rawImg, 800);
    const cover = ['smart', 'energy', 'antitheft'].includes(slug) ? '' : ' film-card__img--contain';
    const videos = collectVideos(f);
    const videoBadge = videos.length ? `<span class="badge-video">${lang === 'ka' ? 'ვიდეო' : 'Video'}</span>` : '';
    const vidHtml = videos.length ? `<div class="media-videos">${videos.map(renderVideoPlayer).join('')}</div>` : '';
    const modalId = `film-modal-${lang}-${slug}-${idx}`;

    cards.push(`<article class="card film-card" id="${esc(slug)}">
  <div class="film-card__img${cover}"><img src="${esc(filmImg)}" alt="${esc(filmTitle)}" loading="lazy">${videoBadge}</div>
  <div class="film-card__body">
    <h3>${esc(filmTitle)}</h3>
    <p>${esc(shortDesc)}</p>
    <div class="film-card__actions">
      <button type="button" class="btn btn--outline" data-film-modal-open="${esc(modalId)}">${esc(btnLabel)}</button>
    </div>
  </div>
</article>`);

    modals.push(`<div class="film-modal" id="${esc(modalId)}" hidden role="dialog" aria-modal="true" aria-labelledby="${esc(modalId)}-title">
  <div class="film-modal__dialog">
    <button type="button" class="film-modal__close" data-film-modal-close aria-label="Close">×</button>
    ${rawImg ? `<div class="film-modal__media"><img src="${esc(filmImg)}" alt="${esc(filmTitle)}" loading="lazy"></div>` : ''}
    <h2 id="${esc(modalId)}-title">${esc(filmTitle)}</h2>
    <div class="entry-content film-modal__body">${renderRichText(fullDetails)}</div>
    ${vidHtml}
  </div>
</div>`);
  });

  return `<div class="grid grid--3">${cards.join('')}</div>\n${modals.join('\n')}`;
}

/* ---------------- pages ---------------- */
function homePage(lang) {
  const c = site.contact || {};
  const h = site.hero || {};
  const ab = site.about || {};
  const srvSec = site.services_section || {};
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LocalBusiness',
        '@id': `${SITE_URL}/#organization`,
        name: 'GIC — Georgian Import Company',
        alternateName: t('company', lang),
        legalName: t('company', lang),
        url: abs(url(lang, '/')),
        logo: abs('/assets/logo-gic.png'),
        image: absMedia(h.image || '/assets/hero.jpg'),
        telephone: c.phone,
        email: c.email,
        foundingDate: h.founded_year || '2013',
        description: pick(h, 'text', lang),
        areaServed: { '@type': 'Country', name: 'Georgia' },
        address: {
          '@type': 'PostalAddress',
          streetAddress: pick(c, 'address', lang),
          addressLocality: lang === 'en' ? 'Tbilisi' : 'თბილისი',
          addressCountry: 'GE',
        },
        brand: (site.brands || []).map((b) => ({
          '@type': 'Brand',
          name: Array.isArray(b) ? b[1] : (b.name || ''),
        })).filter((b) => b.name),
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: t('films_title', lang),
          itemListElement: (site.films || []).map((f) => ({
            '@type': 'Offer',
            itemOffered: {
              '@type': 'Product',
              name: f[lang] || f.ka || f.en || '',
              description: pick(f, 'desc', lang),
              image: absMedia(f.image || `/assets/film-${f.slug}.jpg`),
            },
          })),
        },
        sameAs: [c.facebook, c.instagram, c.linkedin].filter(Boolean),
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'GIC — Georgian Import Company',
        inLanguage: ['ka', 'en'],
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  };
  const latest = projects.slice(0, 6);
  const aboutParas = (ab[`paragraphs_${lang}`] || ab.paragraphs_ka || []);
  const heroVideos = collectVideos(h);
  const partnerPhoto = ab.partner_image || '';
  const servicePhoto = srvSec.image || '';

  const body = `
<section class="hero hero--image" style="background-image:url('${esc(h.image || '/assets/hero.jpg')}')">
  <div class="container"><div class="hero__inner">
    <span class="eyebrow">${esc(pick(h, 'eyebrow', lang))}</span>
    <h1>${esc(pick(h, 'title', lang))}</h1>
    <p>${esc(pick(h, 'text', lang))}</p>
    <div class="hero__actions">
      <a class="btn btn--primary" href="${url(lang, '/contact/')}">${esc(pick(h, 'cta_primary', lang))}</a>
      <a class="btn btn--ghost" href="${url(lang, '/projects/')}">${esc(pick(h, 'cta_secondary', lang))}</a>
    </div>
    ${heroVideos.length ? `<div class="hero__media">${renderVideoPlayer(heroVideos[0])}</div>` : ''}
  </div></div>
</section>

<section class="section"><div class="container split">
  <div>
    <span class="eyebrow">${esc(pick(ab, 'eyebrow', lang))}</span>
    <h2>${esc(pick(ab, 'title', lang))}</h2>
    <div class="entry-content">${aboutParas.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
  </div>
  ${partnerPhoto ? `<div class="about-partner-photo"><img src="${esc(img(partnerPhoto, 800))}" alt="${esc(pick(ab, 'title', lang) || 'Official Partner')}" loading="lazy"></div>` : ''}
</div></section>

<section class="section section--alt"><div class="container">
  <div class="section__head">
    <div><span class="eyebrow">${esc(t('films_eyebrow', lang))}</span><h2>${esc(t('films_title', lang))}</h2></div>
  </div>
  ${renderFilmsGridAndModals(lang)}
</div></section>

${latest.length ? `<section class="section"><div class="container">
  <div class="section__head">
    <div><span class="eyebrow">${esc(t('projects_eyebrow', lang))}</span><h2>${esc(t('projects', lang))}</h2></div>
    <a class="btn btn--outline" href="${url(lang, '/projects/')}">${esc(t('all_projects', lang))}</a>
  </div>
  <div class="grid grid--3">${latest.map((p) => projectCard(p, lang)).join('')}</div>
</div></section>` : ''}

<section class="section section--alt"><div class="container split" style="align-items:center">
  ${servicePhoto ? `<div class="services-side-photo"><img src="${esc(img(servicePhoto, 800))}" alt="${esc(t('services_title', lang))}" loading="lazy"></div>` : '<div></div>'}
  <div>
    <span class="eyebrow">${esc(t('services_eyebrow', lang))}</span>
    <h2>${esc(t('services_title', lang))}</h2>
    <ul class="check-list" style="columns:1">${(site.services || []).map((s) => `<li>${esc(s[lang] || s.ka || '')}</li>`).join('')}</ul>
  </div>
</div></section>

<section class="section" style="padding-bottom:40px"><div class="container">
  <div class="section__head"><h2>${esc(t('brands_title', lang))}</h2></div>
  <div class="brands">${(site.brands || []).map((b) => {
    const slug = Array.isArray(b) ? b[0] : (b.slug || '');
    const name = Array.isArray(b) ? b[1] : (b.name || '');
    const logo = Array.isArray(b) ? `/assets/brand-${b[0]}.png` : (b.logo || `/assets/brand-${slug}.png`);
    const country = Array.isArray(b) ? '' : pick(b, 'country', lang);
    return `<div class="brands__item">
      <img src="${esc(logo)}" alt="${esc(name)}" loading="lazy">
      ${country ? `<span class="brands__country">${esc(country)}</span>` : ''}
    </div>`;
  }).join('')}</div>
</div></section>

${ctaBand(lang)}`;
  return layout(lang, {
    path: '/', section: '', body,
    head: `<script type="application/ld+json">${JSON.stringify(ld)}</script>`,
  });
}

function servicesPage(lang) {
  const srvSec = site.services_section || {};
  const servicePhoto = srvSec.image || '';
  const body = `${pageHero(lang, t('services', lang))}
<section class="section"><div class="container split" style="align-items:center">
  ${servicePhoto ? `<div class="services-side-photo"><img src="${esc(img(servicePhoto, 800))}" alt="${esc(t('services', lang))}" loading="lazy"></div>` : `<div class="entry-content"><p>${esc(t('services_intro', lang))}</p></div>`}
  <div>
    ${servicePhoto && t('services_intro', lang) ? `<div class="entry-content" style="margin-bottom:20px"><p>${esc(t('services_intro', lang))}</p></div>` : ''}
    <ul class="check-list" style="columns:1">${(site.services || []).map((s) => `<li>${esc(s[lang] || s.ka || '')}</li>`).join('')}</ul>
  </div>
</div></section>
${ctaBand(lang)}`;
  const head = [
    ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('services', lang), '/services/']])),
    ldScript({
      '@context': 'https://schema.org',
      '@type': 'Service',
      serviceType: t('services', lang),
      provider: { '@id': `${SITE_URL}/#organization` },
      areaServed: { '@type': 'Country', name: 'Georgia' },
      hasOfferCatalog: {
        '@type': 'OfferCatalog',
        name: t('services_title', lang),
        itemListElement: (site.services || []).map((s) => ({
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: s[lang] || s.ka || '' },
        })),
      },
    }),
  ].join('\n');
  return layout(lang, { path: '/services/', section: 'services', title: t('services', lang), description: t('services_intro', lang), image: servicePhoto, head, body });
}

function filmsPage(lang) {
  const body = `${pageHero(lang, t('films', lang))}
<section class="section"><div class="container">
  <div class="entry-content" style="margin-bottom:40px"><p>${esc(t('films_intro', lang))}</p></div>
  ${renderFilmsGridAndModals(lang)}
</div></section>
${ctaBand(lang)}`;
  const head = [
    ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('films', lang), '/films/']])),
    ldScript({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: t('films_title', lang),
      itemListElement: (site.films || []).map((f, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: f[lang] || f.ka || f.en || '',
        url: `${abs(url(lang, '/films/'))}#${f.slug || `film-${idx}`}`,
      })),
    }),
  ].join('\n');
  return layout(lang, { path: '/films/', section: 'films', title: t('films', lang), description: t('films_intro', lang), head, body });
}

function projectsPage(lang) {
  const body = `${pageHero(lang, t('projects', lang))}
<section class="section"><div class="container">
  <div class="entry-content" style="margin-bottom:34px"><p>${esc(t('projects_intro', lang))}</p></div>
  ${projects.length ? `<div class="grid grid--3">${projects.map((p) => projectCard(p, lang)).join('')}</div>` : `<p>${esc(t('no_posts', lang))}</p>`}
</div></section>
${ctaBand(lang)}`;
  const head = ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('projects', lang), '/projects/']]));
  return layout(lang, { path: '/projects/', section: 'projects', title: t('projects', lang), description: t('projects_intro', lang), head, body });
}

function projectPage(p, lang) {
  const title = pick(p, 'title', lang);
  const facts = [
    ['client', p.client],
    ['film_type', pick(p, 'film_type', lang)],
    ['area', p.area ? `${p.area} ${t('m2', lang)}` : ''],
    ['year', p.year],
  ].filter(([, v]) => v);
  const others = projects.filter((x) => x !== p).slice(0, 3);
  const gallery = p.gallery.length ? `<h2 style="margin-top:40px">${esc(t('gallery', lang))}</h2>
<div class="gallery">${p.gallery.map((g) => `<a href="${esc(g)}" target="_blank" rel="noopener"><img src="${esc(img(g, 800))}" alt="${esc(title)}" loading="lazy"></a>`).join('')}</div>` : '';
  const videosBlock = (p._videos && p._videos.length)
    ? `<h2 style="margin-top:40px">${esc(t('videos', lang))}</h2><div class="media-videos">${p._videos.map(renderVideoPlayer).join('')}</div>`
    : '';
  const body = `${pageHero(lang, title, [[t('projects', lang), '/projects/'], [title]])}
<section class="section"><div class="container">
  ${facts.length ? `<dl class="project-facts">${facts.map(([k, v]) => `<div><dt>${esc(t(k, lang))}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
  ${p.image ? `<div class="project-cover"><img src="${esc(img(p.image, 1600))}" alt="${esc(title)}"></div>` : ''}
  <div class="entry-content">${paragraphs(pick(p, 'description', lang))}</div>
  ${videosBlock}
  ${gallery}
</div></section>
${others.length ? `<section class="section section--alt"><div class="container">
  <div class="section__head"><h2>${esc(t('other_projects', lang))}</h2><a class="btn btn--outline" href="${url(lang, '/projects/')}">${esc(t('all_projects', lang))}</a></div>
  <div class="grid grid--3">${others.map((x) => projectCard(x, lang)).join('')}</div>
</div></section>` : ''}`;
  const head = ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('projects', lang), '/projects/'], [title, `/projects/${p._slug}/`]]));
  return layout(lang, {
    path: `/projects/${p._slug}/`, section: 'projects', title, ogType: 'article',
    description: pick(p, 'description', lang), image: p.image ? img(p.image, 1600) : '', head, body,
  });
}

function newsPage(lang) {
  const items = (site.news || []).map((n) => {
    const nTitle = pick(n, 'title', lang) || (n.title && n.title[lang]) || '';
    const nBody = n[`body_${lang}`] || n.body_ka || (n.body && n.body[lang]) || [];
    const vids = collectVideos(n);
    const imgHtml = n.image
      ? `<div class="news-card__img news-card__img--natural"><a href="${esc(n.image)}" target="_blank" rel="noopener"><img src="${esc(n.image)}" alt="${esc(nTitle)}" loading="lazy"></a></div>`
      : '';
    const vidHtml = vids.length ? `<div class="media-videos">${vids.map(renderVideoPlayer).join('')}</div>` : '';
    return `<article class="card" style="margin-bottom:26px">
  ${n.date ? `<div class="post-meta">${esc(n.date)}</div>` : ''}
  <h2 style="font-size:1.4rem">${esc(nTitle)}</h2>
  <div class="entry-content">${(Array.isArray(nBody) ? nBody : [nBody]).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
  ${imgHtml}
  ${vidHtml}
</article>`;
  }).join('');
  const body = `${pageHero(lang, t('news', lang))}
<section class="section"><div class="container" style="max-width:860px">${items || `<p>${esc(t('no_posts', lang))}</p>`}</div></section>`;
  const head = [
    ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('news', lang), '/news/']])),
    ...(site.news || []).map((n) => ldScript({
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: pick(n, 'title', lang) || '',
      datePublished: n.date || undefined,
      image: n.image ? absMedia(n.image) : undefined,
      publisher: { '@id': `${SITE_URL}/#organization` },
    })),
  ].join('\n');
  return layout(lang, { path: '/news/', section: 'news', title: t('news', lang), description: t('news_intro', lang), head, body });
}

function contactPage(lang) {
  const c = site.contact || {};
  const addr = pick(c, 'address', lang);
  const body = `${pageHero(lang, t('contact', lang))}
<section class="section"><div class="container split" style="align-items:start">
  <div>
    <div class="entry-content"><p>${esc(t('contact_intro', lang))}</p></div>
    <ul class="contact-list">
      <li><strong>${esc(t('phone', lang))}</strong><a href="${telHref()}">${esc(c.phone || '')}</a></li>
      <li><strong>${esc(t('email', lang))}</strong><a href="mailto:${esc(c.email || '')}">${esc(c.email || '')}</a></li>
      <li><strong>${esc(t('address', lang))}</strong><a href="${esc(c.map || '#')}" target="_blank" rel="noopener">${esc(addr)}</a></li>
    </ul>
  </div>
  <iframe class="map-embed" loading="lazy" title="${esc(t('open_map', lang))}" src="https://www.google.com/maps?q=${encodeURIComponent(c.address_en || addr)}&output=embed"></iframe>
</div></section>`;
  const head = ldScript(breadcrumbLd(lang, [[t('home', lang), '/'], [t('contact', lang), '/contact/']]));
  return layout(lang, { path: '/contact/', section: 'contact', title: t('contact', lang), description: `${t('contact_intro', lang)} ${c.phone || ''}, ${c.email || ''}`, head, body });
}

function notFoundPage() {
  const lang = 'ka';
  const body = `<section class="section"><div class="container" style="text-align:center;max-width:640px">
  <h1>404</h1><h2>${esc(t('not_found', 'ka'))} / ${esc(t('not_found', 'en'))}</h2>
  <p>${esc(t('not_found_text', 'ka'))}</p>
  <a class="btn btn--primary" href="/">${esc(t('home', 'ka'))}</a> <a class="btn btn--outline" href="/en/">Home</a>
</div></section>`;
  return layout(lang, { path: '/404/', title: '404', noindex: true, body });
}

/* ---------------- build ---------------- */
async function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
  copyDir(path.join(ROOT, 'images'), path.join(OUT, 'images'));
  fs.copyFileSync(path.join(__dirname, 'styles.css'), path.join(OUT, 'assets/styles.css'));
  fs.copyFileSync(path.join(__dirname, 'main.js'), path.join(OUT, 'assets/main.js'));
  await makeThumbs();

  const paths = ['/', '/services/', '/films/', '/projects/', '/news/', '/contact/'];
  for (const lang of LANGS) {
    const base = PREFIX[lang];
    write(`${base}/index.html`, homePage(lang));
    write(`${base}/services/index.html`, servicesPage(lang));
    write(`${base}/films/index.html`, filmsPage(lang));
    write(`${base}/projects/index.html`, projectsPage(lang));
    write(`${base}/news/index.html`, newsPage(lang));
    write(`${base}/contact/index.html`, contactPage(lang));
    for (const p of projects) write(`${base}/projects/${p._slug}/index.html`, projectPage(p, lang));
  }
  write('404.html', notFoundPage());

  const all = paths.concat(projects.map((p) => `/projects/${p._slug}/`));
  const today = new Date().toISOString().slice(0, 10);
  const entries = [];
  for (const p of all) {
    for (const lang of LANGS) {
      entries.push(`  <url>
    <loc>${abs(url(lang, p))}</loc>
    <lastmod>${today}</lastmod>
    <xhtml:link rel="alternate" hreflang="ka" href="${abs(url('ka', p))}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${abs(url('en', p))}"/>
  </url>`);
    }
  }
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

  console.log(`Built ${projects.length} projects × ${LANGS.length} languages → dist/`);
}

build().catch((e) => { console.error(e); process.exit(1); });
