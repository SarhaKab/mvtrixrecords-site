// Lecture et nettoyage d'un signal de visite (à part du serveur pour être testé : node --test)
const HOTES = ['mvtrixrecords.fr'];
const ROBOTS = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|monitor|curl|wget|python|axios|node/i;
const hote = (h: string) => h.toLowerCase().replace(/^www\./, '');

export function lire(origine: string, navigateur: string, corps: string) {
  try { if (!HOTES.includes(hote(new URL(origine).hostname))) return null; } catch { return null; }
  if (!navigateur || ROBOTS.test(navigateur)) return null;
  let b: Record<string, unknown>;
  try { b = JSON.parse(corps); } catch { return null; }
  if (!b || typeof b !== 'object') return null;

  // Chemin seul ; toute partie qui ressemble à un identifiant est masquée
  const brut = typeof b.p === 'string' ? b.p.split(/[?#]/)[0] : '/';
  let page = '/' + brut.split('/').filter(Boolean)
    .map((m) => (/^[0-9a-f-]{16,}$/i.test(m) || /^\d{4,}$/.test(m) || m.includes('@') || m.includes('%40') ? ':id' : m)).join('/');
  page = page.replace(/\.html$/, '').replace(/^\/index$/, '/').slice(0, 120);
  if (!/^[\w\-./:()[\]%]*$/.test(page)) page = '(autres)';
  if (page === '/gestion') return null; // le back-office n'est pas le site

  const lien = typeof b.s === 'string' ? b.s.toLowerCase().trim() : '';
  const venu = typeof b.r === 'string' ? hote(b.r.trim()) : '';
  const source = venu === 'interne' || HOTES.includes(venu) ? 'interne'
    : /^[a-z0-9_.-]{1,40}$/.test(lien) && lien !== 'interne' ? lien
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(venu) && venu.length <= 80 ? venu
    : 'direct';
  return { page, source, appareil: b.a === 'telephone' ? 'telephone' : 'ordinateur' };
}
