(function () {
  'use strict';

  /* ================= KONFIGURACJA ================= */
  // Adres Twojej bazy Firebase Realtime Database (bez końcowego /)
  const DB_URL = 'https://aurora-8d289-default-rtdb.europe-west1.firebasedatabase.app';
  // Świat, na którym działa dodatek (dane są zbierane tylko od postaci z tego świata)
  const WORLD = 'helios';

  // Lista startowa herosów. Po pierwszej edycji w okienku lista jest zapamiętywana
  // i (przy połączeniu z bazą) wspólna dla całej ekipy, a ta lista z kodu nie jest już używana.
  const DEFAULT_HEROES = {
    'Opętany Paladyn': ['Andarum Ilami', 'Świątynia Andarum', 'Świątynia Andarum - zejście lewe','Świątynia Andarum - zejście prawe', 'Świątynia Andarum - podziemia', 'Świątynia Andarum - biblioteka','Świątynia Andarum - lokum mnichów', 'Krypty Dusz Śniegu p.3','Krypty Dusz Śniegu p.2','Krypty Dusz Śniegu p.1','Cmentarzysko Szerpów','Skały Mroźnych Śpiewów',],
    'Piekielny Kościej': ['Nazwa mapy D', 'Nazwa mapy E'],
  };

  // zabezpieczenie: na innym świecie dodatek się nie uruchamia
  if (location.hostname.split('.')[0] !== WORLD) return;

  // Kod ekipy: pytany raz przy pierwszym uruchomieniu i zapamiętany (nie leży w publicznym kodzie)
  const ROOM = (function () {
    let r = '';
    try { r = GM_getValue('hh_room', ''); } catch (e) {}
    if (!r) {
      r = (prompt('Aurora: podaj kod ekipy') || '').trim();
      if (r) GM_setValue('hh_room', r);
    }
    return r;
  })();
  if (!ROOM) return;

  const GREEN_SEC = 30;        // po wyjściu z mapy: zielona jeszcze przez 30 s
  const YELLOW_SEC = 120;      // potem żółta do 2 min, powyżej czerwona
  const RESET_SEC = 900;       // po 15 min bez nikogo na mapie: dioda gaśnie, czas wraca do 0:00
  const FOUND_EXPIRE_SEC = 15; // po tylu sekundach oznaczenie „ZNALEZIONY” wygasa samo
  const HEARTBEAT_MS = 15000;
  const FRESH_MS = 45000;      // brak sygnału dłużej niż to = gracz uznany za wyszłego
  const POLL_MS = 5000;
  const CALL_EXPIRE_SEC = 60;  // wezwanie wygasa po 60 s
  const MIN_W = 180, MAX_W = 600, MIN_H = 80;   // granice rozmiaru okienka
  const SOUND_VOL = 0.6;       // głośność dźwięku komunikatu (0 = cisza, 1 = maksimum)
  /* ================================================ */

  // --- motywy kolorystyczne ---
  const THEMES = [
    { id: 'dark', name: 'Ciemny' },
    { id: 'gold', name: 'Złoty' },
    { id: 'blue', name: 'Niebieski' },
    { id: 'green', name: 'Zielony' }
  ];

  const CSS = [
    '#hh-box{--bg:rgba(20,20,25,.95);--hd:#2b2b33;--bd:#555;--tx:#eee;--mt:#9a9aa5;--ac:#8cf;--hv:rgba(255,255,255,.07);}',
    '#hh-box[data-theme="gold"]{--bg:rgba(30,22,10,.95);--hd:#4a3512;--bd:#b8892b;--tx:#f3e3b8;--mt:#b59a63;--ac:#ffcf5c;--hv:rgba(255,207,92,.09);}',
    '#hh-box[data-theme="blue"]{--bg:rgba(10,18,32,.95);--hd:#16335c;--bd:#3a6ea5;--tx:#dbe9ff;--mt:#8aa5c8;--ac:#5cb8ff;--hv:rgba(92,184,255,.09);}',
    '#hh-box[data-theme="green"]{--bg:rgba(10,24,16,.95);--hd:#1c4a2c;--bd:#3d9a5c;--tx:#dcf5e4;--mt:#8fb89c;--ac:#5fe38b;--hv:rgba(95,227,139,.09);}',
    '#hh-box{position:fixed;z-index:15;width:230px;background:var(--bg);color:var(--tx);',
    'font:12px Arial,sans-serif;border:1px solid var(--bd);border-radius:8px;box-shadow:0 3px 12px rgba(0,0,0,.6);',
    'transition:background .4s,border-color .4s;}',
    '#hh-box .hh-head{padding:7px 9px;background:var(--hd);border-radius:7px;cursor:move;display:flex;align-items:center;',
    'gap:6px;user-select:none;touch-action:none;transition:background .4s;}',
    '#hh-box.open .hh-head{border-bottom-left-radius:0;border-bottom-right-radius:0;}',
    '#hh-box .hh-title{flex:1;font-weight:bold;letter-spacing:1px;color:var(--ac);transition:color .4s;}',
    '#hh-box .hh-short{display:none;font-weight:bold;color:var(--ac);}',
    '#hh-box .hh-mini{display:none;align-items:center;gap:4px;}',
    '#hh-box .hh-btn{background:none;border:1px solid var(--bd);color:var(--tx);border-radius:4px;cursor:pointer;',
    'padding:0 6px;font-size:12px;line-height:18px;transition:background .2s;}',
    '#hh-box .hh-btn:hover{background:var(--hv);}',
    '#hh-box .hh-arrow{transition:transform .3s;font-size:10px;}',
    '#hh-box.open .hh-arrow{transform:rotate(180deg);}',
    '#hh-box.compact{width:auto !important;}',
    '#hh-box.compact .hh-head{border-radius:7px;padding:6px 8px;}',
    '#hh-box.compact .hh-title,#hh-box.compact .hh-btn,#hh-box.compact .hh-arrow,#hh-box.compact .hh-wrap{display:none;}',
    '#hh-box.compact .hh-short{display:inline;}',
    '#hh-box.compact .hh-mini{display:flex;}',
    '#hh-box .hh-mini .hh-dot{margin:0;}',
    '#hh-box .hh-wrap{display:grid;grid-template-rows:0fr;transition:grid-template-rows .3s ease;}',
    '#hh-box.open .hh-wrap{grid-template-rows:1fr;}',
    '#hh-box .hh-inner{overflow:hidden;min-height:0;}',
    '#hh-box .hh-body{padding:6px;max-height:60vh;overflow:auto;box-sizing:border-box;}',
    // ładniejszy suwak (Chrome/Edge/Safari)
    '#hh-box .hh-body::-webkit-scrollbar{width:8px;height:8px;}',
    '#hh-box .hh-body::-webkit-scrollbar-track{background:rgba(255,255,255,.04);border-radius:8px;}',
    '#hh-box .hh-body::-webkit-scrollbar-thumb{background:var(--bd);border-radius:8px;border:2px solid transparent;background-clip:padding-box;transition:background .2s;}',
    '#hh-box .hh-body::-webkit-scrollbar-thumb:hover{background:var(--ac);background-clip:padding-box;}',
    '#hh-box .hh-body::-webkit-scrollbar-corner{background:transparent;}',
    // ładniejszy suwak (Firefox)
    '@supports (-moz-appearance:none){#hh-box .hh-body{scrollbar-width:thin;scrollbar-color:var(--bd) transparent;}}',
    // uchwyt zmiany rozmiaru
    '#hh-box .hh-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none;display:none;',
    'border-bottom-right-radius:8px;opacity:.7;transition:opacity .2s;',
    'background:linear-gradient(135deg,transparent 0,transparent 45%,var(--bd) 45%,var(--bd) 55%,transparent 55%,transparent 68%,var(--bd) 68%,var(--bd) 78%,transparent 78%);}',
    '#hh-box .hh-resize:hover{opacity:1;}',
    '#hh-box.open .hh-resize{display:block;}',
    '#hh-box.compact .hh-resize{display:none !important;}',
    '#hh-box .hh-in{animation:hhIn .25s ease both;}',
    '#hh-box .hh-hero{padding:7px 6px;cursor:pointer;border-bottom:1px solid var(--bd);transition:background .2s,padding-left .15s;display:flex;align-items:center;}',
    '#hh-box .hh-hero:hover{background:var(--hv);padding-left:11px;}',
    '#hh-box .hh-back{cursor:pointer;color:var(--ac);margin-bottom:6px;}',
    '#hh-box .hh-back:hover{text-decoration:underline;}',
    '#hh-box .hh-name{font-weight:bold;margin-bottom:6px;color:var(--ac);}',
    '#hh-box .hh-row{padding:5px 6px;border-bottom:1px solid var(--bd);border-left:3px solid transparent;',
    'transition:background .2s,border-color .3s;}',
    '#hh-box .hh-row:hover{background:var(--hv);}',
    '#hh-box .hh-row.here{border-left-color:var(--ac);}',
    '#hh-box .hh-top{display:flex;align-items:center;}',
    '#hh-box .hh-map{flex:1;}',
    '#hh-box .hh-time{font-size:11px;color:var(--mt);font-variant-numeric:tabular-nums;margin-left:6px;}',
    '#hh-box .hh-names{margin-left:16px;color:var(--mt);font-size:11px;min-height:13px;}',
    '#hh-box .hh-dot{width:10px;height:10px;border-radius:50%;background:#666;margin-right:6px;flex:none;',
    'transition:background .4s,box-shadow .4s;}',
    '#hh-box .hh-dot.g{background:#2ecc40;animation:hhPulse 1.6s infinite;}',
    '#hh-box .hh-dot.y{background:#ffdc00;box-shadow:0 0 5px #ffdc00;}',
    '#hh-box .hh-dot.r{background:#ff4136;box-shadow:0 0 5px #ff4136;}',
    '#hh-box .hh-dot.f{background:#ff4136;box-shadow:0 0 6px #ff4136;animation:hhDotBlink 1s ease-in-out infinite;}',
    '#hh-box .hh-flag{background:none;border:1px solid var(--bd);color:var(--mt);border-radius:4px;cursor:pointer;padding:0 5px;font-size:11px;line-height:16px;margin-left:6px;transition:background .2s,color .2s,border-color .2s;}',
    '#hh-box .hh-flag:hover{background:var(--hv);color:var(--tx);}',
    '#hh-box .hh-del{background:none;border:1px solid var(--bd);color:#ff6b61;border-radius:4px;cursor:pointer;padding:0 5px;font-size:11px;line-height:16px;margin-left:6px;}',
    '#hh-box .hh-del:hover{background:rgba(255,65,54,.2);}',
    '#hh-box .hh-row.found{border-left-color:#ff4136;animation:hhBlink 1s ease-in-out infinite;}',
    '#hh-box .hh-row.found .hh-flag{color:#ff4136;border-color:#ff4136;}',
    '#hh-box .hh-alertdot{display:none;width:8px;height:8px;border-radius:50%;background:#ff4136;margin-left:8px;animation:hhDotBlink 1s ease-in-out infinite;}',
    '#hh-box .hh-alertdot.on{display:inline-block;}',
    '#hh-box.alert .hh-head{animation:hhHeadBlink 1s ease-in-out infinite;}',
    '#hh-box .hh-foot{margin-top:8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center;}',
    '#hh-box .hh-input{flex:1;min-width:0;background:rgba(0,0,0,.35);color:var(--tx);border:1px solid var(--bd);border-radius:4px;padding:3px 5px;font:12px Arial,sans-serif;}',
    '#hh-box .hh-link{color:var(--ac);cursor:pointer;font-size:11px;margin-top:8px;display:inline-block;}',
    '#hh-box .hh-link:hover{text-decoration:underline;}',
    '@keyframes hhPulse{0%{box-shadow:0 0 0 0 rgba(46,204,64,.75);}70%{box-shadow:0 0 0 7px rgba(46,204,64,0);}',
    '100%{box-shadow:0 0 0 0 rgba(46,204,64,0);}}',
    '@keyframes hhBlink{0%,100%{background:rgba(255,65,54,0);}50%{background:rgba(255,65,54,.4);}}',
    '@keyframes hhHeadBlink{0%,100%{background:var(--hd);}50%{background:#a82a22;}}',
    '@keyframes hhDotBlink{0%,100%{opacity:1;}50%{opacity:.2;}}',
    '@keyframes hhIn{from{opacity:0;transform:translateY(-5px);}to{opacity:1;transform:none;}}'
  ].join('');

  // --- style okienek z komunikatami (znaleziono / wezwanie) ---
  const POPUP_CSS = [
    '.hh-pop{position:fixed;z-index:2147483647;top:25%;left:50%;transform:translateX(-50%);width:290px;',
    'background:rgba(20,20,25,.97);color:#eee;font:13px Arial,sans-serif;border:2px solid #ff4136;border-radius:10px;',
    'box-shadow:0 4px 18px rgba(0,0,0,.7);animation:hhPopBorder 1s ease-in-out infinite;}',
    '.hh-pop.urgent{background:rgba(90,16,12,.98);}',
    '.hh-pop .hh-phead{padding:8px 12px;cursor:move;font-weight:bold;color:#ff6b61;user-select:none;touch-action:none;',
    'border-bottom:1px solid rgba(255,65,54,.5);border-radius:8px 8px 0 0;}',
    '.hh-pop.urgent .hh-phead{color:#fff;}',
    '.hh-pop .hh-ptext{white-space:pre-line;padding:12px;font-size:14px;line-height:1.4;}',
    '.hh-pop .hh-pbtns{padding:0 12px 12px;display:flex;gap:8px;}',
    '.hh-pop button{flex:1;background:rgba(255,255,255,.08);border:1px solid #888;color:#eee;border-radius:5px;',
    'cursor:pointer;padding:6px 9px;font:13px Arial,sans-serif;}',
    '.hh-pop button:hover{background:rgba(255,255,255,.22);}',
    '.hh-pop button.hh-callbtn{background:#a82a22;border-color:#ff4136;font-weight:bold;}',
    '.hh-pop button:disabled{opacity:.6;cursor:default;}',
    '@keyframes hhPopBorder{0%,100%{border-color:#ff4136;box-shadow:0 0 4px rgba(255,65,54,.4);}',
    '50%{border-color:#ffb3ad;box-shadow:0 0 22px rgba(255,65,54,.95);}}'
  ].join('');

  // --- odczyt danych z gry (stary i nowy interfejs) ---
  // Skrypt działa w piaskownicy Tampermonkey, więc zmienne gry czytamy przez unsafeWindow
  const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  const getNick = () => {
    try { if (W.Engine && W.Engine.hero && W.Engine.hero.d && W.Engine.hero.d.nick) return W.Engine.hero.d.nick; } catch (e) {}
    try { if (W.hero && W.hero.nick) return W.hero.nick; } catch (e) {}
    return null;
  };
  const getMap = () => {
    try { if (W.Engine && W.Engine.map && W.Engine.map.d && W.Engine.map.d.name) return W.Engine.map.d.name; } catch (e) {}
    try { if (W.map && W.map.name) return W.map.name; } catch (e) {}
    return null;
  };

  const key = s => String(s).replace(/[.$#\[\]\/]/g, '_');

  // --- lista herosów (edytowalna w okienku) ---
  let HEROES = {};
  let LEVELS = {};      // poziomy herosów: { 'Nazwa': '120' }
  const TRACKED = {};   // tylko mapy z listy herosów trafiają do bazy

  function normList(res) {
    const arr = Array.isArray(res) ? res : Object.values(res || {});
    return arr.filter(Boolean).map(function (it) {
      return { n: String(it.n || ''), l: String(it.l || ''), m: Array.isArray(it.m) ? it.m : Object.values(it.m || {}) };
    }).filter(function (it) { return it.n; });
  }
  function fromList(list) {
    const obj = {};
    normList(list).forEach(function (it) { obj[it.n] = it.m.slice(); });
    return obj;
  }
  function levelsFromList(list) {
    const obj = {};
    normList(list).forEach(function (it) { if (it.l) obj[it.n] = it.l; });
    return obj;
  }
  function toList() {
    return Object.keys(HEROES).map(function (n) { return { n: n, l: LEVELS[n] || '', m: HEROES[n] }; });
  }
  function rebuildTracked() {
    Object.keys(TRACKED).forEach(function (k) { delete TRACKED[k]; });
    Object.keys(HEROES).forEach(function (h) {
      HEROES[h].forEach(function (m) { TRACKED[m] = true; });
    });
  }
  (function initHeroes() {
    let saved = null;
    try { saved = GM_getValue('hh_heroes', null); } catch (e) {}
    if (saved) { HEROES = fromList(saved); LEVELS = levelsFromList(saved); }
    else Object.keys(DEFAULT_HEROES).forEach(function (h) { HEROES[h] = DEFAULT_HEROES[h].slice(); });
    rebuildTracked();
  })();

  // --- komunikacja z Firebase ---
  // Tryb offline: dopóki DB_URL nie jest ustawiony, wszystko działa lokalnie
  // (widzisz tylko siebie, bez połączenia z innymi graczami).
  const OFFLINE = !DB_URL || DB_URL.includes('TWOJ-PROJEKT');

  function api(method, path, body, cb) {
    if (OFFLINE) return;
    GM_xmlhttpRequest({
      method,
      url: DB_URL + '/rooms/' + key(ROOM) + '/' + key(WORLD) + '/' + path + '.json',
      headers: { 'Content-Type': 'application/json' },
      data: body ? JSON.stringify(body) : undefined,
      onload: r => { if (cb) { try { cb(JSON.parse(r.responseText)); } catch (e) {} } },
      onerror: () => {}
    });
  }

  let nick = null, currentMap = null, data = {}, selected = null, open = false;
  let compact = false, editing = false, lastEdit = 0;
  let box = null, head = null, content = null, mini = null, themeIdx = 0;
  let rows = [], heroItems = [], miniDots = [], found = {};
  let calls = {}, shown = {}, spotted = {};
  // tryb offline: historia map przetrwa odświeżenie gry
  if (OFFLINE) { try { data = GM_getValue('hh_data', {}) || {}; found = GM_getValue('hh_found', {}) || {}; } catch (e) {} }

  // oznaczenie herosa jako znalezionego na danej mapie (m = null usuwa oznaczenie)
  function setFound(h, m) {
    const k = key(h);
    if (m) found[k] = { h: h, m: m, by: nick || '?', t: Date.now() }; else delete found[k];
    if (OFFLINE) GM_setValue('hh_found', found);
    else api(m ? 'PUT' : 'DELETE', 'found/' + k, m ? found[k] : null);
    update();
  }

  function isFresh(f) {
    return !!(f && f.m && Date.now() - f.t <= FOUND_EXPIRE_SEC * 1000);
  }
  function activeFound(h) {
    const f = found[key(h)];
    return isFresh(f) ? f : null;
  }
  // sprzątanie wygasłych oznaczeń i wezwań (usuwa je ten, kto je ustawił)
  function cleanupFound() {
    Object.keys(found).forEach(function (k) {
      const f = found[k];
      if (f && !isFresh(f) && (OFFLINE || f.by === nick)) {
        delete found[k];
        if (OFFLINE) GM_setValue('hh_found', found);
        else api('DELETE', 'found/' + k, null);
      }
    });
    Object.keys(calls).forEach(function (k) {
      const c = calls[k];
      if (c && Date.now() - c.t > CALL_EXPIRE_SEC * 1000 && (OFFLINE || c.by === nick)) {
        delete calls[k];
        api('DELETE', 'call/' + k, null);
      }
    });
  }

  // --- dźwięk: uderzenie pioruna / młota w ziemię (generowany w przeglądarce) ---
  let audioCtx = null;
  function getAudio() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!audioCtx) audioCtx = new C();
    if (audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (e) {} }
    return audioCtx;
  }
  function noiseBuf(a, sec) {
    const n = Math.floor(a.sampleRate * sec);
    const b = a.createBuffer(1, n, a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function thunder() {
    try {
      const a = getAudio();
      if (!a) return;
      const t = a.currentTime;

      // wyjście z kompresorem, żeby nic nie trzeszczało
      const comp = a.createDynamicsCompressor();
      const master = a.createGain();
      master.gain.value = Math.max(0, Math.min(1, SOUND_VOL));
      comp.connect(master);
      master.connect(a.destination);

      // 1) głęboki „BUM”: sinus spadający z 120 do 32 Hz
      const o1 = a.createOscillator(), g1 = a.createGain();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(120, t);
      o1.frequency.exponentialRampToValueAtTime(32, t + 0.8);
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.linearRampToValueAtTime(1, t + 0.01);
      g1.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
      o1.connect(g1); g1.connect(comp);
      o1.start(t); o1.stop(t + 1.8);

      // 2) „ciało” uderzenia: trójkąt 70 → 25 Hz
      const o2 = a.createOscillator(), g2 = a.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(70, t);
      o2.frequency.exponentialRampToValueAtTime(25, t + 0.7);
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.linearRampToValueAtTime(0.5, t + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o2.connect(g2); g2.connect(comp);
      o2.start(t); o2.stop(t + 1.2);

      // 3) huk uderzenia: szum z opadającym filtrem
      const n1 = a.createBufferSource(), f1 = a.createBiquadFilter(), g3 = a.createGain();
      n1.buffer = noiseBuf(a, 1.3);
      f1.type = 'lowpass';
      f1.frequency.setValueAtTime(2500, t);
      f1.frequency.exponentialRampToValueAtTime(150, t + 0.9);
      g3.gain.setValueAtTime(0.0001, t);
      g3.gain.linearRampToValueAtTime(0.9, t + 0.005);
      g3.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      n1.connect(f1); f1.connect(g3); g3.connect(comp);
      n1.start(t); n1.stop(t + 1.3);

      // 4) trzask pioruna: krótki, jasny szum
      const n2 = a.createBufferSource(), f2 = a.createBiquadFilter(), g4 = a.createGain();
      n2.buffer = noiseBuf(a, 0.3);
      f2.type = 'highpass';
      f2.frequency.value = 3000;
      g4.gain.setValueAtTime(0.0001, t);
      g4.gain.linearRampToValueAtTime(0.6, t + 0.003);
      g4.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      n2.connect(f2); f2.connect(g4); g4.connect(comp);
      n2.start(t); n2.stop(t + 0.3);

      // 5) dudnienie po uderzeniu: niski, długi szum
      const n3 = a.createBufferSource(), f3 = a.createBiquadFilter(), g5 = a.createGain();
      n3.buffer = noiseBuf(a, 3);
      f3.type = 'lowpass';
      f3.frequency.value = 220;
      g5.gain.setValueAtTime(0.0001, t);
      g5.gain.linearRampToValueAtTime(0.5, t + 0.12);
      g5.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
      n3.connect(f3); f3.connect(g5); g5.connect(comp);
      n3.start(t); n3.stop(t + 3);
    } catch (e) {}
  }

  function popup(opt) {
    const p = el('div', 'hh-pop' + (opt.urgent ? ' urgent' : ''));
    const n = document.querySelectorAll('.hh-pop').length;
    p.style.top = (25 + n * 4) + '%';            // kolejne okienka lekko niżej
    const hd = el('div', 'hh-phead', opt.title);
    p.appendChild(hd);
    p.appendChild(el('div', 'hh-ptext', opt.text));
    const btns = el('div', 'hh-pbtns');
    if (opt.canCall) {
      const call = el('button', 'hh-callbtn', '📣 Zawołaj');
      call.type = 'button';
      call.onclick = function () {
        callRest(opt.h, opt.m);
        call.textContent = 'Wezwano ✔';
        call.disabled = true;
      };
      btns.appendChild(call);
    }
    const ok = el('button', '', 'Zamknij');
    ok.type = 'button';
    ok.onclick = function () { p.remove(); };
    btns.appendChild(ok);
    p.appendChild(btns);
    document.body.appendChild(p);

    // przeciąganie okienka za pasek tytułu
    let d = null;
    hd.addEventListener('pointerdown', function (e) {
      const r = p.getBoundingClientRect();
      p.style.transform = 'none';
      p.style.left = r.left + 'px';
      p.style.top = r.top + 'px';
      d = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top };
      hd.setPointerCapture(e.pointerId);
    });
    hd.addEventListener('pointermove', function (e) {
      if (!d) return;
      const x = Math.min(Math.max(0, d.ox + e.clientX - d.sx), window.innerWidth - p.offsetWidth);
      const y = Math.min(Math.max(0, d.oy + e.clientY - d.sy), window.innerHeight - 40);
      p.style.left = x + 'px';
      p.style.top = y + 'px';
    });
    hd.addEventListener('pointerup', function () { d = null; });

    if (opt.ttl) setTimeout(function () { p.remove(); }, opt.ttl);
  }

  function callRest(h, m) {
    const k = key(h);
    const c = { h: h, m: m, by: nick || '?', t: Date.now() };
    calls[k] = c;
    shown['c' + k + c.t] = true;       // własnego wezwania nie pokazujemy sobie
    api('PUT', 'call/' + k, c);
  }

  function checkAlerts() {
    // okienko o znalezieniu: tylko u osoby, która znalazła herosa
    Object.keys(found).forEach(function (k) {
      const f = found[k];
      if (!isFresh(f)) return;
      const id = 'f' + k + f.t;
      if (shown[id]) return;
      shown[id] = true;
      if (f.by !== nick) return;
      popup({ title: '⚑ ZNALEZIONO HEROSA', text: 'Heros: ' + heroLabel(f.h) + '\nMapa: ' + f.m + '\nZnalazł: ' + f.by, h: f.h, m: f.m, canCall: true });
      thunder();
    });
    // wezwanie: pokazuje się pozostałym dopiero po kliknięciu „Zawołaj"
    Object.keys(calls).forEach(function (k) {
      const c = calls[k];
      if (!c || !c.t || Date.now() - c.t > CALL_EXPIRE_SEC * 1000) return;
      const id = 'c' + k + c.t;
      if (shown[id]) return;
      shown[id] = true;
      if (c.by === nick) return;
      popup({ title: '📣 ZNALEZIONO HEROSA!', text: 'Heros: ' + heroLabel(c.h) + '\nMapa: ' + c.m + '\nZnalazł: ' + c.by, urgent: true, ttl: 60000 });
      thunder();
    });
  }

  function saveState() {
    GM_setValue('hh_state', { open: open, selected: selected, compact: compact });
  }

  function report(mapName, present) {
    if (!nick || !mapName) return;
    if (!TRACKED[mapName]) return;   // inne mapy nie są wysyłane
    if (OFFLINE) {
      const k = key(mapName);
      data[k] = data[k] || {};
      data[k][key(nick)] = { n: nick, p: present, t: Date.now() };
      GM_setValue('hh_data', data);
      return;
    }
    api('PUT', 'maps/' + key(mapName) + '/' + key(nick), { n: nick, p: present, t: Date.now() });
  }

  // --- obliczanie statusu mapy ---
  // cls: '' (brak danych) | 'g' zielona | 'y' żółta | 'r' czerwona
  function status(mapName) {
    const entries = Object.values(data[key(mapName)] || {});
    if (!entries.length) return { cls: '', names: [], age: null, empty: true };
    const now = Date.now();
    const active = entries.filter(e => e.p && now - e.t < FRESH_MS);
    if (active.length) return { cls: 'g', names: active.map(e => e.n), age: null, empty: false };
    const last = Math.max.apply(null, entries.map(e => e.t));
    const age = (now - last) / 1000;
    if (age >= RESET_SEC) return { cls: '', names: [], age: 0, empty: true };   // restart
    const names = entries.filter(e => e.t === last).map(e => e.n);
    const cls = age < GREEN_SEC ? 'g' : (age < YELLOW_SEC ? 'y' : 'r');
    return { cls: cls, names: names, age: age, empty: false };
  }

  function fmt(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // --- pozycja okienka (zapisywana między sesjami) ---
  function setPos(x, y) {
    const maxX = Math.max(0, window.innerWidth - box.offsetWidth);
    const maxY = Math.max(0, window.innerHeight - head.offsetHeight);
    box.style.left = Math.min(Math.max(0, x), maxX) + 'px';
    box.style.top = Math.min(Math.max(0, y), maxY) + 'px';
    box.style.right = 'auto';
  }
  function savePos() {
    GM_setValue('hh_pos', { x: box.offsetLeft, y: box.offsetTop });
  }

  // --- rozmiar okienka (osobno u każdego gracza) ---
  function applySize(sz) {
    if (sz && sz.w && sz.h) {
      box.style.width = sz.w + 'px';
      content.style.height = sz.h + 'px';
      content.style.maxHeight = 'none';
    } else {
      box.style.width = '';
      content.style.height = '';
      content.style.maxHeight = '';
    }
  }
  function resetSize() {
    GM_setValue('hh_size', null);
    if (box) { applySize(null); setPos(box.offsetLeft, box.offsetTop); }
  }

  // --- motyw ---
  function applyTheme() {
    box.setAttribute('data-theme', THEMES[themeIdx].id);
    box.querySelector('.hh-themebtn').title = 'Motyw: ' + THEMES[themeIdx].name + ' (kliknij, aby zmienić)';
  }

  // --- tryb kompaktowy ---
  function setCompact(v) {
    compact = v;
    box.classList.toggle('compact', v);
    saveState();
    setPos(box.offsetLeft, box.offsetTop);
  }

  // --- edycja listy herosów i map ---
  function commitHeroes() {
    rebuildTracked();
    lastEdit = Date.now();
    const list = toList();
    GM_setValue('hh_heroes', list);
    if (!OFFLINE) api('PUT', 'config/heroes', list);
    if (currentMap) report(currentMap, true);   // jeśli stoisz na nowo dodanej mapie
    showList();
  }
  function addHero(name) {
    name = String(name || '').trim();
    if (!name || HEROES[name]) return;
    HEROES[name] = [];
    commitHeroes();
  }
  function removeHero(name) {
    if (!confirm('Usunąć herosa „' + name + '” z listy?')) return;
    delete HEROES[name];
    delete LEVELS[name];
    if (found[key(name)]) setFound(name, null);
    if (selected === name) { selected = null; editing = false; }
    commitHeroes();
  }
  function heroLabel(h) {
    return h + (LEVELS[h] ? ' (lvl ' + LEVELS[h] + ')' : '');
  }
  function renameHero(old, nu) {
    nu = String(nu || '').trim();
    if (!nu || nu === old) return;
    if (HEROES[nu]) { alert('Heros o nazwie „' + nu + '” już istnieje.'); return; }
    const next = {};
    Object.keys(HEROES).forEach(function (h) {          // zachowuje kolejność na liście
      if (h === old) next[nu] = HEROES[h]; else next[h] = HEROES[h];
    });
    HEROES = next;
    if (LEVELS[old]) { LEVELS[nu] = LEVELS[old]; delete LEVELS[old]; }
    if (found[key(old)]) setFound(old, null);
    if (selected === old) selected = nu;
    commitHeroes();
  }
  function setLevel(h, v) {
    v = String(v || '').replace(/\D/g, '').slice(0, 4);   // same cyfry, max 4
    if (v) LEVELS[h] = v; else delete LEVELS[h];
    commitHeroes();
  }
  function addMap(h, m) {
    m = String(m || '').trim();
    if (!m || !HEROES[h] || HEROES[h].indexOf(m) !== -1) return;
    HEROES[h].push(m);
    commitHeroes();
  }
  function removeMap(h, m) {
    if (!confirm('Usunąć mapę „' + m + '” z herosa „' + h + '”?')) return;
    HEROES[h] = HEROES[h].filter(function (x) { return x !== m; });
    const f = found[key(h)];
    if (f && f.m === m) setFound(h, null);
    commitHeroes();
  }

  // pole tekstowe + przycisk dodawania (klawisze nie wychodzą do gry)
  function addBox(placeholder, onAdd, extra) {
    const foot = el('div', 'hh-foot');
    const input = el('input', 'hh-input');
    input.type = 'text';
    input.placeholder = placeholder;
    ['keydown', 'keyup', 'keypress'].forEach(function (ev) {
      input.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    const go = function () { const v = input.value; input.value = ''; onAdd(v); };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    const btn = el('button', 'hh-btn', 'Dodaj');
    btn.type = 'button';
    btn.onclick = go;
    foot.appendChild(input);
    foot.appendChild(btn);
    if (extra) foot.appendChild(extra);
    return foot;
  }
  function link(text, fn) {
    const a = el('div', 'hh-link', text);
    a.onclick = fn;
    return a;
  }

  // --- mini diody (tryb kompaktowy) ---
  function buildMini() {
    if (!mini) return;
    mini.innerHTML = '';
    miniDots = [];
    if (!selected || !HEROES[selected]) return;
    HEROES[selected].forEach(function (m) {
      const d = el('span', 'hh-dot');
      d.title = m;
      mini.appendChild(d);
      miniDots.push({ m: m, dot: d });
    });
  }

  // --- zawartość okienka ---
  function showList() {
    if (selected && !HEROES[selected]) selected = null;
    saveState();
    content.innerHTML = '';
    rows = []; heroItems = [];
    buildMini();
    if (!selected) {
      Object.keys(HEROES).forEach(function (h, i) {
        const d = el('div', 'hh-hero hh-in');
        d.style.animationDelay = (i * 40) + 'ms';
        const lab = el('span', '', heroLabel(h));
        lab.style.flex = '1';
        const ad = el('span', 'hh-alertdot');
        d.appendChild(lab); d.appendChild(ad);
        if (editing) {
          const ren = el('button', 'hh-del', '✎');
          ren.type = 'button';
          ren.title = 'Zmień nazwę';
          ren.style.color = 'var(--ac)';
          ren.onclick = function (ev) {
            ev.stopPropagation();
            const v = prompt('Nowa nazwa herosa (bez lvl, dokładnie jak w grze):', h);
            if (v !== null) renameHero(h, v);
          };
          const lv = el('button', 'hh-del', 'lvl');
          lv.type = 'button';
          lv.title = 'Ustaw poziom herosa';
          lv.style.color = 'var(--ac)';
          lv.onclick = function (ev) {
            ev.stopPropagation();
            const v = prompt('Poziom herosa (puste = bez poziomu):', LEVELS[h] || '');
            if (v !== null) setLevel(h, v);
          };
          const del = el('button', 'hh-del', '✕');
          del.type = 'button';
          del.title = 'Usuń herosa';
          del.onclick = function (ev) { ev.stopPropagation(); removeHero(h); };
          d.appendChild(ren); d.appendChild(lv); d.appendChild(del);
        }
        d.onclick = function () { selected = h; editing = false; showList(); };
        content.appendChild(d);
        heroItems.push({ h: h, dot: ad });
      });
      if (editing) {
        content.appendChild(addBox('Nazwa nowego herosa', addHero));
        content.appendChild(link('Gotowe', function () { editing = false; showList(); }));
      } else {
        content.appendChild(link('✎ edytuj listę', function () { editing = true; showList(); }));
      }
      update();
      return;
    }
    const back = el('div', 'hh-back', '← wróć');
    back.onclick = function () { selected = null; editing = false; showList(); };
    content.appendChild(back);
    content.appendChild(el('div', 'hh-name', heroLabel(selected)));
    HEROES[selected].forEach(function (m, i) {
      const row = el('div', 'hh-row hh-in');
      row.style.animationDelay = (i * 35) + 'ms';
      const top = el('div', 'hh-top');
      const dot = el('span', 'hh-dot');
      const name = el('span', 'hh-map', m);
      const time = el('span', 'hh-time', '');
      top.appendChild(dot); top.appendChild(name); top.appendChild(time);
      let flag = null;
      if (editing) {
        const del = el('button', 'hh-del', '✕');
        del.type = 'button';
        del.title = 'Usuń mapę';
        del.onclick = function (ev) { ev.stopPropagation(); removeMap(selected, m); };
        top.appendChild(del);
      } else {
        flag = el('button', 'hh-flag', '⚑');
        flag.type = 'button';
        flag.onclick = function (ev) {
          ev.stopPropagation();
          const f = activeFound(selected);
          setFound(selected, (f && f.m === m) ? null : m);
        };
        top.appendChild(flag);
      }
      const names = el('div', 'hh-names', '');
      row.appendChild(top); row.appendChild(names);
      content.appendChild(row);
      rows.push({ m: m, row: row, dot: dot, time: time, names: names, flag: flag });
    });
    if (editing) {
      let extra = null;
      if (currentMap) {
        extra = el('button', 'hh-btn', '+ obecna mapa');
        extra.type = 'button';
        extra.title = 'Dodaj mapę, na której teraz stoisz: ' + currentMap;
        extra.onclick = function () { addMap(selected, currentMap); };
      }
      content.appendChild(addBox('Nazwa mapy', function (v) { addMap(selected, v); }, extra));
      content.appendChild(link('Gotowe', function () { editing = false; showList(); }));
    } else {
      content.appendChild(link('✎ edytuj mapy', function () { editing = true; showList(); }));
    }
    update();
  }

  // odświeża tylko kolory i teksty (bez przebudowy, żeby animacje się nie zrywały)
  function update() {
    if (!box) return;
    checkAlerts();
    let any = false;
    Object.keys(found).forEach(function (k) { if (isFresh(found[k])) any = true; });
    box.classList.toggle('alert', any);       // mruganie paska, gdy ktoś znalazł herosa

    const sf = selected ? activeFound(selected) : null;
    miniDots.forEach(function (d) {            // mini diody w trybie kompaktowym
      const s = status(d.m);
      const isF = !!(sf && sf.m === d.m);
      const cls = 'hh-dot' + (isF ? ' f' : (s.cls ? ' ' + s.cls : ''));
      if (d.dot.className !== cls) d.dot.className = cls;
    });

    if (!open || compact) return;
    if (!selected) {
      heroItems.forEach(function (it) {
        it.dot.classList.toggle('on', !!activeFound(it.h));
      });
      return;
    }
    rows.forEach(function (r) {
      const s = status(r.m);
      const cls = 'hh-dot' + (s.cls ? ' ' + s.cls : '');
      if (r.dot.className !== cls) r.dot.className = cls;
      r.row.classList.toggle('here', r.m === currentMap);
      const isF = !!(sf && sf.m === r.m);
      r.row.classList.toggle('found', isF);
      if (r.flag) r.flag.title = isF ? 'Usuń oznaczenie' : 'Oznacz jako znaleziony';
      r.time.textContent = s.age !== null ? fmt(s.age) : '';
      r.names.textContent = isF ? ('ZNALEZIONY' + (sf.by ? ' przez ' + sf.by : ''))
                                : (s.empty ? 'brak danych' : s.names.join(', '));
    });
  }

  function toggle() {
    open = !open;
    box.classList.toggle('open', open);
    saveState();
    if (open) showList();
    setTimeout(function () { setPos(box.offsetLeft, box.offsetTop); }, 330);
  }

  // --- interfejs (tworzony dopiero po wejściu do gry) ---
  function createUI() {
    const st = document.createElement('style');
    st.textContent = CSS + POPUP_CSS;
    document.head.appendChild(st);

    box = document.createElement('div');
    box.id = 'hh-box';
    box.style.top = '60px';
    box.style.left = '0px';
    box.innerHTML =
      '<div class="hh-head"><span class="hh-title">HEROSI</span><span class="hh-short">H</span>' +
      '<span class="hh-mini"></span>' +
      '<button class="hh-btn hh-themebtn" type="button">◐</button>' +
      '<button class="hh-btn hh-compactbtn" type="button" title="Tryb kompaktowy">▭</button>' +
      '<span class="hh-arrow">▼</span></div>' +
      '<div class="hh-wrap"><div class="hh-inner"><div class="hh-body"></div></div></div>' +
      '<div class="hh-resize" title="Przeciągnij, aby zmienić rozmiar (dwuklik = domyślny)"></div>';
    document.body.appendChild(box);
    head = box.querySelector('.hh-head');
    content = box.querySelector('.hh-body');
    mini = box.querySelector('.hh-mini');

    // zapamiętany rozmiar okienka
    let savedSize = null;
    try { savedSize = GM_getValue('hh_size', null); } catch (e) {}
    applySize(savedSize);

    // motyw zapamiętany między sesjami
    const savedTheme = GM_getValue('hh_theme', 'dark');
    themeIdx = Math.max(0, THEMES.findIndex(function (t) { return t.id === savedTheme; }));
    applyTheme();
    box.querySelector('.hh-themebtn').addEventListener('click', function () {
      themeIdx = (themeIdx + 1) % THEMES.length;
      GM_setValue('hh_theme', THEMES[themeIdx].id);
      applyTheme();
    });
    box.querySelector('.hh-compactbtn').addEventListener('click', function () { setCompact(true); });

    // pozycja startowa: zapisana lub prawy górny róg
    const saved = GM_getValue('hh_pos', null);
    if (saved) setPos(saved.x, saved.y);
    else setPos(window.innerWidth - 240, 60);

    // przeciąganie (mysz i dotyk); krótkie kliknięcie = zwiń/rozwiń (w trybie kompaktowym: powiększ)
    let drag = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.hh-btn')) return;   // przyciski nie przeciągają
      drag = { sx: e.clientX, sy: e.clientY, ox: box.offsetLeft, oy: box.offsetTop, moved: false };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', function (e) {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      setPos(drag.ox + dx, drag.oy + dy);
    });
    head.addEventListener('pointerup', function () {
      if (!drag) return;
      if (drag.moved) savePos();
      else if (compact) setCompact(false);
      else toggle();
      drag = null;
    });
    window.addEventListener('resize', function () { setPos(box.offsetLeft, box.offsetTop); });

    // zmiana rozmiaru uchwytem w prawym dolnym rogu
    const grip = box.querySelector('.hh-resize');
    let rs = null;
    grip.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      rs = { sx: e.clientX, sy: e.clientY, w: box.offsetWidth, h: content.getBoundingClientRect().height };
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', function (e) {
      if (!rs) return;
      const maxW = Math.min(MAX_W, window.innerWidth - box.offsetLeft);
      const maxH = Math.max(MIN_H, window.innerHeight - box.offsetTop - head.offsetHeight - 10);
      const w = Math.round(Math.min(Math.max(MIN_W, rs.w + e.clientX - rs.sx), Math.max(MIN_W, maxW)));
      const h = Math.round(Math.min(Math.max(MIN_H, rs.h + e.clientY - rs.sy), maxH));
      applySize({ w: w, h: h });
    });
    grip.addEventListener('pointerup', function () {
      if (!rs) return;
      rs = null;
      GM_setValue('hh_size', { w: box.offsetWidth, h: Math.round(content.getBoundingClientRect().height) });
    });
    grip.addEventListener('dblclick', resetSize);

    // przywrócenie stanu po odświeżeniu: rozwinięcie, wybrany heros, tryb kompaktowy
    const ss = GM_getValue('hh_state', null);
    if (ss) {
      if (ss.selected && HEROES[ss.selected]) selected = ss.selected;
      if (ss.open) { open = true; box.classList.add('open'); }
      if (ss.compact) { compact = true; box.classList.add('compact'); }
    }
    showList();
  }

  // --- synchronizacja listy herosów z bazą ---
  function syncHeroes(res) {
    if (!res) return;                                  // brak wspólnej listy w bazie
    if (Date.now() - lastEdit < 8000) return;          // własna zmiana jeszcze się zapisuje
    const list = normList(res);
    const obj = fromList(list), lv = levelsFromList(list);
    if (JSON.stringify(obj) === JSON.stringify(HEROES) && JSON.stringify(lv) === JSON.stringify(LEVELS)) return;
    HEROES = obj;
    LEVELS = lv;
    rebuildTracked();
    GM_setValue('hh_heroes', list);
    if (currentMap) report(currentMap, true);
    if (box && !editing) showList();
  }

  // --- odczyt NPC z gry (kilka sposobów, stary i nowy interfejs) ---
  function listNpcs() {
    const out = [];
    const fromObj = function (o) {
      Object.keys(o || {}).forEach(function (id) {
        const n = o[id] && ((o[id].d && o[id].d.nick) || o[id].nick);
        if (n) out.push(String(n));
      });
    };
    try { fromObj(W.Engine.npcs.check()); } catch (e) {}
    try { fromObj(W.Engine.npcs.getDrawableList()); } catch (e) {}
    try { fromObj(W.g.npc); } catch (e) {}
    return out;
  }

  // --- automatyczne wykrywanie herosa na mapie (po nazwie z listy, bez lvl) ---
  function scanHeroes() {
    if (!currentMap || !nick) return;
    const names = {};
    Object.keys(HEROES).forEach(function (h) { names[h.toLowerCase()] = h; });
    const nicks = listNpcs();
    const seen = {};
    nicks.forEach(function (nm) {
      const h = names[String(nm).trim().toLowerCase()];
      if (!h) return;
      const id = key(h) + '|' + currentMap;
      seen[id] = true;
      if (!spotted[id]) { spotted[id] = true; setFound(h, currentMap); }
    });
    Object.keys(spotted).forEach(function (id) { if (!seen[id]) delete spotted[id]; });
  }

  // --- pętle ---
  function diag() {
    return 'Engine: ' + (typeof W.Engine) +
      '\nHero.d: ' + (W.Engine && W.Engine.hero ? typeof W.Engine.hero.d : 'brak') +
      '\nNick: ' + getNick() + '\nMapa: ' + getMap() +
      '\nOFFLINE: ' + OFFLINE;
  }
  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Pokaż okienko + diagnostyka', function () {
      if (!box) createUI();
      alert(diag());
    });
    GM_registerMenuCommand('Test okienka', function () {
      if (!box) createUI();
      popup({ title: '⚑ TEST', text: 'Heros: Testowy\nMapa: Testowa\nZnalazł: ' + (nick || '?'), h: 'Test', m: 'Test', canCall: true });
      thunder();
    });
    GM_registerMenuCommand('Test dźwięku', function () {
      thunder();
    });
    GM_registerMenuCommand('Pokaż NPC na mapie', function () {
      alert(listNpcs().join('\n') || 'nie znaleziono żadnych NPC');
    });
    GM_registerMenuCommand('Resetuj rozmiar okienka', function () {
      resetSize();
    });
    GM_registerMenuCommand('Zmień kod ekipy', function () {
      const r = (prompt('Aurora: podaj nowy kod ekipy') || '').trim();
      if (r) { GM_setValue('hh_room', r); alert('Zapisano. Odśwież grę (Ctrl+F5).'); }
    });
    GM_registerMenuCommand('Przywróć listę herosów z kodu', function () {
      if (!confirm('Zastąpić obecną listę herosów listą z kodu skryptu (u wszystkich z ekipy)?')) return;
      HEROES = {};
      LEVELS = {};
      Object.keys(DEFAULT_HEROES).forEach(function (h) { HEROES[h] = DEFAULT_HEROES[h].slice(); });
      if (box) commitHeroes();
      else { rebuildTracked(); GM_setValue('hh_heroes', toList()); if (!OFFLINE) api('PUT', 'config/heroes', toList()); }
    });
  }
  let logN = 0;

  function tick() {
    if (!box && ++logN % 10 === 1) console.log('[Herosi] czekam na grę...\n' + diag());
    const n = getNick(), m = getMap();
    if (!n || !m) return;          // jeszcze nie w grze (np. strona startowa)
    nick = n;
    if (!box) createUI();          // okienko pojawia się dopiero po wejściu do gry
    if (m !== currentMap) {
      if (currentMap) report(currentMap, false);   // wyjście ze starej mapy
      currentMap = m;
      report(currentMap, true);                    // wejście na nową
      update();
    }
    scanHeroes();
  }

  setInterval(tick, 1000);
  setInterval(function () { if (currentMap) report(currentMap, true); }, HEARTBEAT_MS);
  setInterval(function () {
    api('GET', 'maps', null, function (res) { data = res || {}; update(); });
    api('GET', 'found', null, function (res) { found = res || {}; update(); });
    api('GET', 'call', null, function (res) { calls = res || {}; update(); });
    api('GET', 'config/heroes', null, syncHeroes);
  }, POLL_MS);
  setInterval(function () { cleanupFound(); update(); }, 1000);   // żywy czasomierz i kolory
})();
