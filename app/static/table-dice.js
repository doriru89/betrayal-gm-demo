// D63 dice: 「🎲 掷骰」 under the table. The SERVER rolls (POST /api/game/{code}/roll, `secrets`, faces 0 0 1 1 2 2, so
// 0 / 1 / 2 come up 1/3 each); every phone in the room sees each new roll once, like the 全桌裁决, as a 3D throw that
// lands on the server's faces. The throw is only a show: the result is fixed before the first frame.
(function(){
const B = window.BGM, { $, esc } = B;
const TRAIT_ZH = { speed: 'Speed', might: 'Might', knowledge: 'Knowl.', sanity: 'Sanity' };
const FRESH_SECS = 45;  // a roll older than this when a phone first sees it (phone was asleep) is not thrown again
let seen = null, seenCode = null, queue = [], showing = false, sending = false;

// ---------- which rolls this phone has already shown (per game, survives a reload) ----------
function seenSet(){
  const code = B.gameCode();
  if (seenCode !== code){ seenCode = code; seen = new Set(code ? (B.store.get('dice.' + code) || []) : []); }
  return seen;
}
function markSeen(id){ const s = seenSet(); s.add(id); if (seenCode) B.store.set('dice.' + seenCode, [...s].slice(-40)); }

// Called with the game's `rolls` on every poll (index.html applyGame) and with this phone's own roll reply.
// first = the phone's first poll of this game: what is already there is history, not a throw.
function onRolls(rolls, first){
  if (!rolls || !rolls.length) return;
  const s = seenSet(), now = Date.now() / 1000;
  for (const r of rolls){
    if (s.has(r.id)) continue;
    markSeen(r.id);
    if (!first && now - r.ts < FRESH_SECS) queue.push(r);
  }
  next();
}

// ---------- picker: how many dice ----------
function myTraits(){
  const v = window.BGMTable && window.BGMTable.view(), me = v && v.me;
  if (!me || me.role !== 'player' || !me.seat) return [];
  const s = (v.seats || []).find(x => x.seat === me.seat);
  if (!s || !s.traits) return [];
  return ['speed', 'might', 'knowledge', 'sanity']
    .map(k => ({ k, v: s.traits[k] && s.traits[k].value }))
    .filter(t => typeof t.v === 'number' && t.v > 0);
}
function open(){
  if (!B.gameCode()){ B.toast('Join the game first'); return; }
  close();
  const traits = myTraits();
  const el = document.createElement('div');
  el.id = 'dicePick'; el.className = 'dpick';
  el.innerHTML = `<div class="dpanel" role="dialog" aria-label="Roll dice">
    <div class="dhead"><div><h3>Roll dice</h3><small>Every phone at the table sees this roll. Each die is 0, 1 or 2, one third each.</small></div><button class="close" data-x type="button">×</button></div>
    ${traits.length ? `<h4>Roll my trait</h4><div class="dtraits">${traits.map(t => `<button type="button" data-n="${Math.min(8, t.v)}" data-t="${t.k}"><b>${TRAIT_ZH[t.k]}</b><span>${Math.min(8, t.v)} dice</span></button>`).join('')}</div>` : ''}
    <h4>How many dice</h4>
    <div class="dcount">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div>
    <p class="tnote">A trait above 8 still rolls only 8 dice (rule limit).</p>
    ${historyHtml()}
  </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-x]')) close(); });
  el.querySelectorAll('[data-n]').forEach(b => b.onclick = () => send(+b.dataset.n, b.dataset.t || ''));
}
function close(){ const el = $('#dicePick'); if (el) el.remove(); }
function historyHtml(){
  const st = window.BGMDice.lastRolls || [];
  if (!st.length) return '';
  return `<h4>Recent rolls</h4><div class="dhist">${st.slice(-5).reverse().map(r =>
    `<div><span>${esc(r.who)}${r.trait ? ' · ' + TRAIT_ZH[r.trait] : ''}</span><b>${r.total}</b><small>${r.faces.join(' ')}</small></div>`).join('')}</div>`;
}
async function send(n, trait){
  if (sending) return;
  sending = true;
  try {
    const st = await B.api(`/api/game/${B.gameCode()}/roll`, { cid: B.cid, dice: n, trait });
    close();
    window.BGMDice.lastRolls = st.rolls;
    onRolls(st.rolls, false);
  } catch(e){ B.toast(e.message); }
  finally { sending = false; }
}

// ---------- the throw ----------
// Cube faces: front/back = 0, right/left = 1, top/bottom = 2 (two of each, as on the real die). To land a value
// facing the viewer the cube turns by the inverse of that face's placement: [rotateX, rotateY].
const LAND = { 0: [[0, 0], [0, 180]], 1: [[0, -90], [0, 90]], 2: [[-90, 0], [90, 0]] };
const FACES = [['f0a', 0], ['f0b', 0], ['f1a', 1], ['f1b', 1], ['f2a', 2], ['f2b', 2]];
const pips = v => v === 0 ? '' : v === 1 ? '<i class="dp dc"></i>' : '<i class="dp dtl"></i><i class="dp dbr"></i>';
const rnd = (a, b) => a + Math.random() * (b - a);  // only the look of the throw; the faces come from the server

function next(){
  if (showing || !queue.length) return;
  showing = true;
  throwDice(queue.shift());
}
function throwDice(r){
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'dthrow'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `${r.who} rolls`);
  const label = `${esc(r.who)} rolls ${r.faces.length} ${r.faces.length === 1 ? 'die' : 'dice'}${r.trait ? ' · ' + TRAIT_ZH[r.trait] : ''}`;
  el.innerHTML = `<div class="dwho">${label}</div>
    <div class="dstage">${r.faces.map((v, i) => `<div class="dslot"><div class="dmove" data-i="${i}"><div class="die" data-i="${i}">${FACES.map(([c, fv]) => `<div class="dface ${c}">${pips(fv)}</div>`).join('')}</div></div><div class="dshadow" data-i="${i}"></div></div>`).join('')}</div>
    <div class="dres"><div class="dtotal">${r.total}</div><div class="dsum">${r.faces.join(' + ')}</div><div class="dtap">Tap to close</div></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));

  let done = false, timer = null;
  const finish = () => { if (done) return; done = true; clearTimeout(timer); el.classList.remove('on'); setTimeout(() => { el.remove(); showing = false; next(); }, 250); };
  el.addEventListener('click', () => { if (el.classList.contains('landed')) finish(); });

  const dur = reduce ? 0 : 1500;
  const anims = [];
  r.faces.forEach((v, i) => {
    const [fx, fy] = LAND[v][Math.random() < 0.5 ? 0 : 1];
    const fz = rnd(-25, 25);
    const end = `rotateZ(${fz}deg) rotateX(${fx + 720}deg) rotateY(${fy + 360 * (2 + (i % 2))}deg)`;
    const die = el.querySelector(`.die[data-i="${i}"]`), mv = el.querySelector(`.dmove[data-i="${i}"]`), sh = el.querySelector(`.dshadow[data-i="${i}"]`);
    if (reduce || !die.animate){ die.style.transform = end; return; }
    const start = `rotateZ(${rnd(-180, 180)}deg) rotateX(${fx - rnd(200, 520)}deg) rotateY(${fy - rnd(200, 520)}deg)`;
    const delay = i * 70, from = rnd(-1, 1) > 0 ? 1 : -1;
    die.style.transform = end;
    anims.push(die.animate([{ transform: start }, { transform: end }],
      { duration: dur, delay, easing: 'cubic-bezier(.15,.75,.25,1)', fill: 'backwards' }).finished);
    // thrown in from below the screen, one bounce, settles; the shadow grows as the die comes down
    const sx = from * rnd(90, 160), lift = rnd(150, 230);
    mv.animate([
      { transform: `translate(${sx}px, 70vh) scale(1.25)`, offset: 0 },
      { transform: `translate(${sx * 0.25}px, -${lift}px) scale(1.15)`, offset: 0.42 },
      { transform: 'translate(0, 0) scale(1)', offset: 0.7 },
      { transform: `translate(0, -${lift * 0.12}px) scale(1.02)`, offset: 0.83 },
      { transform: 'translate(0, 0) scale(1)', offset: 1 },
    ], { duration: dur, delay, easing: 'ease-out', fill: 'backwards' });
    sh.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 0.25, transform: 'scale(.6)', offset: 0.42 }, { opacity: 0.6, transform: 'scale(1)', offset: 0.7 }, { opacity: 0.6, transform: 'scale(1)' }],
      { duration: dur, delay, easing: 'ease-out', fill: 'backwards' });
  });
  Promise.all(anims).catch(() => {}).then(() => {
    el.classList.add('landed');
    if (navigator.vibrate) try { navigator.vibrate(25); } catch(e){}
    timer = setTimeout(finish, 7000);
  });
}

window.BGMDice = { open, close, onRolls, lastRolls: [] };
})();
