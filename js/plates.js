/* Tallriksbilder: ritar en rätt som SVG, sedd uppifrån, ur receptets ingredienslista.
 * window.drawPlate(recept | null, 'sm' | 'lg') → SVG-sträng. null = tom tallrik.
 *
 * LOOK: ingrediens-id → [form, färg, detaljfärg]. En ingrediens som saknas här får en
 * neutral form efter roll och kategori (se fallback), så egna ingredienser fungerar också.
 */
(function () {
  'use strict';
  const LOOK = {
    /* Protein */
    lax: ['file', '#F08A6C', '#F9B9A0'], oring: ['file', '#EE9A78', '#F8C4AC'], torsk: ['file', '#F6EFDF', '#D2C4A4'], sej: ['file', '#EDE5D3', '#C9BC9F'],
    roktmakrill: ['file', '#C99A5B', '#7E6A58'], makrilltomat: ['bit', '#D9583B', '#A83C25'], sardiner: ['bit', '#A9B4BD', '#75838F'], tonfisk: ['bit', '#DDB49A', '#B88768'],
    kycklingfile: ['bit', '#E8B878', '#C98F4B'], kalkonfile: ['bit', '#E6BE88', '#C4955A'], kycklinglar: ['file', '#DDA25C', '#B87A38'], kycklingklubba: ['file', '#D08E48', '#A5672B'],
    notfars: ['biff', '#8A4F35', '#6B3A26'], blandfars: ['biff', '#935A3D', '#71412A'], flaskfars: ['biff', '#A86F4E', '#855036'], kycklingfars: ['biff', '#A9683F', '#874E2C'],
    kalkonfars: ['biff', '#AD7148', '#885332'], lammfars: ['biff', '#84492F', '#643422'], algfars: ['biff', '#74402B', '#572D1E'],
    flaskfile: ['medalj', '#D9A184', '#A9674B'], innanlar: ['medalj', '#B8604F', '#74402F'], entrecote: ['file', '#A45B45', '#71382A'], hogrev: ['bit', '#8A4E37', '#673624'],
    flaskkotlett: ['file', '#D39C78', '#A86C48'], flaskkarre: ['file', '#CF9470', '#A06441'], korv: ['korv', '#B4573A', '#8C3D26'], bacon: ['stav', '#C65A45', '#F0C3AC'],
    rakor: ['raka', '#F2805F', '#FBB79C'], agg: ['agg', '#FFFFFF', '#F5B32E'],
    kikartor: ['kula', '#DDB36C', '#C2944C'], svartabonor: ['kula', '#4A3B45', '#30262D'], linser: ['kula', '#E2743A', '#C95A24'],
    halloumi: ['bit', '#F3E3B4', '#CFA75A'], fetaost: ['smul', '#FFFFFF', '#CBD3DB'], mozzarella: ['bit', '#FFFDF6', '#DAD3BF'],
    'v-falukorv': ['korv', '#D9826B', '#B45E4A'], 'v-fries': ['stav', '#F0CB6B', '#CF9F3A'], 'v-saltgurka': ['skiva', '#C5D08A', '#7E8F3C'],
    /* Grönsaker */
    broccoli: ['bukett', '#3F8A3C', '#5BA74F'], broccolifryst: ['bukett', '#3F8A3C', '#5BA74F'], blomkal: ['bukett', '#EFE3BF', '#D3BE85'], brysselkal: ['kula', '#7DB04E', '#578C35'],
    haricots: ['bona', '#4E9A3F'], vaxbonor: ['bona', '#E6CC5C'], sparris: ['bona', '#6AA648'], sockerartor: ['bona', '#6DB84C'],
    paprika: ['stav', '#D9352B', '#B82218'], zucchini: ['skiva', '#CFE09A', '#4B8736'], aubergine: ['skiva', '#E9DDBB', '#5A3568'], gurka: ['skiva', '#DDEDB8', '#4F9142'],
    spetskal: ['strimla', '#A9CB6B', '#7FA945'], vitkal: ['strimla', '#D8E3AE', '#B4C67C'], rodkal: ['strimla', '#8E4490', '#6B2F70'], surkal: ['strimla', '#E6E0B4', '#CBC184'],
    fankal: ['strimla', '#D5E3B0', '#A0BA6E'], pakchoi: ['strimla', '#8CC063', '#5B9640'],
    gronkal: ['blad', '#2F6B3A'], spenat: ['blad', '#3A7D3C'], ruccola: ['blad', '#4C9A3E'], romansallad: ['blad', '#6DB04A'],
    dill: ['blad', '#3E8E45'], persilja: ['blad', '#35843A'], koriander: ['blad', '#3F9444'], basilika: ['blad', '#2F8040'], graslok: ['smul', '#4E9A3F', '#4E9A3F'],
    tomat: ['skiva', '#EE6350', '#C8301F'], korsbarstomat: ['kula', '#E0402F', '#BE2A1B'], radisa: ['skiva', '#FFF3F5', '#D23A5E'],
    citron: ['skiva', '#FBE36A', '#EDBE1C'], lime: ['skiva', '#C9E07A', '#6FA52C'], champinjoner: ['kula', '#CDB08C', '#A58662'],
    rodlok: ['ring', '#A23B72'], gullok: ['ring', '#D9B25C'], salladslok: ['ring', '#5DA447'], purjo: ['ring', '#8DBB5B'], selleri: ['smul', '#A8CC78', '#7FA94F'],
    chili: ['smul', '#D42A1E', '#D42A1E'], oliver: ['kula', '#3C3A4A', '#24222F'], kapris: ['smul', '#6E8A3A', '#6E8A3A'],
    /* Kolhydrat */
    morot: ['stav', '#F0862B', '#D66C14'], palsternacka: ['stav', '#EBD39B', '#C9A55A'], sotpotatis: ['stav', '#E8772E', '#C95B17'], rotselleri: ['stav', '#EADFBF', '#BFAB76'],
    kalrot: ['stav', '#EDC673', '#CD9E45'], pumpa: ['stav', '#F09A33', '#D27A17'], rodbeta: ['halv', '#9C2550', '#741739'], potatis: ['halv', '#F0D27F', '#C99F3E'],
    jordartskocka: ['halv', '#E8D8B0', '#A98C5B'], apple: ['halv', '#F2E4A6', '#C9372C'], banan: ['skiva', '#F9EDB6', '#E0C65A'], blabar: ['kula', '#47548F', '#323C6C'], hallon: ['kula', '#D8395B', '#B0233F'],
    /* Fett som syns */
    cashew: ['smul', '#EBCF9A', '#C9A566'], mandel: ['smul', '#D9A566', '#A97138'], valnot: ['smul', '#B27E4B', '#845630'], pumpafron: ['smul', '#6F8E4A', '#526C33'],
    solrosfron: ['smul', '#CFC3A2', '#9C8F6B'], sesamfron: ['smul', '#F1E3BC', '#CDB982'], avokado: ['halv', '#C6D86E', '#5F8A32'], hardost: ['smul', '#F5CF62', '#D6A934'], cheddar: ['smul', '#F2A63C', '#CF8320'], parmesan: ['smul', '#F4E2A4', '#D0B566']
  };
  /* Det här syns inte på tallriken. */
  const HIDDEN = new Set(['vitlok', 'ingefara', 'krossadetomater']);
  const AREA = { bukett: 11, stav: 9, bona: 7, strimla: 7, skiva: 10, halv: 12, bit: 16, kula: 6, raka: 20, smul: 5, medalj: 42, agg: 55, biff: 62, blad: 4, ring: 8, korv: 50 };
  const BIG = new Set(['file', 'biff', 'agg', 'korv']);
  const MAIN = new Set(['protein', 'main', 'carb']);

  function look(l) {
    if (HIDDEN.has(l.id) || l.role === 'other' && !LOOK[l.id]) return null;
    if (LOOK[l.id]) return LOOK[l.id];
    return { protein: ['bit', '#C99468', '#9C6A41'], main: ['bukett', '#6FA653', '#8FC070'], carb: ['halv', '#E8CF8C', '#BF9C4B'], side: ['blad', '#5B9A48'] }[l.role] || null;
  }

  const f = (n) => +n.toFixed(1);
  const circ = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const SHAPE = {
    file: (c, d) => `<path d="M-37 2C-38-16-18-21 4-19C24-18 39-11 38 3C37 16 18 20-4 20C-22 20-36 16-37 2Z" fill="${c}"/>` + [-20, -6, 8, 22].map((x) => line(`M${x - 4}-13Q${x + 6} 0 ${x - 4} 14`, d, 3)).join(''),
    biff: (c, d) => circ(0, 0, 21, d) + circ(-1, -1.5, 18.5, c) + line('M-11-6L7-11M-13 4L12-3M-7 12L12 6', d, 3),
    medalj: (c, d) => circ(0, 0, 17, d) + circ(0, 0, 14, c),
    korv: (c, d) => line('M-26 6Q0-12 26 6', c, 17) + line('M-14-3L-10 6M-2-7L0 3M11-5L10 5', d, 2.6),
    bit: (c, d) => `<rect x="-10" y="-7.5" width="20" height="15" rx="5" fill="${d}"/><rect x="-8.5" y="-5.5" width="17" height="11" rx="4" fill="${c}"/>`,
    raka: (c, d) => line('M-9 7A11 11 0 1 1 9 7', c, 9) + line('M-9 4A10 10 0 0 1 0-8', d, 3),
    agg: (c, d) => `<ellipse rx="17" ry="14" fill="${c}" stroke="#DAD3C2" stroke-width="1.5"/>` + circ(1, 0, 8, d),
    bukett: (c, d) => circ(-6, 3, 7.5, c) + circ(6, 3, 7.5, c) + circ(0, -5, 8.5, c) + circ(-3, -5, 4, d) + circ(6, 1, 3.5, d) + circ(-6, 3, 3, d),
    stav: (c, d) => `<rect x="-13.5" y="-4" width="27" height="8" rx="4" fill="${d}"/><rect x="-13" y="-3.6" width="26" height="5" rx="2.5" fill="${c}"/>`,
    bona: (c) => line('M-19 2Q0-6 19 2', c, 5.5),
    strimla: (c, d, rnd) => line('M-15 0Q-7-10 0 0T15 0', rnd() > 0.5 ? c : d, 5.5),
    skiva: (c, d) => circ(0, 0, 11, d) + circ(0, 0, 8.6, c),
    halv: (c, d) => `<path d="M-13 5A13 13 0 0 1 13 5Q0 10-13 5Z" fill="${c}" stroke="${d}" stroke-width="2.4" stroke-linejoin="round"/>`,
    kula: (c, d) => circ(0, 0, 6.5, d) + circ(-0.8, -0.8, 4.8, c),
    smul: (c, d) => `<rect x="-4" y="-3" width="8" height="6" rx="2.4" fill="${c}" stroke="${d}" stroke-width="1.2"/>`,
    ring: (c) => `<circle r="6.5" fill="none" stroke="${c}" stroke-width="2.8"/>`,
    blad: (c) => `<path d="M-8 0Q0-7 8 0Q0 7-8 0Z" fill="${c}"/>`
  };

  const wrap = (cls, inner) => `<svg class="plate ${cls}" viewBox="0 0 200 200" aria-hidden="true" focusable="false">${inner}</svg>`;

  function render(r, small) {
    /* Fast slump per recept, så att tallriken alltid ser likadan ut. */
    let s = 7; for (const c of String(r.id || r.title)) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
    s = s || 1;
    const rnd = () => (s = s * 48271 % 2147483647) / 2147483647;
    const out = [];
    const draw = (k, x, y, a) => out.push(`<g transform="translate(${f(x)} ${f(y)}) rotate(${Math.round(a)})">${SHAPE[k[0]](k[1], k[2] || k[1], rnd)}</g>`);
    /* n punkter jämnt utspridda i en tårtbit av tallriken. */
    const spread = (n, a0, a1, rMax, rMin) => {
      const P = [];
      for (let i = 0; i < n; i++) {
        let best = null, dist = -1;
        for (let j = 0; j < 24; j++) {
          const a = a0 + rnd() * (a1 - a0), q = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin));
          const p = [100 + q * Math.cos(a), 100 + q * Math.sin(a)];
          const d = P.length ? Math.min(...P.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1]))) : 99;
          if (d > dist) { dist = d; best = p; }
        }
        P.push(best);
      }
      return P;
    };

    const title = String(r.title || '').toLowerCase();
    const soup = /soppa/.test(title), sauce = !soup && /curry|gryta/.test(title);
    const wet = soup || sauce;
    const items = (r.lines || []).map((l) => ({ l, k: look(l), g: +l.g || 0 })).filter((x) => x.k && !(soup && x.l.id === 'linser'));
    const big = items.filter((x) => MAIN.has(x.l.role));
    const w = (x) => Math.max(x.g, 45);
    const total = big.reduce((t, x) => t + w(x), 0);
    let a = -2.6; const top = [];
    big.forEach((x) => {
      const span = w(x) / total * Math.PI * 2, mid = a + span / 2, kind = x.k[0];
      if (BIG.has(kind)) {
        const one = big.length === 1 ? 0 : kind === 'file' ? 38 : 46;
        top.push(() => draw(x.k, 100 + one * Math.cos(mid), 100 + one * Math.sin(mid), kind === 'file' || kind === 'korv' ? mid * 180 / Math.PI + 90 : rnd() * 90));
      } else {
        const n = Math.min(16, Math.max(1, Math.round(x.g * (small ? 0.75 : 1.15) / AREA[kind])));
        const pts = spread(n, wet ? 0 : a + 0.1, wet ? 6.28 : Math.max(a + 0.2, a + span - 0.1), 64, 14);
        const along = !wet && (kind === 'stav' || kind === 'bona');
        const put = () => pts.forEach((p) => draw(x.k, p[0], p[1], along ? mid * 180 / Math.PI + 90 + (rnd() - 0.5) * 46 : rnd() * 360));
        if (x.l.role === 'protein') top.push(put); else put();
      }
      a += span;
    });
    top.forEach((t) => t());
    items.filter((x) => !MAIN.has(x.l.role)).forEach((x) => {
      const kind = x.k[0];
      const n = kind === 'blad' ? (x.g > 10 ? 10 : 7) : kind === 'skiva' ? (x.g > 30 ? 4 : 2) : kind === 'smul' ? 7 : kind === 'halv' ? 4 : Math.min(7, Math.max(3, Math.round(x.g / 7)));
      spread(small ? Math.ceil(n / 2) : n, 0, 6.28, 56, 6).forEach((p) => draw(x.k, p[0], p[1], rnd() * 360));
    });
    const z = small ? 1.3 : 1.13, t = f(100 - 100 * z);
    const liquid = soup ? '#E08140' : sauce ? '#E9A04C' : '';
    return wrap(small ? 'sm' : 'lg', `<circle class="pl-base" cx="100" cy="100" r="98"/><circle class="pl-well" cx="100" cy="100" r="${small ? 90 : 76}"${liquid ? ` style="fill:${liquid}"` : ''}/><circle class="pl-rim" cx="100" cy="100" r="96"/><g transform="translate(${t} ${t}) scale(${z})">${out.join('')}</g>`);
  }

  /* Färgen som ingrediensen har på tallriken, eller null om den inte syns där. */
  window.plateColor = (l) => { const k = look(l); return k && (k[0] === 'skiva' && k[2] || k[1]); };

  const cache = new Map();
  window.drawPlate = function (r, size) {
    const small = size !== 'lg';
    if (!r) return wrap((small ? 'sm' : 'lg') + ' none', '<circle class="pl-rim" cx="100" cy="100" r="96"/>');
    const key = [small, r.id, r.title, (r.lines || []).map((l) => l.id + l.g + l.role)].join('|');
    if (!cache.has(key)) cache.set(key, render(r, small));
    return cache.get(key);
  };
})();
