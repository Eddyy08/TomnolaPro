'use strict';
const preview = new URLSearchParams(location.search).has('preview');
const $ = id => document.getElementById(id);
const stage = $('stage'); let S = null, lastNum = null, winTimer = null, lastWinKey = '';
function fit(){ const s = Math.min(innerWidth/1920, innerHeight/1080); stage.style.transform = `translate(-50%,-50%) scale(${s})`; }
addEventListener('resize', fit); fit();
if (preview) document.documentElement.style.cursor = 'default';

// tabellone 1-90
const board = $('board');
for (let n = 1; n <= 90; n++){ const d = document.createElement('div'); d.className = 'cell'; d.id = 'c' + n; d.textContent = n; board.appendChild(d); }

function esc(s){ return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
const STR = v => (v && typeof v === 'object' && 'ValueKind' in v) ? v : v;

function theme(set){
  const r = document.documentElement.style;
  r.setProperty('--accent', set.accent); r.setProperty('--accent2', set.accent2);
  r.setProperty('--bg1', set.bg1); r.setProperty('--bg2', set.bg2); r.setProperty('--text', set.text);
  r.setProperty('--font', set.fontFamily); r.setProperty('--speed', 1 / Math.max(.25, Number(set.animSpeed) || 1));
  board.className = set.boardShape === 'round' ? 'round' : '';
  const bg = $('bgimg'); bg.style.backgroundImage = set.bgImage ? `url("${set.bgImage}")` : 'none'; bg.style.display = set.bgImage ? 'block' : 'none';
  for (const id of ['logo','introLogo']){ const l = $(id); if (set.logo){ l.src = set.logo; l.style.display = 'block'; } else l.style.display = 'none'; }
  $('title').textContent = set.eventName || 'Tombola'; $('subtitle').textContent = set.subtitle || '';
}

function render(){
  const set = S.settings, g = S.game;
  theme(set);
  const status = g ? g.status : 'none';
  $('gameNum').style.display = g ? 'block' : 'none';
  if (g) $('gameNum').textContent = 'Partita ' + g.number;

  // numero grande
  const big = $('big'), last = g && g.last != null ? g.last : null;
  if (last == null){ big.className = 'empty'; big.textContent = '–'; }
  else { big.textContent = last; if (big.classList.contains('empty')) big.className = ''; if (last !== lastNum){ big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); } }
  lastNum = last;
  $('count').textContent = g ? (g.count ? `Estratto n. ${g.count} di 90` : 'In attesa della prima estrazione') : '';

  // ultimi numeri
  const lr = $('lastrow'); lr.innerHTML = '';
  if (g) g.drawn.slice(-1 - Number(set.showLast || 8), -1).reverse().forEach(n => { const d = document.createElement('div'); d.className = 'lastn'; d.textContent = n; lr.appendChild(d); });

  // tabellone
  const drawn = new Set(g ? g.drawn : []);
  for (let n = 1; n <= 90; n++){ const c = $('c' + n); c.className = 'cell' + (drawn.has(n) ? ' on' : '') + (n === last ? ' last' : ''); }

  // premi
  const pz = $('prizes'); pz.innerHTML = ''; const ap = $('activePrize');
  if (g && set.showPrizes !== false){
    g.prizes.filter(p => p.enabled).forEach(p => {
      const d = document.createElement('div'); d.className = 'pr' + (p.awarded ? ' done' : '') + (g.activePrizeId === p.id && status === 'running' ? ' active' : '');
      d.innerHTML = `<b>${esc(p.name)}</b><span class="amt">${esc(p.amount || '')}</span>`; pz.appendChild(d);
    });
  }
  { const n = pz.children.length; pz.style.setProperty('--pf', (n <= 5 ? 25 : n === 6 ? 22 : n === 7 ? 20 : n === 8 ? 18 : 16) + 'px'); pz.style.setProperty('--pp', (n <= 5 ? 6 : n === 6 ? 4 : 2) + 'px'); pz.style.gap = (n <= 5 ? 6 : 3) + 'px'; }
  const act = g && g.prizes.find(p => p.id === g.activePrizeId);
  if (act && (status === 'running' || status === 'paused')){ ap.style.display = 'block'; ap.textContent = 'In palio: ' + act.name + (act.amount ? ' · ' + act.amount : ''); } else ap.style.display = 'none';

  // messaggio personalizzato
  const m = $('msg'); if (S.message){ m.textContent = S.message; m.style.display = 'block'; } else m.style.display = 'none';

  // schermate
  $('pause').classList.toggle('show', status === 'paused');
  const intro = $('intro'), showIntro = !g || status === 'ready';
  intro.classList.toggle('show', showIntro);
  $('introT').textContent = set.eventName || 'Tombola';
  $('introS').textContent = !g ? (set.subtitle || 'Benvenuti') : `Partita ${g.number} · ${g.name}` + (set.subtitle ? '' : '');
  if (g && status === 'closed'){ $('footer').textContent = 'PARTITA CONCLUSA'; } else $('footer').textContent = 'TOMBOLAPRO';

  // vincita
  const w = S.win, win = $('win'); clearTimeout(winTimer);
  if (w){
    const key = w.prizeId + ':' + w.atDraw + ':' + w.cards.join(',');
    const multi = w.cards.length > 1;
    win.innerHTML = `<div class="k">${multi ? 'VINCITA SIMULTANEA' : 'VINCITA'}</div><div class="p">${esc(w.prizeName)}!</div>` +
      `<div class="c">${w.cards.slice(0, 8).map(c => 'Cartella ' + esc(c)).join(' &nbsp;·&nbsp; ')}${w.cards.length > 8 ? ' …' : ''}</div>` +
      `<div class="s">${multi ? w.cards.length + ' cartelle · il premio viene diviso' : 'Numero vincente: ' + w.number}</div>`;
    if (key !== lastWinKey){ confetti(win); lastWinKey = key; }
    win.classList.add('show');
    winTimer = setTimeout(() => { win.classList.remove('show'); }, Math.max(500, w.remainingMs));
  } else { win.classList.remove('show'); lastWinKey = ''; }
}

function confetti(root){
  root.querySelectorAll('.conf').forEach(e => e.remove());
  const cols = ['#ffd36b', '#ff6b6b', '#6bd5ff', '#8cff9e', '#ffffff'];
  for (let i = 0; i < 70; i++){ const d = document.createElement('div'); d.className = 'conf'; d.style.left = Math.random() * 100 + '%'; d.style.background = cols[i % cols.length];
    d.style.animationDuration = (3 + Math.random() * 3) + 's'; d.style.animationDelay = (-Math.random() * 5) + 's'; root.appendChild(d); }
}

function connect(){
  const es = new EventSource('/api/events?role=' + (preview ? 'preview' : 'display'));
  es.onmessage = e => { S = JSON.parse(e.data); $('conn').className = ''; render(); };
  es.onerror = () => { $('conn').className = 'bad'; };
}
connect();
