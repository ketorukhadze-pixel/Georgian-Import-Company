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
  .replace(/&/g, '&' + 'amp;')
  .replace(/</g, '&' + 'lt;')
  .replace(/>/g, '&' + 'gt;')
  .replace(/"/g, '&' + 'quot;')
  .replace(/'/g, '&' + '#39;');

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

const formatInline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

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
  const heroTitle = pick(site.hero,
