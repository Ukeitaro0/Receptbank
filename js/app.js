/* Receptbank – vardagsmiddagar enligt måltidsmallen + Bygg din tallrik.
 * Ren JS utan beroenden. All data sparas i webbläsarens localStorage.
 */
(() => {
  'use strict';

  /* ================= Grund ================= */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('sv-SE', { maximumFractionDigits: d });
  const kr = (x) => `${Math.round(x).toLocaleString('sv-SE')} kr`;
  const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'recept';
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const KEY = 'receptbank.v1';
  const KID = 0.4; // Viggos portion av huvudrätten, i vuxenportioner
  const FAT_REQ = { 1: 1, 2: 2, 3: 2.5, 4: 1 };
  const GROUP_NAME = { 1: 'Fetare', 2: 'Medel', 3: 'Magert', 4: 'Vegetariskt' };
  const CARB_G = { rot: 100, sot: 50, gra50: 50, gra20: 20 };
  const CARB_NAME = { rot: 'rotfrukt/frukt/bär 100 g', sot: 'sötare rotfrukt/frukt 50 g', gra50: 'gråzon 50 g', gra20: 'gråzon 20 g' };
  const ROLE_NAME = { protein: 'Protein', fat: 'Fett', main: 'Huvudgrönsak', side: 'Sidogrönsak', carb: 'Kolhydrat', other: 'Övrigt' };
  const MEALS = ['frukost', 'lunch', 'middag'];
  const MEAL_NAME = { frukost: 'Frukost', lunch: 'Lunch', middag: 'Middag' };
  const DAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];

  const DEFAULT_STATE = {
    v: 1,
    profile: {
      hh: { adults: 3, boxes: 2, kids: 1 },
      likes: [],
      avoid: ['Aubergine'],
      allergies: [],
      viggo: [],
      equipment: ['Ugn', 'Stekpanna', 'Stektermometer'],
      ldl: true, satDinner: 7.5,
      satBudget: 19, cholGoal: 300, bgGoal: 3,
      costMin: 25, costMax: 45,
      theme: 'auto', shopSort: 'avd'
    },
    recipes: {}, hidden: [], plan: {}, plates: {}, customIng: [], shop: {},
    /* Skafferi: sådant som alltid finns hemma och därför inte hamnar på inköpslistan. */
    pantry: ['salt', 'kryddor', 'soja', 'vinager', 'senap', 'buljong'], shopNeed: {}, shopExtra: {}
  };

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v) {
        const m = Object.assign(clone(DEFAULT_STATE), s);
        m.profile = Object.assign(clone(DEFAULT_STATE.profile), s.profile || {});
        m.profile.hh = Object.assign(clone(DEFAULT_STATE.profile.hh), (s.profile || {}).hh || {});
        if (m.profile.hh.big) m.profile.hh.adults += m.profile.hh.big; delete m.profile.hh.big; // storbarn = vuxna
        return m;
      }
    } catch (e) { /* trasig data – börja om */ }
    return clone(DEFAULT_STATE);
  }
  let S = load();
  function applyTheme() {
    const t = S.profile.theme || 'auto';
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const m = $('meta[name=theme-color]'); if (m) m.content = dark ? '#0e1626' : '#e8edf3';
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* lagring saknas (t.ex. förhandsvisning) */ } };

  /* ================= Datum ================= */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const wdIdx = (s) => (parseISO(s).getDay() + 6) % 7;
  const dayName = (s) => DAYS[wdIdx(s)];
  const shortDate = (s) => parseISO(s).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
  const mondayOf = (s) => addDays(s, -wdIdx(s));
  const weekDays = (offset = 0) => { const m = addDays(mondayOf(today()), offset * 7); return [...Array(7)].map((_, i) => addDays(m, i)); };
  function isoWeek(s) {
    const d = parseISO(s); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const w1 = new Date(d.getFullYear(), 0, 4, 12);
    return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  }

  /* ================= Ingredienser ================= */
  let ING = {};
  function rebuildIng() { ING = {}; DB.list.forEach((i) => (ING[i.id] = i)); S.customIng.forEach((i) => (ING[i.id] = i)); }
  rebuildIng();
  const ing = (id) => ING[id] || { id, name: `${id} (okänd)`, n: [0, 0, 0, 0, 0, 0, 0], p: 0, cat: 'other' };
  const allIng = () => Object.values(ING);
  const N0 = () => [0, 0, 0, 0, 0, 0, 0];
  function addN(acc, id, g, f = 1) { const n = ing(id).n; for (let i = 0; i < 7; i++) acc[i] += (n[i] * g * f) / 100; return acc; }
  const lineCost = (id, g, eco) => { const i = ing(id); return (((eco && i.eco) || i.p) * g) / 1000; };
  /* LDL-balans: fettkällor graderas efter mättat fett per 1 × fettkälla. */
  const satPerUnit = (i) => (i.n[4] * (i.fu || 15)) / 100;
  const fatTier = (i) => { const x = satPerUnit(i); return x <= 2.5 ? 'green' : x <= 5.5 ? 'yellow' : 'red'; };
  const TIER_NAME = { green: 'grönt – omättat', yellow: 'gult – ost/mejeri, max 1 × per dag', red: 'rött – mättat, bara smaksättning' };
  const tierDot = (i) => `<span class="fatdot t-${fatTier(i)}" title="${TIER_NAME[fatTier(i)]}: ${fmt(satPerUnit(i))} g mättat per fettkälla"></span>`;

  function roundG(g) {
    if (g <= 0) return 0;
    if (g < 10) return Math.max(1, Math.round(g));
    if (g < 100) return Math.round(g / 5) * 5;
    if (g < 1000) return Math.round(g / 10) * 10;
    return Math.round(g / 50) * 50;
  }
  const half = (x) => Math.round(x * 2) / 2;
  const FRAC = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  function frac(x) {
    const w = Math.floor(x), f = Math.round((x - w) * 4) / 4;
    if (f === 1) return String(w + 1);
    return (w ? String(w) : '') + (f ? FRAC[f] : '') || '0';
  }
  const PLURAL = { klyfta: 'klyftor', 'tärning': 'tärningar', skiva: 'skivor', huvud: 'huvuden', kruka: 'krukor', burk: 'burkar', 'påse': 'påsar', ask: 'askar', knippe: 'knippen', filé: 'filéer', bit: 'bitar', paket: 'paket', 'stjälk': 'stjälkar', 'portion (0,9 dl)': 'portioner (0,9 dl)' };
  function amount(id, g) {
    const i = ing(id); const r = roundG(g);
    const w = r >= 1000 ? `${fmt(r / 1000, 2)} kg` : `${r} g`;
    if (i.msk && g <= 200) {
      const m = half(g / i.msk);
      if (m >= 0.5 && m <= 6) return `${fmt(m)} msk <span class="muted">${w}</span>`;
    }
    if (i.pcs) {
      const x = g / i.pcs;
      const q = i.pcs <= 15 ? Math.max(1, Math.round(x)) : x < 1 ? Math.max(0.25, Math.round(x * 4) / 4) : Math.round(x * 2) / 2;
      const unit = q > 1 ? PLURAL[i.pcsN] || i.pcsN || 'st' : i.pcsN || 'st';
      return `≈ ${frac(q)} ${unit} <span class="muted">${w}</span>`;
    }
    return w;
  }
  const amountText = (id, g) => amount(id, g).replace(/<span class="muted">/g, '(').replace(/<\/span>/g, ')').replace(/<[^>]+>/g, '');

  /* ================= Recept ================= */
  function allRecipes() {
    const m = {};
    SEED_RECIPES.forEach((r) => (m[r.id] = Object.assign({ seed: true }, r)));
    Object.values(S.recipes).forEach((r) => (m[r.id] = Object.assign({ seed: !!m[r.id], edited: !!m[r.id] }, r)));
    S.hidden.forEach((id) => delete m[id]);
    return Object.values(m).sort((a, b) => a.title.localeCompare(b.title, 'sv'));
  }
  const getRecipe = (id) => allRecipes().find((r) => r.id === id);
  const portions = (hh) => hh.adults + hh.boxes + hh.kids * KID;

  /* Rättyp: styr filtren i receptlistan. */
  const KIND = { fisk: 'Fisk', fagel: 'Fågel', kott: 'Kött', vego: 'Vego', agg: 'Ägg' };
  const KINDS = Object.keys(KIND);
  function kindOf(r) {
    const ps = (r.lines || []).filter((l) => l.role === 'protein').map((l) => ({ i: ing(l.id), w: l.g / (ing(l.id).pg || 125) })).sort((a, b) => b.w - a.w);
    if (!ps.length || ps.some((p) => p.i.g === 4)) return 'vego';
    const top = ps[0].i;
    if (top.fisk) return 'fisk';
    if (/^(kyckling|kalkon)/.test(top.id)) return 'fagel';
    if (top.id === 'agg') return 'agg';
    return top.g ? 'kott' : 'vego';
  }
  const dishPic = (r, size) => window.drawPlate(r, size);
  /* "Ugnslax med citron, rostad broccoli" → ["Ugnslax", "citron, rostad broccoli"] */
  const splitTitle = (t) => { const m = /^(.+?) med (.+)$/i.exec(t); return m ? [m[1].replace(/\s*\([^)]*\)/g, ''), m[2]] : [t, '']; };
  const ICON = {
    prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
    set: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
    swap: '<path d="M5 12a7 7 0 0 1 12-5l2 2M19 12a7 7 0 0 1-12 5l-2-2M19 5v4h-4M5 19v-4h4"/>',
    edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5h-8a3 3 0 0 0-3 3v7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>', list: '<path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>', home: '<path d="M4 11l8-7 8 7v8.5h-5.5V14h-5v5.5H4z"/>',
    sort: '<path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5"/>',
    out: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-3-1-3-10 0-11z"/>', box: '<path d="M4 9h16l-1.5 10.5h-13zM3 5.5h18V9H3z"/>',
    clock: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'
  };
  const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

  function profileTokens() {
    return [...S.profile.avoid, ...S.profile.allergies].map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 3);
  }
  function avoidHits(r) {
    const toks = profileTokens(); if (!toks.length) return [];
    const ids = [...(r.lines || []).map((l) => l.id), r.kid && r.kid.id].filter(Boolean);
    const hits = new Set();
    ids.forEach((id) => { const nm = ing(id).name.toLowerCase(); toks.forEach((t) => nm.includes(t) && hits.add(ing(id).name)); });
    toks.forEach((t) => r.title.toLowerCase().includes(t) && hits.add(t));
    return [...hits];
  }

  /* Mallcheck: räknar fram proteingrupp, fettkällor, grönsaker, kolhydrat och flaggor. */
  function analyze(r) {
    const lines = r.lines || [];
    const n = N0(); let cost = 0, costEco = 0;
    lines.forEach((l) => { addN(n, l.id, l.g); cost += lineCost(l.id, l.g); costEco += lineCost(l.id, l.g, true); });
    const by = (role) => lines.filter((l) => l.role === role);
    const names = (ls) => ls.map((l) => `${ing(l.id).name} ${fmt(l.g, 0)} g`).join(', ');
    const rows = []; const notes = [];
    const pct = (x) => `${Math.round(x * 100)} %`;
    const inTol = (x, lo = 0.85, hi = 1.15) => x >= lo && x <= hi;

    /* Protein */
    const prot = by('protein');
    const legumes = prot.filter((l) => ing(l.id).g === 4);
    let group = null, fatReq = 0, protStatus = 'ok', protText = '';
    if (legumes.length) {
      group = 4; fatReq = FAT_REQ[4];
      const legR = legumes.reduce((s, l) => s + l.g / ing(l.id).pg, 0);
      const plus = prot.filter((l) => ing(l.id).g !== 4);
      const plusR = plus.reduce((s, l) => s + l.g / (ing(l.id).g4 || ing(l.id).pg || 50), 0);
      protText = names(prot);
      if (!inTol(legR)) { protStatus = 'warn'; notes.push(['warn', `Baljväxter ${pct(legR)} av mallens mängd (100 g kokta eller 25 g torra).`]); }
      if (!plus.length) { protStatus = 'warn'; notes.push(['warn', 'Grupp 4 ska kompletteras med ost (50 g / parmesan 35 g) eller 2 ägg.']); }
      else if (!inTol(plusR)) { protStatus = 'warn'; notes.push(['warn', `Ost/ägg-delen är ${pct(plusR)} av mallens mängd.`]); }
    } else if (prot.length) {
      const parts = prot.map((l) => { const i = ing(l.id); return { l, i, ratio: l.g / (i.pg || 125), grp: i.g || 2 }; });
      const tot = parts.reduce((s, p) => s + p.ratio, 0);
      fatReq = parts.reduce((s, p) => s + p.ratio * FAT_REQ[p.grp], 0) / (tot || 1);
      fatReq = Math.round(fatReq * 4) / 4;
      const main = parts.filter((p) => p.i.id !== 'bacon').sort((a, b) => b.ratio - a.ratio)[0] || parts[0];
      group = main.grp;
      protText = names(prot);
      const grps = new Set(parts.map((p) => p.grp));
      if (grps.size > 1 && !parts.some((p) => p.i.id === 'bacon')) notes.push(['info', 'Blandar proteingrupper – fettbehovet är viktat efter mängd.']);
      if (!inTol(tot)) { protStatus = 'warn'; notes.push(['warn', `Proteinmängden är ${pct(tot)} av mallen (${parts.map((p) => `${p.i.name} ${p.i.pg || 125} g`).join(' / ')}).`]); }
    } else { protStatus = 'err'; protText = 'Inget protein valt'; }
    rows.push({ k: 'Protein', v: group ? `<b>Grupp ${group}</b> ${GROUP_NAME[group].toLowerCase()} · ${esc(protText)}` : esc(protText), s: protStatus });

    /* Fett */
    const fats = by('fat');
    const fatUnits = fats.reduce((s, l) => s + l.g / (ing(l.id).fu || 15), 0);
    const fatOk = Math.abs(fatUnits - fatReq) <= 0.26;
    rows.push({ k: 'Fett', v: `<b>${fmt(fatUnits, 2)} av ${fmt(fatReq, 2)}</b> × fettkälla · ${fats.map((l) => tierDot(ing(l.id)) + esc(ing(l.id).name)).join(', ') || '–'}`, s: !fats.length && fatReq ? 'err' : fatOk ? 'ok' : 'warn' });
    if (!fatOk && fatReq) notes.push(['warn', fatUnits < fatReq ? `För lite fett: ${fmt(fatReq - fatUnits, 2)} fettkälla saknas per portion (t.ex. ${fmt((fatReq - fatUnits) * 15)} g olivolja).` : `För mycket fett: ${fmt(fatUnits - fatReq, 2)} fettkälla för mycket per portion.`]);

    lines.filter((l) => ing(l.id).vara && ing(l.id).nomall && l.role !== 'carb').forEach((l) => notes.push(['info', `${ing(l.id).name} ligger utanför mallen.`]));

    /* Huvudgrönsak */
    const mains = by('main'); const carbs = by('carb');
    const mainG = mains.reduce((s, l) => s + l.g, 0);
    const [lo, hi] = carbs.length ? [100, 150] : [100, 300];
    let mStatus = mainG >= lo * 0.9 && mainG <= hi * 1.1 ? 'ok' : 'warn';
    if (!mains.length) mStatus = 'err';
    if (mains.length > 2) { mStatus = 'warn'; notes.push(['warn', 'Mallen säger 1–2 huvudgrönsaker.']); }
    if (mains.length && mStatus === 'warn' && mains.length <= 2) notes.push(['warn', `Huvudgrönsak ${roundG(mainG)} g/portion – mallen säger ${lo}–${hi} g${carbs.length ? '' : ' (utan kolhydrat får den vara upp till 300 g)'}.`]);
    const veg = [...mains, ...by('side')];
    if (veg.length && veg.every((l) => l.raw)) notes.push(['warn', 'Minst en grönsak ska vara tillagad.']);
    rows.push({ k: 'Huvudgrönsak', v: `<b>${fmt(mainG, 0)} g</b> · ${esc(mains.map((l) => ing(l.id).name).join(', ') || '–')}`, s: mStatus });

    /* Sidogrönsak */
    const sides = by('side');
    rows.push({ k: 'Sidogrönsak', v: esc(sides.map((l) => ing(l.id).name).join(', ') || '–'), s: sides.length ? 'ok' : 'info' });
    if (!sides.length) notes.push(['info', 'Ingen sidogrönsak – örter, citron eller sallad ger färg och crunch.']);

    /* Kolhydrat */
    let cStatus = 'ok', cText = '– (ingen, frivilligt)';
    if (carbs.length) {
      cText = carbs.map((l) => `${ing(l.id).name} ${fmt(l.g, 0)} g`).join(', ');
      if (carbs.length > 1) { cStatus = 'warn'; notes.push(['warn', 'Välj EN kolhydratkälla.']); }
      carbs.forEach((l) => {
        const i = ing(l.id);
        if (i.nomall) { cStatus = 'err'; notes.push(['err', `${i.name} hör inte hemma i er vuxenportion – lägg den som tillbehör till Viggo/storbarnen.`]); }
        else if (!i.carb) { cStatus = 'warn'; notes.push(['warn', `${i.name} finns inte på mallens kolhydratlista.`]); }
        else if (!inTol(l.g / CARB_G[i.carb], 0.8, 1.2)) { cStatus = 'warn'; notes.push(['warn', `${i.name}: mallen säger ${CARB_NAME[i.carb]}.`]); }
        if (i.carb && i.carb.startsWith('gra')) notes.push(['info', `${i.name} är gråzon i mallen.`]);
      });
      if (group === 4) { cStatus = 'warn'; notes.push(['warn', 'Vegetariskt protein (grupp 4): mallen skippar kolhydraten helt.']); }
    }
    rows.push({ k: 'Kolhydrat', v: esc(cText), s: cStatus });

    /* LDL-balans */
    if (S.profile.ldl) {
      const tgt = S.profile.satDinner;
      const sat = n[4];
      const sS = sat <= tgt ? 'ok' : sat <= tgt * 1.15 ? 'info' : 'warn';
      rows.push({ k: 'Mättat fett', v: `<b>${fmt(sat)} g</b> av max ${fmt(tgt)} g för middagen`, s: sS });
      const tierU = (t) => fats.filter((l) => fatTier(ing(l.id)) === t).reduce((a, l) => a + l.g / (ing(l.id).fu || 15), 0);
      const red = tierU('red'), yellow = tierU('yellow');
      if (red > 0.26) notes.push(['warn', `Rött fett ${fmt(red, 2)} × (smör/grädde/kokos): höjer LDL mest. Byt mot olivolja/rapsolja/nötter – ≤ 5 g som smaksättning går bra.`]);
      if (yellow > 1.01) notes.push(['info', `Gult fett ${fmt(yellow, 2)} × (ost/mejeri): sikta på max 1 × per dag.`]);
      if (sS === 'warn') notes.push(['warn', `Mättat fett ${fmt(sat)} g – över ${fmt(tgt)} g. Byt fettkälla till grönt eller välj magrare protein.`]);
      if (prot.some((l) => ing(l.id).fetkott)) notes.push(['info', 'Fett kött/chark – håll det till max 1 gång i veckan.']);
      if (n[5] > S.profile.cholGoal * 0.5) notes.push(['info', `Kolesterol ${Math.round(n[5])} mg/portion – över halva dagsmålet (${S.profile.cholGoal} mg).`]);
    }

    /* Mejeri-gråzon */
    const dairyUnits = fats.filter((l) => ing(l.id).dairy).reduce((s, l) => s + l.g / (ing(l.id).fu || 15), 0);
    const dairy = fatUnits > 0 && dairyUnits / fatUnits >= 0.5;
    if (dairy) notes.push(['info', `Mejeri-gråzon: ${fmt(dairyUnits, 2)} av ${fmt(fatUnits, 2)} fettkällor är mejeri. ${r.dairyAlt ? 'Mejerifritt: ' + r.dairyAlt : 'Byt t.ex. grädde/ost mot olivolja, kokosmjölk eller nötter.'}`]);

    const mage = false;

    /* Undvik / allergier */
    const avoid = avoidHits(r);
    if (avoid.length) notes.push(['err', `Innehåller något du undviker: ${avoid.join(', ')}.`]);


    const level = rows.some((x) => x.s === 'err') || notes.some((x) => x[0] === 'err') ? 'err' : rows.some((x) => x.s === 'warn') || notes.some((x) => x[0] === 'warn') ? 'warn' : 'ok';
    return { n, cost, costEco, group, fatReq, fatUnits, mainG, rows, notes, dairy, mage, avoid, level };
  }

  /* ================= UI-hjälp ================= */
  const app = () => $('#app');
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); toast('Kopierat'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); toast('Kopierat');
    }
  }
  const STATUS_ICON = { ok: '✓', info: 'ℹ', warn: '!', err: '✕' };
  const badge = (s) => `<span class="st st-${s}">${STATUS_ICON[s]}</span>`;
  const stepper = (key, val, min = 0) => `<span class="stepper" data-key="${key}"><button data-d="-1" ${val <= min ? 'disabled' : ''} aria-label="minska">−</button><b>${val}</b><button data-d="1" aria-label="öka">+</button></span>`;
  /* Rad med tid, och mättat fett bara när det sticker ut. */
  function metaLine(r, a) {
    const hi = S.profile.ldl && a.n[4] > S.profile.satDinner;
    return `<span class="ml">${r.active} min${hi ? `, <span class="bad">mättat ${fmt(a.n[4])} g</span>` : ''}</span>${a.avoid.length ? `<span class="ml bad">Innehåller ${esc(a.avoid.join(', ').toLowerCase())}</span>` : ''}`;
  }
  const seg = (items, attr) => `<div class="seg">${items.map(([k, n, on]) => `<button data-${attr}="${k}" class="${on ? 'on' : ''}" aria-pressed="${!!on}">${n}</button>`).join('')}</div>`;

  /* ================= Router ================= */
  function route() {
    const [h0, anchor] = (location.hash.replace(/^#\/?/, '') || 'vecka').split('#');
    const [path, qs] = h0.split('?');
    const parts = path.split('/').map(decodeURIComponent);
    const q = new URLSearchParams(qs || '');
    const views = { vecka: viewWeek, forslag: viewSuggest, recept: viewList, r: viewRecipe, laga: viewCook, bygg: viewBuilder, tallrik: viewPlate, inkop: viewShop, mer: viewMore };
    const v = views[parts[0]] || viewWeek;
    const tab = { r: 'recept', bygg: 'recept', laga: 'recept', forslag: 'vecka' }[parts[0]] || parts[0];
    const cooking = parts[0] === 'laga';
    document.body.classList.toggle('cooking', cooking); keepAwake(cooking);
    if (parts[0] !== 'vecka') LAST_FILL = null;
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
    v(parts.slice(1), q);
    const el = anchor && document.getElementById(anchor);
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
  }
  /* Sökknappen: rita om direkt i klicket, annars öppnar mobilen inte tangentbordet. */
  $('#nav-search').onclick = (e) => {
    e.preventDefault();
    if (location.hash !== '#/recept') history.pushState(null, '', '#/recept');
    LIST_G = ''; route(); const f = $('#lq'); if (f) f.focus();
  };
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  /* ================= Vecka ================= */
  const SPECIAL = { '@ute': [icon('out'), 'Äta ute', 'Inte hemma'], '@rest': [icon('box'), 'Rester', 'Ingen matlagning'] };
  const WD = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'];
  const planned = (d) => (S.plan[d] && !SPECIAL[S.plan[d]] && getRecipe(S.plan[d])) || null;
  let LAST_FILL = null;
  let WEEK_SEL = null; // dagen som visas stort
  function viewWeek(_, q) {
    const off = +(q.get('w') || 0);
    const days = weekDays(off); const td = today();
    const info = days.map((d) => ({ d, r: planned(d), sp: SPECIAL[S.plan[d]] }));
    const count = info.filter((x) => x.r).length;
    const free = info.filter((x) => !x.r && !x.sp && x.d >= td).length;
    if (!days.includes(WEEK_SEL)) WEEK_SEL = days.includes(td) ? td : days[0];
    const sel = info.find((x) => x.d === WEEK_SEL);
    const rest = info.filter((x) => x.d !== WEEK_SEL && (off !== 0 || x.d >= td));
    const dayLabel = (d) => `${WD[wdIdx(d)]} ${parseISO(d).getDate()}`;
    const what = (x) => x.r ? splitTitle(x.r.title)[0] : x.sp ? x.sp[1] : 'inget planerat';
    const strip = info.map((x) => `<button class="wd${x.d === WEEK_SEL ? ' on' : ''}${x.d === td ? ' today' : ''}" data-sel="${x.d}" aria-pressed="${x.d === WEEK_SEL}" aria-label="${esc(`${dayName(x.d)} ${parseISO(x.d).getDate()}: ${what(x)}`)}">${x.sp ? `<span class="plate-sp">${x.sp[0]}</span>` : dishPic(x.r, 'sm')}<span>${dayLabel(x.d)}</span></button>`).join('');
    const rows = rest.map((x) => {
      const { d, r, sp } = x;
      if (r) {
        const [name, sub] = splitTitle(r.title); const a = analyze(r);
        const hi = S.profile.ldl && a.n[4] > S.profile.satDinner;
        return `<li>${dishPic(r, 'sm')}<a class="wr" href="#/r/${encodeURIComponent(r.id)}?d=${d}"><b>${esc(name)}</b><span>${dayLabel(d)}, ${r.active} min${hi ? `, mättat ${fmt(a.n[4])} g` : ''}${a.avoid.length ? ', <em>innehåller något ni undviker</em>' : ''}</span>${sub ? `<span class="one">${esc(sub)}</span>` : ''}</a>
          <a class="ico" href="#/forslag?d=${d}" aria-label="Byt rätt ${dayLabel(d)}">${icon('swap')}</a></li>`;
      }
      return `<li>${sp ? `<span class="plate-sp">${sp[0]}</span>` : dishPic(null, 'sm')}<button class="wr" data-sel="${d}"><b${sp ? '' : ' class="muted"'}>${sp ? sp[1] : 'Tom tallrik'}</b><span>${dayLabel(d)}</span></button>
        ${sp ? '' : `<a class="btn sm" href="#/forslag?d=${d}">Föreslå</a>`}</li>`;
    }).join('');
    const undo = LAST_FILL && LAST_FILL.every((d) => days.includes(d)) ? LAST_FILL : null;
    const rel = off === 0 ? 'Den här veckan' : off === 1 ? 'Nästa vecka' : off === -1 ? 'Förra veckan' : '';
    app().innerHTML = `
      <div class="wk-head">
        <h1>Vecka ${isoWeek(days[0])}</h1>
        <a class="iconbtn" href="#/vecka?w=${off - 1}" aria-label="Föregående vecka">${icon('prev')}</a>
        <a class="iconbtn" href="#/vecka?w=${off + 1}" aria-label="Nästa vecka">${icon('next')}</a>
        <a class="iconbtn" href="#/mer" aria-label="Inställningar">${icon('set')}</a>
      </div>
      <p class="wk-sub">${rel ? rel + ', ' : ''}${shortDate(days[0])}–${shortDate(days[6])}</p>
      <div class="strip">${strip}</div>
      ${S.profile.ldl && count ? weekBalance(days) : ''}
      ${undo ? `<div class="banner"><span>${undo.length === 1 ? '1 dag ifylld' : `${undo.length} dagar ifyllda`} efter kostreglerna</span><button class="linkbtn" id="undo-fill">Ångra</button></div>` : ''}
      ${weekHero(sel, sel.d === td ? 'I kväll' : `${dayName(sel.d)} ${shortDate(sel.d)}`)}
      ${rest.length || free ? `<div class="sec-h"><h2>${off === 0 && WEEK_SEL === td ? 'Resten av veckan' : 'Övriga dagar'}</h2>${free ? `<button class="linkbtn" id="fill">Fyll ${free === 1 ? '1 tom dag' : `${free} tomma`}</button>` : ''}</div>` : ''}
      <ul class="wk-list">${rows}</ul>
      <a class="btn full big" href="#/inkop?w=${off}">Inköpslista för ${count} ${count === 1 ? 'middag' : 'middagar'}</a>
      <p class="muted small center">Satser räknas på ${hhText(S.profile.hh)}.</p>`;
    $$('[data-sel]', app()).forEach((b) => b.onclick = () => {
      WEEK_SEL = b.dataset.sel; const inList = !b.closest('.strip'); rerenderWeek(q);
      if (inList) window.scrollTo(0, 0); else { const n = $(`.strip [data-sel="${WEEK_SEL}"]`); if (n) n.focus({ preventScroll: true }); }
    });
    $$('[data-unplan]', app()).forEach((b) => b.onclick = () => { delete S.plan[b.dataset.unplan]; LAST_FILL = null; save(); rerenderWeek(q); });
    $$('[data-sp]', app()).forEach((b) => b.onclick = () => { S.plan[b.dataset.sp] = '@ute'; save(); rerenderWeek(q); });
    const fill = $('#fill'); if (fill) fill.onclick = () => {
      const done = autoFill(days);
      if (!done.length) return toast('Hittar inga recept som passar');
      LAST_FILL = done; rerenderWeek(q);
    };
    const un = $('#undo-fill'); if (un) un.onclick = () => { LAST_FILL.forEach((d) => delete S.plan[d]); LAST_FILL = null; save(); rerenderWeek(q); };
  }
  /* Den valda dagen, stort. */
  function weekHero({ d, r, sp }, label) {
    if (!r) {
      return `<section class="wk-hero none">${sp ? '' : dishPic(null, 'lg')}<div class="wh-t"><p class="tonight">${label}</p><h2>${sp ? sp[1] : 'Tom tallrik'}</h2><p class="muted">${sp ? sp[2] : 'Inget planerat än'}</p></div>
        <div class="wh-b">${sp ? `<a class="btn primary" href="#/forslag?d=${d}">Föreslå middag</a><button class="btn" data-unplan="${d}">Ta bort</button>` : `<a class="btn primary" href="#/forslag?d=${d}">Föreslå middag</a><button class="btn" data-sp="${d}">Äta ute</button>`}</div></section>`;
    }
    const [name, sub] = splitTitle(r.title); const a = analyze(r); const id = encodeURIComponent(r.id);
    const cook = r.steps && r.steps.length;
    const sat = S.profile.ldl ? `<br><span class="${a.n[4] > S.profile.satDinner ? 'bad' : ''}">Mättat fett ${fmt(a.n[4])} g</span>` : '';
    return `<section class="wk-hero">${dishPic(r, 'lg')}<div class="wh-t"><p class="tonight">${label}</p><h2${/\S{12,}/.test(name) ? ' class="long"' : ''}>${esc(name)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}<p class="wh-m">${r.active} min aktivt${sat}${a.avoid.length ? '<br><span class="bad">Innehåller något ni undviker</span>' : ''}</p></div>
      <div class="wh-b">${cook ? `<a class="btn primary" href="#/laga/${id}?d=${d}">Börja laga</a>` : ''}<a class="btn" href="#/r/${id}?d=${d}">Se recept</a></div>
      <div class="wh-e"><a class="linkbtn" href="#/forslag?d=${d}">Byt rätt</a><button class="linkbtn" data-unplan="${d}">Ta bort från dagen</button></div></section>`;
  }
  function rerenderWeek(q) { const y = window.scrollY; viewWeek(null, q); window.scrollTo(0, y); }
  /* Fyller veckans tomma dagar med samma poängsättning som Förslag: kostreglerna väger tyngst. */
  function autoFill(days) {
    const keep = { d: SG.d, lyx: SG.lyx, have: SG.have, group: SG.group, maxTime: SG.maxTime };
    const done = [];
    days.filter((d) => d >= today() && !S.plan[d]).forEach((d) => {
      Object.assign(SG, { d, lyx: wdIdx(d) === 4, have: '', group: 0, maxTime: wdIdx(d) >= 4 ? 90 : 40 });
      const used = new Set(days.map((x) => S.plan[x]));
      const c = candidates().find((x) => !used.has(x.r.id));
      if (c) { S.plan[d] = c.r.id; done.push(d); }
    });
    Object.assign(SG, keep); SG.shown = []; save();
    return done;
  }
  const hasP = (r, k) => r.lines.some((l) => l.role === 'protein' && ing(l.id)[k]);
  function weekBalance(days) {
    const rs = days.map((d) => S.plan[d] && getRecipe(S.plan[d])).filter(Boolean);
    const fish = rs.filter((r) => hasP(r, 'fisk')).length, fet = rs.filter((r) => hasP(r, 'fetkott')).length;
    const sat = rs.reduce((a, r) => a + analyze(r).n[4], 0) / rs.length;
    const max = S.profile.satDinner, ggr = (n) => `${n} ${n === 1 ? 'gång' : 'gånger'}`;
    return `<p class="wk-bal"><span>Fisk ${ggr(fish)}${fish >= 2 ? '' : ', mål 2–3'}.</span> <span${sat > max ? ' class="bad"' : ''}>Mättat fett ${fmt(sat)} g i snitt, max ${fmt(max)}.</span>${fet > 1 ? ` <span class="bad">Fett kött ${ggr(fet)}, max 1.</span>` : ''}</p>`;
  }
  function hhText(hh) {
    return `${hhShort(hh)} = ${fmt(portions(hh))} portioner`;
  }
  function hhShort(hh) {
    const p = [`${hh.adults} vuxna`]; if (hh.boxes) p.push(`${hh.boxes} matlåd${hh.boxes > 1 ? 'or' : 'a'}`); if (hh.kids) p.push(hh.kids > 1 ? `${hh.kids} barn` : 'Viggo');
    return p.join(' + ');
  }
  function kidGrams(r, hh) { return r.kid ? r.kid.child * hh.kids : 0; }

  /* ================= Förslag ================= */
  const SG = { d: null, maxTime: 40, group: 0, have: '', lyx: false, shown: [], seen: new Set(), key: '' };
  function haveTokens() { return SG.have.split(/[,\n]+|\s{2,}/).map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 3); }
  function haveMatches(r) {
    const toks = haveTokens(); if (!toks.length) return [];
    const ids = [...r.lines.map((l) => l.id), r.kid && r.kid.id].filter(Boolean);
    const hit = new Set();
    ids.forEach((id) => { const nm = ing(id).name.toLowerCase(); toks.forEach((t) => (nm.includes(t) || t.includes(nm.split(/[ ,(]/)[0])) && hit.add(ing(id).name)); });
    return [...hit];
  }
  function candidates() {
    const wkOff = Math.round((parseISO(mondayOf(SG.d)) - parseISO(mondayOf(today()))) / (7 * 864e5));
    const wkOther = weekDays(wkOff).map((x) => x !== SG.d && S.plan[x] && getRecipe(S.plan[x])).filter(Boolean);
    const near = new Set(); for (let i = -10; i <= 10; i++) { const d = addDays(SG.d, i); if (i && S.plan[d]) near.add(S.plan[d]); }
    return allRecipes().map((r) => ({ r, a: analyze(r) })).filter(({ r, a }) =>
      !a.avoid.length && r.active <= SG.maxTime && (!SG.group || a.group === SG.group))
      .map((c) => {
        const m = haveMatches(c.r);
        let score = Math.random() + m.length * 3;
        if (near.has(c.r.id)) score -= 4;
        if (SG.lyx && c.r.lyx) score += 3; if (!SG.lyx && c.r.lyx) score -= 1;
        if (wdIdx(SG.d) < 4 && c.r.active <= 15) score += 0.5;
        if (S.profile.ldl) {
          score -= Math.max(0, c.a.n[4] - S.profile.satDinner) * 0.6;
          if (hasP(c.r, 'fetkott') && wkOther.some((r) => hasP(r, 'fetkott'))) score -= 3;
          if (hasP(c.r, 'fisk') && wkOther.filter((r) => hasP(r, 'fisk')).length < 2) score += 1;
        }
        return Object.assign(c, { m, score });
      }).sort((a, b) => b.score - a.score);
  }
  function pickSuggestions() {
    const c = candidates();
    SG.shown = c.slice(0, 3).map((x) => x.r.id); SG.shown.forEach((id) => SG.seen.add(id));
  }
  function viewSuggest(_, q) {
    const d = q.get('d') || SG.d || today();
    if (d !== SG.d) { SG.d = d; SG.lyx = wdIdx(d) === 4; SG.seen = new Set(); SG.shown = []; }
    if (q.get('have') !== null && q.get('have') !== SG.have) { SG.have = q.get('have'); SG.shown = []; }
    if (!SG.shown.length) pickSuggestions();
    const days = weekDays(Math.round((parseISO(mondayOf(d)) - parseISO(mondayOf(today()))) / (7 * 864e5)));
    const cand = candidates(); const candMap = Object.fromEntries(cand.map((c) => [c.r.id, c]));
    const cards = SG.shown.map((id) => candMap[id] || (getRecipe(id) && { r: getRecipe(id), a: analyze(getRecipe(id)), m: haveMatches(getRecipe(id)) })).filter(Boolean).map(({ r, a, m }) => {
      const [name, sub] = splitTitle(r.title);
      return `<article class="card sugg">
        <div class="sugg-h">${dishPic(r, 'sm')}<div><h2>${esc(name)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}<p>${metaLine(r, a)}</p></div></div>
        ${r.why ? `<p>${esc(r.why)}</p>` : ''}
        ${m.length ? `<p class="have">Ni har hemma: ${esc(m.join(', ').toLowerCase())}</p>` : ''}
        <div class="btns">
          <button class="btn primary" data-ok="${esc(r.id)}">Välj</button>
          <a class="btn" href="#/r/${encodeURIComponent(r.id)}?d=${SG.d}&preview=1">Se recept</a>
          <button class="ico" data-next="${esc(r.id)}" aria-label="Byt ut förslaget">${icon('swap')}</button>
        </div>
      </article>`;
    }).join('');
    app().innerHTML = `
      <div class="pg-head"><a class="iconbtn" href="#/vecka" aria-label="Tillbaka till veckan">${icon('prev')}</a><h1>${dayName(SG.d)}</h1></div>
      <div class="card filters">
        <label>Dag <select id="sg-d">${days.map((x) => `<option value="${x}" ${x === SG.d ? 'selected' : ''}>${dayName(x)} ${shortDate(x)}${S.plan[x] ? ' (planerad)' : ''}</option>`).join('')}</select></label>
        <label class="wide">Vad har du hemma? <input id="sg-h" placeholder="t.ex. kyckling, broccoli, paprika" value="${esc(SG.have)}"></label>
        <details class="morefilt"${SG.maxTime !== 40 || SG.group || SG.lyx ? ' open' : ''}><summary>Fler filter</summary><div class="filters">
        <label>Max aktiv tid <select id="sg-t">${[15, 20, 30, 40, 90].map((t) => `<option value="${t}" ${t === SG.maxTime ? 'selected' : ''}>${t === 90 ? 'Ingen gräns' : t + ' min'}</option>`).join('')}</select></label>
        <label>Protein <select id="sg-g"><option value="0">Alla</option>${[1, 2, 3, 4].map((g) => `<option value="${g}" ${g === SG.group ? 'selected' : ''}>G${g} ${GROUP_NAME[g].toLowerCase()}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" id="sg-l" ${SG.lyx ? 'checked' : ''}> Vardagslyx / fredag</label>
        </div></details>
      </div>
      ${cards || `<div class="card empty-state"><p>Inget recept matchar filtren.</p><p><a href="#/bygg">Bygg ett eget i mallbyggaren</a></p></div>`}
      ${cand.length > 3 ? `<button class="btn full big" id="sg-all">Tre nya förslag</button>` : ''}
      <p class="center small"><a href="#/bygg">Bygg ett eget recept</a></p>`;
    const refilter = () => { SG.seen = new Set(); pickSuggestions(); route(); };
    $('#sg-d').onchange = (e) => go(`#/forslag?d=${e.target.value}`);
    $('#sg-t').onchange = (e) => { SG.maxTime = +e.target.value; refilter(); };
    $('#sg-g').onchange = (e) => { SG.group = +e.target.value; refilter(); };
    $('#sg-l').onchange = (e) => { SG.lyx = e.target.checked; refilter(); };
    $('#sg-h').onchange = (e) => { SG.have = e.target.value; refilter(); };
    const all = $('#sg-all'); if (all) all.onclick = () => {
      const c = candidates().filter((x) => !SG.seen.has(x.r.id));
      if (c.length < 3) SG.seen = new Set(SG.shown);
      SG.shown = (c.length >= 3 ? c : candidates().filter((x) => !SG.shown.includes(x.r.id))).slice(0, 3).map((x) => x.r.id);
      SG.shown.forEach((id) => SG.seen.add(id)); route();
    };
    $$('[data-next]', app()).forEach((b) => b.onclick = () => {
      let c = candidates().filter((x) => !SG.seen.has(x.r.id) && !SG.shown.includes(x.r.id));
      if (!c.length) { SG.seen = new Set(SG.shown); c = candidates().filter((x) => !SG.shown.includes(x.r.id)); }
      if (!c.length) return toast('Inga fler som matchar filtren');
      SG.shown[SG.shown.indexOf(b.dataset.next)] = c[0].r.id; SG.seen.add(c[0].r.id); route();
    });
    $$('[data-ok]', app()).forEach((b) => b.onclick = () => {
      S.plan[SG.d] = b.dataset.ok; save(); toast(`Planerad: ${dayName(SG.d)}`);
      go(`#/r/${encodeURIComponent(b.dataset.ok)}?d=${SG.d}`);
    });
  }

  /* ================= Receptlista ================= */
  let LIST_Q = '', LIST_G = '';
  function viewList() {
    const rs = allRecipes().map((r) => ({ r, a: analyze(r) }));
    const t = LIST_Q.toLowerCase();
    const show = rs.filter(({ r }) => (!LIST_G || kindOf(r) === LIST_G) &&
      (!t || r.title.toLowerCase().includes(t) || r.lines.some((l) => ing(l.id).name.toLowerCase().includes(t)) || (r.tags || []).some((x) => x.includes(t))));
    app().innerHTML = `
      <div class="pg-head"><h1>Recept</h1><a class="iconbtn" href="#/bygg" aria-label="Nytt recept">${icon('plus')}</a></div>
      <input class="search" id="lq" type="search" placeholder="Sök rätt, ingrediens eller tagg" aria-label="Sök recept" value="${esc(LIST_Q)}">
      ${seg(['', ...KINDS].filter((k) => !k || rs.some(({ r }) => kindOf(r) === k)).map((k) => [k, k ? KIND[k] : 'Alla', k === LIST_G]), 'g')}
      <div class="grid">${show.map(({ r, a }) => { const [name, sub] = splitTitle(r.title); return `<a href="#/r/${encodeURIComponent(r.id)}">${dishPic(r, 'lg')}<b>${esc(name)}</b>${sub ? `<span class="gs">${esc(sub)}</span>` : ''}${metaLine(r, a)}${r.seed ? '' : '<span class="ml muted">Eget recept</span>'}</a>`; }).join('')}</div>
      ${show.length ? `<p class="muted small center">${show.length === rs.length ? `${rs.length} recept` : `${show.length} av ${rs.length} recept`}</p>` : `<div class="card empty-state"><p>Inget recept matchar${LIST_Q ? ` "${esc(LIST_Q)}"` : ''}.</p><button class="btn" id="l-clear">Visa alla</button></div>`}`;
    const lc = $('#l-clear'); if (lc) lc.onclick = () => { LIST_Q = ''; LIST_G = ''; viewList(); };
    const lq = $('#lq'); lq.oninput = (e) => { LIST_Q = e.target.value; const pos = lq.selectionStart; viewList(); const n = $('#lq'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('.seg button', app()).forEach((b) => b.onclick = () => { LIST_G = b.dataset.g; viewList(); });
  }

  /* ================= Recept ================= */
  let VHH = clone(S.profile.hh);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  /* "10 min – lägg i potatisen" → "Lägg i potatisen" (tiden finns redan i steget). */
  const waitText = (t) => cap(t.replace(/^[\d–-]+\s*min\s*[–-]\s*/, ''));
  const tempValue = (r) => (/\d+(?:\s*[–-]\s*\d+)?°/.exec(r.temp || '') || [''])[0];
  const tempBox = (r) => { const v = tempValue(r); return r.temp ? `<div class="tempbox"><span><b>Klar vid kärntemp</b><small>${esc(r.temp)}</small></span>${v ? `<strong>${v}</strong>` : ''}</div>` : ''; };
  const hint = (s) => `${s.smart ? `<p class="hint smart"><b>Passa på</b> ${esc(s.smart)}</p>` : ''}${s.wait ? `<p class="hint"><b>Medan du väntar</b> ${esc(waitText(s.wait))}</p>` : ''}`;
  /* Ingredienslistan, med samma färgprick som maten har på tallriken. */
  function ingList(r, P) {
    const order = ['protein', 'main', 'carb', 'side', 'fat', 'other'];
    return `<ul class="ings">${order.flatMap((role) => r.lines.filter((l) => l.role === role)).map((l) => {
      const c = window.plateColor(l); const note = [l.role === 'fat' ? 'fettkälla' : '', l.note || ''].filter(Boolean).join(', ');
      return `<li><i${c ? ` style="background:${c}"` : ' class="no"'}></i><span>${esc(ing(l.id).name)}${note ? `<small>${esc(cap(note))}</small>` : ''}</span><span class="num">${amount(l.id, l.g * P)}</span></li>`;
    }).join('')}</ul>`;
  }
  function viewRecipe(parts, q) {
    const r = getRecipe(parts[0]);
    if (!r) { app().innerHTML = '<p>Receptet finns inte.</p><a href="#/recept">Till recepten</a>'; return; }
    const d = q.get('d'); const preview = q.get('preview');
    const a = analyze(r); const P = portions(VHH);
    const fats = r.lines.filter((l) => l.role === 'fat');
    const fatRows = fats.map((l) => { const i = ing(l.id); const u = l.g / (i.fu || 15); return `<li>${tierDot(i)}<b>${esc(i.name)}</b> ${amount(l.id, l.g * P)}${l.note ? ` – ${esc(l.note)}` : ''} = <b>${fmt(u * P, 1)} ×</b> <span class="muted">(${fmt(u, 2)} × /portion)</span></li>`; }).join('');
    const kidG = kidGrams(r, VHH); const [name, sub] = splitTitle(r.title);
    const cookHref = r.steps.length ? `#/laga/${encodeURIComponent(r.id)}${d ? '?d=' + d : ''}` : '';
    const n = a.n;
    const planned = Object.keys(S.plan).filter((x) => S.plan[x] === r.id && x >= today()).sort()[0];
    const issues = a.rows.filter((x) => x.s === 'warn' || x.s === 'err').length + a.notes.filter(([s]) => s === 'warn' || s === 'err').length;

    app().innerHTML = `
      <div class="r-plate">${dishPic(r, 'lg')}</div>
      <div class="topbar r-top">
        <a class="iconbtn" href="${d ? '#/vecka' : '#/recept'}" aria-label="Tillbaka">${icon('prev')}</a><span class="sp"></span>
        ${cookHref && !(preview && d) ? `<a class="btn primary mini-cook" href="${cookHref}" tabindex="-1" aria-hidden="true">Börja laga</a>` : ''}
        <a class="iconbtn" href="#/bygg/${encodeURIComponent(r.id)}" aria-label="Redigera" title="Redigera">${icon('edit')}</a>
        <button class="iconbtn" id="cp" aria-label="Kopiera som text" title="Kopiera som text">${icon('copy')}</button>
      </div>
      <header class="r-head">
        <h1>${esc(name)}</h1>
        ${sub ? `<p class="r-sub">med ${esc(sub)}</p>` : ''}
        <p>${r.active} min aktivt, ${r.total} totalt.${S.profile.ldl ? ` <span class="${n[4] > S.profile.satDinner ? 'bad' : ''}">Mättat fett ${fmt(n[4])} g.</span>` : ''}${r.lyx ? ' Fredagsrätt.' : ''}</p>
        ${a.avoid.length ? `<p class="bad"><b>Innehåller något ni undviker: ${esc(a.avoid.join(', '))}</b></p>` : ''}
        ${r.why ? `<p class="muted">${esc(r.why)}</p>` : ''}
        ${preview && d ? `<div class="r-go"><button class="btn primary big" id="ok">Välj till ${dayName(d).toLowerCase()}</button><a class="btn big" href="#/forslag?d=${d}">Tillbaka</a></div>`
          : cookHref ? `<a class="btn primary full big" id="r-cook" href="${cookHref}">Börja laga</a>` : ''}
      </header>

      <section class="card">
        <div class="ing-head">
          <h2>Ingredienser</h2>
          <details class="portions"><summary>${VHH.adults + VHH.boxes} portioner${VHH.kids ? (VHH.kids > 1 ? ` + ${VHH.kids} barn` : ' + Viggo') : ''}</summary>
            <div class="scaler">
              <label>Vuxna ${stepper('adults', VHH.adults)}</label>
              <label>Matlådor ${stepper('boxes', VHH.boxes)}</label>
              <label>Viggo ${stepper('kids', VHH.kids)}</label>
            </div>
            <button class="linkbtn" id="save-hh">Spara som standard</button>
          </details>
        </div>
        ${ingList(r, P)}
        ${r.kid && kidG ? `<div class="kidline"><b>Till Viggo:</b> ${esc(ing(r.kid.id).name.toLowerCase())} ${amount(r.kid.id, kidG)}<br><span class="muted">${esc(r.kid.how)}</span></div>` : ''}
        ${r.mageSwap ? `<p class="alt"><b>Alternativ</b> ${esc(r.mageSwap)}</p>` : ''}
        <details class="fold"><summary>Fett i satsen: ${fmt(a.fatUnits * P, 1)} × fettkälla</summary>
          <ul class="fatlist">${fatRows || '<li>Inget tillsatt fett.</li>'}</ul>
          <p class="muted small">Mallen: grupp ${a.group || '–'} → ${fmt(a.fatReq, 2)} × per portion.${S.profile.ldl ? ' <span class="fatdot t-green"></span>omättat <span class="fatdot t-yellow"></span>ost/mejeri <span class="fatdot t-red"></span>mättat' : ''}</p>
        </details>
      </section>

      ${r.steps.length || r.temp ? `<section class="card">
        <h2>Gör så här</h2>
        <ol class="steps">${r.steps.map((s) => `<li><p>${esc(s.t)}</p>${hint(s)}</li>`).join('')}</ol>
        ${tempBox(r)}
      </section>` : `<section class="card empty-state"><p>Receptet saknar steg.</p><a class="btn" href="#/bygg/${encodeURIComponent(r.id)}">Lägg till steg</a></section>`}

      ${r.box || r.double || r.upgrade ? `<section class="card tips">
        ${r.box ? `<p><b>Matlåda${r.boxOk === false ? ', passar dåligt' : ''}</b> ${esc(r.box)}</p>` : ''}
        ${r.double ? `<p><b>Laga dubbelt</b> ${esc(r.double)}</p>` : ''}
        ${r.upgrade ? `<p><b>Vardagslyx</b> ${esc(r.upgrade)}</p>` : ''}
      </section>` : ''}

      <details class="card fold">
        <summary>${badge(a.level)} Mallcheck <span class="muted small">${issues ? `${issues} att titta på` : 'följer mallen'}</span></summary>
        <table class="check">${a.rows.map((x) => `<tr><td>${badge(x.s)}</td><th>${x.k}</th><td>${x.v}</td></tr>`).join('')}</table>
        ${a.notes.length ? `<ul class="notes">${a.notes.map(([s, t]) => `<li class="n-${s}">${badge(s)} ${esc(t)}</li>`).join('')}</ul>` : ''}
      </details>

      <details class="card fold">
        <summary>Näring per portion <span class="muted small">${Math.round(n[0])} kcal · ${fmt(n[1], 0)} g protein · ${fmt(n[4])} g mättat</span></summary>
        <div class="macros">
          <div><b>${Math.round(n[0])}</b><span>kcal</span></div><div><b>${fmt(n[1], 0)} g</b><span>protein</span></div>
          <div><b>${fmt(n[2], 0)} g</b><span>fett</span></div><div><b>${fmt(n[3], 0)} g</b><span>kolhydrat</span></div>
        </div>
        <p class="small">Mättat fett <b>${fmt(n[4])} g</b> (${Math.round((n[4] / S.profile.satBudget) * 100)} % av dagens ${S.profile.satBudget} g) · Kolesterol ${Math.round(n[5])} mg · Betaglukan ${fmt(n[6])} g</p>
      </details>

      <div class="actions">
        <select id="plan-d" class="plan-sel"><option value="">Planera…</option>${[...weekDays(0), ...weekDays(1)].map((x) => `<option value="${x}" ${x === (d || planned) ? 'selected' : ''}>${dayName(x)} ${shortDate(x)}${S.plan[x] && S.plan[x] !== r.id ? ' (upptagen)' : ''}</option>`).join('')}</select>
        <button class="btn" id="to-plate">Lägg på tallriken</button>
      </div>`;

    /* Knappen flyttar upp i listen när den skrollats bort, i stället för att täcka ingredienserna. */
    const big = $('#r-cook'), mini = $('.mini-cook');
    if (big && mini && 'IntersectionObserver' in window) new IntersectionObserver(([e]) => {
      const show = !e.isIntersecting && e.boundingClientRect.top < 100;
      mini.classList.toggle('show', show); mini.parentElement.classList.toggle('stuck', show); mini.tabIndex = show ? 0 : -1; mini.setAttribute('aria-hidden', String(!show));
    }, { rootMargin: '-60px 0px 0px 0px' }).observe(big);
    $$('.stepper', app()).forEach((s) => $$('button', s).forEach((b) => b.onclick = () => {
      VHH[s.dataset.key] = Math.max(0, VHH[s.dataset.key] + +b.dataset.d); const y = window.scrollY; route(); window.scrollTo(0, y);
      const dd = $('details.portions'); if (dd) dd.open = true;
    }));
    if (COOK.id !== r.id) COOK.i = 0;
    const ok = $('#ok'); if (ok) ok.onclick = () => { S.plan[d] = r.id; save(); toast(`Planerad: ${dayName(d)}`); go(`#/r/${encodeURIComponent(r.id)}?d=${d}`); };
    $('#plan-d').onchange = (e) => { if (!e.target.value) return; S.plan[e.target.value] = r.id; save(); toast(`Planerad: ${dayName(e.target.value)} ${shortDate(e.target.value)}`); };
    $('#to-plate').onclick = () => {
      const day = d || today(); const pl = plate(day);
      pl.middag = pl.middag.filter((x) => !x.r); pl.middag.push({ r: r.id, f: 1 }); save();
      toast(`Middag ${shortDate(day)} lagd på tallriken`); go(`#/tallrik?d=${day}`);
    };
    $('#cp').onclick = (e) => { e.preventDefault(); copyText(recipeText(r, a)); };
    $('#save-hh').onclick = () => { S.profile.hh = clone(VHH); save(); toast('Sparat som standard'); };
  }

  function recipeText(r, a) {
    const P = portions(VHH);
    const L = [`# ${r.title}`, r.why, '', '## Mallcheck'];
    a.rows.forEach((x) => L.push(`- ${x.k}: ${x.v.replace(/<[^>]+>/g, '')}`));
    a.notes.forEach(([, t]) => L.push(`- OBS: ${t}`));
    L.push('', `## Ingredienser (${hhText(VHH)})`);
    r.lines.forEach((l) => L.push(`- ${amountText(l.id, l.g * P)} ${ing(l.id).name}${l.role === 'fat' ? ` [fettkälla ${fmt((l.g / (ing(l.id).fu || 15)) * P, 1)} ×]` : ''}${l.note ? ' – ' + l.note : ''}`));
    if (r.kid) L.push('', '## Till Viggo', `- ${ing(r.kid.id).name} ${amountText(r.kid.id, r.kid.child)} – lagas separat. ${r.kid.how}`);
    L.push('', '## Gör så här'); r.steps.forEach((s, i) => L.push(`${i + 1}. ${s.t}${s.smart ? ` (Passa på: ${s.smart})` : ''}${s.wait ? ` (${s.wait})` : ''}`));
    if (r.temp) L.push(`Kärntemp: ${r.temp}`);
    L.push('', '## Matlåda', r.box || '–');
    if (r.upgrade) L.push('', `## Vardagslyx-växeln`, r.upgrade);
    return L.join('\n');
  }

  /* ================= Timrar ================= */
  const TKEY = 'receptbank.timers';
  let TIMERS = []; try { TIMERS = JSON.parse(sessionStorage.getItem(TKEY)) || []; } catch (e) { /* ingen lagring */ }
  const saveTimers = () => { try { sessionStorage.setItem(TKEY, JSON.stringify(TIMERS)); } catch (e) { /* ingen lagring */ } };
  let actx = null, tickH = null;
  /* Ljudet måste låsas upp av ett tryck (iPhone), därför skapas ljudmotorn när timern startas. */
  function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; } }
  function beep() {
    try {
      unlockAudio();
      [0, 0.28, 0.56].forEach((dt) => {
        const o = actx.createOscillator(), g = actx.createGain(); const t = actx.currentTime + dt;
        o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.start(t); o.stop(t + 0.24);
      });
    } catch (e) { /* inget ljud */ }
    if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  }
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function startTimer(min, label, title) {
    unlockAudio();
    TIMERS.push({ id: Date.now().toString(36), label, title, end: Date.now() + min * 60000, total: min * 60000 });
    saveTimers(); renderTimers();
  }
  function renderTimers() {
    $('#timers').innerHTML = TIMERS.map((t) => `<div class="tm${t.done ? ' done' : ''}" data-tid="${t.id}"><span class="tm-l"><b>${esc(t.label)}</b><small>${esc(splitTitle(t.title)[0])}</small></span><span class="tm-left"></span><button data-add aria-label="Lägg till en minut">+1 min</button><button data-x aria-label="Stäng timern">${icon('close')}</button><i class="tm-bar"><i></i></i></div>`).join('');
    document.body.classList.toggle('has-timers', TIMERS.length > 0);
    document.body.style.setProperty('--timers', `${TIMERS.length * 68}px`);
    if (TIMERS.length && !tickH) tickH = setInterval(tick, 500);
    if (!TIMERS.length && tickH) { clearInterval(tickH); tickH = null; }
    tick();
  }
  function tick() {
    const now = Date.now(); let changed = false;
    TIMERS.forEach((t) => {
      const left = t.end - now;
      if (left <= 0 && !t.done) { t.done = true; t.rings = 0; t.lastRing = 0; changed = true; }
      if (t.done && t.rings < 6 && now - t.lastRing > 2500) { t.rings++; t.lastRing = now; beep(); }
      const el = $(`[data-tid="${t.id}"]`);
      if (el) { $('.tm-left', el).textContent = t.done ? 'Klar!' : mmss(left); $('.tm-bar i', el).style.width = `${Math.max(0, Math.min(100, 100 * (1 - left / t.total)))}%`; }
    });
    if (changed) { saveTimers(); renderTimers(); }
  }
  $('#timers').addEventListener('click', (e) => {
    const el = e.target.closest('[data-tid]'); if (!el) return;
    const t = TIMERS.find((x) => x.id === el.dataset.tid); if (!t) return;
    if (e.target.closest('[data-x]')) TIMERS = TIMERS.filter((x) => x !== t);
    else if (e.target.closest('[data-add]')) { t.end = Math.max(Date.now(), t.end) + 60000; t.total += 60000; t.done = false; }
    else return;
    saveTimers(); renderTimers();
  });

  /* ================= Matlagningsläge ================= */
  const COOK = { id: null, i: 0 };
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
      if (!on && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.body.classList.contains('cooking')) keepAwake(true); });
  /* Plockar ut tider ur stegtexten: "10 min", "12–15 min" (den kortare), "1 timme".
   * "(fryst lax: 20 min …)" får etiketten "fryst". */
  function stepTimers(s) {
    const out = [];
    const re = /(\d+)(?:\s*[–-]\s*\d+)?\s*(min(?:uter)?|tim(?:mar|me)?)(?![a-zåäö])/gi;
    [s.t, s.wait].filter(Boolean).forEach((txt) => {
      let m; re.lastIndex = 0;
      while ((m = re.exec(txt))) {
        const min = +m[1] * (/^tim/i.test(m[2]) ? 60 : 1);
        const l = /\(([a-zåäö]+)[^():]*:\s*$/i.exec(txt.slice(0, m.index));
        if (min > 0 && min <= 600 && !out.some((x) => x.min === min)) out.push({ min, label: l ? l[1].toLowerCase() : '' });
      }
    });
    return out;
  }
  /* Första steget där proteinet tillagas på tid. Därifrån visas kärntempen. */
  function tempStep(r) {
    const key = (r.temp || '').toLowerCase().split(/[:\s]/)[0];
    const re = /^färs/.test(key) ? /färs|biff|burgar/ : new RegExp(key.slice(0, 5).replace(/[^a-zåäöé]/g, '') || '.');
    const timed = r.steps.map((s, i) => (stepTimers({ t: s.t }).length ? i : -1)).filter((i) => i >= 0);
    const hit = timed.find((i) => re.test(r.steps[i].t.toLowerCase()));
    return hit !== undefined ? hit : timed.length ? timed[0] : r.steps.length - 1;
  }
  function viewCook(parts, q) {
    const r = getRecipe(parts[0]);
    if (!r || !r.steps.length) return go('#/recept');
    const d = q.get('d');
    if (COOK.id !== r.id) { COOK.id = r.id; COOK.i = 0; }
    const N = r.steps.length; COOK.i = Math.max(0, Math.min(COOK.i, N));
    const i = COOK.i; const s = r.steps[i]; const P = portions(VHH);
    const back = `#/r/${encodeURIComponent(r.id)}${d ? '?d=' + d : ''}`;
    /* En lång parentes sist i steget blir en egen, lugnare rad. */
    const m = s && /^(.*\S)\s*\((.{20,})\)\.?$/.exec(s.t);
    const main = m ? m[1].replace(/([^.!?])$/, '$1.') : s && s.t, extra = m ? cap(m[2]).replace(/([^.!?])$/, '$1.') : '';
    const next = r.steps[i + 1];
    const body = s
      ? `<h1 class="cook-t${main.length > 90 ? ' long' : ''}">${esc(main)}</h1>
         ${extra ? `<p class="cook-x">${esc(extra)}</p>` : ''}
         <div class="cook-timers">${stepTimers(s).map((t) => `<button class="btn" data-timer="${t.min}" data-label="${esc(t.label)}" aria-label="Starta timer ${t.min} min${t.label ? ', ' + esc(t.label) : ''}">${icon('clock')}${t.min} min${t.label ? `, ${esc(t.label)}` : ''}</button>`).join('')}</div>
         ${hint(s)}
         ${r.temp && i >= tempStep(r) ? tempBox(r) : ''}
         ${next ? `<p class="cook-next"><b>Sen:</b> ${esc(next.t)}</p>` : ''}`
      : `<div class="cook-done">${dishPic(r, 'lg')}<h1 class="cook-t">Smaklig måltid!</h1>
         ${r.box ? `<p><b>Matlåda${r.boxOk === false ? ', passar dåligt' : ''}</b> ${esc(r.box)}</p>` : ''}
         <button class="btn primary full big" id="ck-plate">Lägg på tallriken</button>
         <a class="btn full big" href="${back}">Tillbaka till receptet</a></div>`;
    app().innerHTML = `
      <div class="cook-top"><a class="iconbtn" href="${back}" aria-label="Stäng matlagningsläget">${icon('close')}</a><b aria-live="polite">${s ? `Steg ${i + 1} av ${N}` : 'Klart'}</b><button class="iconbtn" id="ck-ing" aria-label="Visa ingredienser">${icon('list')}</button></div>
      <div class="cook-bar" aria-hidden="true">${r.steps.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="cook-body">${body}</div>
      <div class="cook-nav"><button class="btn" id="ck-prev" aria-label="Föregående steg" ${i === 0 ? 'disabled' : ''}>${icon('prev')}</button>${s ? `<button class="btn primary" id="ck-next">${i === N - 1 ? 'Klar' : 'Nästa steg'}</button>` : ''}</div>
      <dialog class="sheet" id="ck-sheet" aria-label="Ingredienser"><div class="sheet-in">
        <div class="sheet-h"><h2>Ingredienser</h2><button class="iconbtn" id="ck-close" aria-label="Stäng">${icon('close')}</button></div>
        <p class="muted small">${hhText(VHH)}</p>
        ${ingList(r, P)}
        ${r.kid && kidGrams(r, VHH) ? `<div class="kidline"><b>Till Viggo:</b> ${esc(ing(r.kid.id).name.toLowerCase())} ${amount(r.kid.id, kidGrams(r, VHH))}</div>` : ''}
      </div></dialog>`;
    const step = (n) => { COOK.i = Math.max(0, Math.min(N, i + n)); viewCook(parts, q); window.scrollTo(0, 0); };
    $('#ck-prev').onclick = () => step(-1);
    const nx = $('#ck-next'); if (nx) nx.onclick = () => { step(1); const b = $('#ck-next'); if (b) b.focus({ preventScroll: true }); };
    $$('[data-timer]', app()).forEach((b) => b.onclick = () => { startTimer(+b.dataset.timer, `Steg ${i + 1}${b.dataset.label ? ', ' + b.dataset.label : ''}`, r.title); toast(`Timer ${b.dataset.timer} min startad`); });
    const sheet = $('#ck-sheet');
    $('#ck-ing').onclick = () => (sheet.showModal ? sheet.showModal() : sheet.setAttribute('open', ''));
    $('#ck-close').onclick = () => (sheet.close ? sheet.close() : sheet.removeAttribute('open'));
    sheet.onclick = (e) => { if (e.target === sheet) sheet.close(); };
    const pl = $('#ck-plate'); if (pl) pl.onclick = () => {
      const day = d || today(); const p = plate(day);
      p.middag = p.middag.filter((x) => !x.r); p.middag.push({ r: r.id, f: 1 }); save();
      toast('Middagen ligger på tallriken'); go(`#/tallrik?d=${day}`);
    };
    let x0 = null;
    const bodyEl = $('.cook-body');
    bodyEl.ontouchstart = (e) => { x0 = e.touches[0].clientX; };
    bodyEl.ontouchend = (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); };
  }

  /* ================= Mallbyggare ================= */
  let DRAFT = null, DRAFT_SRC = null;
  const blankRecipe = () => ({ id: '', title: '', why: '', active: 20, total: 30, tags: [], lines: [], kid: { id: 'potatis', child: 120, how: '' }, steps: [], box: '', boxOk: true, upgrade: '', temp: '', double: '', mageSwap: '', dairyAlt: '', lyx: false });
  const PICK = {
    protein: (i) => i.g || i.g4, fat: (i) => i.fu, main: (i) => i.veg === 'main', side: (i) => i.veg === 'side',
    carb: (i) => i.carb || i.nomall, other: () => true
  };
  function defaultGrams(role, i) {
    if (role === 'protein') return DRAFT.lines.some((l) => ing(l.id).g === 4) && i.g4 && !i.g ? i.g4 : i.pg || i.g4 || 125;
    if (role === 'fat') return i.fu || 15;
    if (role === 'main') return DRAFT.lines.some((l) => l.role === 'main') ? 60 : 120;
    if (role === 'side') return 15;
    if (role === 'carb') return CARB_G[i.carb] || 50;
    return 5;
  }
  function viewBuilder(parts) {
    const id = parts[0] || '';
    if (DRAFT_SRC !== id || !DRAFT) {
      const r = id && getRecipe(id);
      DRAFT = r ? clone(r) : blankRecipe(); DRAFT_SRC = id;
      delete DRAFT.seed; delete DRAFT.edited;
      if (!DRAFT.kid) DRAFT.kid = { id: '', child: 0, big: 0, how: '' };
    }
    const D = DRAFT;
    const section = (role, hint) => `
      <section class="card bsec" data-role="${role}">
        <h2>${ROLE_NAME[role]} <span class="muted small">${hint}</span></h2>
        <div class="blines">${D.lines.map((l, ix) => l.role !== role ? '' : `
          <div class="bline" data-ix="${ix}">
            <span class="bn">${esc(ing(l.id).name)}${role === 'fat' ? ` <span class="muted small">(1× = ${ing(l.id).fu || 15} g)</span>` : ''}</span>
            <input type="number" inputmode="decimal" min="0" step="any" value="${l.g}" data-f="g" aria-label="gram per portion"> <span class="muted">g</span>
            ${role === 'main' || role === 'side' ? `<label class="mini-check"><input type="checkbox" data-f="raw" ${l.raw ? 'checked' : ''}>rå</label>` : ''}
            <input class="bnote" placeholder="anteckning" value="${esc(l.note || '')}" data-f="note">
            <button class="ico" data-del="${ix}" aria-label="Ta bort ${esc(ing(l.id).name)}">${icon('close')}</button>
          </div>`).join('')}</div>
        <div class="picker"><input placeholder="Lägg till ${ROLE_NAME[role].toLowerCase()}…" data-pick="${role}"><div class="pick-res"></div></div>
      </section>`;
    const kidOpts = allIng().filter((i) => i.kid).map((i) => `<option value="${i.id}" ${D.kid.id === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
    app().innerHTML = `
      <div class="pg-head"><a class="iconbtn" href="${id ? '#/r/' + encodeURIComponent(id) : '#/recept'}" aria-label="Avbryt">${icon('close')}</a><h1>${id ? 'Redigera' : 'Nytt recept'}</h1></div>
      <p class="muted small">Alla mängder i gram per <b>en vuxenportion</b> enligt mallen. Appen skalar till hushållet.</p>
      <div class="card sticky" id="bcheck"></div>
      <section class="card">
        <label class="wide">Namn <input id="b-title" value="${esc(D.title)}" placeholder="t.ex. Ugnsbakad sej med…"></label>
        <label class="wide">Varför just i kväll? <input id="b-why" value="${esc(D.why)}" placeholder="tid, säsong, budget"></label>
        <div class="row">
          <label>Aktiv tid <input type="number" id="b-active" value="${D.active}"> min</label>
          <label>Totalt <input type="number" id="b-total" value="${D.total}"> min</label>
          <label class="check"><input type="checkbox" id="b-lyx" ${D.lyx ? 'checked' : ''}> Fredag/lyx</label>
        </div>
        <label class="wide">Taggar <input id="b-tags" value="${esc((D.tags || []).join(', '))}" placeholder="fisk, budget, en plåt"></label>
      </section>
      ${section('protein', 'välj EN grupp')}
      ${section('fat', 'mängd styrs av proteinet')}
      ${section('main', '1–2 st, 100–150 g')}
      ${section('side', 'valfri mängd')}
      ${section('carb', 'frivilligt, EN')}
      ${section('other', 'kryddor, soja, buljong…')}
      <section class="card">
        <h2>Tillbehör till Viggo</h2>
        <div class="row">
          <label>Vad <select id="k-id"><option value="">– inget –</option>${kidOpts}</select></label>
          <label>Viggo <input type="number" id="k-child" value="${D.kid.child}"> g</label>
        </div>
        <label class="wide">Hur det lagas parallellt <input id="k-how" value="${esc(D.kid.how)}"></label>
      </section>
      <section class="card">
        <h2>Gör så här</h2>
        <p class="muted small">Ett steg per rad. Dötid efter <code>||</code>, "passa på" efter ett andra <code>||</code>. T.ex. <code>Rosta 20 min || duka || sätt på potatisen</code>.</p>
        <textarea id="b-steps" rows="7">${esc(D.steps.map((s) => s.t + (s.wait || s.smart ? ' || ' + (s.wait || '') : '') + (s.smart ? ' || ' + s.smart : '')).join('\n'))}</textarea>
        <label class="wide">Kärntemp (stektermometer) <input id="b-temp" value="${esc(D.temp || '')}"></label>
        <label class="wide">Laga dubbelt? <input id="b-double" value="${esc(D.double || '')}"></label>
      </section>
      <section class="card">
        <label class="wide">Matlåda – hur den håller, värms, packas <textarea id="b-box" rows="2">${esc(D.box || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="b-boxok" ${D.boxOk !== false ? 'checked' : ''}> Funkar som matlåda</label>
        <label class="wide">Vardagslyx <input id="b-upgrade" value="${esc(D.upgrade || '')}"></label>
        <label class="wide">Alternativ / byte (valfritt) <input id="b-mage" value="${esc(D.mageSwap || '')}"></label>
        <label class="wide">Mejerifritt alternativ <input id="b-dairy" value="${esc(D.dairyAlt || '')}"></label>
      </section>
      <div class="actions">
        <button class="btn primary" id="b-save">Spara recept</button>
        ${id && S.recipes[id] && SEED_RECIPES.some((x) => x.id === id) ? '<button class="btn ghost" id="b-reset">Återställ original</button>' : ''}
        ${id ? '<button class="btn ghost danger" id="b-del">Ta bort</button>' : ''}
      </div>`;
    renderCheck();

    const bind = (sel, fn) => { const el = $(sel); el.addEventListener('input', () => { fn(el); renderCheck(); }); el.addEventListener('change', () => { fn(el); renderCheck(); }); };
    bind('#b-title', (e) => (D.title = e.value)); bind('#b-why', (e) => (D.why = e.value));
    bind('#b-active', (e) => (D.active = +e.value || 0)); bind('#b-total', (e) => (D.total = +e.value || 0));
    bind('#b-lyx', (e) => (D.lyx = e.checked)); bind('#b-tags', (e) => (D.tags = e.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)));
    bind('#k-id', (e) => (D.kid.id = e.value)); bind('#k-child', (e) => (D.kid.child = +e.value || 0)); bind('#k-how', (e) => (D.kid.how = e.value));
    bind('#b-steps', (e) => (D.steps = e.value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => { const [t, w, m] = x.split('||').map((y) => y.trim()); const o = { t }; if (w) o.wait = w; if (m) o.smart = m; return o; })));
    bind('#b-temp', (e) => (D.temp = e.value)); bind('#b-double', (e) => (D.double = e.value)); bind('#b-box', (e) => (D.box = e.value));
    bind('#b-boxok', (e) => (D.boxOk = e.checked)); bind('#b-upgrade', (e) => (D.upgrade = e.value)); bind('#b-mage', (e) => (D.mageSwap = e.value)); bind('#b-dairy', (e) => (D.dairyAlt = e.value));

    $$('.bline', app()).forEach((row) => {
      const l = D.lines[+row.dataset.ix];
      $$('[data-f]', row).forEach((inp) => inp.addEventListener('input', () => {
        const f = inp.dataset.f; if (f === 'g') l.g = +inp.value || 0; else if (f === 'raw') l.raw = inp.checked; else l.note = inp.value;
        renderCheck();
      }));
    });
    $$('[data-del]', app()).forEach((b) => b.onclick = () => { D.lines.splice(+b.dataset.del, 1); rerender(); });
    $$('[data-pick]', app()).forEach((inp) => {
      const role = inp.dataset.pick; const res = inp.nextElementSibling;
      const show = () => {
        const t = inp.value.trim().toLowerCase();
        const list = allIng().filter(PICK[role]).filter((i) => !t || i.name.toLowerCase().includes(t)).slice(0, t ? 12 : 40);
        res.innerHTML = list.map((i) => `<button data-add="${i.id}">${role === 'fat' ? tierDot(i) : ''}${esc(i.name)}${role === 'fat' ? ` <span class="muted small">${fmt(satPerUnit(i))} g mättat/1×</span>` : ''}${i.g ? ` <span class="muted small">G${i.g}</span>` : ''}${i.nomall ? ` <span class="muted small">${i.vara ? 'utanför mallen' : 'bara barn'}</span>` : ''}${profileTokens().some((x) => i.name.toLowerCase().includes(x)) ? ' <span class="bad small">undvik</span>' : ''}</button>`).join('');
        $$('[data-add]', res).forEach((b) => b.onmousedown = (ev) => { ev.preventDefault(); const i = ing(b.dataset.add); D.lines.push({ id: i.id, g: defaultGrams(role, i), role }); rerender(); });
      };
      inp.onfocus = show; inp.oninput = show; inp.onblur = () => setTimeout(() => (res.innerHTML = ''), 150);
    });
    $('#b-save').onclick = () => {
      if (!D.title.trim()) return toast('Ge receptet ett namn');
      if (!D.id) { let base = slug(D.title), x = base, k = 2; while (getRecipe(x)) x = `${base}-${k++}`; D.id = x; }
      if (D.kid && !D.kid.id) delete D.kid;
      S.recipes[D.id] = clone(D); S.hidden = S.hidden.filter((h) => h !== D.id); save();
      const nid = D.id; DRAFT = null; DRAFT_SRC = null; toast('Sparat'); go(`#/r/${encodeURIComponent(nid)}`);
    };
    const rs = $('#b-reset'); if (rs) rs.onclick = () => { delete S.recipes[id]; save(); DRAFT = null; toast('Originalet återställt'); go(`#/r/${encodeURIComponent(id)}`); };
    const del = $('#b-del'); if (del) del.onclick = () => {
      if (!confirm('Ta bort receptet?')) return;
      delete S.recipes[id]; if (SEED_RECIPES.some((x) => x.id === id)) S.hidden.push(id);
      Object.keys(S.plan).forEach((d) => S.plan[d] === id && delete S.plan[d]); save(); DRAFT = null; go('#/recept');
    };
  }
  function rerender() { const y = window.scrollY; viewBuilder([DRAFT_SRC]); window.scrollTo(0, y); }
  function renderCheck() {
    const a = analyze(Object.assign({ title: '' }, DRAFT));
    $('#bcheck').innerHTML = `<div class="bc-head">${dishPic(DRAFT.lines.length ? Object.assign({}, DRAFT, { id: DRAFT.id || 'ny' }) : null, 'sm')}${badge(a.level)} <b>Mallcheck</b> <span class="muted">${Math.round(a.n[0])} kcal · mättat ${fmt(a.n[4])} g</span></div>
      <table class="check small">${a.rows.map((x) => `<tr><td>${badge(x.s)}</td><th>${x.k}</th><td>${x.v}</td></tr>`).join('')}</table>
      ${a.notes.length ? `<ul class="notes small">${a.notes.map(([s, t]) => `<li class="n-${s}">${badge(s)} ${esc(t)}</li>`).join('')}</ul>` : ''}`;
  }

  /* ================= Bygg din tallrik ================= */
  function plate(day) {
    if (!S.plates[day]) S.plates[day] = { frukost: [], lunch: [], middag: [] };
    MEALS.forEach((m) => (S.plates[day][m] = S.plates[day][m] || []));
    return S.plates[day];
  }
  function itemCalc(it) {
    if (it.r) {
      const r = getRecipe(it.r); if (!r) return { n: N0(), cost: 0, fu: 0, name: '(borttaget recept)' };
      const a = analyze(r); return { n: a.n.map((x) => x * it.f), cost: a.cost * it.f, fu: a.fatUnits * it.f, name: r.title, recipe: r };
    }
    const i = ing(it.i);
    return { n: addN(N0(), it.i, it.g), cost: lineCost(it.i, it.g), fu: i.fu ? it.g / i.fu : 0, name: i.name };
  }
  let PL_MEAL = 'frukost', PL_Q = '';
  const PL_OPEN = new Set();
  function viewPlate(_, q) {
    const day = q.get('d') || today();
    const pl = plate(day); const p = S.profile;
    const meal = {}; const tot = { n: N0(), cost: 0 };
    MEALS.forEach((m) => {
      const c = { n: N0(), cost: 0, fu: 0, items: pl[m].map((it, ix) => Object.assign(itemCalc(it), { it, ix })) };
      c.items.forEach((x) => { x.n.forEach((v, k) => (c.n[k] += v)); c.cost += x.cost; c.fu += x.fu; });
      c.n.forEach((v, k) => (tot.n[k] += v)); tot.cost += c.cost; meal[m] = c;
    });
    const sat = tot.n[4], over = sat > p.satBudget;
    const planned = S.plan[day] && getRecipe(S.plan[day]);
    const recentBoxes = [...new Set([1, 2, 3].map((k) => S.plan[addDays(day, -k)]).filter(Boolean))].map(getRecipe).filter(Boolean);
    const isEmpty = MEALS.every((m) => !pl[m].length);

    const mealHtml = (m) => {
      const c = meal[m];
      const sugg = [];
      if (m === 'middag' && planned && !pl.middag.some((x) => x.r === planned.id)) sugg.push(`<button class="chip-btn hl" data-addr="${esc(planned.id)}" data-m="middag">Veckans middag: ${esc(planned.title)}</button>`);
      if (m === 'lunch') recentBoxes.forEach((r) => sugg.push(`<button class="chip-btn hl" data-addr="${esc(r.id)}" data-m="lunch">Matlåda: ${esc(r.title)}</button>`));
      (PLATE_PRESETS[m] || []).forEach((ps, k) => {
        const s = ps.items.reduce((acc, [id, g]) => acc + addN(N0(), id, g)[4], 0);
        sugg.push(`<button class="chip-btn${ps.fav ? ' hl' : ''}" data-preset="${k}" data-m="${m}">${esc(ps.name)} <span class="muted">${fmt(s)} g</span></button>`);
      });
      return `<details class="card meal" data-meal="${m}" ${PL_OPEN.has(m) ? 'open' : ''}>
        <summary class="meal-h"><h2>${MEAL_NAME[m]}</h2><span class="muted small">${c.items.length ? `${fmt(c.n[4])} g mättat, ${fmt(c.fu, 1)} fettkällor` : 'tomt'}</span></summary>
        ${c.items.length ? `<div class="pitems">${c.items.map((x) => `<div class="pitem">${x.recipe ? dishPic(x.recipe, 'sm') : ''}
          <span class="pn">${x.it.r ? `<a href="#/r/${encodeURIComponent(x.it.r)}">${esc(splitTitle(x.name)[0])}</a>` : esc(x.name)}</span>
          ${x.it.r ? `<span class="pq">${stepperPortion(m, x.ix, x.it.f)}</span>` : `<span class="pq"><input type="number" inputmode="numeric" value="${x.it.g}" data-m="${m}" data-ix="${x.ix}"> g</span>`}
          <span class="ps">${fmt(x.n[4])} g</span>
          <button class="ico" data-rm="${x.ix}" data-m="${m}" aria-label="Ta bort ${esc(x.name)}">${icon('close')}</button></div>`).join('')}</div>` : `<p class="muted small">Tomt.</p>`}
        <details ${c.items.length ? '' : 'open'}><summary>Färdiga förslag</summary><p class="muted small">Mättat fett per portion. Tryck för att lägga upp det på tallriken.</p><div class="sugg-chips">${sugg.join('')}</div></details>
      </details>`;
    };

    app().innerHTML = `
      <div class="pg-head"><h1>${day === today() ? 'Tallrik' : dayName(day)}</h1>
        <a class="iconbtn" href="#/tallrik?d=${addDays(day, -1)}" aria-label="Föregående dag">${icon('prev')}</a>
        <a class="iconbtn" href="#/tallrik?d=${addDays(day, 1)}" aria-label="Nästa dag">${icon('next')}</a></div>
      <p class="wk-sub">${day === today() ? `Idag, ${shortDate(day)}` : `${shortDate(day)}. <a href="#/tallrik">Till idag</a>`}</p>
      <section class="card summary">
        <h2>Mättat fett</h2>
        <div class="big ${over ? 'bad' : ''}"><b>${fmt(sat)}</b> av ${p.satBudget} g</div>
        <div class="bar"><div style="width:${Math.min(100, (sat / p.satBudget) * 100)}%" class="${over ? 'red' : sat > p.satBudget * 0.8 ? 'amber' : ''}"></div></div>
        <p class="${over ? 'bad' : 'good'}">${over ? `${fmt(sat - p.satBudget)} g över dagens gräns` : `${fmt(p.satBudget - sat)} g kvar i dag`}</p>
        <div class="split">${MEALS.map((m) => `<span>${MEAL_NAME[m]} <b>${fmt(meal[m].n[4])}</b> g</span>`).join('')}</div>
        <div class="kpis">
          <div class="${tot.n[5] > p.cholGoal ? 'bad' : ''}"><span>Kolesterol</span><b>${Math.round(tot.n[5])} mg</b><small>mål under ${p.cholGoal} mg</small></div>
          <div class="${tot.n[6] >= p.bgGoal ? 'good' : ''}"><span>Betaglukan</span><b>${fmt(tot.n[6])} g</b><small>mål minst ${p.bgGoal} g</small></div>
        </div>
        <p class="muted small macroline">${Math.round(tot.n[0])} kcal, protein ${fmt(tot.n[1], 0)} g, fett ${fmt(tot.n[2], 0)} g, kolhydrat ${fmt(tot.n[3], 0)} g</p>
      </section>
      ${isEmpty && day !== today() && S.plates[addDays(day, -1)] ? `<button class="btn full" id="copy-prev">Kopiera gårdagens tallrik</button>` : ''}
      ${MEALS.map(mealHtml).join('')}
      <section class="card">
        <h2>Lägg till ingrediens</h2>
        ${seg(MEALS.map((m) => [m, MEAL_NAME[m], m === PL_MEAL]), 'pm')}
        <input class="search" id="pq" type="search" placeholder="Sök ingrediens" aria-label="Sök ingrediens" value="${esc(PL_Q)}">
        <div class="pres" id="pres"></div>
        <details><summary>Lägg till recept från banken</summary><div class="sugg-chips">${allRecipes().map((r) => `<button class="chip-btn" data-addr="${esc(r.id)}" data-m="__sel">${esc(r.title)}</button>`).join('')}</div></details>
      </section>
      <details class="fold small"><summary>Om värdena</summary><p class="muted small">Alla värden är grova uppskattningar per 100 g från vanliga svenska livsmedel och ordinarie priser. Varor med märke i namnet har värden från förpackningen, men kolesterol och betaglukan är uppskattade även där. Budgeten på ${p.satBudget} g mättat fett motsvarar ca 7 % av energin vid 2 500 kcal. Fettkällor räknas enligt måltidsmallen (t.ex. 15 g olja, 20 g nötter eller 60 g avokado = 1). Ägg räknas som 55 g per styck. Recept räknas som en vuxen mallportion. Det du lägger upp sparas bara i den här webbläsaren – exportera under Inställningar för att flytta.</p></details>`;

    $$('details.meal', app()).forEach((d) => d.addEventListener('toggle', () => { if (d.open) PL_OPEN.add(d.dataset.meal); else PL_OPEN.delete(d.dataset.meal); }));
    const rer = () => { const y = window.scrollY; viewPlate(_, q); window.scrollTo(0, y); };
    $$('[data-addr]', app()).forEach((b) => b.onclick = () => { const m = b.dataset.m === '__sel' ? PL_MEAL : b.dataset.m; PL_OPEN.add(m); pl[m].push({ r: b.dataset.addr, f: 1 }); save(); rer(); });
    $$('[data-preset]', app()).forEach((b) => b.onclick = () => { PLATE_PRESETS[b.dataset.m][+b.dataset.preset].items.forEach(([i, g]) => pl[b.dataset.m].push({ i, g })); save(); rer(); });
    $$('[data-rm]', app()).forEach((b) => b.onclick = () => { pl[b.dataset.m].splice(+b.dataset.rm, 1); save(); rer(); });
    $$('.pitem input', app()).forEach((inp) => inp.onchange = () => { pl[inp.dataset.m][+inp.dataset.ix].g = Math.max(0, +inp.value || 0); save(); rer(); });
    $$('.pstep button', app()).forEach((b) => b.onclick = () => { const it = pl[b.dataset.m][+b.dataset.ix]; it.f = Math.max(0.25, Math.round((it.f + +b.dataset.d) * 4) / 4); save(); rer(); });
    $$('[data-pm]', app()).forEach((b) => b.onclick = () => { PL_MEAL = b.dataset.pm; $$('[data-pm]', app()).forEach((x) => x.classList.toggle('on', x === b)); });
    const cp = $('#copy-prev'); if (cp) cp.onclick = () => { S.plates[day] = clone(S.plates[addDays(day, -1)]); save(); rer(); };
    const pq = $('#pq'), pres = $('#pres');
    const search = () => {
      PL_Q = pq.value; const t = PL_Q.trim().toLowerCase();
      if (!t) { pres.innerHTML = ''; return; }
      const starts = (i) => +!i.name.toLowerCase().startsWith(t);
      const list = allIng().filter((i) => i.name.toLowerCase().includes(t)).sort((a, b) => starts(a) - starts(b)).slice(0, 12);
      pres.innerHTML = list.map((i) => { const g = i.port || i.pg || i.fu || (i.pcs && i.pcs < 200 ? i.pcs : 100); return `<button class="pres-i" data-i="${i.id}" data-g="${g}"><span>${esc(i.name)}</span><span class="muted small">${g} g, ${fmt(addN(N0(), i.id, g)[4])} g mättat</span></button>`; }).join('') +
        (list.length ? '' : `<p class="muted small">Hittar inget. <a href="#/mer#ing">Lägg till egen ingrediens</a></p>`);
      $$('.pres-i', pres).forEach((b) => b.onclick = () => { PL_OPEN.add(PL_MEAL); pl[PL_MEAL].push({ i: b.dataset.i, g: +b.dataset.g }); PL_Q = ''; save(); rer(); toast(`${ing(b.dataset.i).name} tillagd till ${MEAL_NAME[PL_MEAL].toLowerCase()}`); });
    };
    pq.oninput = search; search();
  }
  const stepperPortion = (m, ix, f) => `<span class="stepper pstep"><button data-d="-0.25" data-m="${m}" data-ix="${ix}">−</button><b>${fmt(f, 2)} port</b><button data-d="0.25" data-m="${m}" data-ix="${ix}">+</button></span>`;

  /* ================= Inköpslista ================= */
  const AISLES = ['Frukt & grönt', 'Bröd', 'Kött & fisk', 'Mejeri & ägg', 'Skafferi', 'Frys', 'Övrigt'];
  /* I butiken köper man hela förpackningar: avrunda uppåt till hela styck, annars vikt. */
  function shopAmount(id, g) {
    const i = ing(id); const r = roundG(g);
    if (i.pcs) { const n = Math.max(1, Math.ceil(g / i.pcs - 0.15)); return `${n} ${n > 1 ? PLURAL[i.pcsN] || i.pcsN || 'st' : i.pcsN || 'st'}`; }
    return r >= 1000 ? `${fmt(r / 1000, 2)} kg` : `${r} g`;
  }
  const aisleOf = (id) => (AISLES.includes(ing(id).a) ? ing(id).a : 'Övrigt');
  function viewShop(_, q) {
    const off = +(q.get('w') || 0); const days = weekDays(off); const wk = days[0];
    const hh = S.profile.hh; const P = portions(hh);
    const tot = {}, by = {}, meals = [];
    days.forEach((d) => {
      const r = planned(d); if (!r) return;
      const items = r.lines.map((l) => [l.id, l.g * P]);
      if (r.kid && kidGrams(r, hh)) items.push([r.kid.id, kidGrams(r, hh)]);
      meals.push({ d, r, items });
      items.forEach(([id, g]) => { tot[id] = (tot[id] || 0) + g; by[id] = by[id] || []; if (!by[id].includes(r)) by[id].push(r); });
    });
    const checked = S.shop[wk] || (S.shop[wk] = {});
    const need = S.shopNeed[wk] || (S.shopNeed[wk] = {});
    const extra = S.shopExtra[wk] || (S.shopExtra[wk] = []);
    const atHome = (id) => S.pantry.includes(id) && !need[id];
    const byName = (a, b) => ing(a).name.localeCompare(ing(b).name, 'sv');
    const buy = Object.keys(tot).filter((id) => !atHome(id)).sort(byName);
    const home = Object.keys(tot).filter(atHome).sort(byName);
    const perRecipe = S.profile.shopSort === 'recept';
    const left = buy.filter((id) => !checked[id]).length + extra.filter((x) => !x.done).length;
    const total = buy.length + extra.length;
    const short = (r) => { const t = splitTitle(r.title)[0]; return t.length > 22 ? t.split(' ').pop() : t; };
    const ck = (on, label) => `<button class="ck" role="checkbox" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
    const row = (id, g, from) => `<li class="${checked[id] ? 'done' : ''}" data-id="${id}">${ck(checked[id], ing(id).name)}<span class="nm"><b>${esc(ing(id).name)}</b>${from ? `<small>${esc(by[id].map(short).join(', '))}</small>` : ''}</span><span class="amt">${shopAmount(id, g)}</span><button class="ico" data-pan="${id}" aria-label="Har alltid hemma: ${esc(ing(id).name)}">${icon('home')}</button></li>`;
    /* Det som ligger i vagnen sjunker till botten av sin grupp. */
    const group = (head, sub, ids, rowOf) => { const k = ids.filter((id) => !checked[id]).length; const sorted = [...ids].sort((a, b) => !!checked[a] - !!checked[b]);
      return `<section class="card shop-g"><div class="shop-h">${head}<span>${k ? `${k} kvar` : 'Klart'}</span></div>${sub}<ul class="shop">${sorted.map(rowOf).join('')}</ul></section>`; };
    const sections = perRecipe
      ? meals.map(({ d, r, items }) => { const g = {}; items.forEach(([id, x]) => { if (!atHome(id)) g[id] = (g[id] || 0) + x; }); const ids = Object.keys(g); return ids.length ? group(`${dishPic(r, 'sm')}<h2>${esc(splitTitle(r.title)[0])}<small>${dayName(d)}</small></h2>`, '', ids, (id) => row(id, g[id], false)) : ''; }).join('')
      : AISLES.map((a) => { const ids = buy.filter((id) => aisleOf(id) === a); return ids.length ? group(`<h2>${a}</h2>`, '', ids, (id) => row(id, tot[id], true)) : ''; }).join('');
    const wkName = off === 0 ? 'Den här veckan' : off === 1 ? 'Nästa vecka' : `Vecka ${isoWeek(wk)}`;
    app().innerHTML = `
      <div class="pg-head"><h1>Inköp</h1>
        <button class="iconbtn" id="sort" aria-label="${perRecipe ? 'Sortera per avdelning' : 'Sortera per recept'}">${icon('sort')}</button>
        <button class="iconbtn" id="share" aria-label="Dela listan">${icon('share')}</button></div>
      <p class="wk-sub">${meals.length} ${meals.length === 1 ? 'middag' : 'middagar'}${total ? `. ${total - left} av ${total} i vagnen` : ''}.</p>
      ${total ? `<div class="bar prog"><div style="width:${100 * (total - left) / total}%"></div></div>` : ''}
      <div class="seg"><a href="#/inkop?w=0" class="${off === 0 ? 'on' : ''}">Den här veckan</a><a href="#/inkop?w=1" class="${off === 1 ? 'on' : ''}">Nästa vecka</a>${off !== 0 && off !== 1 ? `<a class="on">${wkName}</a>` : ''}</div>
      ${meals.length ? '' : `<div class="card empty-state"><p>Inga middagar är planerade ${off === 0 || off === 1 ? wkName.toLowerCase() : 'den veckan'}.</p><a class="btn primary" href="#/vecka?w=${off}">Planera veckan</a></div>`}
      ${sections}
      <section class="card shop-g"><div class="shop-h"><h2>Eget</h2></div>
        ${extra.length ? `<ul class="shop">${extra.map((x, ix) => `<li class="${x.done ? 'done' : ''}" data-ex="${ix}">${ck(x.done, x.t)}<span class="nm"><b>${esc(x.t)}</b></span><button class="ico" data-exrm="${ix}" aria-label="Ta bort ${esc(x.t)}">${icon('close')}</button></li>`).join('')}</ul>` : ''}
        <form class="addrow" id="add"><input id="add-t" placeholder="Till exempel mjölk" aria-label="Egen vara" autocomplete="off"><button class="btn">Lägg till</button></form></section>
      ${home.length ? `<details class="card fold" id="home"><summary>Finns hemma <span class="muted small">${home.length} varor</span></summary><p class="muted small">Behövs i veckans recept men finns redan hemma, så det är inte med på listan.</p><ul class="shop">${home.map((id) => `<li class="homerow"><span class="nm"><b>${esc(ing(id).name)}</b><small>${shopAmount(id, tot[id])}</small></span><button class="btn sm" data-need="${id}">Köp</button><button class="ico" data-unpan="${id}" aria-label="Har inte alltid hemma: ${esc(ing(id).name)}">${icon('close')}</button></li>`).join('')}</ul></details>` : ''}
      ${meals.length ? `<p class="muted small center">Husknappen betyder "har alltid hemma" och tar bort varan från listan.</p>` : ''}
      ${left ? `<button class="btn full big" id="share2">Dela ${left} ${left === 1 ? 'vara' : 'varor'}</button>` : ''}`;
    const rer = () => { save(); const y = window.scrollY; const open = ($('#home') || {}).open; viewShop(_, q); window.scrollTo(0, y); if (open && $('#home')) $('#home').open = true; };
    $$('li[data-id]', app()).forEach((li) => li.onclick = () => { const id = li.dataset.id; if (checked[id]) delete checked[id]; else checked[id] = true; rer(); });
    $$('[data-pan]', app()).forEach((b) => b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.pan; if (!S.pantry.includes(id)) S.pantry.push(id); delete need[id]; toast(`${ing(id).name} finns hemma`); rer(); });
    $$('[data-need]', app()).forEach((b) => b.onclick = () => { need[b.dataset.need] = true; rer(); });
    $$('[data-unpan]', app()).forEach((b) => b.onclick = () => { S.pantry = S.pantry.filter((x) => x !== b.dataset.unpan); rer(); });
    $$('li[data-ex]', app()).forEach((li) => li.onclick = () => { const x = extra[+li.dataset.ex]; x.done = !x.done; rer(); });
    $$('[data-exrm]', app()).forEach((b) => b.onclick = (e) => { e.stopPropagation(); extra.splice(+b.dataset.exrm, 1); rer(); });
    $('#add').onsubmit = (e) => { e.preventDefault(); const t = $('#add-t').value.trim(); if (!t) return; extra.push({ t }); rer(); $('#add-t').focus(); };
    $('#sort').onclick = () => { S.profile.shopSort = perRecipe ? 'avd' : 'recept'; rer(); };
    const text = () => AISLES.map((a) => { const ids = buy.filter((id) => aisleOf(id) === a && !checked[id]); return ids.length ? `${a}\n` + ids.map((id) => `${ing(id).name} ${shopAmount(id, tot[id])}`).join('\n') : ''; })
      .concat(extra.some((x) => !x.done) ? 'Eget\n' + extra.filter((x) => !x.done).map((x) => x.t).join('\n') : '').filter(Boolean).join('\n\n');
    const share = () => {
      if (!left) return toast('Listan är tom');
      if (navigator.share) navigator.share({ title: `Inköpslista ${wkName.toLowerCase()}`, text: text() }).catch(() => {});
      else copyText(text());
    };
    $('#share').onclick = share; const s2 = $('#share2'); if (s2) s2.onclick = share;
  }

  /* ================= Mer ================= */
  function viewMore() {
    const p = S.profile;
    const list = (key, label, hint) => `<label class="wide">${label} <span class="muted small">${hint || 'en per rad'}</span><textarea data-list="${key}" rows="3">${esc(p[key].join('\n'))}</textarea></label>`;
    app().innerHTML = `
      <div class="pg-head"><a class="iconbtn" href="#/vecka" aria-label="Tillbaka till veckan">${icon('prev')}</a><h1>Inställningar</h1></div>
      <section class="card">
        <h2>Hushåll</h2>
        <div class="scaler">
          <label>Vuxna ${stepper('adults', p.hh.adults)}</label>
          <label>Matlådor ${stepper('boxes', p.hh.boxes)}</label>
          <label>Viggo ${stepper('kids', p.hh.kids)}</label>
        </div>
        <p class="muted small">${hhText(p.hh)}. Ebba/Theo räknas som vuxna när de äter med.</p>
      </section>
      <section class="card">
        <h2>Utseende</h2>
        ${seg([['auto', 'Som telefonen'], ['light', 'Ljust'], ['dark', 'Mörkt']].map(([k, n]) => [k, n, (p.theme || 'auto') === k]), 'theme-set')}
      </section>
      <section class="card">
        <h2>Smakprofil</h2>
        <p class="muted small">Det du skriver under "Undvik" och "Allergier" flaggas i recept och sorteras bort ur förslagen.</p>
        ${list('likes', 'Gillar')}
        ${list('avoid', 'Gillar inte / undvik')}
        ${list('allergies', 'Allergier/intoleranser')}
        ${list('viggo', 'Viggo – funkar bra')}
        ${list('equipment', 'Utrustning i köket')}
      </section>
      <section class="card">
        <h2>Mål</h2>
        <label class="check"><input type="checkbox" id="ldl" ${p.ldl ? 'checked' : ''}> LDL-läge: vårdens råd om fett går före mallen</label>
        <p class="muted small">Fettkällor graderas efter mättat fett per 1 × fettkälla: <span class="fatdot t-green"></span>≤ 2,5 g (olja, nötter, frön, avokado) · <span class="fatdot t-yellow"></span>≤ 5,5 g (ost, crème fraiche, yoghurt) · <span class="fatdot t-red"></span>mer (smör, grädde, kokos, ghee). Mängden fett följer fortfarande mallen.</p>
        <div class="row">
          <label>Mättat fett/middag max <input type="number" step="0.5" data-num="satDinner" value="${p.satDinner}"> g</label>
        </div>
        <div class="row">
          <label>Mättat fett/dag <input type="number" data-num="satBudget" value="${p.satBudget}"> g</label>
          <label>Kolesterol under <input type="number" data-num="cholGoal" value="${p.cholGoal}"> mg</label>
          <label>Betaglukan minst <input type="number" data-num="bgGoal" value="${p.bgGoal}"> g</label>
        </div>
      </section>
      <section class="card" id="claude">
        <h2>Importera recept</h2>
        <ol class="small">
          <li>Kopiera instruktionen och klistra in i Claude-projektet tillsammans med din önskan ("något med sej, 20 min").</li>
          <li>Godkänn förslaget i chatten och be om receptet som JSON.</li>
          <li>Klistra in svaret här nedan. Appen räknar mall, fett och makron själv.</li>
        </ol>
        <button class="btn" id="cp-prompt">Kopiera instruktion till Claude</button>
        <textarea id="imp-json" rows="5" placeholder='Klistra in Claudes JSON-svar här'></textarea>
        <button class="btn primary" id="imp-go">Importera recept</button>
      </section>
      <section class="card" id="ing">
        <h2>Egna ingredienser</h2>
        <p class="muted small">Lägg till det som saknas, eller skriv in samma namn som en befintlig för att ändra dess värden. Näring per 100 g.</p>
        <div class="ingform">
          <label class="wide">Namn <input id="ci-name" list="ci-list"><datalist id="ci-list">${DB.list.map((i) => `<option value="${esc(i.name)}">`).join('')}</datalist></label>
          <label>Typ <select id="ci-cat"><option value="protein">Protein</option><option value="fat">Fett</option><option value="veg-main">Huvudgrönsak</option><option value="veg-side">Sidogrönsak</option><option value="carb">Kolhydrat (mall)</option><option value="kid">Barntillbehör</option><option value="other">Övrigt</option></select></label>
          <label>Proteingrupp <select id="ci-g"><option value="">–</option><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
          ${['kcal', 'protein', 'fett', 'kolhydrat', 'mättat fett', 'kolesterol mg', 'betaglukan'].map((x, k) => `<label>${x} <input type="number" step="any" data-n="${k}" value="0"></label>`).join('')}
          <label>1 × fettkälla = <input type="number" id="ci-fu" placeholder="g"> g</label>
        </div>
        <button class="btn" id="ci-add">Spara ingrediens</button>
        ${S.customIng.length ? `<ul class="plain small">${S.customIng.map((i) => `<li>${esc(i.name)} <button class="btn sm ghost" data-rmi="${i.id}" aria-label="Ta bort ${esc(i.name)}">Ta bort</button></li>`).join('')}</ul>` : ''}
      </section>
      <section class="card">
        <h2>Backup</h2>
        <p class="muted small">Allt sparas lokalt i den här webbläsaren. Exportera en fil och importera på mobilen/datorn för att flytta.</p>
        <div class="btns"><button class="btn" id="exp">Exportera</button><label class="btn">Importera<input type="file" id="imp" accept=".json,application/json" hidden></label></div>
        <button class="btn ghost danger" id="reset">Nollställ allt</button>
      </section>
      <p class="muted small center">Receptbank, byggd på måltidsmallen (RE:YOU)</p>`;

    $$('.stepper', app()).forEach((s) => $$('button', s).forEach((b) => b.onclick = () => { p.hh[s.dataset.key] = Math.max(0, p.hh[s.dataset.key] + +b.dataset.d); VHH = clone(p.hh); save(); const y = window.scrollY; viewMore(); window.scrollTo(0, y); }));
    $$('[data-list]', app()).forEach((t) => t.onchange = () => { p[t.dataset.list] = t.value.split('\n').map((x) => x.trim()).filter(Boolean); save(); toast('Sparat'); });
    $$('[data-theme-set]', app()).forEach((b) => b.onclick = () => { p.theme = b.dataset.themeSet; save(); applyTheme(); const y = window.scrollY; viewMore(); window.scrollTo(0, y); });
    $('#ldl').onchange = (e) => { p.ldl = e.target.checked; save(); toast(p.ldl ? 'LDL-läge på' : 'LDL-läge av'); };
    $$('[data-num]', app()).forEach((t) => t.onchange = () => { p[t.dataset.num] = +t.value || 0; save(); toast('Sparat'); });
    $('#cp-prompt').onclick = () => copyText(claudePrompt());
    $('#imp-go').onclick = () => importRecipe($('#imp-json').value);
    $('#ci-add').onclick = addCustomIng;
    $$('[data-rmi]', app()).forEach((b) => b.onclick = () => { S.customIng = S.customIng.filter((i) => i.id !== b.dataset.rmi); save(); rebuildIng(); viewMore(); });
    $('#exp').onclick = () => {
      const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `receptbank-${today()}.json`; a.click();
    };
    $('#imp').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then((t) => {
        try { const d = JSON.parse(t); if (!d.v) throw 0; if (!confirm('Ersätta all data i appen med filens innehåll?')) return; localStorage.setItem(KEY, JSON.stringify(d)); S = load(); rebuildIng(); VHH = clone(S.profile.hh); applyTheme(); toast('Importerat'); go('#/vecka'); }
        catch (err) { toast('Filen kunde inte läsas'); }
      });
    };
    $('#reset').onclick = () => { if (confirm('Radera ALL data (planer, tallrikar, egna recept)?')) { localStorage.removeItem(KEY); S = load(); rebuildIng(); go('#/vecka'); } };
  }

  function addCustomIng() {
    const name = $('#ci-name').value.trim(); if (!name) return toast('Ange namn');
    const existing = DB.list.find((i) => i.name.toLowerCase() === name.toLowerCase());
    const cat = $('#ci-cat').value; const n = $$('[data-n]', app()).map((x) => +x.value || 0);
    const o = existing ? Object.assign(clone(existing), { p: existing.p }) : { id: 'c-' + slug(name), name, cat: cat.split('-')[0], n, p: 0, a: 'Övrigt' };
    if (existing && n.some((x) => x)) o.n = n;
    if (!existing) {
      if (cat === 'veg-main') o.veg = 'main'; if (cat === 'veg-side') o.veg = 'side';
      if (cat === 'carb') o.carb = 'rot'; if (cat === 'kid') o.kid = o.nomall = true;
      const g = +$('#ci-g').value; if (g) { o.g = g; o.pg = g === 4 ? 100 : 125; }
    }
    const fu = +$('#ci-fu').value; if (fu) o.fu = fu;
    S.customIng = S.customIng.filter((i) => i.id !== o.id).concat(o); save(); rebuildIng(); toast(existing ? 'Uppdaterad' : 'Tillagd'); viewMore();
  }

  function claudePrompt() {
    const p = S.profile;
    const ids = allIng().filter((i) => !i.vara).map((i) => `${i.id}=${i.name}${i.g ? ` [G${i.g}]` : ''}${i.fu ? ` [fett 1×=${i.fu}g]` : ''}${i.carb ? ` [kolh ${CARB_G[i.carb]}g]` : ''}${i.nomall ? ' [bara barn]' : ''}`).join('; ');
    return `Skapa ett middagsrecept enligt min måltidsmall och projektinstruktion. Föreslå först kort, när jag godkänt: svara med ENBART JSON (inget annat) i exakt detta format:

{"title":"…","why":"en rad om varför den passar i kväll","active":20,"total":30,"tags":["fisk"],"lyx":false,
 "lines":[{"id":"sej","g":125,"role":"protein"},{"id":"olivolja","g":30,"role":"fat","note":"stekning"},{"id":"broccoli","g":130,"role":"main"},{"id":"citron","g":10,"role":"side","raw":true},{"id":"morot","g":100,"role":"carb"},{"id":"salt","g":1,"role":"other"}],
 "kid":{"id":"potatis","child":120,"how":"hur det lagas parallellt"},
 "steps":[{"t":"steg","smart":"passa på – smart parallellt moment, t.ex. sätt på potatisvattnet (valfritt)","wait":"dötid – vad jag hinner göra (valfritt)"}],
 "temp":"kärntemp","box":"matlåda: håller/värms/packas separat","boxOk":true,"upgrade":"vardagslyx-växeln","double":"laga dubbelt?","mageSwap":"ett alternativ/byte (valfritt)","dairyAlt":"mejerifritt alternativ"}

Regler:
- "g" = gram per EN vuxen mallportion. Appen skalar själv till hushållet (${hhText(p.hh)}).
- role: protein | fat | main | side | carb | other. Allt tillagnings- och tillbehörsfett ska vara role "fat".
- Protein: en grupp. Fett: G1=1×, G2=2×, G3=2,5×, G4=1×. Huvudgrönsak 100–150 g (1–2 st). Kolhydrat frivillig, EN (inte ris/pasta/bröd för vuxna – de är barntillbehör i "kid").
- Använd id från listan nedan. Saknas något: {"name":"…","g":…,"role":"…","n":[kcal,protein,fett,kolh,mättat,kolesterol_mg,betaglukan],"p":pris_kr_per_kg}.
- Undvik: ${p.avoid.join(', ') || '–'}. Allergier: ${p.allergies.join(', ') || '–'}. Gillar: ${p.likes.join(', ') || '–'}. Viggo (3 år) gillar: ${p.viggo.join(', ') || '–'}. Utrustning: ${p.equipment.join(', ') || '–'}.
- Mallen och naturliga råvaror gäller (inga lightprodukter, inget processat, inga sötningsmedel). Undantag: fettet. Jag har förhöjt LDL och följer vårdens råd om fett${p.ldl ? ` – max ${p.satDinner} g mättat fett per middagsportion` : ''}, ${p.satBudget} g/dag, kolesterol under ${p.cholGoal} mg.
- Fettkällor i första hand olivolja, kallpressad rapsolja, nötter, frön, avokado. Ost/mejerifett max 1 × per dag. Smör, grädde, kokos, ghee bara som smaksättning (≤ 5 g). Fett kött/chark max 1 gång/vecka, fisk 2–3 gånger/vecka.

Ingredienser (id=namn): ${ids}`;
  }

  function importRecipe(txt) {
    try {
      const s = txt.indexOf('{'), e = txt.lastIndexOf('}'); if (s < 0) throw new Error('Ingen JSON hittad');
      const r = JSON.parse(txt.slice(s, e + 1));
      if (!r.title || !Array.isArray(r.lines)) throw new Error('Saknar title eller lines');
      const roles = Object.keys(ROLE_NAME);
      r.lines = r.lines.map((l) => {
        const role = roles.includes(l.role) ? l.role : 'other';
        let id = l.id;
        if (!id || !ING[id]) {
          const nm = l.name || l.id || 'Okänd';
          const found = allIng().find((i) => i.name.toLowerCase() === nm.toLowerCase());
          if (found) id = found.id;
          else {
            id = 'c-' + slug(nm);
            const o = { id, name: nm, cat: role, n: Array.isArray(l.n) && l.n.length === 7 ? l.n.map(Number) : [0, 0, 0, 0, 0, 0, 0], p: +l.p || 0, a: 'Övrigt' };
            if (role === 'main' || role === 'side') o.veg = role; if (role === 'fat') o.fu = 15; if (role === 'carb') o.carb = 'rot';
            S.customIng.push(o); rebuildIng();
          }
        }
        const out = { id, g: +l.g || 0, role }; if (l.note) out.note = String(l.note); if (l.raw) out.raw = true; return out;
      });
      r.steps = (r.steps || []).map((x) => (typeof x === 'string' ? { t: x } : { t: String(x.t || ''), ...(x.wait ? { wait: String(x.wait) } : {}), ...(x.smart ? { smart: String(x.smart) } : {}) }));
      if (r.kid && !ING[r.kid.id]) delete r.kid;
      r.active = +r.active || 30; r.total = +r.total || r.active; r.tags = Array.isArray(r.tags) ? r.tags : [];
      let base = slug(r.title), x = base, k = 2; while (getRecipe(x)) x = `${base}-${k++}`; r.id = x;
      S.recipes[r.id] = r; save(); toast('Recept importerat'); go(`#/r/${encodeURIComponent(r.id)}`);
    } catch (err) { toast('Kunde inte läsa: ' + err.message); }
  }

  /* ================= Start ================= */
  window.addEventListener('hashchange', route);
  applyTheme();
  renderTimers();
  route();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const sw = navigator.serviceWorker, hadOld = !!sw.controller, t0 = Date.now();
    /* Ny version: ladda om direkt, men bara nyss efter start så att inget pågående avbryts. */
    let again = false;
    sw.addEventListener('controllerchange', () => { if (hadOld && !again && Date.now() - t0 < 8000 && !/^#\/(laga|bygg)/.test(location.hash)) { again = true; location.reload(); } });
    sw.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
})();
