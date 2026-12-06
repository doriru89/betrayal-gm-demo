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
const GM_ZH = '主持人（GM）';  // D55 ②: the human host, never to be confused with the AI 「问裁判」
// D55 ③ players change seats themselves: the 换座位 button in your own seat sheet (POST /api/table/seat).
const SEAT_CHANGE_ZH = '坐下后还能换座位：点自己的头像 →「换座位」。';
let join = { step: 'role', role: null, character: null, seat: null, upgrade: false };
const portrait = id => id ? `static/img/portraits/${id}.svg` : '';
const imgTag = (id, cls = '') => id ? `<img class="${cls}" src="${portrait(id)}" alt="" onerror="this.style.visibility='hidden'">` : '';
const charName = id => (charById[id] || {}).name || '';
const seatLabel = n => { const s = C.seatOf(view, n); return `${n} 号${s && s.character ? ' ' + C.shortName(charName(s.character)) : ''}`; };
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
      ended = true; view = null; seq = -1; closeSheet(); B.toast('这局结束了'); B.onEnded && B.onEnded();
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
  B.choiceBox(`${GM_ZH}把你移出了这局`, hadRole === 'helper' ? '协助者的名额空出来了。想回来可以重新选身份。' : '你的座位空出来了。想回来可以重新选身份。',
    '知道了', '回主页', () => {}, () => { location.hash = ''; });
}
// D64: this phone's seat (or the GM role) was opened on another phone with 「回到我的座位」. Not a removal.
function movedBox(what){
  closeSheet();
  if (/^#\/(join|table)$/.test(location.hash)) location.hash = '#/join';
  const name = what === 'gm' ? GM_ZH : `${what} 号座位`;
  B.choiceBox(`${name}已经在另一部手机上打开了`, `数值和面前的卡都跟着过去了。要用这部手机回去，在选身份页点「回到我的座位」。`,
    '知道了', '回主页', () => {}, () => { location.hash = ''; });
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
    else B.toast(e.message || '没成功');
    return null;
  }
}
const CONFLICT_MSG = '牌桌刚刚变了，已刷新，请再看一眼';
async function refresh(e){
  B.toast(e && e.message && !/^服务器返回/.test(e.message) ? e.message : CONFLICT_MSG);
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
  if (!B.gameCode() && finding){ el.innerHTML = `<div class="missing"><p>找当前这局…</p></div>`; return; }
  if (!B.gameCode()){ el.innerHTML = `<div class="jhead"><h1>还没有进行中的局</h1><p>回主页点「开始新的一局」。</p></div><button class="jback" data-go="home">‹ 回主页</button>`; bindHome(el); return; }
  if (!view){ el.innerHTML = `<div class="missing"><p>连接牌桌中…</p></div>`; return; }
  const role = view.me && view.me.role;
  // refresh / come back → your seat. A spectator may come here on purpose to take another role (§4.1).
  if (role && !(role === 'spectator' && join.upgrade)){ resetJoin(); location.hash = '#/table'; return; }
  const steps = ['role', 'char', 'seat'];
  const bar = `<div class="jsteps">${steps.map(s => `<i class="${steps.indexOf(s) <= steps.indexOf(join.step) ? 'on' : ''}"></i>`).join('')}</div>`;
  if (join.step === 'role'){
    const r = C.joinRoles(view), up = role === 'spectator';
    const canReclaim = view.seats.some(s => s.character) || (view.gm && view.gm.taken);  // D64
    // D56 ① + D58 ③: a helper takes no seat, never acts for one, and picks which side's book to read
    const helperTxt = r.helper.open ? '不占座位，不替任何座位操作。作祟揭示后自己选帮哪一边，之后只看那一边的书。最多 2 个。'
      : `协助者最多 ${r.helper.max} 个，这局已经满了。`;
    el.innerHTML = `<div class="jhead"><h1>${up ? '换成别的身份' : '你在这局里是？'}</h1><p>选一次就记住了：一部手机就是一个身份，刷新或回来都会回到这里。</p></div>${bar}
      ${view.me && view.me.moved != null ? `<p class="tnote movednote">你的${view.me.moved === 'gm' ? GM_ZH + '身份' : ` ${view.me.moved} 号座位`}已经在另一部手机上打开了。要用这部手机回去，点下面的「回到我的座位」。</p>` : ''}
      <div class="roles">
        <button class="role" data-role="player" ${r.player.open ? '' : 'disabled'}><b>玩家</b><span>${r.player.open ? '选一个人物，坐一个座位（1–6 号，按你们桌上的座位坐）。' : '6 个座位都有人了。'}</span></button>
        <button class="role" data-role="gm" ${r.gm.open ? '' : 'disabled'}><b>${GM_ZH}</b><span>${r.gm.open ? '不玩，帮大家看规则、改数值、移出人、结束这局。最多 1 个。（「问裁判」是 AI，不是这个角色。）' : `这局已经有${GM_ZH}了。`}</span></button>
        <button class="role" data-role="helper" ${r.helper.open ? '' : 'disabled'}><b>协助者</b><span>${helperTxt}</span></button>
        ${up ? '' : `<button class="role" data-role="spectator"><b>旁观</b><span>只看牌桌，也能看剧本、查卡牌、问裁判。人数不限，之后还能换成别的身份。</span></button>`}
      </div>
      ${canReclaim ? `<button class="role reclaim" id="jReclaim" type="button"><b>回到我的座位</b><span>换了手机或浏览器？认领你原来的座位，数值和面前的卡都保留。</span></button>` : ''}
      <div class="jlinks"><button type="button" data-cards>查卡牌</button><button type="button" id="jAsk">问裁判</button></div>
      <button class="jback" ${up ? 'data-go="table"' : 'data-go="home"'}>‹ ${up ? '回牌桌' : '回主页'}</button>`;
    // D59 ③: a fresh phone lands here, so the card list and 问裁判 (private) are one tap away
    $('#jAsk').onclick = () => B.openSheet();
    const jr = $('#jReclaim'); if (jr) jr.onclick = () => { join.step = 'reclaim'; join.seat = null; render(); window.scrollTo(0, 0); };
    el.querySelectorAll('[data-role]').forEach(b => b.onclick = () => {
      join.role = b.dataset.role;
      if (join.role === 'gm') B.choiceBox(`当这局的${GM_ZH}？`, `${GM_ZH}不玩，可以改任何人的数值、移出人、结束这局。（「问裁判」是 AI，不是这个角色。）`, `当${GM_ZH}`, '取消', () => act('join', { role: 'gm' }, `你是这局的${GM_ZH}`));
      else if (join.role === 'helper') B.choiceBox('当协助者？', '不占座位，不替任何座位操作。作祟揭示后自己选帮哪一边，选了就不能改。', '当协助者', '取消', () => act('join', { role: 'helper' }, '已加入'));
      else if (join.role === 'spectator') act('join', { role: 'spectator' }, '你在旁观');
      else { join.step = 'char'; render(); window.scrollTo(0, 0); }
    });
  } else if (join.step === 'reclaim'){
    // D64: pick the seat that was yours; the server lets it go only if its old phone has been quiet 20 s
    const gmTaken = view.gm && view.gm.taken;
    el.innerHTML = `<div class="jhead"><h1>回到我的座位</h1><p>点你原来坐的位置。数值和面前的卡都会原样跟过来。原来那部手机要先关掉页面（20 秒没动静）才能认领，所以正在用的座位不会被抢。</p></div>
      ${seatRing(join.seat, s => !!s.character)}
      ${gmTaken ? `<button class="role reclaim" id="jReGm" type="button"><b>我是${GM_ZH}</b><span>认领${GM_ZH}的身份。</span></button>` : ''}
      <div class="jbar"><button class="primary" id="jRe" ${join.seat ? '' : 'disabled'}>认领这个座位</button><button class="jback" data-back="role">‹ 回到选身份</button></div>`;
    el.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { join.seat = +b.dataset.s; render(); });
    $('#jRe').onclick = () => {
      const s = C.seatOf(view, join.seat); if (!s || !s.character){ join.seat = null; render(); return; }
      B.choiceBox(`认领 ${seatLabel(join.seat)}？`, `这是你自己原来的座位吗？认领后这部手机就是 ${join.seat} 号，数值和面前的卡都保留。`, '是我的，认领', '取消',
        async () => { const v = await act('reclaim', { seat: join.seat, character: s.character }, `回到 ${join.seat} 号了`); if (v) resetJoin(); });
    };
    const rg = $('#jReGm'); if (rg) rg.onclick = () => B.choiceBox(`认领${GM_ZH}？`, `你原来就是这局的${GM_ZH}吗？`, '是我，认领', '取消',
      async () => { const v = await act('reclaim', { gm: true }, `你又是${GM_ZH}了`); if (v) resetJoin(); });
  } else if (join.step === 'char'){
    if (!C.joinRoles(view).player.open){ resetJoin(); B.toast('6 个座位都有人了'); render(); return; }
    const cards = C.characterCards(chars);
    el.innerHTML = `<div class="jhead"><h1>选人物</h1><p>6 张人物卡，每张两面，一张卡只能用一面。</p></div>${bar}
      ${cards.map(cc => `<div class="ccard tcolor-${cc.color}">${cc.faces.map(f => {
        const st = C.faceState(f.id, chars, view.seats);
        const why = st.free ? '' : st.why === 'taken' ? `${st.seat} 号已选` : `另一面已被 ${st.seat} 号选`;
        return `<button class="face${st.free ? '' : ' off'}${join.character === f.id ? ' sel' : ''}" data-c="${f.id}" ${st.free ? '' : 'disabled'}>
          ${imgTag(f.id)}<b>${esc(f.name)}</b><span class="st4">${C.TRAITS.map(([k, s]) => s + f[k].start).join(' ')}</span>${why ? `<span class="why">${why}</span>` : ''}</button>`;
      }).join('')}</div>`).join('')}
      <div class="jbar"><button class="primary" id="jNext" ${join.character ? '' : 'disabled'}>下一步：选座位</button><button class="jback" data-back="role">‹ 重新选身份</button></div>`;
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { join.character = b.dataset.c; render(); setTimeout(() => { join.step = 'seat'; render(); window.scrollTo(0, 0); }, 250); });
    $('#jNext').onclick = () => { join.step = 'seat'; render(); window.scrollTo(0, 0); };
  } else if (join.step === 'seat'){
    if (!C.joinRoles(view).player.open){ resetJoin(); B.toast('6 个座位都有人了'); render(); return; }
    if (join.character && !C.faceState(join.character, chars, view.seats).free){ join.character = null; join.step = 'char'; B.toast('这个人物刚被别人选了'); render(); return; }
    el.innerHTML = `<div class="jhead"><h1>选座位</h1><p>按你们桌上实际坐的位置选一个空座位。</p></div>${bar}
      ${seatRing(join.seat, s => !s.character)}
      <div class="jbar"><button class="primary" id="jSit" ${join.seat ? '' : 'disabled'}>坐下</button><button class="jback" data-back="char">‹ 换人物</button></div>`;
    el.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { join.seat = +b.dataset.s; render(); });
    $('#jSit').onclick = () => B.choiceBox(`坐 ${join.seat} 号？`, `用 ${charName(join.character)}。${SEAT_CHANGE_ZH}`, '坐下', '取消',
      async () => {
        const v = await act('join', { role: 'player', seat: join.seat, character: join.character }, '已入座');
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
    const inner = s.character ? `${imgTag(s.character)}<span>${s.seat}</span><small style="position:relative;color:#fff">${esc(C.shortName(charName(s.character)))}</small>` : `${s.seat}<small>空</small>`;
    return `<button class="spot${s.character ? ' taken ' + colorCls(s.character) : ''}${sel === s.seat ? ' sel' : ''}" data-s="${s.seat}" style="left:${x}%;top:${y}%;${can ? 'cursor:pointer' : ''}" ${can ? '' : 'disabled'}>${inner}</button>`;
  }).join('');
  return `<div class="seatring">${spots}<div class="mid">桌子</div></div>`;
}

// ---------- the table ----------
function whoTxt(me){
  return me.role === 'gm' ? GM_ZH : me.role === 'helper' ? '协助者' : me.role === 'spectator' ? '旁观' : seatLabel(me.seat);
}
function renderTable(){
  const el = $('#table');
  if (!B.gameCode() || !view){
    el.innerHTML = `<div class="missing"><p>${B.gameCode() ? '连接牌桌中…' : '现在没有进行中的局。'}</p></div><button class="jback" data-go="home">‹ 回主页</button>`;
    bindHome(el); return;
  }
  if (!view.me || !view.me.role){ location.hash = '#/join'; return; }
  const me = view.me, mine = me.seat && C.seatOf(view, me.seat);
  const seated = view.seats.filter(s => s.character).length;
  el.innerHTML = `<div class="topbar ttop"><button class="back" data-go="home">‹ 主页</button>
      <span class="thaunt" id="tHauntLbl">${esc(B.hauntText())}</span>
      <button class="who" id="tWho">${mine ? imgTag(mine.character) : ''}${esc(whoTxt(me))}</button></div>
    <div class="tinfo">${seated}/6 人入座${view.gm && view.gm.taken ? ` · 有${GM_ZH}` : ''}${view.helpers && view.helpers.count ? ` · 协助者 ${view.helpers.count}` : ''}${view.spectators ? ` · 旁观 ${view.spectators}` : ''}</div>
    <div id="tHaunt">${H ? H.slotHtml(view) : ''}</div>
    ${me.role === 'spectator' ? `<div class="tnote tcenter">你在旁观：能看牌桌、看剧本、查卡牌、问裁判。<button class="linkbtn" id="tUp" type="button">换成别的身份 ›</button></div>` : ''}
    <div class="board" id="tBoard"></div>
    <p class="tnote tcenter">点头像看数值和面前的卡；点牌堆查这一类的卡。</p>`;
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
      h += `<div class="seatb empty" style="left:${p.x}px;top:${top}px"><div class="pt"><span class="no">${s.seat}</span></div><div class="nm" style="color:var(--muted)">空座</div></div>`;
      return;
    }
    const tr = C.TRAITS.map(([k, sh]) => { const t = s.traits && s.traits[k], skull = t && t.index < 0;
      return `<span class="${skull ? 'skull' : t && t.index === 0 ? 'low' : ''}">${skull ? '💀' : t ? t.value : '–'}<small>${sh}</small></span>`; }).join('');
    // one line of chips only (≤ 2, or 1 + 「+N」), so a seat block never grows past BH and 6 seats don't overlap
    const cards = s.cards || [], shown = cards.slice(0, cards.length > 2 ? 1 : 2);
    const cs = shown.map(id => { const k = cardById[id]; return `<span class="mini ${k ? k.type : ''}">${esc(k ? k.name_zh.slice(0, 3) : '?')}</span>`; }).join('') + (cards.length > shown.length ? `<span class="mini more">+${cards.length - shown.length}</span>` : '');
    h += `<button class="seatb ${colorCls(s.character)}${s.dead ? ' dead' : ''}${C.isMe(view, s.seat) ? ' me' : ''}" style="left:${p.x}px;top:${top}px" data-seat="${s.seat}" aria-label="${esc(seatLabel(s.seat))}">
      <div class="pt">${imgTag(s.character)}<span class="no">${s.seat}</span>${s.online ? '' : '<span class="off" title="不在线"></span>'}</div>
      <div class="nm">${s.dead ? '💀 ' : ''}${esc(C.shortName(charName(s.character)))}</div><div class="tr">${tr}</div><div class="cs">${cs}</div></button>`;
  });
  const lbl = Math.round(14 * Math.sqrt(P.s));
  h += `<div class="decks" style="gap:${DECK_GAP}px">${C.DECKS.map(([k, nm]) => `<button class="deck" data-deck="${k}" style="width:${P.w}px;height:${P.h}px" aria-label="查${nm}卡"><span class="stack" style="width:${P.cw}px;height:${P.ch}px"><img src="static/img/back_${k}.svg" alt=""></span><span class="lbl" style="font-size:${lbl}px">${nm}</span></button>`).join('')}</div>`;
  box.innerHTML = h;
  box.querySelectorAll('.seatb[data-seat]').forEach(b => b.onclick = () => openSeat(+b.dataset.seat));
  box.querySelectorAll('.deck').forEach(b => b.onclick = () => B.openCards(b.dataset.deck));
}
// Under the table (D60, D63): 问裁判 / 看剧本 / 搜卡牌 / 掷骰, fixed at the bottom of the screen above the safe area.
function renderBar(){
  let bar = $('#tBar');
  if (screen !== 'table' || !view || !view.me || !view.me.role){ if (bar) bar.remove(); return; }
  if (!bar){ bar = document.createElement('div'); bar.id = 'tBar'; bar.className = 'tbar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="row"><button class="go" id="bAsk" type="button">问裁判</button><button id="bBooks" type="button">看剧本</button><button id="bCards" type="button">搜卡牌</button><button id="bDice" type="button">🎲 掷骰</button></div>`;
  $('#bAsk').onclick = () => B.openSheet();
  $('#bBooks').onclick = openBooks;
  $('#bCards').onclick = () => B.openCards('all');
  $('#bDice').onclick = () => window.BGMDice && window.BGMDice.open();
}
// 看剧本: the shell's haunt picker (number + which book, with the locks of CONTRACT v2 §6) in a sheet. Closing the
// sheet parks the picker back in #bookHold (index.html), never deletes it.
function openBooks(){
  const sh = openSheet(`<div class="sh"><div><h3>看剧本</h3><small>作祟编号全桌共用，改了大家的手机都会跟着变</small></div><button class="close" data-x>×</button></div>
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
    if (!s || s.character !== openSeatChar){ closeSheet(); B.toast(s && s.character ? '这个座位已经换人了，已刷新' : `${openSeatN} 号座位已经没有人了`); return; }
    openSeat(openSeatN, true);
  } else if (gmMenuOpen && view && view.me && view.me.role === 'gm') openGmMenu(true);
}
// S13: a track can repeat a value (2 2 3 3 …), so 「5 → 5」 says the box instead of a puzzle. -1 = the skull.
function traitChangeZh(c, k, from, to){
  const tr = (c[k] && c[k].track) || [], v = i => i < 0 ? '💀' : tr[i];
  return v(from) === v(to) ? `${traitZh(k)} ${v(to)}（第 ${from + 1} 格 → 第 ${to + 1} 格）` : `${traitZh(k)} ${v(from)} → ${v(to)}`;
}
// D55 ④ + D60: the staged cells go out as ONE `traits` request ("set to"), with the seat's character as the
// staleness check (§4.3): if the seat changed hands meanwhile the server says 409 and nothing is written.
function commitTraits(n, character, staged){
  return act('traits', { seat: n, character, traits: staged }).then(v => {
    if (v){ traitStage = { seat: null, t: {} }; const k = Object.keys(staged).length; B.toast(k > 1 ? `已改 ${k} 项` : '已改'); if (openSeatN === n) openSeat(n, true); }
  });
}
function stageHtml(c, s){
  const rows = Object.entries(traitStage.t);
  if (!rows.length) return '';
  return `<div class="tstage" id="tStage"><div>准备改 ${rows.length} 项：${rows.map(([k, i]) => esc(traitChangeZh(c, k, s.traits[k].index, i))).join('、')}</div>
    <div class="acts"><button id="sTCancel">不改了</button><button class="go" id="sTOk">确认修改${rows.length > 1 ? `（${rows.length} 项）` : ''}</button></div></div>`;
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
    const cell = (v, i) => `<button data-t="${k}" data-i="${i}" class="${i < 0 ? 'sk ' : ''}${t.index === i ? 'cur' : ''}${traitStage.t[k] === i ? ' staged' : ''}${c[k] && c[k].start_index === i ? ' start' : ''}" ${can ? '' : 'disabled'} aria-label="${full} ${i < 0 ? '骷髅' : v}">${v}</button>`;
    return `<div class="track"><span class="tn">${full}</span><div class="cells">${cell('💀', -1)}${tr.map(cell).join('')}</div></div>`;
  }).join('');
  const cards = (s.cards || []).map(cardRow).join('');
  const sh = openSheet(`<div class="sh ${colorCls(s.character)}">${imgTag(s.character)}<div><h3>${esc(c.name || '')}</h3><small>${n} 号${mine ? '（你）' : ''}${s.online ? '' : ' · 不在线'}${s.dead ? ' · 💀' : ''}</small></div><button class="close" data-x>×</button></div>
    <div class="sb"><h4>数值${can ? ' · 点格子改' : ''}</h4>${tracks}
    <p class="tnote">亮格 = 现在的值，框线格 = 准备改成的值，绿点 = 起始格，💀 = 骷髅格。${can ? '几项一起点好，最后只确认一次。' : '只有这个座位的玩家和' + GM_ZH + '能改。'}</p>
    ${stageHtml(c, s)}
    <h4>面前的卡（${(s.cards || []).length}）</h4>${cards || `<p class="tnote">还没有。${mine ? '在卡牌页点「加入」，就放到你面前了。' : ''}</p>`}
    ${mine ? `<button class="cardsbtn" id="sAddCard" type="button">搜卡牌，加到我面前</button>` : ''}
    <div class="sacts">${mine ? '<button id="sMove">换座位</button>' : ''}</div>
    ${isGm ? `<button class="dangerbtn" id="sKick">把 ${n} 号移出这局</button>` : ''}
    ${mine ? `<button class="dangerbtn" id="sEnd">结束这局游戏</button><p class="tnote">入座的人和${GM_ZH}都能结束这局（D61），结束后所有人回到主页。</p>` : ''}</div>`, colorCls(s.character), inPlace);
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
    B.choiceBox(rows.length > 1 ? `一次改 ${rows.length} 项数值？` : '改这项数值？',
      `${seatLabel(n)}：${rows.map(([k, i]) => traitChangeZh(c, k, s.traits[k].index, i)).join('；')}。`,
      '改', '取消', () => commitTraits(n, ch, staged));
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
    const sh = openSheet(`<div class="sh"><div><h3>换座位</h3><small>现在坐 ${me.seat} 号 · 只能换到空座位</small></div><button class="close" data-x>×</button></div>
      <div class="sb">${seatRing(to, s => !s.character)}<p class="tnote">数值和面前的卡跟着你走。</p>
      <button class="primary" id="scGo" ${to ? '' : 'disabled'}>换到 ${to || ''} 号</button></div>`, '', inPlace);
    sh.querySelectorAll('.spot[data-s]').forEach(b => b.onclick = () => { to = +b.dataset.s; draw(true); });
    sh.querySelector('#scGo').onclick = () => B.choiceBox(`换到 ${to} 号？`, '人物、数值和面前的卡都跟着你走。', '换座位', '取消',
      () => act('seat', { seat: to }, `已换到 ${to} 号`).then(v => v && closeSheet()));
  };
  draw(false);
}

// ---------- cards: detail, 加入, 拿掉 (CONTRACT v2 §4.4 / §4.5) ----------
// The card page (index.html) and the seat sheet both use these. `.cacts[data-card]` boxes are refreshed on every
// new View, so the 「在 N 号 X 面前」 line and the buttons always match the table.
function cardActsHtml(id){
  if (!view || !view.me || !view.me.role || !cardById[id]) return '';
  const h = C.cardHolder(view, id), st = C.addState(view, id), rm = C.canRemove(view, id);
  const where = h ? `在 ${esc(seatLabel(h))}${C.isMe(view, h) ? '（你）' : ''} 面前` : '没有人面前有这张';
  const btns = (st.can && !st.mine ? `<button class="go" type="button" data-cact="add" data-id="${esc(id)}">加入</button>` : '')
    + (rm ? `<button type="button" data-cact="remove" data-id="${esc(id)}">拿掉</button>` : '');
  return `<div class="cwhere">${where}</div>${btns ? `<div class="acts">${btns}</div>` : ''}`;
}
function refreshCardActs(){
  document.querySelectorAll('.cacts[data-card]').forEach(el => { el.innerHTML = cardActsHtml(el.dataset.card); });
}
async function sendAdd(id, take, retried){
  try {
    apply(await B.api('/api/table/card', { cid: B.cid, card: id, ...(take ? { take: true } : {}) }), true);
    B.toast('已加入你面前');
  } catch (e){
    if (e.status !== 409){ B.toast(e.message || '没成功'); return; }
    await refresh(e);
    if (!retried) cardAct('add', id, true);  // §4.4: two phones at once — ask again from the fresh View
  }
}
function cardAct(op, id, retried = false){
  if (!view) return;
  const k = cardById[id], nm = k ? `「${k.name_zh}」` : '这张卡';
  if (op === 'add'){
    const st = C.addState(view, id);
    if (!st.can || st.mine) return;
    if (st.from) B.choiceBox(`这张在 ${seatLabel(st.from)} 面前，拿过来？`, `${nm}只有一张：拿过来就从 ${st.from} 号面前移到你面前。`, '拿过来', '取消', () => sendAdd(id, true, retried));
    else sendAdd(id, false, retried);
  } else if (op === 'remove'){
    const h = C.cardHolder(view, id);
    if (h == null) return;
    const go = () => act('card_remove', { card: id }, '已拿掉');
    if (C.isMe(view, h)) go();
    else B.choiceBox(`拿掉 ${seatLabel(h)} 面前的${nm}？`, '只是从 app 上拿掉，实体卡请在桌上自己处理。', '拿掉', '取消', go);
  }
}
// Card detail as a sheet (from a seat: 「‹ 回到 N 号」 goes back to that seat).
function openCard(id, fromSeat){
  const k = cardById[id]; if (!k) return;
  B.addRecent && B.addRecent(id);
  const sh = openSheet(`<div class="sh"><div><h3>${esc(k.name_zh)}</h3><small>${esc(k.name_en)} · ${C.DECK_NAME[k.type] || ''}${k.weapon ? ' · 武器' : ''}</small></div><button class="close" data-x>×</button></div>
    <div class="sb cdetail">${fromSeat ? `<button class="jback" id="cBack" type="button">‹ 回到 ${esc(seatLabel(fromSeat))}</button>` : ''}
      <div class="ctext">${esc(k.text_zh)}</div>
      ${k.flavor_zh ? `<div class="cflav">${esc(k.flavor_zh)}</div>` : ''}
      ${k.note_zh ? `<div class="cnote">${esc(k.note_zh)}</div>` : ''}
      ${k.ambiguous_zh ? `<div class="amb"><b>⚖ 裁判${k.ambiguous_ai ? ' <span class="aitag">AI 判断</span>' : ''}</b>${esc(k.ambiguous_zh)}</div>` : ''}
      <div class="cen hidden">${esc(k.text_en || '')}${k.flavor_en ? `\n\n${esc(k.flavor_en)}` : ''}</div>
      <button class="enb" type="button">显示英文</button>
      <div class="cacts" data-card="${esc(id)}">${cardActsHtml(id)}</div></div>`);
  const enb = sh.querySelector('.enb'); enb.onclick = () => { const en = sh.querySelector('.cen'); const on = en.classList.toggle('hidden') === false; enb.textContent = on ? '收起英文' : '显示英文'; };
  const bk = sh.querySelector('#cBack'); if (bk) bk.onclick = () => openSeat(fromSeat);
}

// ---------- 主持人（GM） menu, helper / spectator menu ----------
function askKick(n){
  const s = C.seatOf(view, n); if (!s || !s.character) return;
  const ch = s.character;
  B.choiceBox(`移出 ${seatLabel(n)}？`, '这个座位会空出来，数值和面前的卡一起清掉（实体卡本来就在桌上）。他想回来可以重新入座。', '移出', '取消',
    () => act('kick', { seat: n, character: ch }, '已移出').then(v => v && openSeatN === n && closeSheet()));
}
function openGmMenu(inPlace = false){
  const occ = view.seats.filter(s => s.character);
  const hs = (view.helpers && view.helpers.list) || [];
  const seatRows = occ.length ? occ.map(s => `<div class="hrow"><span>${esc(seatLabel(s.seat))} · ${s.online ? '在线' : '不在线'}</span><button type="button" class="dangerbtn sm" data-kick="${s.seat}">移出</button></div>`).join('')
    : '<p class="tnote">还没有人入座。</p>';
  // D59 ②: helpers sit at no seat (D56 ①), so they are removed here, by the number they got when they came in
  const helperRows = hs.length ? hs.map(h => `<div class="hrow"><span>第 ${h.id} 个进来的协助者 · ${h.online ? '在线' : '不在线'}</span><button type="button" class="dangerbtn sm" data-kh="${h.id}">移出</button></div>`).join('')
    : '<p class="tnote">现在没有协助者。</p>';
  const sh = openSheet(`<div class="sh"><div><h3>${GM_ZH}</h3><small>点任何人的头像可以改数值、拿掉面前的卡</small></div><button class="close" data-x>×</button></div>
    <div class="sb"><h4>协助者</h4>${helperRows}
      <h4>玩家</h4>${seatRows}
      ${view.spectators ? `<p class="tnote">另有 ${view.spectators} 部手机在旁观。</p>` : ''}
      <button class="dangerbtn" id="gEnd">结束这局游戏</button><p class="tnote">结束后所有人回到主页，可以开始新的一局。</p></div>`, '', inPlace && !!$('#tSheet'));
  sh.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => askKick(+b.dataset.kick));
  sh.querySelectorAll('[data-kh]').forEach(b => b.onclick = () => {
    const n = +b.dataset.kh;
    B.choiceBox(`移出第 ${n} 个进来的协助者？`, '协助者的名额会空出来，他选的那一边也会清掉。他想回来可以重新选身份。', '移出', '取消',
      () => act('kick_helper', { helper: n }, '已移出'));
  });
  sh.querySelector('#gEnd').onclick = endGame;
  gmMenuOpen = true;
}
function openMeMenu(){
  const me = view.me;
  const helper = me.role === 'helper';
  const sh = openSheet(`<div class="sh"><div><h3>${esc(whoTxt(me))}${helper && me.helper ? ` · 第 ${me.helper} 个进来` : ''}</h3><small>${helper ? '不占座位，不替任何座位操作' : '只看，不改牌桌'}</small></div><button class="close" data-x>×</button></div>
    <div class="sb">${helper ? (H ? H.slotHtml(view) : '') : `<button class="cardsbtn" id="mUp" type="button">换成玩家 / ${GM_ZH} / 协助者</button>`}
      <p class="tnote">${helper ? `要换身份，请${GM_ZH}把你移出后重新选。` : '旁观随时可以换成别的身份；换了之后就不能再改回来，除非被移出。'}</p></div>`);
  const up = sh.querySelector('#mUp'); if (up) up.onclick = upgrade;
  const hp = sh.querySelector('#hPick'); if (hp) hp.onclick = () => { closeSheet(); H && H.showPick(); };
}
// D61 (amends D53): any seated player or the 主持人（GM） ends the game, GM or not. Always behind a confirm.
function endGame(){
  B.choiceBox('结束这局？', '所有人的座位、数值、面前的卡都会清空，不能恢复。', '结束', '取消', async () => {
    try { await B.api('/api/table/end', { cid: B.cid }); } catch (e){
      if (e.status === 409){ refresh(e); return; }
      if (e.status !== 404){ B.toast(e.message); return; }
    }
    ended = true; closeSheet(); view = null; seq = -1; B.toast('这局结束了'); B.onEnded && B.onEnded();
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
