/**
 * GARO AM4 Core v2.3.1 — formulas tested against in-game charter times (2026-11)
 * Flight time: calibrated so CI≈55–58 @ ~5850 km A340+10% → ~07:09–07:11
 * v2.1: kOfDistance boundary fix + contributionPaper cleanup (kDrop removed)
 * v2.3: VERSION bump for cache refresh after paxcargo A-check Realism fix
 * v2.3.1: √N scaling for charter C/D cycle 2+ when N>10 (validated with GP's N=29 Realism test, 3% error)
 */
(function (root) {
  'use strict';

  // v2.1 fix: use <= to match Rust `if d > 10000 ... else if d > 6000 ...`
  //   at d=6000 exactly → k=0.0064 (was 0.0032 in v2.0)
  //   at d=10000 exactly → k=0.0032 (was 0.0048 in v2.0)
  function kOfDistance(d) {
    if (d <= 6000) return 0.0064;
    if (d <= 10000) return 0.0032;
    return 0.0048;
  }

  // v2.1 cleanup: removed legacy `kDrop` param and `withDrop` field.
  // The upstream Rust code always applies 0.875 unconditionally; the old
  // kDrop option was never used by paxcargo.html (which reads `.expected`).
  function contributionPaper(d, ci, opts) {
    opts = opts || {};
    const realism = !!opts.realism;
    const kGm = realism ? 1.5 : 1;
    const raw = kGm * kOfDistance(d) * d * (3 - ci / 100);
    const capped = Math.min(raw, 152);
    return { raw: raw, capped: capped, expected: 0.875 * capped };
  }

  /**
   * Speed ratio vs CI (abc8747/am4 formulae): v = u*(0.0035*CI+0.3). Easy mode flies at 1.5x base speed, Realism at 1x.
   * (The old 2-point fit 0.642+0.00179*CI matched only CI~55: 1.5*(0.0035*55+0.3)=0.739 ~ measured 0.7405.)
   */
  function speedRatio(ci, realism) {
    ci = Math.max(0, Math.min(200, ci == null || !isFinite(Number(ci)) ? 200 : Number(ci)));
    return (0.0035 * ci + 0.3) * (realism ? 1 : 1.5);
  }

  function speedWithCI(v, ci, realism) {
    return v * speedRatio(ci, realism);
  }

  function ciForTime(d, v, T, realism) {
    if (!(T > 0) || !(v > 0) || !(d > 0)) return 200;
    const k = realism ? 1 : 1.5;
    return Math.max(0, Math.min(200, Math.round(2000 * d / (7 * v * k * T) - 600 / 7)));
  }

  function flightHours(d, v, ci, realism) {
    const vp = speedWithCI(v, ci, realism);
    return vp > 0 ? d / vp : 99;
  }

  /** Paper ratio (docs only) */
  function speedWithCI_paper(v, ci) {
    ci = Math.max(0, Math.min(200, ci == null ? 200 : ci));
    return v * (0.0035 * ci + 0.3);
  }

  function contributionCharter(d, ci, opts) {
    opts = opts || {};
    const cycleIndex = Math.max(1, opts.cycleIndex || 1);
    const n = Math.max(1, opts.nAircraft || opts.n || 10);
    const realism = !!opts.realism;
    const k_gm = realism ? 1.5 : 1.0;
    const paper = contributionPaper(d, ci, opts);
    // calibration is Easy-mode: scale from the Easy paper value (raw, capped), then apply k_gm ONCE
    const paperEasy = contributionPaper(d, ci, Object.assign({}, opts, { realism: false }));
    // Empirical bases from GARO tests @ ~5990 km CI~58 (paper expected ~90–95)
    // v2.3.1: √N scaling for cycle 2+ when N>10 (validated with GP's N=29 Realism test, 3% error)
    //   N=10 → 220 (documented), N=29 → 220×√(29/10)=374.6 (GP measured ~386 Easy-equiv)
    //   Cycle 1 does NOT scale with N (always ~45 regardless of group size)
    let base;
    if (cycleIndex === 1) {
      base = 45;  // cycle 1: no N scaling
    } else {
      const tierBase = n >= 10 ? 220 : n >= 5 ? 115 : 50;
      // Apply √(N/10) scaling for N>10 only (N=5-9 tier stays at 115, N<5 stays at 50)
      base = n >= 10 ? tierBase * Math.sqrt(n / 10) : tierBase;
    }
    // Scale by distance+CI via paper so 50 km / CI changes move C/D (ArchAngel)
    const ref = 92; // informe: C_papel ~90-93 (raw, no 0.875 drop) at ~5990 km, CI~58
    const scale = paperEasy.capped > 0 ? paperEasy.capped / ref : 1;
    const estimate = Math.round(base * k_gm * scale * 10) / 10;
    return {
      paper: paper,
      empiricalPerAc: estimate,
      perAc: estimate,
      paperPerFlt: Math.round(paper.expected * 10) / 10,
      baseEasy: base,
      k_gm: k_gm,
      scale: scale,
      cycleIndex: cycleIndex,
      nAircraft: n,
      realism: realism,
      sqrtNScaling: cycleIndex > 1 && n >= 10,  // flag: √N applied
    };
  }

  function contributionCharterProgram(d, ci, cycles, nAircraft, opts) {
    opts = opts || {};
    const cyc = Math.max(1, cycles || 1);
    const n = Math.max(1, nAircraft || 10);
    let total = 0;
    for (let k = 1; k <= cyc; k++) {
      total += contributionCharter(d, ci, Object.assign({}, opts, { cycleIndex: k, nAircraft: n })).empiricalPerAc;
    }
    return {
      perAcProgram: Math.round(total * 10) / 10,
      perAcAvg: Math.round((total / cyc) * 10) / 10,
      cycles: cyc,
      nAircraft: n,
    };
  }

  function ticketsPax(d, mode) {
    mode = mode || 'easy';
    let y, j, f;
    if (mode === 'realism' || mode === 'vip-realism') {
      y = 0.3 * d + 150;
      j = 0.6 * d + 500;
      f = 0.9 * d + 1000;
    } else {
      y = 0.4 * d + 170;
      j = 0.8 * d + 560;
      f = 1.2 * d + 1200;
    }
    const optMul = { y: 1.1, j: 1.08, f: 1.06 };
    return {
      auto: { y: Math.floor(y), j: Math.floor(j), f: Math.floor(f) },
      optimal: { y: Math.floor(y * optMul.y), j: Math.floor(j * optMul.j), f: Math.floor(f * optMul.f) },
    };
  }

  function ticketsCargo(d, realism) {
    const L = realism ? 0.0776321822039374 * d + 85.0567600367807 : 0.0948283724581252 * d + 85.2045432642377;
    const H = realism ? 0.0517742799409248 * d + 24.6369915396414 : 0.0689663577640275 * d + 28.2981124272893;
    return { auto: { L: L, H: H }, optimal: { L: L * 1.1, H: H * 1.08 } };
  }

  function charterSeats(dy, dj, cap, flights) {
    const f = Math.max(flights || 1, 1);
    const my = Math.floor(dy / f);
    const mj = Math.floor(dj / f);
    const j = Math.min(mj, Math.floor(cap / 2));
    const y = Math.max(0, Math.min(my, cap - 2 * j));
    return { y: y, j: Math.max(0, j), units: y + 2 * j, cap: cap };
  }

  /** Self-test: returns true if A340+10% CI55 @5847km ≈ 7.15h */
  function selfTest() {
    const v = 1004 * 1.1; // game uses integer base speed
    const h = flightHours(5847, v, 55, false);
    const ci = ciForTime(5847, v, 7.15, false);
    const ok = h > 7.0 && h < 7.3 && ci >= 50 && ci <= 60;
    return { ok: ok, flightHours: h, ciFor715: ci, v: v };
  }


  /* ---- airport search: accent-insensitive, matches ICAO / IATA / city / country (English or Spanish name); every word must match ---- */
  var COUNTRY_ES = {"Afghanistan": "afganistan", "Albania": "albania", "Algeria": "argelia", "American Samoa": "samoa americana", "Angola": "angola", "Anguilla": "anguila", "Antigua and Barbuda": "antigua y barbuda", "Argentina": "argentina", "Armenia": "armenia", "Aruba": "aruba", "Australia": "australia", "Austria": "austria", "Azerbaijan": "azerbaiyan", "Bahamas": "bahamas", "Bahrain": "barein", "Bangladesh": "banglades", "Barbados": "barbados", "Belarus": "bielorrusia", "Belgium": "belgica", "Belize": "belice", "Benin": "benin", "Bermuda": "bermudas", "Bhutan": "butan", "Bolivia": "bolivia", "Bosnia and Herzegovina": "bosnia y herzegovina", "Botswana": "botsuana", "Brazil": "brasil", "British Virgin Islands": "islas virgenes britanicas", "Brunei": "brunei", "Bulgaria": "bulgaria", "Burkina Faso": "burkina faso", "Burma": "birmania myanmar", "Burundi": "burundi", "Cambodia": "camboya", "Cameroon": "camerun", "Canada": "canada", "Cape Verde": "cabo verde", "Caribbean Netherlands": "caribe neerlandes bonaire", "Cayman Islands": "islas caiman", "Central African Republic": "republica centroafricana", "Chad": "chad", "Chile": "chile", "China": "china", "Christmas Island": "isla de navidad", "Cocos (Keeling) Islands": "islas cocos", "Colombia": "colombia", "Comoros": "comoras", "Congo (Brazzaville)": "congo republica del congo", "Congo (Kinshasa)": "republica democratica del congo rd congo", "Cook Islands": "islas cook", "Costa Rica": "costa rica", "Croatia": "croacia", "Cuba": "cuba", "Curaçao": "curazao", "Cyprus": "chipre", "Czechia": "chequia republica checa", "Côte dIvoire": "costa de marfil", "Denmark": "dinamarca", "Djibouti": "yibuti", "Dominica": "dominica", "Dominican Republic": "republica dominicana", "Ecuador": "ecuador", "Egypt": "egipto", "El Salvador": "el salvador", "Equatorial Guinea": "guinea ecuatorial", "Eritrea": "eritrea", "Estonia": "estonia", "Ethiopia": "etiopia", "Falkland Islands": "islas malvinas falkland", "Faroe Islands": "islas feroe", "Fiji": "fiyi", "Finland": "finlandia", "France": "francia", "French Guiana": "guayana francesa", "French Polynesia": "polinesia francesa tahiti", "Gabon": "gabon", "Gambia": "gambia", "Georgia": "georgia", "Germany": "alemania", "Ghana": "ghana", "Gibraltar": "gibraltar", "Greece": "grecia", "Greenland": "groenlandia", "Grenada": "granada", "Guadeloupe": "guadalupe", "Guam": "guam", "Guatemala": "guatemala", "Guernsey": "guernsey", "Guinea": "guinea", "Guinea-Bissau": "guinea bisau", "Guyana": "guyana", "Haiti": "haiti", "Honduras": "honduras", "Hong Kong": "hong kong", "Hungary": "hungria", "Iceland": "islandia", "India": "india", "Indonesia": "indonesia", "Iran": "iran", "Iraq": "irak", "Ireland": "irlanda", "Isle of Man": "isla de man", "Israel": "israel", "Italy": "italia", "Jamaica": "jamaica", "Japan": "japon", "Jersey": "jersey", "Jordan": "jordania", "Kazakhstan": "kazajistan", "Kenya": "kenia", "Kiribati": "kiribati", "Kosovo": "kosovo", "Kuwait": "kuwait", "Kyrgyzstan": "kirguistan", "Laos": "laos", "Latvia": "letonia", "Lebanon": "libano", "Lesotho": "lesoto", "Liberia": "liberia", "Libya": "libia", "Lithuania": "lituania", "Luxembourg": "luxemburgo", "Macau": "macao", "Macedonia": "macedonia del norte", "Madagascar": "madagascar", "Malawi": "malaui", "Malaysia": "malasia", "Maldives": "maldivas", "Mali": "mali", "Malta": "malta", "Marshall Islands": "islas marshall", "Martinique": "martinica", "Mauritania": "mauritania", "Mauritius": "mauricio", "Mayotte": "mayotte", "Mexico": "mexico mejico", "Micronesia": "micronesia", "Moldova": "moldavia", "Mongolia": "mongolia", "Montenegro": "montenegro", "Montserrat": "montserrat", "Morocco": "marruecos", "Mozambique": "mozambique", "Namibia": "namibia", "Nauru": "nauru", "Nepal": "nepal", "Netherlands": "paises bajos holanda", "New Caledonia": "nueva caledonia", "New Zealand": "nueva zelanda", "Nicaragua": "nicaragua", "Niger": "niger", "Nigeria": "nigeria", "Niue": "niue", "Norfolk Island": "isla norfolk", "North Korea": "corea del norte", "Northern Mariana Islands": "islas marianas del norte", "Norway": "noruega", "Oman": "oman", "Pakistan": "pakistan", "Palau": "palaos", "Panama": "panama", "Papua New Guinea": "papua nueva guinea", "Paraguay": "paraguay", "Perú": "peru", "Philippines": "filipinas", "Poland": "polonia", "Portugal": "portugal", "Puerto Rico": "puerto rico", "Qatar": "catar qatar", "Romania": "rumania", "Russia": "rusia", "Rwanda": "ruanda", "Réunion": "reunion", "Saint Barthélemy": "san bartolome", "Saint Kitts and Nevis": "san cristobal y nieves", "Saint Lucia": "santa lucia", "Saint Martin": "san martin", "Saint Pierre and Miquelon": "san pedro y miquelon", "Saint Vincent and the Grenadines": "san vicente y las granadinas", "Samoa": "samoa", "Saudi Arabia": "arabia saudita arabia saudi", "Senegal": "senegal", "Serbia": "serbia", "Seychelles": "seychelles", "Sierra Leone": "sierra leona", "Singapore": "singapur", "Sint Maarten": "sint maarten san martin", "Slovakia": "eslovaquia", "Slovenia": "eslovenia", "Solomon Islands": "islas salomon", "Somalia": "somalia", "South Africa": "sudafrica", "South Korea": "corea del sur", "South Sudan": "sudan del sur", "Spain": "espana", "Sri Lanka": "sri lanka", "Sudan": "sudan", "Suriname": "surinam", "Swaziland": "esuatini suazilandia", "Sweden": "suecia", "Switzerland": "suiza", "Syria": "siria", "São Tomé and Principe": "santo tome y principe", "Taiwan": "taiwan", "Tajikistan": "tayikistan", "Tanzania": "tanzania", "Thailand": "tailandia", "Timor-Leste": "timor oriental", "Togo": "togo", "Tonga": "tonga", "Trinidad and Tobago": "trinidad y tobago", "Tunisia": "tunez", "Turkey": "turquia", "Turkmenistan": "turkmenistan", "Turks and Caicos Islands": "islas turcas y caicos", "Tuvalu": "tuvalu", "U.S. Virgin Islands": "islas virgenes de estados unidos", "Uganda": "uganda", "Ukraine": "ucrania", "United Arab Emirates": "emiratos arabes unidos emiratos", "United Kingdom": "reino unido uk inglaterra escocia gales", "United States": "estados unidos eeuu ee.uu usa", "Uruguay": "uruguay", "Uzbekistan": "uzbekistan", "Vanuatu": "vanuatu", "Venezuela": "venezuela", "Vietnam": "vietnam", "Wallis and Futuna": "wallis y futuna", "Western Sahara": "sahara occidental", "Yemen": "yemen", "Zambia": "zambia", "Zimbabwe": "zimbabue"};
  var _coN = null;
  function normText(s) {
    s = String(s == null ? '' : s);
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return s.toLowerCase();
  }
  function countryAlias(c) {
    if (!_coN) { _coN = {}; for (var k in COUNTRY_ES) _coN[normText(k)] = COUNTRY_ES[k]; }
    return _coN[normText(c)] || '';
  }
  function hayOf(a) {
    if (a._hay === undefined) {
      a._hay = normText([a.icao, a.iata, a.name, a.city, a.country, countryAlias(a.country)].join(' '));
      a._nIcao = normText(a.icao); a._nIata = normText(a.iata); a._nCity = normText(a.name || a.city); a._nCountry = normText(a.country); a._nAlias = normText(countryAlias(a.country));
    }
    return a;
  }
  /** returns { hits: [...up to limit], total: number of matches } */
  function searchAirports(list, q, limit) {
    var terms = normText(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return { hits: [], total: 0 };
    var res = [], t0 = terms[0], qn = terms.join(' ');
    for (var i = 0; i < list.length; i++) {
      var a = hayOf(list[i]), ok = true;
      for (var j = 0; j < terms.length; j++) { if (a._hay.indexOf(terms[j]) < 0) { ok = false; break; } }
      if (!ok) continue;
      var s = 3;
      if (a._nIcao === t0 || a._nIata === t0) s = 0;
      else if (qn === a._nCountry || (' ' + a._nAlias + ' ').indexOf(' ' + qn + ' ') >= 0) s = 0.5; /* the whole query is a country name (English or Spanish) */
      else if (a._nIcao.indexOf(t0) === 0 || a._nIata.indexOf(t0) === 0 || a._nCity.indexOf(t0) === 0) s = 1;
      else if (a._nCountry.indexOf(t0) === 0) s = 2;
      res.push([s, a]);
    }
    res.sort(function (x, y) { return x[0] - y[0] || String(x[1]._nCity).localeCompare(String(y[1]._nCity)); });
    return { hits: res.slice(0, limit || 60).map(function (r) { return r[1]; }), total: res.length };
  }

  root.GARO_AM4 = {
    kOfDistance: kOfDistance,
    contributionPaper: contributionPaper,
    contributionCharter: contributionCharter,
    contributionCharterProgram: contributionCharterProgram,
    speedRatio: speedRatio,
    speedWithCI: speedWithCI,
    speedWithCI_paper: speedWithCI_paper,
    ciForTime: ciForTime,
    flightHours: flightHours,
    ticketsPax: ticketsPax,
    ticketsCargo: ticketsCargo,
    charterSeats: charterSeats,
    selfTest: selfTest,
    normText: normText,
    searchAirports: searchAirports,
    VERSION: '2.3.1' /* v2.3.1: √N scaling for charter C/D cycle 2+ when N>10 (GP's N=29 Realism test) */,
  };
})(typeof window !== 'undefined' ? window : globalThis);
