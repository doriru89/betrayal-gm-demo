// Table UI (D60 simplified table): role pick → the table (6 seats, traits, the cards in front of each seat, three
// piles) → under it 问裁判 / 看剧本 / 搜卡牌 / 掷骰 (D63, table-dice.js). The app keeps no turn, no draw, no rules engine: the physical game is played on
// the physical table; this page only records what people want to see (traits, cards in front of them).
// Talks to the table API in docs/plans/digital_table/CONTRACT.md (v2). Shell helpers come from index.html (window.BGM).
// Red line: nothing here knows sides or the traitor — the View has no such fields and we infer none. The helper's
// own pick lives in table-haunt.js, the one table file allowed to name it.
(() => {
const B = window.BGM, C = window.TableCore, { $, esc } = B;
let view = null, seq = -1, chars = [], charById = {}, cardById = {}, timer = null, screen = null;
let polling = false, lastFull = 0, ended = false, finding = false;
let H = null;  // table-haunt.js (helper side pick, the book lock)
// The three piles in the middle of the table (seats keep clear of them). At scale 1 each pile is one tap target of
// DECK_W × DECK_H px (≥ 64 px both ways, plan §2 i): a card back 60 × 100 + its label. D61: the piles grow with the
// room the seats leave (C.pileScale, ≤ 2×, the row of three ≤ PILE_FILL of the inlay's width), keeping the aspect.
// 0.88, not 0.9: at 0.9 the outer piles' top corners touched the felt's edge at 430 px wide (ellipse test 1.001).
const DECK_W = 68, DECK_GAP = 8, DECK_H = 128, CARD_W = 60, CARD_H = 100, PILE_FILL = 0.88;
const BW = 84, BH = 128;  // one seat block on the board
// the piles at board width W, and what the seats keep clear of: the piles plus a few px (a seat block is drawn 2 px
// below its slot, see renderBoard)
function piles(W){
  const s = C.pileScale(W, BW, BH, { w: DECK_W, h: DECK_H, gap: DECK_GAP }, PILE_FILL);
  const w = Math.round(DECK_W * s), h = Math.round(DECK_H * s);
  return { s, w, h, cw: Math.round(CARD_W * s), ch: Math.round(CARD_H * s), avoid: { w: 3 * w + 2 * DECK_GAP + 8, h: h + 8 } };
}
const GM_ZH = 'GM';  // D55 ②: the human host, never to be confused with the AI 「问裁判」
// D55 ③ players change seats themselves: the 换座位 button in your own seat sheet (POST /api/table/seat).
const SEAT_CHANGE_ZH = 'You can change seats later: tap your own portrait → “Change seat”.';
let join = { step: 'role', role: null, character: null, seat: null, upgrade: false };
const portrait = id => id ? `static/img/portraits/${id}.png` : '';
const imgTag = (id, cls = '') => id ? `<img class="${cls}" src="${portrait(id)}" alt="" onerror="this.style.visibility='hidden'">` : '';
const charName = id => (charById[id] || {}).name || '';
const seatLabel = n => { const s = C.seatOf(view, n); return `Seat ${n}${s && s.character ? ' · ' + C.shortName(charName(s.character)) : ''}`; };
const colorCls = id => id && charById[id] ? 'tcolor-' + charById[id].card_color : '';
const traitZh = k => (C.TRAITS.find(t => t[0] === k) || [])[2] || '';

async function loadStatic(){
  if (!chars.length){
    try { chars = await fetch('/api/characters').then(r => r.json()); charById = Object.fromEntries(chars.map(c => [c.id, c])); } catch { chars = []; }
  }
  if (!Object.keys(cardById).length) (await B.loadCards()).forEach(c => cardById[c.id] = c);
}

// ---------- sync ----------
async function poll(){
  if (!B.gameCode() || polling) return;  // one request at a time, so an old reply can't land after a newer one
  polling = true;
  // every 20 s fetch the whole view even if nothing changed: online dots aren't part of `seq`
  const full = Date.now() - lastFull > 20000;
  try {
    const v = await B.api(`/api/table?cid=${encodeURIComponent(B.cid)}${full ? '' : '&since=' + seq}`);
    if (full) lastFull = Date.now();
    if (!v.unchanged) apply(v, full);
  } catch (e){
    if (e.status === 404 && view && !ended){  // the game was ended (or it expired)
      ended = true; view = null; seq = -1; closeSheet(); B.toast('This game has ended'); B.onEnded && B.onEnded();
    }
  } finally { polling = false; }
}
function start(){
  stop(); seq = -1; view = null; ended = false; lastFull = 0;
  loadStatic().then(poll);
  timer = setInterval(poll, 1000);
}
function stop(){ clearInterval(timer); timer = null; }
function apply(v, force){
  const first = !view, hadRole = view && view.me && view.me.role;
  if (!first && (v.seq < seq || (v.seq === seq && !force))) return;  // stale reply: never roll the board back
  view = v; seq = v.seq;
  if (hadRole && !(v.me && v.me.role)) { if (v.me && v.me.moved != null) movedBox(v.me.moved); else kickedBox(hadRole); }
  if (H) H.onView(v);
  B.onTable && B.onTable(v);
  if (screen) render();
  refreshSheet();
  refreshCardActs();
}
// 「被移出」 (CONTRACT v2 §4.6, D59 ②): only the removed phone sees this. It lands on the role pick (#/join).
function kickedBox(hadRole){
  closeSheet();
  if (/^#\/(join|table)$/.test(location.hash)) location.hash = '#/join';
  B.choiceBox(`The ${GM_ZH} removed you from this game`, hadRole === 'helper' ? 'Your helper slot is free again. To come back, pick a role again.' : 'Your seat is free again. To come back, pick a role again.',
    'Got it', 'Home', () => {}, () => { location.hash = ''; });
}
// D64: this phone's seat (or the GM role) was opened on another phone with 「回到我的座位」. Not a removal.
function movedBox(what){
  closeSheet();
  if (/^#\/(join|table)$/.test(location.hash)) location.hash = '#/join';
  const name = what === 'gm' ? 'The ' + GM_ZH + ' role' : `Seat ${what}`;
  B.choiceBox(`${name} is now open on another phone`, `Your traits and cards went with it. To return on this phone, tap “Back to my seat” on the role page.`,
    'Got it', 'Home', () => {}, () => { location.hash = ''; });
}
// Every table write: the server checks its own precondition (CONTRACT v2 §3, no seq sent). A 409 is a real
// conflict (someone just took the seat / the card, the seat changed hands): say the server's sentence, refresh.
async function act(op, body = {}, okMsg){
  try {
    const v = await B.api(`/api/table/${op}`, { cid: B.cid, ...body });
    apply(v, true);
    if (okMsg) B.toast(okMsg);
    return v;
  } catch (e){
    if (e.status === 409) await refresh(e);
    else B.toast(e.message || 'That didn\'t work');
    return null;
  }
}
const CONFLICT_MSG = 'The table just changed and was refreshed. Please take another look';
async function refresh(e){
  B.toast(e && e.message && !/^Server returned/.test(e.message) ? e.message : CONFLICT_MSG);
  lastFull = 0;
  for (let i = 0; i < 20 && polling; i++) await new Promise(r => setTimeout(r, 50));  // let a poll in flight land
  await poll();
}

// ---------- screens ----------
function show(which){
  screen = which;
  if (!B.gameCode()){ finding = true; B.findGame().then(() => { finding = false; if (screen) loadStatic().then(render); }); }
  else if (!timer) start();
  loadStatic().then(render);
}
function hide(){ screen = null; closeSheet(); renderBar(); }
function render(){
  if (screen === 'join') renderJoin();
  else if (screen === 'table') renderTable();
  renderBar();
}

// ---------- role pick (D37, D59 ③, D60: + 旁观) ----------
function resetJoin(){ join = { step: 'role', role: null, character: null, seat: null, upgrade: false }; }
function renderJoin(){
  const el = $('#join');
  if (!B.gameCode() && finding){ el.innerHTML = `<div class="missing"><p>Finding the current game…</p></div>`; return; }
  if (!B.gameCode()){ el.innerHTML = `<div class="jhead"><h1>No game in progress</h1><p>Go home and tap “Start a new game”.</p></div><button class="jback" data-go="home">‹ Home</button>`; bindHome(el); return; }
  if (!view){ el.innerHTML = `<div class="missing"><p>Connecting to the table…</p></div>`; return; }
  const role = view.me && view.me.role;
  // refresh / come back → your seat. A spectator may come here on purpose to take another role (§4.1).
  if (role && !(role === 'spectator' && join.upgrade)){ resetJoin(); location.hash = '#/table'; return; }
  const steps = ['role', 'char', 'seat'];
  const bar = `<div class="jsteps">${steps.map(s => `<i class="${steps.indexOf(s) <= steps.indexOf(join.step) ? 'on' : ''}"></i>`).join('')}</div>`;
  if (join.step === 'role'){
    const r = C.joinRoles(view), up = role === 'spectator';
    const canReclaim = view.seats.some(s => s.character) || (view.gm && view.gm.taken);  // D64
    // D56 ① + D58 ③: a helper takes no seat, never acts for one, and picks which side's book to read
    const helperTxt = r.helper.open ? 'Takes no seat and never acts for a seat. After the haunt is revealed, picks a side to help and reads only that side\'s book. Up to 2.'
      : `Up to ${r.helper.max} helpers; this game is full.`;
    el.innerHTML = `<div class="jhead"><h1>${up ? 'Switch to another role' : 'Who are you in this game?'}</h1><p>Picked once, remembered: one phone is one role. Reloading or coming back brings you here.</p></div>${bar}
      ${view.me && view.me.moved != null ? `<p class="tnote movednote">Your ${view.me.moved === 'gm' ? GM_ZH + ' role' : `seat ${view.me.moved}`} is now open on another phone. To return on this phone, tap “Back to my seat” below.</p>` : ''}
      <div class="roles">
        <button class="role" data-role="player" ${r.player.open ? '' : 'disabled'}><b>Player</b><span>${r.player.open ? 'Pick a character and a seat (1–6, matching where you sit at the table).' : 'All 6 seats are taken.'}</span></button>
        <button class="role" data-role="gm" ${r.gm.open ? '' : 'disabled'}><b>${GM_ZH}</b><span>${r.gm.open ? 'Doesn\'t play; checks rules, edits traits, removes people, ends the game. Only 1. (“Ask the referee” is the AI, not this role.)' : `This game already has a ${GM_ZH}.`}</span></button>
        <button class="role" data-role="helper" ${r.helper.open ? '' : 'disabled'}><b>Helper</b><span>${helperTxt}</span></button>
        ${up ? '' : `<button class="role" data-role="spectator"><b>Watch</b><span>Just watch the table; can also read books, look up cards, ask the referee. No limit; you can switch roles later.</span></button>`}
      </div>
      ${canReclaim ? `<button class="role reclaim" id="jReclaim" type="button"><b>Back to my seat</b><span>New phone or browser? Reclaim your old seat; your traits and cards are kept.</span></button>` : ''}
      <div class="jlinks"><button type="button" data-cards>Cards</button><button type="button" id="jAsk">Ask the referee</button></div>
      <button class="jback" ${up ? 'data-go="table"' : 'data-go="home"'}>‹ ${up ? 'Table' : 'Home'}</button>`;
    // D59 ③: a fresh phone lands here, so the card list and 问裁判 (private) are one tap away
    $('#jAsk').onclick = () => B.openSheet();
    const jr = $('#jReclaim'); if (jr) jr.onclick = () => { join.step = 'reclaim'; join.seat = null; render(); window.scrollTo(0, 0); };
    el.querySelectorAll('[data-role]').forEach(b => b.onclick = () => {
      join.role = b.dataset.role;
      if (join.role === 'gm') B.choiceBox(`Be this game's ${GM_ZH}?`, `The ${GM_ZH} doesn't play, and can edit anyone's traits, remove people and end the game. (“Ask the referee” is the AI, not this role.)`, `Be ${GM_ZH}`, 'Cancel', () => act('join', { role: 'gm' }, `You are this game's ${GM_ZH}`));
      else if (join.role === 'helper') B.choiceBox('Be a helper?', 'Takes no seat and never acts for a seat. After the haunt is revealed, you pick a side to help; once picked, it can\'t change.', 'Be helper', 'Cancel', () => act('join', { role: 'helper' }, 'Joined'));
      else if (join.role === 'spectator') act('join', { role: 'spectator' }, 'You are watching');
      else { join.step = 'char'; render(); window.scrollTo(0, 0); }
    });
  } else if (join.step === 'reclaim'){
    // D64: pick the seat that was yours; the server lets it go only if its old phone has been quiet 20 s
    const gmTaken = view.gm && view.gm.taken;
    el.innerHTML = `<div class="jhead"><h1>Back to my seat</h1><p>Tap the seat you had. Your traits and cards come along as they were. The old phone must close the page first (20 s with no activity) before you can reclaim, so a seat in use can't be taken.</p></div>
      ${seatRing(join.seat, s => !!s.character)}
      ${gmTaken ? `<button class="role reclaim" id="jReGm" type="button"><b>I'm the ${GM_ZH}</b><span>Reclaim the ${GM_ZH} role.</span></button>` : ''}
      <div class="jbar"><button class="primary" id="jRe" ${join.seat ? '' : 'disabled'}>Reclaim this seat</button><button class="jback" data-back="role">‹ Back to roles</button></div>`;
    el.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { join.seat = +b.dataset.s; render(); });
    $('#jRe').onclick = () => {
      const s = C.seatOf(view, join.seat); if (!s || !s.character){ join.seat = null; render(); return; }
      B.choiceBox(`Reclaim ${seatLabel(join.seat)}?`, `Is this really your old seat? After reclaiming, this phone is seat ${join.seat}; traits and cards are kept.`, 'Yes, reclaim', 'Cancel',
        async () => { const v = await act('reclaim', { seat: join.seat, character: s.character }, `Back in seat ${join.seat}`); if (v) resetJoin(); });
    };
    const rg = $('#jReGm'); if (rg) rg.onclick = () => B.choiceBox(`Reclaim ${GM_ZH}?`, `Were you this game's ${GM_ZH}?`, 'Yes, reclaim', 'Cancel',
      async () => { const v = await act('reclaim', { gm: true }, `You are the ${GM_ZH} again`); if (v) resetJoin(); });
  } else if (join.step === 'char'){
    if (!C.joinRoles(view).player.open){ resetJoin(); B.toast('All 6 seats are taken'); render(); return; }
    const cards = C.characterCards(chars);
    el.innerHTML = `<div class="jhead"><h1>Pick a character</h1><p>6 character cards, two sides each; only one side of a card can be used.</p></div>${bar}
      ${cards.map(cc => `<div class="ccard tcolor-${cc.color}">${cc.faces.map(f => {
        const st = C.faceState(f.id, chars, view.seats);
        const why = st.free ? '' : st.why === 'taken' ? `Taken by seat ${st.seat}` : `Other side taken by seat ${st.seat}`;
        return `<button class="face${st.free ? '' : ' off'}${join.character === f.id ? ' sel' : ''}" data-c="${f.id}" ${st.free ? '' : 'disabled'}>
          ${imgTag(f.id)}<b>${esc(f.name)}</b><span class="st4">${C.TRAITS.map(([k, s]) => s + f[k].start).join(' ')}</span>${why ? `<span class="why">${why}</span>` : ''}</button>`;
      }).join('')}</div>`).join('')}
      <div class="jbar"><button class="primary" id="jNext" ${join.character ? '' : 'disabled'}>Next: pick a seat</button><button class="jback" data-back="role">‹ Change role</button></div>`;
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { join.character = b.dataset.c; render(); setTimeout(() => { join.step = 'seat'; render(); window.scrollTo(0, 0); }, 250); });
    $('#jNext').onclick = () => { join.step = 'seat'; render(); window.scrollTo(0, 0); };
  } else if (join.step === 'seat'){
    if (!C.joinRoles(view).player.open){ resetJoin(); B.toast('All 6 seats are taken'); render(); return; }
    if (join.character && !C.faceState(join.character, chars, view.seats).free){ join.character = null; join.step = 'char'; B.toast('Someone just took this character'); render(); return; }
    el.innerHTML = `<div class="jhead"><h1>Pick a seat</h1><p>Pick a free seat that matches where you actually sit.</p></div>${bar}
      ${seatRing(join.seat, s => !s.character)}
      <div class="jbar"><button class="primary" id="jSit" ${join.seat ? '' : 'disabled'}>Sit down</button><button class="jback" data-back="char">‹ Change character</button></div>`;
    el.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { join.seat = +b.dataset.s; render(); });
    $('#jSit').onclick = () => B.choiceBox(`Sit in seat ${join.seat}?`, `As ${charName(join.character)}. ${SEAT_CHANGE_ZH}`, 'Sit down', 'Cancel',
      async () => {
        const v = await act('join', { role: 'player', seat: join.seat, character: join.character }, 'Seated');
        if (v){ resetJoin(); return; }
        const s = C.seatOf(view, join.seat); if (s && s.character) join.seat = null; render();  // keep a seat that is still free
      });
  }
  el.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { const up = join.upgrade; join.step = b.dataset.back; if (join.step === 'role'){ resetJoin(); join.upgrade = up; } render(); });
  el.querySelectorAll('[data-go=table]').forEach(b => b.onclick = () => { resetJoin(); location.hash = '#/table'; });
  bindHome(el);
}
function bindHome(el){ el.querySelectorAll('[data-go=home]').forEach(b => b.onclick = () => { location.hash = ''; }); }
// Six spots on a ring, seat 1 at the top. `selectable(seat)` decides which can be tapped.
function seatRing(sel, selectable){
  const spots = view.seats.map((s, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / 6, x = 50 + 41 * Math.cos(a), y = 50 + 41 * Math.sin(a);
    const can = selectable(s);
    const inner = s.character ? `${imgTag(s.character)}<span>${s.seat}</span><small style="position:relative;color:#fff">${esc(C.shortName(charName(s.character)))}</small>` : `${s.seat}<small>free</small>`;
    return `<button class="spot${s.character ? ' taken ' + colorCls(s.character) : ''}${sel === s.seat ? ' sel' : ''}" data-s="${s.seat}" style="left:${x}%;top:${y}%;${can ? 'cursor:pointer' : ''}" ${can ? '' : 'disabled'}>${inner}</button>`;
  }).join('');
  return `<div class="seatring">${spots}<div class="mid">Table</div></div>`;
}

// ---------- the table ----------
function whoTxt(me){
  return me.role === 'gm' ? GM_ZH : me.role === 'helper' ? 'Helper' : me.role === 'spectator' ? 'Watching' : seatLabel(me.seat);
}
function renderTable(){
  const el = $('#table');
  if (!B.gameCode() || !view){
    el.innerHTML = `<div class="missing"><p>${B.gameCode() ? 'Connecting to the table…' : 'No game in progress right now.'}</p></div><button class="jback" data-go="home">‹ Home</button>`;
    bindHome(el); return;
  }
  if (!view.me || !view.me.role){ location.hash = '#/join'; return; }
  const me = view.me, mine = me.seat && C.seatOf(view, me.seat);
  const seated = view.seats.filter(s => s.character).length;
  el.innerHTML = `<div class="topbar ttop"><button class="back" data-go="home">‹ Home</button>
      <span class="thaunt" id="tHauntLbl">${esc(B.hauntText())}</span>
      <button class="who" id="tWho">${mine ? imgTag(mine.character) : ''}${esc(whoTxt(me))}</button></div>
    <div class="tinfo">${seated}/6 seated${view.gm && view.gm.taken ? ` · ${GM_ZH} present` : ''}${view.helpers && view.helpers.count ? ` · helpers ${view.helpers.count}` : ''}${view.spectators ? ` · watching ${view.spectators}` : ''}</div>
    <div id="tHaunt">${H ? H.slotHtml(view) : ''}</div>
    ${me.role === 'spectator' ? `<div class="tnote tcenter">You're watching: you can see the table, read books, look up cards, ask the referee. <button class="linkbtn" id="tUp" type="button">Switch role ›</button></div>` : ''}
    <div class="board" id="tBoard"></div>
    <p class="tnote tcenter">Tap a portrait for traits and cards; tap a pile to look up that kind of card.</p>`;
  bindHome(el);
  $('#tWho').onclick = () => me.role === 'player' ? openSeat(me.seat) : me.role === 'gm' ? openGmMenu() : openMeMenu();
  const up = $('#tUp'); if (up) up.onclick = upgrade;
  renderBoard();
  if (H) H.bind();
}
function upgrade(){ closeSheet(); resetJoin(); join.upgrade = true; location.hash = '#/join'; }
function renderBoard(){
  const box = $('#tBoard'); if (!box || !view) return;
  // Round table (Austin 2026-11-08). The board is sized so seat centres sit on a circle; the felt is a circle with
  // the table background image. Narrow phones get an upright oval so seats never sit on the piles.
  const W = box.clientWidth || 343, P = piles(W), Hh = C.boardHeight(W, BW, BH, P.avoid.h);
  box.style.height = Hh + 'px';
  const seats = C.rotateForMe(C.tableSeats(view), view.me.seat);
  const pos = C.seatLayout(seats.length, W, Hh, BW, BH, P.avoid);
  // the table is the old round one (board at pile scale 1); taller piles stretch it upright by exactly what they add,
  // so the seats sit on the rim as before (D61). Inlay inside a 13px wooden rim.
  const H0 = C.boardHeight(W, BW, BH, DECK_H + 8);
  const cx = W / 2, cy = Hh / 2, R = Math.min(W, H0) / 2 - 4, Ry = R + Math.max(0, Hh - H0) / 2, r = R - 13, ry = Ry - 13;
  const wedges = seats.map((s, i) => {
    const p = pos[i];
    return `<path class="wedge${s.seat === view.me.seat ? ' mine' : ''}" d="${C.sectorPath(cx, cy, r, ry, p.angle - p.span / 2, p.angle + p.span / 2)}"/>`;
  }).join('');
  let h = `<div class="wood" style="left:${cx - R}px;top:${cy - Ry}px;width:${2 * R}px;height:${2 * Ry}px"></div>
    <div class="felt" style="left:${cx - r}px;top:${cy - ry}px;width:${2 * r}px;height:${2 * ry}px"></div>
    <svg viewBox="0 0 ${W} ${Hh}" aria-hidden="true">${wedges}</svg>`;
  seats.forEach((s, i) => {
    const p = pos[i], top = p.y - BH / 2 + 2;
    if (!s.character){
      h += `<div class="seatb empty" style="left:${p.x}px;top:${top}px"><div class="pt"><span class="no">${s.seat}</span></div><div class="nm" style="color:var(--muted)">Empty</div></div>`;
      return;
    }
    const tr = C.TRAITS.map(([k, sh]) => { const t = s.traits && s.traits[k], skull = t && t.index < 0;
      return `<span class="${skull ? 'skull' : t && t.index === 0 ? 'low' : ''}">${skull ? '💀' : t ? t.value : '–'}<small>${sh}</small></span>`; }).join('');
    // one line of chips only (≤ 2, or 1 + 「+N」), so a seat block never grows past BH and 6 seats don't overlap
    const cards = s.cards || [], shown = cards.slice(0, cards.length > 2 ? 1 : 2);
    const cs = shown.map(id => { const k = cardById[id]; return `<span class="mini ${k ? k.type : ''}">${esc(k ? k.name_zh.replace(/^the /i, '').split(' ')[0] : '?')}</span>`; }).join('') + (cards.length > shown.length ? `<span class="mini more">+${cards.length - shown.length}</span>` : '');
    h += `<button class="seatb ${colorCls(s.character)}${s.dead ? ' dead' : ''}${C.isMe(view, s.seat) ? ' me' : ''}" style="left:${p.x}px;top:${top}px" data-seat="${s.seat}" aria-label="${esc(seatLabel(s.seat))}">
      <div class="pt">${imgTag(s.character)}<span class="no">${s.seat}</span>${s.online ? '' : '<span class="off" title="Offline"></span>'}</div>
      <div class="nm">${s.dead ? '💀 ' : ''}${esc(C.shortName(charName(s.character)))}</div><div class="tr">${tr}</div><div class="cs">${cs}</div></button>`;
  });
  const lbl = Math.round(14 * Math.sqrt(P.s));
  h += `<div class="decks" style="gap:${DECK_GAP}px">${C.DECKS.map(([k, nm]) => `<button class="deck" data-deck="${k}" style="width:${P.w}px;height:${P.h}px" aria-label="Look up ${nm} cards"><span class="stack" style="width:${P.cw}px;height:${P.ch}px"><img src="static/img/back_${k}.png" alt=""></span><span class="lbl" style="font-size:${lbl}px">${nm}</span></button>`).join('')}</div>`;
  box.innerHTML = h;
  box.querySelectorAll('.seatb[data-seat]').forEach(b => b.onclick = () => openSeat(+b.dataset.seat));
  box.querySelectorAll('.deck').forEach(b => b.onclick = () => B.openCards(b.dataset.deck));
}
// Under the table (D60, D63): 问裁判 / 看剧本 / 搜卡牌 / 掷骰, fixed at the bottom of the screen above the safe area.
function renderBar(){
  let bar = $('#tBar');
  if (screen !== 'table' || !view || !view.me || !view.me.role){ if (bar) bar.remove(); return; }
  if (!bar){ bar = document.createElement('div'); bar.id = 'tBar'; bar.className = 'tbar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="row"><button class="go" id="bAsk" type="button">Referee</button><button id="bBooks" type="button">Book</button><button id="bCards" type="button">Cards</button><button id="bDice" type="button">🎲 Dice</button></div>`;
  $('#bAsk').onclick = () => B.openSheet();
  $('#bBooks').onclick = openBooks;
  $('#bCards').onclick = () => B.openCards('all');
  $('#bDice').onclick = () => window.BGMDice && window.BGMDice.open();
}
// 看剧本: the shell's haunt picker (number + which book, with the locks of CONTRACT v2 §6) in a sheet. Closing the
// sheet parks the picker back in #bookHold (index.html), never deletes it.
function openBooks(){
  const sh = openSheet(`<div class="sh"><div><h3>Haunt book</h3><small>The haunt number is shared; changing it switches every phone</small></div><button class="close" data-x>×</button></div>
    <div class="sb" id="tBooksB"></div>`, '', false, () => { if (B.parkBooks) B.parkBooks(); });
  B.mountBooks(sh.querySelector('#tBooksB'));
}

// ---------- seat sheet: traits + the cards in front of the seat ----------
let openSeatN = null, openSeatChar = null, gmMenuOpen = false;
let traitStage = { seat: null, t: {} };
function refreshSheet(){
  if (!$('#tSheet') || document.querySelector('.modal')) return;
  if (openSeatN){
    const s = C.seatOf(view, openSeatN);
    if (!s || s.character !== openSeatChar){ closeSheet(); B.toast(s && s.character ? 'Someone else took this seat; refreshed' : `Seat ${openSeatN} is now empty`); return; }
    openSeat(openSeatN, true);
  } else if (gmMenuOpen && view && view.me && view.me.role === 'gm') openGmMenu(true);
}
// S13: a track can repeat a value (2 2 3 3 …), so 「5 → 5」 says the box instead of a puzzle. -1 = the skull.
function traitChangeZh(c, k, from, to){
  const tr = (c[k] && c[k].track) || [], v = i => i < 0 ? '💀' : tr[i];
  return v(from) === v(to) ? `${traitZh(k)} ${v(to)} (step ${from + 1} → step ${to + 1})` : `${traitZh(k)} ${v(from)} → ${v(to)}`;
}
// D55 ④ + D60: the staged cells go out as ONE `traits` request ("set to"), with the seat's character as the
// staleness check (§4.3): if the seat changed hands meanwhile the server says 409 and nothing is written.
function commitTraits(n, character, staged){
  return act('traits', { seat: n, character, traits: staged }).then(v => {
    if (v){ traitStage = { seat: null, t: {} }; const k = Object.keys(staged).length; B.toast(k > 1 ? `${k} changes saved` : 'Saved'); if (openSeatN === n) openSeat(n, true); }
  });
}
function stageHtml(c, s){
  const rows = Object.entries(traitStage.t);
  if (!rows.length) return '';
  return `<div class="tstage" id="tStage"><div>About to change ${rows.length}: ${rows.map(([k, i]) => esc(traitChangeZh(c, k, s.traits[k].index, i))).join(', ')}</div>
    <div class="acts"><button id="sTCancel">Cancel</button><button class="go" id="sTOk">Confirm${rows.length > 1 ? ` (${rows.length})` : ''}</button></div></div>`;
}
function cardRow(id){
  const k = cardById[id];
  return `<button class="crow" type="button" data-open-card="${esc(id)}"><b>${esc(k ? k.name_zh : id)}</b><small>${esc(k ? k.name_en : '')}${k ? ' · ' + (C.DECK_NAME[k.type] || '') : ''}</small><i>›</i></button>`;
}
function openSeat(n, inPlace = false){
  const s = C.seatOf(view, n); if (!s || !s.character){ if (inPlace) closeSheet(); return; }
  if (traitStage.seat !== n) traitStage = { seat: n, t: {} };
  for (const k of Object.keys(traitStage.t)) if (s.traits[k].index === traitStage.t[k]) delete traitStage.t[k];  // someone else already set it
  const c = charById[s.character] || {}, can = C.canEdit(view, n), isGm = view.me.role === 'gm', mine = C.isMe(view, n);
  const tracks = C.TRAITS.map(([k, , full]) => {
    const t = s.traits[k], tr = (c[k] && c[k].track) || [];
    const cell = (v, i) => `<button data-t="${k}" data-i="${i}" class="${i < 0 ? 'sk ' : ''}${t.index === i ? 'cur' : ''}${traitStage.t[k] === i ? ' staged' : ''}${c[k] && c[k].start_index === i ? ' start' : ''}" ${can ? '' : 'disabled'} aria-label="${full} ${i < 0 ? 'skull' : v}">${v}</button>`;
    return `<div class="track"><span class="tn">${full}</span><div class="cells">${cell('💀', -1)}${tr.map(cell).join('')}</div></div>`;
  }).join('');
  const cards = (s.cards || []).map(cardRow).join('');
  const sh = openSheet(`<div class="sh ${colorCls(s.character)}">${imgTag(s.character)}<div><h3>${esc(c.name || '')}</h3><small>Seat ${n}${mine ? ' (you)' : ''}${s.online ? '' : ' · offline'}${s.dead ? ' · 💀' : ''}</small></div><button class="close" data-x>×</button></div>
    <div class="sb"><h4>Traits${can ? ' · tap a box to change' : ''}</h4>${tracks}
    <p class="tnote">Lit = current value, outlined = value you're changing to, green dot = start, 💀 = skull. ${can ? 'Tap several, then confirm once.' : 'Only this seat\'s player and the ' + GM_ZH + ' can change these.'}</p>
    ${stageHtml(c, s)}
    <h4>Cards in front (${(s.cards || []).length})</h4>${cards || `<p class="tnote">None yet.${mine ? ' Tap “Take” on a card page to put it in front of you.' : ''}</p>`}
    ${mine ? `<button class="cardsbtn" id="sAddCard" type="button">Find a card to take</button>` : ''}
    <div class="sacts">${mine ? '<button id="sMove">Change seat</button>' : ''}</div>
    ${isGm ? `<button class="dangerbtn" id="sKick">Remove seat ${n} from the game</button>` : ''}
    ${mine ? `<button class="dangerbtn" id="sEnd">End this game</button><p class="tnote">Any seated player or the ${GM_ZH} can end the game (D61); then everyone goes back home.</p>` : ''}</div>`, colorCls(s.character), inPlace);
  openSeatN = n; openSeatChar = s.character;
  if (!inPlace) traitStage = { seat: n, t: {} };  // openSheet() closed the old sheet (and reset the batch) first
  sh.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    const k = b.dataset.t;
    traitStage.t = C.stageTrait(traitStage.t, k, +b.dataset.i, s.traits[k].index);
    openSeat(n, true);
  });
  const tc = sh.querySelector('#sTCancel'); if (tc) tc.onclick = () => { traitStage.t = {}; openSeat(n, true); };
  const tk = sh.querySelector('#sTOk'); if (tk) tk.onclick = () => {
    const staged = { ...traitStage.t }, rows = Object.entries(staged), ch = s.character;
    B.choiceBox(rows.length > 1 ? `Change ${rows.length} traits at once?` : 'Change this trait?',
      `${seatLabel(n)}: ${rows.map(([k, i]) => traitChangeZh(c, k, s.traits[k].index, i)).join('; ')}.`,
      'Change', 'Cancel', () => commitTraits(n, ch, staged));
  };
  sh.querySelectorAll('[data-open-card]').forEach(b => b.onclick = () => openCard(b.dataset.openCard, n));
  const ac = $('#sAddCard'); if (ac) ac.onclick = () => B.openCards('all');
  const se = $('#sEnd'); if (se) se.onclick = endGame;
  const sm = $('#sMove'); if (sm) sm.onclick = openSeatChange;
  const k = $('#sKick'); if (k) k.onclick = () => askKick(n);
}
// D55 ③: a player moves to an empty seat; traits and the cards in front of them move along (§4.2).
function openSeatChange(){
  const me = view.me; if (me.role !== 'player') return;
  let to = null;
  const draw = inPlace => {
    const sh = openSheet(`<div class="sh"><div><h3>Change seat</h3><small>Now in seat ${me.seat} · free seats only</small></div><button class="close" data-x>×</button></div>
      <div class="sb">${seatRing(to, s => !s.character)}<p class="tnote">Your traits and cards move with you.</p>
      <button class="primary" id="scGo" ${to ? '' : 'disabled'}>Move to seat ${to || ''}</button></div>`, '', inPlace);
    sh.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { to = +b.dataset.s; draw(true); });
    sh.querySelector('#scGo').onclick = () => B.choiceBox(`Move to seat ${to}?`, 'Your character, traits and cards move with you.', 'Change seat', 'Cancel',
      () => act('seat', { seat: to }, `Moved to seat ${to}`).then(v => v && closeSheet()));
  };
  draw(false);
}

// ---------- cards: detail, 加入, 拿掉 (CONTRACT v2 §4.4 / §4.5) ----------
// The card page (index.html) and the seat sheet both use these. `.cacts[data-card]` boxes are refreshed on every
// new View, so the 「在 N 号 X 面前」 line and the buttons always match the table.
function cardActsHtml(id){
  if (!view || !view.me || !view.me.role || !cardById[id]) return '';
  const h = C.cardHolder(view, id), st = C.addState(view, id), rm = C.canRemove(view, id);
  const where = h ? `In front of ${esc(seatLabel(h))}${C.isMe(view, h) ? ' (you)' : ''}` : 'Not in front of anyone';
  const btns = (st.can && !st.mine ? `<button class="go" type="button" data-cact="add" data-id="${esc(id)}">Take</button>` : '')
    + (rm ? `<button type="button" data-cact="remove" data-id="${esc(id)}">Remove</button>` : '');
  return `<div class="cwhere">${where}</div>${btns ? `<div class="acts">${btns}</div>` : ''}`;
}
function refreshCardActs(){
  document.querySelectorAll('.cacts[data-card]').forEach(el => { el.innerHTML = cardActsHtml(el.dataset.card); });
}
async function sendAdd(id, take, retried){
  try {
    apply(await B.api('/api/table/card', { cid: B.cid, card: id, ...(take ? { take: true } : {}) }), true);
    B.toast('Now in front of you');
  } catch (e){
    if (e.status !== 409){ B.toast(e.message || 'That didn\'t work'); return; }
    await refresh(e);
    if (!retried) cardAct('add', id, true);  // §4.4: two phones at once — ask again from the fresh View
  }
}
function cardAct(op, id, retried = false){
  if (!view) return;
  const k = cardById[id], nm = k ? `“${k.name_zh}”` : 'This card';
  if (op === 'add'){
    const st = C.addState(view, id);
    if (!st.can || st.mine) return;
    if (st.from) B.choiceBox(`This is in front of ${seatLabel(st.from)}. Take it?`, `There is only one ${nm}: taking it moves it from seat ${st.from} to you.`, 'Take it', 'Cancel', () => sendAdd(id, true, retried));
    else sendAdd(id, false, retried);
  } else if (op === 'remove'){
    const h = C.cardHolder(view, id);
    if (h == null) return;
    const go = () => act('card_remove', { card: id }, 'Removed');
    if (C.isMe(view, h)) go();
    else B.choiceBox(`Remove ${nm} from ${seatLabel(h)}?`, 'This only removes it in the app; handle the physical card at the table.', 'Remove', 'Cancel', go);
  }
}
// Card detail as a sheet (from a seat: 「‹ 回到 N 号」 goes back to that seat).
function openCard(id, fromSeat){
  const k = cardById[id]; if (!k) return;
  B.addRecent && B.addRecent(id);
  const sh = openSheet(`<div class="sh"><div><h3>${esc(k.name_zh)}</h3><small>${esc(k.name_en)} · ${C.DECK_NAME[k.type] || ''}${k.weapon ? ' · Weapon' : ''}</small></div><button class="close" data-x>×</button></div>
    <div class="sb cdetail">${fromSeat ? `<button class="jback" id="cBack" type="button">‹ Back to ${esc(seatLabel(fromSeat))}</button>` : ''}
      <div class="ctext">${esc(k.text_zh)}</div>
      ${k.flavor_zh ? `<div class="cflav">${esc(k.flavor_zh)}</div>` : ''}
      ${k.note_zh ? `<div class="cnote">${esc(k.note_zh)}</div>` : ''}
      ${k.ambiguous_zh ? `<div class="amb"><b>⚖ Referee${k.ambiguous_ai ? ' <span class="aitag">AI call</span>' : ''}</b>${esc(k.ambiguous_zh)}</div>` : ''}
      <div class="cen hidden">${esc(k.text_en || '')}${k.flavor_en ? `\n\n${esc(k.flavor_en)}` : ''}</div>
      <button class="enb" type="button" style="display:none">Show English</button>
      <div class="cacts" data-card="${esc(id)}">${cardActsHtml(id)}</div></div>`);
  const enb = sh.querySelector('.enb'); enb.onclick = () => { const en = sh.querySelector('.cen'); const on = en.classList.toggle('hidden') === false; enb.textContent = on ? 'Hide English' : 'Show English'; };
  const bk = sh.querySelector('#cBack'); if (bk) bk.onclick = () => openSeat(fromSeat);
}

// ---------- 主持人（GM） menu, helper / spectator menu ----------
function askKick(n){
  const s = C.seatOf(view, n); if (!s || !s.character) return;
  const ch = s.character;
  B.choiceBox(`Remove ${seatLabel(n)}?`, 'The seat becomes free and its traits and cards are cleared (the physical cards stay on the table). They can sit down again to come back.', 'Remove', 'Cancel',
    () => act('kick', { seat: n, character: ch }, 'Removed').then(v => v && openSeatN === n && closeSheet()));
}
function openGmMenu(inPlace = false){
  const occ = view.seats.filter(s => s.character);
  const hs = (view.helpers && view.helpers.list) || [];
  const seatRows = occ.length ? occ.map(s => `<div class="hrow"><span>${esc(seatLabel(s.seat))} · ${s.online ? 'online' : 'offline'}</span><button type="button" class="dangerbtn sm" data-kick="${s.seat}">Remove</button></div>`).join('')
    : '<p class="tnote">Nobody is seated yet.</p>';
  // D59 ②: helpers sit at no seat (D56 ①), so they are removed here, by the number they got when they came in
  const helperRows = hs.length ? hs.map(h => `<div class="hrow"><span>Helper #${h.id} · ${h.online ? 'online' : 'offline'}</span><button type="button" class="dangerbtn sm" data-kh="${h.id}">Remove</button></div>`).join('')
    : '<p class="tnote">No helpers right now.</p>';
  const sh = openSheet(`<div class="sh"><div><h3>${GM_ZH}</h3><small>Tap anyone's portrait to edit traits or remove their cards</small></div><button class="close" data-x>×</button></div>
    <div class="sb"><h4>Helpers</h4>${helperRows}
      <h4>Players</h4>${seatRows}
      ${view.spectators ? `<p class="tnote">${view.spectators} more phone(s) watching.</p>` : ''}
      <button class="dangerbtn" id="gEnd">End this game</button><p class="tnote">Everyone goes back home and can start a new game.</p></div>`, '', inPlace && !!$('#tSheet'));
  sh.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => askKick(+b.dataset.kick));
  sh.querySelectorAll('[data-kh]').forEach(b => b.onclick = () => {
    const n = +b.dataset.kh;
    B.choiceBox(`Remove helper #${n}?`, 'The helper slot becomes free and their chosen side is cleared. They can pick a role again to come back.', 'Remove', 'Cancel',
      () => act('kick_helper', { helper: n }, 'Removed'));
  });
  sh.querySelector('#gEnd').onclick = endGame;
  gmMenuOpen = true;
}
function openMeMenu(){
  const me = view.me;
  const helper = me.role === 'helper';
  const sh = openSheet(`<div class="sh"><div><h3>${esc(whoTxt(me))}${helper && me.helper ? ` · #${me.helper}` : ''}</h3><small>${helper ? 'Takes no seat, never acts for a seat' : 'Watch only; can\'t change the table'}</small></div><button class="close" data-x>×</button></div>
    <div class="sb">${helper ? (H ? H.slotHtml(view) : '') : `<button class="cardsbtn" id="mUp" type="button">Switch to player / ${GM_ZH} / helper</button>`}
      <p class="tnote">${helper ? `To change roles, ask the ${GM_ZH} to remove you, then pick again.` : 'A watcher can switch roles any time; after switching you can\'t switch back unless removed.'}</p></div>`);
  const up = sh.querySelector('#mUp'); if (up) up.onclick = upgrade;
  const hp = sh.querySelector('#hPick'); if (hp) hp.onclick = () => { closeSheet(); H && H.showPick(); };
}
// D61 (amends D53): any seated player or the 主持人（GM） ends the game, GM or not. Always behind a confirm.
function endGame(){
  B.choiceBox('End this game?', 'Everyone\'s seats, traits and cards will be cleared. This can\'t be undone.', 'End', 'Cancel', async () => {
    try { await B.api('/api/table/end', { cid: B.cid }); } catch (e){
      if (e.status === 409){ refresh(e); return; }
      if (e.status !== 404){ B.toast(e.message); return; }
    }
    ended = true; closeSheet(); view = null; seq = -1; B.toast('This game has ended'); B.onEnded && B.onEnded();
  });
}

// ---------- sheets ----------
let sheetOnClose = null;
function openSheet(html, cls = '', inPlace = false, onClose = null){
  const old = $('#tSheet');
  if (inPlace && old){  // same sheet, new data: keep the scroll position
    const top = (old.querySelector('.sb') || {}).scrollTop || 0;
    old.className = 'tsheet on ' + cls; old.innerHTML = html;
    const sb = old.querySelector('.sb'); if (sb) sb.scrollTop = top;
    old.querySelectorAll('[data-x]').forEach(b => b.onclick = closeSheet);
    return old;
  }
  closeSheet();
  sheetOnClose = onClose;
  const scrim = document.createElement('div'); scrim.className = 'tscrim'; scrim.id = 'tScrim';
  const sh = document.createElement('section'); sh.className = 'tsheet ' + cls; sh.id = 'tSheet'; sh.innerHTML = html;
  scrim.onclick = closeSheet;
  document.body.append(scrim, sh);
  requestAnimationFrame(() => sh.classList.add('on'));
  sh.querySelectorAll('[data-x]').forEach(b => b.onclick = closeSheet);
  return sh;
}
function closeSheet(){
  const f = sheetOnClose; sheetOnClose = null; if (f) f();
  const a = $('#tSheet'), b = $('#tScrim'); if (a) a.remove(); if (b) b.remove();
  openSeatN = null; openSeatChar = null; gmMenuOpen = false; traitStage = { seat: null, t: {} };
}

// table-haunt.js gets only what it needs; it is the one file that may say which side a phone is on (its own).
H = window.TableHaunt ? window.TableHaunt({ B, esc, view: () => view, act }) : null;
window.BGMTable = { show, hide, start, stop, view: () => view, poll, renderBar, openCard, cardActsHtml, cardAct,
  onGame: () => { const l = $('#tHauntLbl'); if (l) l.textContent = B.hauntText(); } };
window.addEventListener('resize', () => { if (screen === 'table' && view) renderBoard(); });
})();
