'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let S = null, page = 'game', bannerOff = false, stateAt = 0, lookupCode = '';

// ---------------------------------------------------------------- rete
async function get(path){ const r = await fetch(path); if (!r.ok) throw new Error('Errore ' + r.status); return r.json(); }
async function post(path, body){
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tombolapro' }, body: JSON.stringify(body || {}) });
  let j; try { j = await r.json(); } catch { throw new Error('Risposta non valida dal programma'); }
  if (!r.ok || j.ok === false) throw new Error(j.error || 'Operazione non riuscita');
  return j;
}
async function act(path, body, okMsg){ try { const j = await post(path, body); if (okMsg) toast(okMsg, 'ok'); return j; } catch (e) { toast(e.message, 'er'); return null; } }
function toast(msg, kind){ const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg; $('toasts').appendChild(t); setTimeout(() => t.remove(), kind === 'er' ? 6000 : 3200); }

function modal({ title, body = '', ok = 'OK', cancel = 'Annulla', danger = false, input = null }){
  return new Promise(res => {
    const m = $('modal');
    m.innerHTML = `<div class="mb"><h3>${esc(title)}</h3>${body ? `<p>${body}</p>` : ''}${input ? `<input type="text" id="mIn" value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}">` : ''}
      <div class="row">${cancel ? `<button class="btn" id="mNo">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'dan' : 'pri'}" id="mOk">${esc(ok)}</button></div></div>`;
    m.classList.add('show');
    const done = v => { m.classList.remove('show'); m.innerHTML = ''; document.removeEventListener('keydown', onKey, true); res(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(input ? $('mIn').value : true); } };
    document.addEventListener('keydown', onKey, true);
    $('mOk').onclick = () => done(input ? $('mIn').value : true);
    if ($('mNo')) $('mNo').onclick = () => done(null);
    if (input) { $('mIn').focus(); $('mIn').select(); } else $('mOk').focus();
  });
}
const confirmBox = (title, body, ok = 'Conferma', danger = false) => modal({ title, body, ok, danger });

// ---------------------------------------------------------------- stato in tempo reale
function connect(){
  const es = new EventSource('/api/events?role=control');
  es.onmessage = e => { S = JSON.parse(e.data); stateAt = performance.now(); setConn(true); onState(); };
  es.onerror = () => setConn(false);
}
function setConn(ok){ $('conn').className = 'dot' + (ok ? '' : ' bad'); $('connTxt').textContent = ok ? 'Connesso' : 'Connessione persa… riprovo'; }

const STATUS = { ready: 'Pronta', running: 'In corso', paused: 'In pausa', closed: 'Conclusa' };
function onState(){
  const set = S.settings;
  $('evName').textContent = set.eventName || 'Tombola';
  document.title = 'TombolaPro – ' + (set.eventName || 'Control Room');
  $('ver').innerHTML = 'v' + esc(S.version);
  const g = S.game, gb = $('gameBadge');
  gb.className = 'badge ' + (g ? g.status : ''); gb.textContent = g ? `Partita ${g.number} · ${STATUS[g.status]}` : 'Nessuna partita';
  const b = $('banner');
  if (S.recovered && !bannerOff) { b.innerHTML = `<div class="banner"><b>Ripristino automatico</b> ${esc(S.recovered)}<button class="btn sm" id="bnOk">OK, ho capito</button></div>`; $('bnOk').onclick = () => { bannerOff = true; b.innerHTML = ''; }; }
  else if (!S.recovered) b.innerHTML = '';
  if (page === 'game') updateGame();
  if (page === 'prizes' && !document.activeElement?.closest('#prizeEd')) buildPrizes(true);
}

// ---------------------------------------------------------------- navigazione
document.querySelectorAll('.nb').forEach(b => b.onclick = () => go(b.dataset.page));
function go(p){
  page = p; document.querySelectorAll('.nb').forEach(b => b.classList.toggle('on', b.dataset.page === p));
  ({ game: buildGame, cards: buildCards, prizes: buildPrizes, log: buildLog, settings: buildSettings })[p]();
}

// ================================================================ PARTITA
function buildGame(){
  $('page').innerHTML = `
  <div class="grid game">
    <div class="col">
      <div class="card"><h2>Estrazione</h2>
        <div id="bigNum" class="bignum empty">–</div>
        <div class="meta" id="meta"></div>
        <div class="stack">
          <button class="btn pri big" id="bMain">ESTRAI NUMERO</button>
          <div class="row"><button class="btn grow" id="bPause">Pausa</button><button class="btn dan grow" id="bUndo">Annulla ultimo</button></div>
          <div class="row"><button class="btn" id="bAuto">▶ Estrazione automatica</button>
            <select id="autoSel" style="width:86px"><option>3</option><option>5</option><option>8</option><option>10</option><option>15</option><option>20</option><option>30</option></select><span class="hint">sec</span></div>
          <div class="bar"><i id="autoBar"></i></div>
        </div>
        <div class="sep"></div>
        <label class="f">Registra a mano un numero uscito dall'urna fisica</label>
        <div class="row" style="margin-top:6px"><input id="manual" type="number" min="1" max="90" placeholder="1–90"><button class="btn" id="bManual">Registra</button></div>
        <div class="sep"></div>
        <div class="row"><button class="btn dan grow" id="bClose">Chiudi partita</button></div>
        <p class="hint" style="margin-top:10px"><span class="kbd">Spazio</span> estrae il numero successivo</p>
      </div>
    </div>
    <div class="col">
      <div class="card"><h2>Tabellone <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:500">· clic su un numero = registrazione manuale</span></h2>
        <div class="board" id="board"></div>
        <div class="row" style="margin-top:14px;justify-content:space-between"><span class="hint" id="bStat"></span><span class="hint" id="bUndoN"></span></div>
      </div>
      <div class="card"><h2>Ordine di estrazione</h2><div class="chips" id="hist"></div></div>
    </div>
    <div class="col col3">
      <div class="card"><h2>Premi e vincite</h2><div id="prizeList"></div></div>
      <div class="card"><h2>Anteprima Public Display</h2><div class="pv" id="pv"><iframe src="/display?preview=1" title="anteprima"></iframe></div>
        <div class="row w" style="margin-top:12px"><button class="btn sm" id="bDisp">Apri sul secondo monitor</button><button class="btn sm" id="bDispX">Chiudi display</button><button class="btn sm" id="bWin">Nascondi vincita</button></div></div>
    </div>
  </div>`;
  const bd = $('board'); for (let n = 1; n <= 90; n++){ const d = document.createElement('div'); d.className = 'bc'; d.id = 'bc' + n; d.textContent = n; d.onclick = () => boardClick(n); bd.appendChild(d); }
  $('bMain').onclick = mainAction; $('bPause').onclick = pauseAction; $('bUndo').onclick = undoAction;
  $('bAuto').onclick = autoToggle; $('autoSel').onchange = () => { if (S.auto.enabled) autoToggle(true); };
  $('bManual').onclick = manualAction; $('manual').onkeydown = e => { if (e.key === 'Enter') manualAction(); };
  $('bClose').onclick = closeAction; $('bDisp').onclick = openDisplay; $('bDispX').onclick = () => act('/api/display/close');
  $('bWin').onclick = () => act('/api/win/dismiss');
  fitPreview(); if (S) updateGame();
}
function fitPreview(){ const pv = $('pv'); if (!pv) return; pv.firstElementChild.style.transform = `scale(${pv.clientWidth / 1920})`; }
addEventListener('resize', fitPreview);

function updateGame(){
  if (!$('bMain')) return;
  const g = S.game, st = g ? g.status : 'none', running = st === 'running', paused = st === 'paused';
  const big = $('bigNum'), last = g && g.last != null ? g.last : null;
  if (last == null){ big.className = 'bignum empty'; big.textContent = '–'; }
  else if (big.textContent != last){ big.className = 'bignum pop'; big.textContent = last; } else big.className = 'bignum';
  $('meta').textContent = !g ? 'Crea una nuova partita per iniziare' : st === 'ready' ? `${g.name} · pronta all'avvio` : st === 'closed' ? `${g.name} · conclusa con ${g.count} numeri` : `Estratto n. ${g.count} di 90 · ${g.remaining} rimasti`;
  const main = $('bMain');
  main.textContent = running ? 'ESTRAI NUMERO' : paused ? 'RIPRENDI PARTITA' : st === 'ready' ? 'AVVIA PARTITA' : 'NUOVA PARTITA';
  main.disabled = running && g.count >= 90;
  $('bPause').style.display = running ? '' : 'none'; $('bUndo').disabled = !(g && (running || paused) && g.count > 0);
  $('bClose').disabled = !g || st === 'closed'; $('manual').disabled = $('bManual').disabled = !running;
  $('bPause').textContent = 'Pausa';
  const a = S.auto; $('bAuto').textContent = a.enabled ? '■ Ferma automatica' : '▶ Estrazione automatica'; $('bAuto').classList.toggle('ok', a.enabled);
  $('bAuto').disabled = !running; if (document.activeElement !== $('autoSel')) $('autoSel').value = String(a.intervalSec);
  // tabellone
  const drawn = new Set(g ? g.drawn : []);
  for (let n = 1; n <= 90; n++) $('bc' + n).className = 'bc' + (drawn.has(n) ? ' on' : '') + (n === last ? ' last' : '');
  $('bStat').textContent = g ? `${g.count} estratti · ${g.remaining} rimasti` : '';
  $('bUndoN').textContent = g && g.undoCount ? `${g.undoCount} annullament${g.undoCount === 1 ? 'o' : 'i'} registrat${g.undoCount === 1 ? 'o' : 'i'}` : '';
  $('hist').innerHTML = g && g.drawn.length ? g.drawn.map((n, i) => `<span class="chip${i === g.drawn.length - 1 ? ' l' : ''}">${n}</span>`).join('') : '<span class="hint">Nessun numero estratto</span>';
  // premi
  $('prizeList').innerHTML = !g ? '<p class="hint">Nessuna partita.</p>' : g.prizes.map(p => {
    const cls = p.awarded ? 'won' : (p.enabled && g.activePrizeId === p.id && (running || paused) ? 'act' : '');
    const tag = !p.enabled ? '<span class="tag">disattivato</span>' : p.awarded ? `<span class="tag ok">assegnato · estrazione ${p.atDraw}</span>` : (cls === 'act' ? '<span class="tag ac">in palio</span>' : '<span class="tag">in attesa</span>');
    const w = p.awarded ? `<div class="hint" style="margin-top:4px">${p.winners.length > 1 ? `<b>Vincita simultanea (${p.winners.length} cartelle)</b> – ` : 'Cartella '}${p.winners.map(c => `<span class="cl" data-card="${esc(c)}">${esc(c)}</span>`).join(', ')}</div>` : '';
    return `<div class="prz ${cls}"><div style="flex:1"><div class="row"><b>${esc(p.name)}</b>${tag}</div><small>${esc(p.amount || 'importo non indicato')}</small>${w}</div></div>`;
  }).join('') + (S.cards.count === 0 && g ? '<p class="hint">Nessuna cartella nel sistema: le vincite non possono essere rilevate automaticamente (gioco con cartelle fisiche).</p>' : '');
  $('prizeList').querySelectorAll('[data-card]').forEach(e => e.onclick = () => { lookupCode = e.dataset.card; go('cards'); });
  tickAuto();
}
function tickAuto(){
  const bar = $('autoBar'); if (!bar) return;
  const a = S && S.auto; if (!a || !a.enabled){ bar.style.width = '0'; return; }
  const left = Math.max(0, a.nextInMs - (performance.now() - stateAt)); bar.style.width = (100 - left / (a.intervalSec * 1000) * 100) + '%';
}
setInterval(() => { if (page === 'game') tickAuto(); }, 150);

async function mainAction(){
  const st = S.game ? S.game.status : 'none';
  if (st === 'running') return act('/api/draw');
  if (st === 'paused') return act('/api/game/resume');
  if (st === 'ready') return act('/api/game/start');
  const n = (S.game ? S.game.number : 0) + 1;
  const name = await modal({ title: 'Nuova partita', body: 'Dai un nome alla partita (facoltativo). I premi saranno quelli della partita precedente: potrai modificarli nella sezione Premi.', ok: 'Crea partita', input: { value: 'Partita ' + n } });
  if (name !== null) act('/api/game/new', { name });
}
function pauseAction(){ act('/api/game/pause'); }
async function undoAction(){
  const g = S.game; const n = g.drawn[g.drawn.length - 1];
  const reason = await modal({ title: `Annullare l'estrazione del ${n}?`, body: 'Il numero torna disponibile. L\'operazione resta registrata nel registro con il motivo indicato.', ok: 'Annulla estrazione', danger: true, input: { value: 'Errore di estrazione', placeholder: 'Motivo' } });
  if (reason !== null) act('/api/draw/undo', { reason }, `Estrazione del ${n} annullata`);
}
async function manualAction(){ const v = parseInt($('manual').value, 10); if (!(v >= 1 && v <= 90)) return toast('Inserisci un numero da 1 a 90', 'er'); const r = await act('/api/draw/manual', { n: v }); if (r) $('manual').value = ''; }
async function boardClick(n){
  const g = S.game; if (!g || g.status !== 'running' || g.drawn.includes(n)) return;
  if (await confirmBox(`Registrare il ${n}?`, `Il numero ${n} verrà registrato come estratto a mano.`, 'Registra')) act('/api/draw/manual', { n });
}
async function closeAction(){ if (await confirmBox('Chiudere la partita?', 'La partita viene conclusa e non si potranno più registrare estrazioni. Lo storico resta consultabile.', 'Chiudi partita', true)) act('/api/game/close'); }
function autoToggle(forceOn){
  if (S.auto.enabled && forceOn !== true) return act('/api/auto', { enabled: false });
  act('/api/auto', { enabled: true, intervalSec: parseInt($('autoSel').value, 10) });
}
async function openDisplay(){
  const r = await act('/api/display/open'); if (r && r.note) toast(r.note);
  else if (r && r.already) toast('Il Public Display è già aperto');
}
$('btnDisplay').onclick = openDisplay;
$('btnExit').onclick = async () => {
  const live = S && S.live;
  if (!await confirmBox('Uscire da TombolaPro?', live ? '<b>Attenzione: c\'è una partita in corso.</b> Verrà salvata e potrai riprenderla al prossimo avvio.' : 'La partita e i dati sono salvati.', 'Esci', true)) return;
  await act('/api/exit'); document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;color:#8e98bd;font:20px Segoe UI">TombolaPro è stato chiuso. Puoi chiudere questa finestra.</div>';
};
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || page !== 'game' || $('modal').classList.contains('show')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement?.tagName)) return;
  e.preventDefault(); if (S?.game?.status === 'running') act('/api/draw');
});

// ================================================================ CARTELLE
function buildCards(){
  const locked = S.game && (S.game.status === 'running' || S.game.status === 'paused');
  $('page').innerHTML = `
  <div class="stack" style="max-width:1100px">
    <div class="tiles"><div class="tile"><b>${S.cards.count}</b><span>cartelle nel sistema</span></div><div class="tile"><b>${S.cards.series}</b><span>serie complete (6 cartelle ciascuna)</span></div>
      <div class="tile"><b>${S.cards.count * 15}</b><span>numeri stampati</span></div></div>
    <div class="two">
      <div class="card"><h2>Genera cartelle</h2>
        <p class="hint" style="margin-bottom:12px">Ogni serie contiene 6 cartelle italiane 3×9 con 15 numeri: insieme coprono tutti i numeri da 1 a 90 una sola volta. Ogni cartella ha un codice univoco (es. <b>001-3</b> = serie 1, cartella 3).</p>
        <div class="row"><input type="number" id="gSeries" value="10" min="1" max="500"><span class="hint">serie</span><button class="btn pri" id="bGen" ${locked ? 'disabled' : ''}>Genera cartelle</button></div>
        ${locked ? '<p class="hint" style="margin-top:10px">Non si possono modificare le cartelle durante una partita.</p>' : ''}
        <div class="sep"></div>
        <h2>Stampa</h2>
        <div class="row w"><span class="hint">Serie da</span><input type="number" id="pFrom" value="1" min="1"><span class="hint">a</span><input type="number" id="pTo" value="${Math.max(1, S.cards.series)}" min="1"><button class="btn" id="bPrint" ${S.cards.count ? '' : 'disabled'}>Apri per la stampa / PDF</button></div>
        <div class="sep"></div>
        <button class="btn dan sm" id="bClear" ${locked || !S.cards.count ? 'disabled' : ''}>Elimina tutte le cartelle</button>
      </div>
      <div class="card"><h2>Verifica una cartella</h2>
        <div class="row"><input type="text" id="lkCode" placeholder="Codice, es. 001-3" value="${esc(lookupCode)}"><button class="btn pri" id="bLook">Verifica</button></div>
        <div id="lkOut" style="margin-top:14px"></div>
      </div>
    </div>
  </div>`;
  $('bGen').onclick = async () => { const n = parseInt($('gSeries').value, 10); const r = await act('/api/cards/generate', { series: n }, 'Cartelle generate'); if (r) buildCards(); };
  $('bClear').onclick = async () => { if (await confirmBox('Eliminare tutte le cartelle?', 'L\'operazione è registrata. Potrai generarne di nuove.', 'Elimina', true)) { await act('/api/cards/clear'); buildCards(); } };
  $('bPrint').onclick = () => window.open(`/cards/print?from=${$('pFrom').value}&to=${$('pTo').value}`, '_blank');
  $('bLook').onclick = lookup; $('lkCode').onkeydown = e => { if (e.key === 'Enter') lookup(); };
  if (lookupCode) lookup();
}
async function lookup(){
  const code = $('lkCode').value.trim(); if (!code) return; lookupCode = code;
  try {
    const c = await get('/api/cards/' + encodeURIComponent(code));
    const m = new Set(c.marked);
    const cells = c.grid.map(n => n === 0 ? '<div class="e"></div>' : `<div class="${m.has(n) ? 'm' : ''}">${n}</div>`).join('');
    const rows = c.rowMarked.map((k, i) => `riga ${i + 1}: <b>${k}</b>/5`).join(' · ');
    const names = ['', '', 'ambo', 'terno', 'quaterna', 'cinquina'];
    $('lkOut').innerHTML = `<div class="tcard">${cells}</div>
      <p style="margin-top:12px"><b>Cartella ${esc(c.code)}</b> · ${c.markedCount}/15 numeri usciti · ne mancano ${c.missing}</p>
      <p class="hint">${rows}${c.best >= 2 ? ` · miglior riga: <b>${names[c.best]}</b>` : ''}</p>
      ${c.wins && c.wins.length ? `<p class="ok-t" style="margin-top:6px"><b>Premi vinti in questa partita:</b> ${c.wins.map(w => esc(w.prizeName) + ' (estr. ' + w.atDraw + ')').join(', ')}</p>` : ''}`;
  } catch { $('lkOut').innerHTML = '<p class="er-t">Cartella non trovata.</p>'; }
}

// ================================================================ PREMI
let prizeDraft = null;
function buildPrizes(soft){
  const g = S.game;
  if (!g){ $('page').innerHTML = '<div class="card" style="max-width:700px"><h2>Premi</h2><p class="hint">Crea una partita dalla sezione Partita per configurare i premi.</p></div>'; return; }
  if (soft && prizeDraft) return;
  if (!prizeDraft) prizeDraft = g.prizes.map(p => ({ id: p.id, name: p.name, level: p.level, amount: p.amount, enabled: p.enabled, awarded: p.awarded }));
  const lv = { 2: 'Ambo', 3: 'Terno', 4: 'Quaterna', 5: 'Cinquina', 15: 'Tombola' };
  $('page').innerHTML = `<div class="card" id="prizeEd" style="max-width:900px"><h2>Premi della partita ${g.number}</h2>
    <p class="hint" style="margin-bottom:12px">I premi vengono assegnati nell'ordine della lista. Ambo, terno, quaterna e cinquina si ottengono con numeri sulla <b>stessa riga</b>; la tombola con tutti i 15 numeri. Puoi aggiungere premi extra (es. un secondo ambo o una tombola di consolazione). Il testo dell'importo può essere libero (« € 50 », « Cesto di Natale »).</p>
    <table><tr><th>Attivo</th><th>Nome</th><th>Tipo</th><th>Importo / descrizione</th><th></th></tr>
    ${prizeDraft.map((p, i) => `<tr><td><input type="checkbox" data-i="${i}" data-k="enabled" ${p.enabled ? 'checked' : ''}></td>
      <td><input type="text" data-i="${i}" data-k="name" value="${esc(p.name)}"></td>
      <td><select data-i="${i}" data-k="level">${Object.entries(lv).map(([k, v]) => `<option value="${k}" ${p.level == k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><input type="text" data-i="${i}" data-k="amount" value="${esc(p.amount)}"></td>
      <td>${p.awarded ? '<span class="tag ok">assegnato</span>' : `<button class="btn sm dan" data-del="${i}">✕</button>`}</td></tr>`).join('')}</table>
    <div class="row" style="margin-top:14px"><button class="btn" id="pAdd">+ Aggiungi premio</button><button class="btn" id="pDef">Ripristina premi standard</button><span class="grow"></span><button class="btn pri" id="pSave">Salva premi</button></div></div>`;
  $('prizeEd').oninput = $('prizeEd').onchange = e => { const t = e.target; if (t.dataset.i == null) return; const p = prizeDraft[+t.dataset.i]; const k = t.dataset.k; p[k] = k === 'enabled' ? t.checked : k === 'level' ? +t.value : t.value; };
  $('prizeEd').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { prizeDraft.splice(+b.dataset.del, 1); buildPrizes(); });
  $('pAdd').onclick = () => { prizeDraft.push({ id: '', name: 'Nuovo premio', level: 5, amount: '', enabled: true }); buildPrizes(); };
  $('pDef').onclick = () => { const keep = new Map(prizeDraft.map(p => [p.id, p])); prizeDraft = [['ambo', 'Ambo', 2], ['terno', 'Terno', 3], ['quaterna', 'Quaterna', 4], ['cinquina', 'Cinquina', 5], ['tombola', 'Tombola', 15]].map(([id, name, level]) => ({ id, name, level, amount: keep.get(id)?.amount || '', enabled: true, awarded: keep.get(id)?.awarded })); buildPrizes(); };
  $('pSave').onclick = async () => { const r = await act('/api/prizes', { prizes: prizeDraft.map(({ id, name, level, amount, enabled }) => ({ id, name, level, amount, enabled })) }, 'Premi salvati'); if (r){ prizeDraft = null; buildPrizes(); } };
}

// ================================================================ REGISTRO
const EV = { AppStarted: 'Avvio programma', AppStopped: 'Chiusura programma', GameCreated: 'Partita creata', GameStarted: 'Partita avviata', GamePaused: 'Pausa', GameResumed: 'Ripresa', GameClosed: 'Partita chiusa',
  NumberDrawn: 'Numero estratto', DrawUndone: 'ESTRAZIONE ANNULLATA', PrizesChanged: 'Premi modificati', SettingsChanged: 'Impostazioni modificate', CardsGenerated: 'Cartelle generate', CardsCleared: 'Cartelle eliminate', CardsReplaced: 'Cartelle importate' };
function summarize(e){ try { const p = JSON.parse(e.payload); switch (e.type) {
  case 'NumberDrawn': return `${p.n} (${p.mode === 'manual' ? 'a mano' : 'casuale'}) · posizione ${p.pos}`;
  case 'DrawUndone': return `numero ${p.n} · motivo: ${p.reason}`; case 'GameCreated': return p.name;
  case 'CardsGenerated': return `${p.cards} cartelle (${p.first} … ${p.last})`; case 'SettingsChanged': return p.keys.join(', ');
  case 'AppStarted': return `v${p.version}${p.recovered ? ' · RIPRISTINO dopo chiusura imprevista' : ''}`; case 'AppStopped': return p.clean ? 'regolare' : 'non regolare'; default: return ''; } } catch { return ''; } }
async function buildLog(){
  $('page').innerHTML = '<div class="stack" style="max-width:1200px"><div class="card"><h2>Integrità del registro</h2><div class="row w"><button class="btn pri" id="lVer">Verifica integrità</button><a class="btn" href="/api/export/log.csv" download="registro.csv">Esporta registro (CSV)</a><a class="btn" href="/api/export/games.csv" download="partite.csv">Esporta partite e vincite (CSV)</a><span id="lRes" class="hint"></span></div><p class="hint" style="margin-top:8px">Ogni operazione è registrata con un codice che dipende da tutte le precedenti: se un\'estrazione viene modificata o cancellata, la verifica lo segnala.</p></div><div class="card"><h2>Partite</h2><div id="gList" class="hint">Caricamento…</div></div><div class="card"><h2>Ultime operazioni</h2><div id="lList" class="hint">Caricamento…</div></div></div>';
  $('lVer').onclick = async () => { const v = await get('/api/log/verify'); $('lRes').innerHTML = v.ok ? `<span class="ok-t">✔ Registro integro: ${v.count} operazioni verificate.</span>` : `<span class="er-t">✘ Anomalia all'operazione n. ${v.badSeq}: ${esc(v.detail)}</span>`; };
  const [games, log] = await Promise.all([get('/api/games'), get('/api/log?limit=200')]);
  $('gList').innerHTML = games.length ? `<table><tr><th>N.</th><th>Nome</th><th>Stato</th><th>Estratti</th><th>Annullate</th><th>Premi assegnati</th></tr>${games.slice().reverse().map(g => `<tr><td>${g.id}</td><td>${esc(g.name)}</td><td>${STATUS[g.status]}</td><td>${g.drawn}</td><td>${g.undone}</td><td>${g.awards.map(a => `<b>${esc(a.prizeName)}</b> (estr. ${a.atDraw}: ${a.cards.map(esc).join(', ')})`).join('<br>') || '—'}</td></tr>`).join('')}</table>` : 'Nessuna partita.';
  $('lList').innerHTML = `<table><tr><th>N.</th><th>Data e ora</th><th>Partita</th><th>Operazione</th><th>Dettagli</th><th>Codice</th></tr>${log.map(e => `<tr><td>${e.seq}</td><td>${new Date(e.ts).toLocaleString('it-IT')}</td><td>${e.gameId || '—'}</td><td>${e.type === 'DrawUndone' ? '<b class="er-t">' : '<b>'}${esc(EV[e.type] || e.type)}</b></td><td>${esc(summarize(e))}</td><td class="mono">${esc(e.hash)}</td></tr>`).join('')}</table>`;
}

// ================================================================ IMPOSTAZIONI
const PRESETS = {
  'Elegante scuro': { accent: '#f5b942', accent2: '#ff6b6b', bg1: '#0b1020', bg2: '#1a2250', text: '#f4f6ff', boardShape: 'round', fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif" },
  'Classico verde': { accent: '#ffd54a', accent2: '#e53935', bg1: '#06251a', bg2: '#0f5a3a', text: '#f5fff8', boardShape: 'square', fontFamily: "Georgia, 'Times New Roman', serif" },
  'Televisivo': { accent: '#35c8ff', accent2: '#ffcf33', bg1: '#04101f', bg2: '#0a3b73', text: '#ffffff', boardShape: 'square', fontFamily: "'Trebuchet MS', 'Segoe UI', sans-serif" },
  'Festa': { accent: '#ffdd57', accent2: '#00d1b2', bg1: '#2b0a3d', bg2: '#7a1fa2', text: '#ffffff', boardShape: 'round', fontFamily: "'Trebuchet MS', 'Segoe UI', sans-serif" },
  'Natalizio': { accent: '#ffd700', accent2: '#e63946', bg1: '#07240f', bg2: '#7d1218', text: '#fff9ec', boardShape: 'round', fontFamily: "Georgia, 'Times New Roman', serif" },
};
const FONTS = { 'Moderno (Segoe UI)': "'Segoe UI', 'Helvetica Neue', Arial, sans-serif", 'Elegante (Georgia)': "Georgia, 'Times New Roman', serif", 'Televisivo (Trebuchet)': "'Trebuchet MS', 'Segoe UI', sans-serif", 'Deciso (Impact)': "Impact, 'Arial Black', sans-serif", 'Leggibile (Verdana)': "Verdana, Geneva, sans-serif" };
const THEME_KEYS = ['accent', 'accent2', 'bg1', 'bg2', 'text', 'fontFamily', 'boardShape', 'animSpeed', 'showLast', 'showPrizes', 'logo', 'bgImage'];

async function buildSettings(){
  const s = S.settings;
  let mons = { monitors: [], browser: null }; try { mons = await get('/api/monitors'); } catch { }
  const monOpts = `<option value="auto">Automatico (secondo monitor se presente)</option>` + mons.monitors.map(m => `<option value="${m.index}" ${String(s.displayMonitor) === String(m.index) ? 'selected' : ''}>Monitor ${m.index + 1} – ${m.w}×${m.h}${m.primary ? ' (principale)' : ''}</option>`).join('');
  const col = (k, l) => `<label class="f">${l}<input type="color" data-set="${k}" data-t="color" value="${esc(s[k])}"></label>`;
  $('page').innerHTML = `<div class="two" style="max-width:1300px;align-items:start">
  <div class="stack">
    <div class="card"><h2>Evento</h2><div class="stack">
      <label class="f">Nome dell'evento<input type="text" data-set="eventName" data-t="text" value="${esc(s.eventName)}"></label>
      <label class="f">Sottotitolo<input type="text" data-set="subtitle" data-t="text" value="${esc(s.subtitle)}" placeholder="es. Sagra d'Autunno · Oratorio San Luigi"></label>
      <div class="row w"><label class="f" style="flex:1">Logo (PNG/JPG)<input type="file" accept="image/*" data-img="logo"></label><button class="btn sm" data-clear="logo">Rimuovi logo</button></div>
    </div></div>
    <div class="card"><h2>Estrazione automatica</h2><div class="stack">
      <label class="f">Intervallo predefinito (secondi)<input type="number" min="2" max="120" data-set="autoInterval" data-t="num" value="${esc(s.autoInterval)}"></label>
      <label class="chk"><input type="checkbox" data-set="autoPauseOnWin" data-t="bool" ${s.autoPauseOnWin ? 'checked' : ''}> Ferma l'estrazione automatica quando viene assegnato un premio</label>
      <label class="f">Durata della schermata di vincita sul Public Display (secondi)<input type="number" min="3" max="120" data-set="winOverlaySec" data-t="num" value="${esc(s.winOverlaySec)}"></label>
    </div></div>
    <div class="card"><h2>Schermo pubblico</h2><div class="stack">
      <label class="f">Monitor del Public Display<select data-set="displayMonitor" data-t="text">${monOpts}</select></label>
      <div class="row w"><button class="btn pri" id="sOpen">Apri Public Display</button><button class="btn" id="sClose">Chiudi</button></div>
      <p class="hint">${mons.monitors.length ? mons.monitors.length + ' monitor rilevat' + (mons.monitors.length === 1 ? 'o' : 'i') + '.' : 'Monitor non rilevati.'} ${mons.browser ? '' : 'Browser Edge/Chrome non trovato: verrà usato il browser predefinito (senza posizionamento automatico).'}
      Sul display puoi anche aprire l'indirizzo <b>http://127.0.0.1:${location.port}/display</b> in un altro browser.</p>
      <label class="f">Messaggio sul Public Display<textarea id="msgTxt" rows="2" maxlength="300" placeholder="es. Estrazione tra 5 minuti – Buona fortuna!">${esc(S.message || '')}</textarea></label>
      <div class="row"><button class="btn" id="msgSend">Mostra messaggio</button><button class="btn" id="msgClr">Nascondi messaggio</button></div>
    </div></div>
  </div>
  <div class="stack">
    <div class="card"><h2>Aspetto del Public Display</h2>
      <div class="swatches" style="margin-bottom:14px">${Object.entries(PRESETS).map(([n, p]) => `<div class="sw" data-preset="${esc(n)}"><i style="background:linear-gradient(135deg,${p.bg2},${p.accent})"></i>${esc(n)}</div>`).join('')}</div>
      <div class="three" style="margin-bottom:14px">${col('accent', 'Colore principale')}${col('accent2', 'Colore evidenza')}${col('text', 'Testo')}${col('bg1', 'Sfondo (bordo)')}${col('bg2', 'Sfondo (centro)')}</div>
      <div class="stack">
        <label class="f">Carattere<select data-set="fontFamily" data-t="text">${Object.entries(FONTS).map(([n, v]) => `<option value="${esc(v)}" ${s.fontFamily === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label class="f">Forma dei numeri sul tabellone<select data-set="boardShape" data-t="text"><option value="round" ${s.boardShape === 'round' ? 'selected' : ''}>Rotondi</option><option value="square" ${s.boardShape !== 'round' ? 'selected' : ''}>Quadrati arrotondati</option></select></label>
        <label class="f">Velocità animazioni (1 = normale)<input type="number" step="0.25" min="0.25" max="3" data-set="animSpeed" data-t="num" value="${esc(s.animSpeed)}"></label>
        <label class="f">Quanti ultimi numeri mostrare<input type="number" min="0" max="14" data-set="showLast" data-t="num" value="${esc(s.showLast)}"></label>
        <label class="chk"><input type="checkbox" data-set="showPrizes" data-t="bool" ${s.showPrizes !== false ? 'checked' : ''}> Mostra l'elenco dei premi</label>
        <div class="row w"><label class="f" style="flex:1">Immagine di sfondo<input type="file" accept="image/*" data-img="bgImage"></label><button class="btn sm" data-clear="bgImage">Rimuovi sfondo</button></div>
      </div>
      <div class="sep"></div>
      <div class="row w"><button class="btn" id="thExp">Esporta tema (con logo e sfondo)</button><label class="btn">Importa tema<input type="file" accept=".json" id="thImp" style="display:none"></label></div>
    </div>
    <div class="card"><h2>Dati e sicurezza</h2><div class="stack">
      <button class="btn" id="bBackup">Crea ora una copia di sicurezza</button>
      <p class="hint">Il programma salva ogni operazione sul disco nel momento in cui avviene e crea copie di sicurezza automatiche all'avvio e alla chiusura delle partite, ogni 15 estrazioni e all'uscita (ultime 30 conservate).<br>Cartella dei dati: <b>${esc(S.dataDir)}</b></p>
    </div></div>
  </div></div>`;
  const root = $('page');
  root.onchange = async e => {
    const t = e.target;
    if (t.dataset.set){ let v = t.value; if (t.dataset.t === 'num') v = parseFloat(v); if (t.dataset.t === 'bool') v = t.checked; await act('/api/settings', { [t.dataset.set]: v }); }
    else if (t.dataset.img){ const f = t.files[0]; if (!f) return; try { const url = await imgToDataUrl(f, t.dataset.img === 'logo' ? 700 : 1920, t.dataset.img === 'logo' ? 'image/png' : 'image/jpeg'); await act('/api/settings', { [t.dataset.img]: url }, 'Immagine applicata'); } catch { toast('Immagine non valida o troppo grande', 'er'); } t.value = ''; }
    else if (t.id === 'thImp'){ const f = t.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.tombolaProTheme) throw 0; const v = {}; for (const k of THEME_KEYS) if (k in j.values) v[k] = j.values[k]; await act('/api/settings', v, 'Tema importato'); buildSettings(); } catch { toast('File tema non valido', 'er'); } t.value = ''; }
  };
  root.onclick = async e => {
    const t = e.target.closest('[data-preset],[data-clear]'); if (!t) return;
    if (t.dataset.preset){ await act('/api/settings', { ...PRESETS[t.dataset.preset], theme: t.dataset.preset }); buildSettings(); }
    else { await act('/api/settings', { [t.dataset.clear]: '' }); }
  };
  $('sOpen').onclick = openDisplay; $('sClose').onclick = () => act('/api/display/close');
  $('msgSend').onclick = () => act('/api/message', { text: $('msgTxt').value }, 'Messaggio mostrato'); $('msgClr').onclick = () => { $('msgTxt').value = ''; act('/api/message', { text: '' }); };
  $('bBackup').onclick = async () => { const r = await act('/api/backup'); if (r) toast('Copia creata', 'ok'); };
  $('thExp').onclick = () => { const v = {}; for (const k of THEME_KEYS) v[k] = S.settings[k]; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ tombolaProTheme: 1, name: S.settings.theme, values: v })], { type: 'application/json' })); a.download = 'tema-tombolapro.json'; a.click(); };
}
function imgToDataUrl(file, maxW, type){
  return new Promise((res, rej) => {
    if (file.size > 12e6) return rej();
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, maxW / img.width); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const x = c.getContext('2d'); if (type === 'image/jpeg'){ x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); } x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL(type, .86)); };
    img.onerror = () => rej(); img.src = u;
  });
}

connect(); buildGame();
