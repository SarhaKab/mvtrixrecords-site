// Back-office de NextGen Tours. Les droits sont contrôlés par la base : cette page ne contient aucun secret.
(function () {
  'use strict';
  var base = window.NEXTGEN, page = document.getElementById('page'), menu = document.getElementById('menu');
  var STATUTS = { nouvelle: 'Nouvelle', en_cours: 'En cours', terminee: 'Terminée', sans_suite: 'Sans suite' };

  // Crée un élément ; les textes passent toujours par textContent, jamais par du HTML
  function el(nom, attrs) {
    var e = document.createElement(nom);
    Object.keys(attrs || {}).forEach(function (k) { if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]); });
    [].slice.call(arguments, 2).flat(2).forEach(function (x) { if (x != null) e.append(x); });
    return e;
  }
  function montrer() { page.replaceChildren.apply(page, arguments); }
  var nb = function (n) { return Number(n).toLocaleString('fr-FR'); };
  var date = function (j, o) { return new Date(j.length === 10 ? j + 'T12:00:00Z' : j).toLocaleString('fr-FR', Object.assign({ timeZone: 'Europe/Paris' }, o)); };

  // ---------- Connexion (session gardée dans l'onglet seulement) ----------
  function session() { try { return JSON.parse(sessionStorage.getItem('gestion')); } catch (e) { return null; } }
  function garder(s) { if (s) sessionStorage.setItem('gestion', JSON.stringify({ a: s.access_token, r: s.refresh_token })); else sessionStorage.removeItem('gestion'); }
  async function jeton(type, corps) {
    var r = await fetch(base.url + '/auth/v1/token?grant_type=' + type, { method: 'POST', headers: { apikey: base.cle, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    if (r.ok) garder(await r.json());
    return r;
  }
  var renouvellement = null;
  async function appel(chemin, options, deja) {
    var s = session();
    if (!s) { connexion(); throw new Error('session'); }
    var o = options || {};
    var r = await fetch(base.url + chemin, { method: o.method || 'GET', headers: { apikey: base.cle, Authorization: 'Bearer ' + s.a, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: o.body && JSON.stringify(o.body) });
    if (r.status === 401 && !deja) {
      renouvellement = renouvellement || jeton('refresh_token', { refresh_token: s.r }).finally(function () { renouvellement = null; });
      if ((await renouvellement).ok) return appel(chemin, options, true);
    }
    if (r.status === 401) { garder(null); connexion('Ta session a expiré. Reconnecte-toi.'); throw new Error('session'); }
    if (!r.ok) throw new Error('Le serveur a répondu ' + r.status + '.');
    return r.json();
  }
  async function sortir() {
    var s = session(); garder(null);
    if (s) fetch(base.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: base.cle, Authorization: 'Bearer ' + s.a } }).catch(function () {});
    connexion();
  }
  function connexion(message) {
    menu.hidden = true;
    var err = el('p', { class: 'erreur', role: 'alert' }, message || '');
    var b = el('button', { type: 'submit' }, 'Se connecter');
    var mail = el('input', { type: 'email', autocomplete: 'username', required: true }), mdp = el('input', { type: 'password', autocomplete: 'current-password', required: true });
    montrer(el('form', { class: 'carte connexion', onsubmit: async function (e) {
      e.preventDefault(); b.disabled = true; err.textContent = '';
      try {
        var r = await jeton('password', { email: mail.value.trim(), password: mdp.value });
        if (r.ok) return demarrer();
        err.textContent = r.status === 429 ? 'Trop d’essais. Attends quelques minutes.' : 'E-mail ou mot de passe incorrect.';
      } catch (x) { err.textContent = 'Connexion impossible. Vérifie ton réseau.'; }
      b.disabled = false;
    } }, el('h1', {}, 'Gestion'), el('p', { class: 'sous' }, 'Réservé à l’équipe NextGen Tours.'), el('label', {}, 'E-mail', mail), el('label', {}, 'Mot de passe', mdp), err, b));
  }

  // ---------- Demandes ----------
  function age(n) { var a = new Date(), d = new Date(n + 'T12:00:00'); return a.getFullYear() - d.getFullYear() - (a.getMonth() < d.getMonth() || (a.getMonth() === d.getMonth() && a.getDate() < d.getDate()) ? 1 : 0); }
  function fiche(d, retirer) {
    var etat = el('span', { class: 'statut ' + d.statut }, STATUTS[d.statut]), info = el('span', { class: 'petit', role: 'status' });
    var choix = el('select', {}, Object.keys(STATUTS).map(function (k) { return el('option', { value: k, selected: k === d.statut }, STATUTS[k]); }));
    var note = el('textarea', { rows: 3, maxlength: 2000 }); note.value = d.note || '';
    var ligne = function (t, v) { return v ? [el('dt', {}, t), el('dd', {}, v)] : []; };
    return el('details', { class: 'carte' },
      el('summary', {}, el('strong', {}, d.prenom + ' ' + d.nom), el('span', {}, d.activite), el('span', { class: 'petit' }, 'Reçue le ' + date(d.cree_le, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })), etat),
      el('dl', {}, ligne('Téléphone', el('a', { href: 'tel:' + d.telephone }, d.telephone)), ligne('E-mail', el('a', { href: 'mailto:' + d.email }, d.email)),
        ligne('Naissance', date(d.naissance, { day: 'numeric', month: 'long', year: 'numeric' }) + ' (' + age(d.naissance) + ' ans)'),
        ligne('Adresse', d.adresse + ', ' + d.code_postal + ' ' + d.commune), ligne('Quartier', d.quartier), ligne('RQTH', d.rqth ? 'Oui' : 'Non'), ligne('Projet', d.message)),
      el('label', {}, 'Suivi', choix), el('label', {}, 'Note de l’équipe', note),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: async function () {
        info.textContent = 'Enregistrement…';
        try {
          var r = await appel('/rest/v1/demandes?id=eq.' + d.id, { method: 'PATCH', body: { statut: choix.value, note: note.value.trim() || null } });
          if (!r.length) throw new Error('Cette demande n’existe plus.');
          Object.assign(d, r[0]); etat.className = 'statut ' + d.statut; etat.textContent = STATUTS[d.statut]; info.textContent = 'Enregistré.';
        } catch (x) { info.textContent = 'Non enregistré. ' + x.message; }
      } }, 'Enregistrer'), el('button', { type: 'button', class: 'lien danger', onclick: async function (e) {
        var b = e.currentTarget;
        if (!b.dataset.sur) { b.dataset.sur = '1'; b.textContent = 'Confirmer : effacer pour toujours'; return; }
        try { await appel('/rest/v1/demandes?id=eq.' + d.id, { method: 'DELETE' }); retirer(d); } catch (x) { info.textContent = 'Non effacée. ' + x.message; }
      } }, 'Effacer la demande'), info));
  }
  async function demandes() {
    var l = await appel('/rest/v1/demandes?select=*&order=cree_le.desc&limit=1000');
    var liste = el('div'), f = el('select', { onchange: afficher }, el('option', { value: '' }, 'Toutes'), Object.keys(STATUTS).map(function (k) { return el('option', { value: k }, STATUTS[k]); }));
    function afficher() {
      var v = l.filter(function (d) { return !f.value || d.statut === f.value; });
      liste.replaceChildren.apply(liste, v.length ? v.map(function (d) { return fiche(d, function (x) { l = l.filter(function (y) { return y !== x; }); afficher(); }); }) : [el('p', { class: 'carte' }, f.value ? 'Aucune demande avec ce suivi.' : 'Aucune demande pour le moment.')]);
    }
    afficher();
    return [el('h1', {}, 'Demandes'), el('p', { class: 'sous' }, 'Formulaire « Lance ton activité ». Chaque demande est effacée automatiquement au bout de 12 mois.'), el('div', { class: 'filtres' }, el('label', {}, 'Suivi', f)), liste];
  }

  // ---------- Rendez-vous ----------
  async function rendezVous() {
    var jourParis = function (d) { return d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }); };
    var champs = 'id,debut,nom,email,telephone,sujet,annule_le,confirmation_envoyee_le';
    var l = await appel('/rest/v1/rendez_vous?select=' + champs + '&order=debut&limit=1000'), bloques = await appel('/rest/v1/jours_bloques?select=jour&order=jour&jour=gte.' + jourParis(new Date()));
    // Un appel reste « à venir » jusqu'à la fin de sa demi-heure
    var limite = Date.now() - 18e5, futurs = l.filter(function (x) { return !x.annule_le && Date.parse(x.debut) >= limite; });
    var autres = l.filter(function (x) { return futurs.indexOf(x) < 0; }).reverse();
    var carte = function (x, etat) { return el('article', { class: 'carte' },
      el('div', { class: 'ligne' }, el('strong', {}, date(x.debut, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })), el('span', {}, x.nom), etat ? el('span', { class: 'statut' }, etat) : null),
      el('div', { class: 'ligne' }, el('a', { href: 'tel:' + x.telephone }, x.telephone), el('a', { href: 'mailto:' + x.email }, x.email), x.confirmation_envoyee_le ? null : el('span', { class: 'petit' }, 'Confirmation non envoyée')),
      x.sujet ? el('p', {}, x.sujet) : null); };
    var jour = el('input', { type: 'date', min: jourParis(new Date()), required: true }), info = el('p', { class: 'petit', role: 'status' });
    var changer = async function (chemin, options) { try { await appel('/rest/v1/jours_bloques' + chemin, options); ouvrir(); } catch (x) { info.textContent = 'Non enregistré. ' + x.message; } };
    return [el('h1', {}, 'Rendez-vous'), el('p', { class: 'sous' }, 'Appels réservés sur mvtrixrecords.fr, du lundi au vendredi, de 9 h à 12 h et de 14 h à 17 h (heure de Paris). Effacés 12 mois après leur date.'),
      el('h2', {}, 'À venir')].concat(futurs.length ? futurs.map(function (x) { return carte(x); }) : el('p', { class: 'carte' }, 'Aucun rendez-vous à venir.'),
      el('section', { class: 'carte' }, el('h2', {}, 'Jours sans rendez-vous'), el('p', { class: 'petit' }, 'Bloque tes absences. Les week-ends et les jours fériés le sont déjà. Les rendez-vous déjà pris ce jour-là restent à honorer.'),
        el('form', { class: 'actions', onsubmit: function (e) { e.preventDefault(); if (bloques.some(function (b) { return b.jour === jour.value; })) { info.textContent = 'Ce jour est déjà bloqué.'; return; } changer('', { method: 'POST', body: { jour: jour.value } }); } }, el('label', {}, 'Jour à bloquer', jour), el('button', { type: 'submit' }, 'Bloquer')), info,
        bloques.map(function (b) { return el('div', { class: 'ligne' }, date(b.jour, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), el('button', { type: 'button', class: 'lien', onclick: function () { changer('?jour=eq.' + b.jour, { method: 'DELETE' }); } }, 'Rouvrir')); })),
      el('h2', {}, 'Passés et annulés'), autres.length ? autres.map(function (x) { return carte(x, x.annule_le ? 'Annulé' : 'Passé'); }) : el('p', { class: 'carte' }, 'Rien pour le moment.'));
  }

  // ---------- Visites ----------
  var periode = 30;
  function svg(nom, a) { var e = document.createElementNS('http://www.w3.org/2000/svg', nom); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
  function graphe(d) {
    var jours = [], par = {}; d.jours.forEach(function (x) { par[x.jour] = x; });
    for (var t = Date.parse(d.debut + 'T12:00:00Z'); t <= Date.parse(d.fin + 'T12:00:00Z'); t += 864e5) { var j = new Date(t).toISOString().slice(0, 10); jours.push(par[j] || { jour: j, visites: 0, vues: 0 }); }
    var max = Math.max.apply(null, jours.map(function (x) { return Number(x.visites); }).concat(1)), n = jours.length;
    var detail = el('p', { class: 'petit' }, 'Maximum : ' + nb(max) + ' visite' + (max > 1 ? 's' : '') + ' en un jour. Touche une barre pour le détail.');
    var s = svg('svg', { class: 'graphe', viewBox: '0 0 ' + n * 10 + ' 100', preserveAspectRatio: 'none', role: 'group', 'aria-label': 'Visites par jour' });
    s.append(svg('line', { x1: 0, x2: n * 10, y1: 100, y2: 100 }));
    jours.forEach(function (x, i) {
      var h = x.visites / max * 96, texte = date(x.jour, { weekday: 'long', day: 'numeric', month: 'long' }) + ' : ' + nb(x.visites) + ' visite' + (x.visites > 1 ? 's' : '') + ', ' + nb(x.vues) + ' page' + (x.vues > 1 ? 's' : '') + ' vue' + (x.vues > 1 ? 's' : '');
      var g = svg('g', { tabindex: x.visites > 0 ? 0 : -1, role: 'img', 'aria-label': texte });
      g.append(svg('rect', { class: 'fond', x: i * 10, y: 0, width: 10, height: 100 }), svg('rect', { class: 'barre', x: i * 10 + 1, y: 100 - h, width: 8, height: h }));
      ['mouseenter', 'focus', 'click'].forEach(function (e) { g.addEventListener(e, function () { detail.textContent = texte; }); });
      s.append(g);
    });
    return el('section', { class: 'carte' }, el('h2', {}, 'Visites par jour'), detail, s, el('div', { class: 'axe petit' }, el('span', {}, date(d.debut, { day: 'numeric', month: 'short' })), el('span', {}, date(d.fin, { day: 'numeric', month: 'short' }))));
  }
  async function visites() {
    var d = await appel('/rest/v1/rpc/admin_visites', { method: 'POST', body: { p_jours: periode } });
    var somme = function (k) { return d.jours.reduce(function (t, x) { return t + Number(x[k]); }, 0); }, v = somme('visites'), p = somme('vues');
    var NOMS = { direct: 'Accès direct ou inconnu', telephone: 'Téléphone', ordinateur: 'Ordinateur ou tablette', '/': 'Accueil' };
    var chiffre = function (t, x, s) { return el('section', { class: 'carte' }, el('div', { class: 'petit' }, t), el('div', { class: 'chiffre' }, x), el('div', { class: 'petit' }, s)); };
    var table = function (t, l) { return el('section', { class: 'carte' }, el('h2', {}, t), l.length ? el('table', {}, el('tbody', {}, l.map(function (x) { return el('tr', {}, el('td', {}, NOMS[x.nom] || x.nom), el('td', {}, nb(x.nombre))); }))) : el('p', { class: 'petit' }, 'Rien sur cette période.')); };
    return [el('h1', {}, 'Visites'), el('p', { class: 'sous' }, 'Site mvtrixrecords.fr. Une visite est une arrivée sur le site, pas une personne. Comptage sans cookie ; tes propres visites sont comptées aussi.'),
      el('div', { class: 'filtres' }, el('label', {}, 'Période', el('select', { onchange: function (e) { periode = Number(e.target.value); ouvrir(); } }, [[1, 'Aujourd’hui'], [7, '7 derniers jours'], [30, '30 derniers jours'], [90, '90 derniers jours'], [365, '12 derniers mois']].map(function (o) { return el('option', { value: o[0], selected: o[0] === periode }, o[1]); })))),
      el('div', { class: 'grille' }, chiffre('Visites', nb(v), d.mesure_depuis ? 'Mesuré depuis le ' + date(d.mesure_depuis, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Aucune visite comptée pour le moment'), chiffre('Pages vues', nb(p), 'Toutes les pages ouvertes')),
      periode > 1 ? graphe(d) : null, el('div', { class: 'grille' }, table('D’où viennent les visites', d.sources), table('Pages les plus vues', d.pages), table('Appareils', d.appareils))].filter(Boolean);
  }

  // ---------- Navigation ----------
  var tour = 0;
  async function ouvrir() {
    if (!session()) return connexion();
    var ECRANS = { visites: visites, 'rendez-vous': rendezVous, demandes: demandes }, ecran = ECRANS[location.hash.slice(1)] ? location.hash.slice(1) : 'demandes', moi = ++tour;
    menu.querySelectorAll('a').forEach(function (a) { if (a.hash === '#' + ecran) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    montrer(el('p', {}, 'Chargement…'));
    try { var r = await ECRANS[ecran](); if (moi === tour && session()) montrer.apply(null, r); }
    catch (x) { if (x.message !== 'session' && moi === tour) montrer(el('p', { class: 'erreur', role: 'alert' }, 'Impossible de charger cette page. ' + x.message), el('button', { type: 'button', onclick: ouvrir }, 'Réessayer')); }
  }
  async function demarrer() {
    if (!session()) return connexion();
    try {
      if (!(await appel('/rest/v1/rpc/est_admin', { method: 'POST', body: {} }))) { garder(null); return connexion('Ce compte n’a pas accès à la gestion de NextGen Tours.'); }
      menu.hidden = false; ouvrir();
    } catch (x) { if (x.message !== 'session') montrer(el('p', { class: 'erreur', role: 'alert' }, 'Connexion à la base impossible. ' + x.message), el('button', { type: 'button', onclick: demarrer }, 'Réessayer')); }
  }
  document.getElementById('sortir').addEventListener('click', sortir);
  addEventListener('hashchange', function () { if (!menu.hidden) ouvrir(); });
  if (!base.url) montrer(el('p', { class: 'carte' }, 'La gestion n’est pas encore ouverte : sa base de données reste à créer.'));
  else demarrer();
})();
