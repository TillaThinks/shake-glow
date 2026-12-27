// Baut dist/index.html aus template.html + content/*.json.
// Bei einem Fehler bricht der Bau ab, dann bleibt bei Netlify einfach die bisherige Version online.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'dist');
const C = {};
for (const f of fs.readdirSync(path.join(root, 'content'))) if (f.endsWith('.json')) C[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8'));

const esc = s => String(s ?? '').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s*\n\s*/g, '<br>');
const attr = s => String(s ?? '').trim().replace(/&(?=\w+;|#)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const need = (v, what) => { if (!v || !String(v).trim()) throw new Error('Fehlt: ' + what); return v; };
const media = p => {
  const rel = need(p, 'Bild').replace(/^\/+/, '');
  if (!rel.startsWith('img/') || rel.includes('..') || !fs.existsSync(path.join(root, rel))) throw new Error('Bild nicht gefunden: ' + p);
  return attr(rel);
};
const T = { en: {}, fr: {}, ar: {} };
const text = (key, v) => {
  const main = need([v?.fr, v?.en, v?.ar].find(x => x?.trim()), 'Text ' + key);
  for (const l of ['en', 'fr', 'ar']) T[l][key] = esc(v[l]?.trim() ? v[l] : main); // leere Übersetzung -> Französisch
  return T.en[key];
};
for (const sec of Object.values(C)) for (const [k, v] of Object.entries(sec)) if (v && typeof v === 'object' && ('fr' in v || 'en' in v || 'ar' in v)) text(k, v);
const { equipe: E, carte, signature: S, galerie: G, contact: K } = C;
text('role1', E.person1.role); text('role2', E.person2.role);

const drinks = carte.drinks.map((d, i) => `    <div><h3>${esc(need(d.name, 'Drink-Name'))}</h3><p data-t="d${i + 1}">${text('d' + (i + 1), d.ingredients)}</p><em data-t="t${i + 1}">${text('t' + (i + 1), d.note)}</em></div>\n`).join('');
const signature = S.drinks.map((d, i) => `        <li><b>${esc(need(d.name, 'Cocktail-Name'))}</b><span data-t="s${i + 1}">${text('s' + (i + 1), d.text)}</span></li>\n`).join('');
const shape = [' class="tall"', ' class="wide"', ' class="tall"', '', '', ' class="wide"', ' class="wide"'];
if (G.photos.length !== 7) throw new Error('Die Galerie braucht genau 7 Bilder');
const gallery = G.photos.map((p, i) => `    <div${shape[i]}>` + (/\.mp4$/i.test(p.file)
  ? `<video src="${media(p.file)}" autoplay muted loop playsinline aria-label="${attr(p.alt)}"></video>`
  : `<img src="${media(p.file)}" alt="${attr(p.alt)}" loading="lazy">`) + '</div>\n').join('');

const phone = String(K.whatsapp).replace(/\D/g, '');
if (!/^[1-9]\d{7,14}$/.test(phone)) throw new Error('WhatsApp-Nummer ungültig');
const handle = s => { const x = String(s).trim().replace(/^@/, ''); if (!/^[\w.]+$/.test(x)) throw new Error('Instagram-Name ungültig: ' + s); return x; };
const imgs = { hero: C.accueil.image, ...E.images, signature: S.image };
const js = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
const { en, ...tr } = T;
const vars = {
  '#drinks': drinks, '#signature': signature, '#gallery': gallery,
  '#translations': `const FR=${js(tr.fr)};\nconst AR=${js(tr.ar)};`,
  whatsapp: `https://wa.me/${phone}?text=${encodeURIComponent(K.message ?? '').replace(/'/g, '%27')}`,
  insta: handle(K.instagram), insta1: handle(E.person1.instagram), insta2: handle(E.person2.instagram),
  name1: esc(E.person1.name), name2: esc(E.person2.name),
};
const page = fs.readFileSync(path.join(root, 'template.html'), 'utf8').replace(/\{\{([^}]+)\}\}/g, (_, k) => {
  const v = k.startsWith('t:') ? en[k.slice(2)] : k.startsWith('img:') ? media(imgs[k.slice(4)]) : vars[k];
  if (v === undefined) throw new Error('Unbekannter Platzhalter: ' + k);
  return v;
});

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'img'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), page);
// Große Handyfotos verkleinern (nur über 700 KB); ohne sharp werden sie unverändert kopiert.
let sharp = null; try { sharp = (await import('sharp')).default; } catch {}
for (const f of fs.readdirSync(path.join(root, 'img'))) {
  const a = path.join(root, 'img', f), b = path.join(out, 'img', f);
  if (!fs.statSync(a).isFile() || f.startsWith('.')) continue;
  if (sharp && /\.(jpe?g|png|webp)$/i.test(f) && fs.statSync(a).size > 700_000) {
    try { await sharp(a).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).toFile(b); continue; } catch (e) { console.warn('Nicht verkleinert:', f, e.message); }
  }
  fs.copyFileSync(a, b);
}
console.log('Fertig:', Object.keys(en).length, 'Texte je Sprache');
