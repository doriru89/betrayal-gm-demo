// A stand-in for the real Python server, running inside the browser.
// It intercepts the front end's fetch('/api/...') calls and answers with the same JSON shapes the real
// server sends (server/game, server/table, server/referee in the real app). The room lives in
// localStorage (`demo.room`), so every phone frame on this page (and every tab of this site) shares it;
// each phone polls, exactly as the real phones poll the Mac.
(() => {
const D = window.DEMO_CONTENT, R = window.DemoReferee;
const KEY = 'demo.room', ACTIVE_MS = 120000, ASK_DELAY = 900, RULING_MS = 3800;
const TRAITS = ['speed', 'might', 'sanity', 'knowledge'];
const chars = Object.fromEntries(D.characters.map(c => [c.id, c]));
const cardIds = new Set(D.cards.map(c => c.id));
const NPC = { 'npc-2': { seat: 2, character: 'ox_bellows', cards: ['item-pocket-almanac'] },
              'npc-5': { seat: 5, character: 'heather_granville', cards: [] } };

const now = () => Date.now() / 1000;
const start = id => Object.fromEntries(TRAITS.map(t => [t, chars[id][t].start_index]));
function fresh() {
  const seats = {};
  for (const [cid, x] of Object.entries(NPC)) seats[cid] = { role: 'player', seat: x.seat, character: x.character, traits: start(x.character), cards: [...x.cards] };
  return { code: D.ROOM, created: now(), haunt: null, dlc: false, version: 1, members: {}, rulings: [], rolls: [], seats, rev: 1 };
}
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save(g) { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch {} }
function game() { let g = load(); if (!g || Object.values(g.seats || {}).some(x => x.character && !chars[x.character])) { g = fresh(); save(g); }  /* a room saved by an older demo starts again */ for (const c of Object.keys(NPC)) if (g.seats[c]) g.members[c] = now(); return g; }
window.DemoRoom = { reset() { try { Object.keys(localStorage).filter(k => k.startsWith('demo.room') || k.startsWith('bgm.')).forEach(k => localStorage.removeItem(k)); } catch {} } };

class HttpError extends Error { constructor(status, detail) { super(detail); this.status = status; } }
const err = (s, d) => { throw new HttpError(s, d); };
const seen = (g, cid) => { if (cid) g.members[cid] = now(); };
const online = (g, cid) => now() - (g.members[cid] || 0) < ACTIVE_MS / 1000;
const active = g => Math.max(1, Object.keys(g.members).filter(c => online(g, c)).length);
const roleOf = (g, cid) => (g.seats[cid] || {}).role;
const playerAt = (g, n) => Object.keys(g.seats).find(c => g.seats[c].role === 'player' && g.seats[c].seat === n);
const holder = (g, card) => Object.keys(g.seats).find(c => g.seats[c].role === 'player' && g.seats[c].cards.includes(card));
const who = (g, cid) => `Seat ${g.seats[cid].seat} ${chars[g.seats[cid].character].name}`;
const bump = g => { g.rev += 1; };

// ---- /api/game (server/game/state.py _public)
function pub(g) {
  return {
    code: g.code, haunt: g.haunt, dlc: g.dlc, version: g.version, players: active(g), result: null,
    rulings: g.rulings.filter(r => r.haunt == null || r.haunt === g.haunt).map(r => ({
      id: r.id, n: r.n, ts: r.ts, question: r.question, verdict: r.verdict, text: r.text, basis: r.basis, source: r.source,
      status: r.status, relation: r.relation || 'new', related: r.related || [], prior: '', dup_of: '', overrides: [], superseded_by: '',
      yes: Object.values(r.votes).filter(v => v === 'yes').length, no: Object.values(r.votes).filter(v => v === 'no').length,
      options: [], chosen: null, v1: 0, v2: 0,
    })),
    rolls: g.rolls.slice(-8),
  };
}

// ---- /api/table (server/table/api.py view)
function seatView(g, n) {
  const pc = playerAt(g, n);
  if (!pc) return { seat: n, character: null, online: false, traits: null, dead: false, skull: [], cards: [] };
  const x = g.seats[pc], c = chars[x.character];
  const skull = TRAITS.filter(t => x.traits[t] < 0);
  return { seat: n, character: x.character, online: online(g, pc), dead: skull.length > 0, skull, cards: [...x.cards],
    traits: Object.fromEntries(TRAITS.map(t => [t, { index: x.traits[t], value: x.traits[t] >= 0 ? c[t].track[x.traits[t]] : null }])) };
}
function view(g, cid) {
  const gm = Object.keys(g.seats).find(c => g.seats[c].role === 'gm');
  const me = g.seats[cid] || {}, role = me.role || null;
  return { seq: g.rev, seats: [1, 2, 3, 4, 5, 6].map(n => seatView(g, n)),
    gm: { taken: !!gm, online: !!(gm && online(g, gm)) },
    helpers: { count: 0, max: 2, list: [] },
    spectators: Object.values(g.seats).filter(x => x.role === 'spectator').length,
    me: { role, seat: role === 'player' ? me.seat : null, helper: null, side: null, pick: null, moved: null } };
}
function colourFree(g, character, cid) {
  const col = chars[character].card_color;
  if (Object.entries(g.seats).some(([c, x]) => c !== cid && x.role === 'player' && chars[x.character].card_color === col))
    err(409, 'Someone already took the other side of this character card');
}

const routes = [];
const on = (method, re, fn) => routes.push({ method, re, fn });

on('GET', /^\/api\/characters$/, () => D.characters);
on('GET', /^\/api\/cards$/, () => D.cards);
on('GET', /^\/api\/haunts$/, () => Array.from({ length: 50 }, (_, i) => i + 1).map(n => n === 1
  ? { num: 1, title_zh: D.haunt.title_zh, title_en: '', available: true, favor: 'Balanced', split: false, unbalanced: false, by: 'review' }
  : { num: n, title_zh: '', title_en: '', available: false }));
on('GET', /^\/api\/haunt\/(\d+)\/(hero|traitor)$/, (m) => {
  if (+m[1] !== 1) err(404, 'not_translated');
  const side = m[2], k = side === 'hero' ? 'sos' : 'tt';   // only this side's book, as on the real server
  return { num: 1, title_en: '', title_zh: D.haunt.title_zh, side, [k]: D.haunt[k], page_count: 0 };
});

on('POST', /^\/api\/game$/, (m, b) => { const g = game(); return Object.assign(pub(g), { existing: true }); });
on('GET', /^\/api\/game\/current$/, (m, b, q) => { const g = game(); seen(g, q.cid); save(g); return Object.assign(pub(g), { online: Object.keys(g.members).filter(c => online(g, c)).length }); });
on('GET', /^\/api\/game\/(\d+)$/, (m, b, q) => { const g = game(); if (m[1] !== g.code) err(404, 'This game doesn’t exist or has expired'); seen(g, q.cid); save(g); return pub(g); });
on('POST', /^\/api\/game\/(\d+)\/settings$/, (m, b) => {
  const g = game();
  if (b.clear_haunt) g.haunt = null; else if (b.haunt != null) { if (b.haunt < 1 || b.haunt > 101) err(400, 'bad haunt'); g.haunt = b.haunt; }
  if (b.dlc != null) g.dlc = b.dlc;
  g.version += 1; save(g); return pub(g);
});
on('POST', /^\/api\/game\/(\d+)\/roll$/, (m, b) => {
  const g = game(), n = Math.max(1, Math.min(8, b.dice | 0));
  const buf = new Uint32Array(n); crypto.getRandomValues(buf);
  const faces = Array.from(buf, x => [0, 0, 1, 1, 2, 2][x % 6]);
  try { const fixed = (localStorage.getItem('demo.dice') || '').split(',').filter(Boolean).map(Number); if (fixed.length) faces.splice(0, n, ...Array.from({ length: n }, (_, i) => fixed[i % fixed.length])); } catch {}  // the video recorder fixes the throw so every take matches
  const seq = g.rolls.length ? g.rolls[g.rolls.length - 1].seq + 1 : 1;
  const role = roleOf(g, b.cid);
  g.rolls.push({ id: 'r' + seq, seq, ts: now(), who: role === 'player' ? who(g, b.cid) : ({ gm: 'GM', spectator: 'A spectator' }[role] || 'Someone'), trait: b.trait || '', faces, total: faces.reduce((a, x) => a + x, 0) });
  g.rolls = g.rolls.slice(-20); seen(g, b.cid); save(g); return pub(g);
});
on('POST', /^\/api\/game\/(\d+)\/leave$/, () => ({ deleted: false }));
on('POST', /^\/api\/game\/(\d+)\/result$/, () => err(400, 'Recording results is not part of this demo'));

on('POST', /^\/api\/game\/(\d+)\/ruling$/, async (m, b) => {
  let g = game();
  if (g.rulings.some(r => r.status === 'pending' && now() - r.ts < 60)) err(409, 'Someone already called a ruling. Wait for it to finish.');
  const question = String(b.question || '').trim().slice(0, 500);
  const r = { id: Math.random().toString(16).slice(2, 10), n: g.rulings.length + 1, ts: now(), question, verdict: '', text: '', basis: '', source: '', status: 'pending', votes: {}, haunt: g.haunt };
  g.rulings.push(r); g.version += 1; save(g);
  const t0 = Date.now();
  let out;
  const hit = R.match(R.rulingScript, question);
  if (hit) out = { verdict: hit.verdict, text: hit.text, source: hit.source, basis: hit.basis };
  else if (R.key.get()) { try { out = await R.liveRuling(question, g.rulings.filter(x => x.status === 'adopted')); } catch (e) { out = { failed: e.message }; } }
  else out = { failed: 'This demo rules on its suggested disputes only. Add your own API key to ask anything.' };
  await new Promise(res => setTimeout(res, Math.max(0, RULING_MS - (Date.now() - t0))));
  g = game();
  const x = g.rulings.find(y => y.id === r.id);
  if (out.failed) Object.assign(x, { verdict: 'Ruling failed', text: out.failed, status: 'failed' });
  else Object.assign(x, out, { relation: 'new', status: out.basis === 'text' ? 'adopted' : 'voting' });
  g.version += 1; save(g); return pub(g);
});
on('POST', /^\/api\/game\/(\d+)\/vote$/, (m, b) => {
  const g = game(), r = g.rulings.find(x => x.id === b.ruling_id);
  if (!r) err(404, 'no such ruling');
  if (r.status === 'voting') {
    r.votes[b.cid] = b.vote;
    // the two seated demo players (seats 2 and 5) vote with the asker, so a vote can finish in the demo
    for (const c of Object.keys(NPC)) if (g.seats[c]) r.votes[c] = b.vote;
    const n = active(g), v = Object.values(r.votes);
    if (v.filter(x => x === 'yes').length * 2 > n) r.status = 'adopted';
    else if (v.filter(x => x === 'no').length * 2 >= n) r.status = 'rejected';
    g.version += 1; save(g);
  }
  return pub(g);
});

on('POST', /^\/api\/ask$/, async (m, b) => {
  const side = b.side || 'none', q = String(b.question || '').trim();
  if (!q) return { answer: 'Type a question first.' };
  const hit = R.match(R.askScript, q, side === 'none' ? 'any' : side);
  return { stream: async (emit) => {
    await new Promise(res => setTimeout(res, ASK_DELAY));
    if (hit) {
      const parts = hit.a.match(/[^\s]+\s*/g) || [hit.a];
      for (const p of parts) { emit({ t: p }); await new Promise(res => setTimeout(res, 38)); }
      emit({ done: true, ok: true, answer: hit.a });
    } else if (R.key.get()) {
      let sent = false;
      try { const a = await R.liveAsk({ question: q, side, history: b.history }, t => { sent = true; emit({ t }); }); emit({ done: true, ok: true, answer: a }); }
      catch (e) { emit({ done: true, ok: false, error: e.message, partial: sent }); }
    } else {
      for (const p of R.FALLBACK.match(/[^\s]+\s*/g)) { emit({ t: p }); await new Promise(res => setTimeout(res, 18)); }
      emit({ done: true, ok: true, answer: R.FALLBACK });
    }
  } };
});

on('GET', /^\/api\/table$/, (m, b, q) => {
  const g = game(); seen(g, q.cid); save(g);
  if (q.since != null && +q.since === g.rev) return { seq: g.rev, unchanged: true };
  return view(g, q.cid);
});
on('POST', /^\/api\/table\/join$/, (m, b) => {
  const g = game(); seen(g, b.cid);
  const mine = roleOf(g, b.cid);
  if (mine === b.role) { save(g); return view(g, b.cid); }
  if (mine && mine !== 'spectator') err(409, `This phone is already the ${mine === 'gm' ? 'GM' : mine}`);
  let rec;
  if (b.role === 'gm') { if (Object.values(g.seats).some(x => x.role === 'gm')) err(409, 'There is already a GM'); rec = { role: 'gm' }; }
  else if (b.role === 'helper') err(409, 'Helpers are not part of this demo');
  else if (b.role === 'spectator') rec = { role: 'spectator' };
  else {
    if (!(b.seat >= 1 && b.seat <= 6)) err(400, 'Seat must be 1–6');
    if (!chars[b.character]) err(400, 'No such character');
    if (playerAt(g, b.seat)) err(409, `Seat ${b.seat} is taken`);
    colourFree(g, b.character, b.cid);
    rec = { role: 'player', seat: b.seat, character: b.character, traits: start(b.character), cards: [] };
  }
  g.seats[b.cid] = rec; bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/reclaim$/, () => err(409, 'Not part of this demo: each phone frame keeps its own seat'));
on('POST', /^\/api\/table\/seat$/, (m, b) => {
  const g = game(), me = g.seats[b.cid];
  if (!me || me.role !== 'player') err(403, 'Only a seated player can change seats');
  const ch = b.character || me.character;
  if (b.seat === me.seat && ch === me.character) err(409, 'You are already sitting here');
  if (b.seat !== me.seat && playerAt(g, b.seat)) err(409, `Seat ${b.seat} is taken`);
  if (ch !== me.character) { colourFree(g, ch, b.cid); me.character = ch; me.traits = start(ch); }
  me.seat = b.seat; bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/traits$/, (m, b) => {
  const g = game(), role = roleOf(g, b.cid), me = g.seats[b.cid] || {};
  if (!(role === 'gm' || (role === 'player' && me.seat === b.seat))) err(403, 'You can’t change this seat’s traits');
  const pc = playerAt(g, b.seat);
  if (!pc) err(409, `Seat ${b.seat} is empty`);
  if (g.seats[pc].character !== b.character) err(409, 'Someone else sits here now; refreshed');
  Object.assign(g.seats[pc].traits, b.traits); bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/card$/, (m, b) => {
  const g = game();
  if (roleOf(g, b.cid) !== 'player') err(403, 'Only a seated player can put a card in front of themselves');
  if (!cardIds.has(b.card)) err(400, 'No such card');
  const h = holder(g, b.card);
  if (h === b.cid) return view(g, b.cid);
  if (h) { if (!b.take) err(409, `This card is in front of ${who(g, h)}`); g.seats[h].cards = g.seats[h].cards.filter(x => x !== b.card); }
  g.seats[b.cid].cards.push(b.card); bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/card_remove$/, (m, b) => {
  const g = game(), role = roleOf(g, b.cid);
  if (!['player', 'gm'].includes(role)) err(403, 'Only a seated player or the GM can remove a card');
  const h = holder(g, b.card);
  if (!h) return view(g, b.cid);
  if (h !== b.cid && role !== 'gm') err(409, `This card is in front of ${who(g, h)}; only they or the GM can remove it`);
  g.seats[h].cards = g.seats[h].cards.filter(x => x !== b.card); bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/kick$/, (m, b) => {
  const g = game();
  if (roleOf(g, b.cid) !== 'gm') err(403, 'Only the GM can remove a player');
  const pc = playerAt(g, b.seat); if (!pc) err(409, `Seat ${b.seat} is already empty`);
  delete g.seats[pc]; bump(g); save(g); return view(g, b.cid);
});
on('POST', /^\/api\/table\/(side|kick_helper)$/, () => err(409, 'Helpers are not part of this demo'));
on('POST', /^\/api\/table\/end$/, () => { window.DemoRoom.reset(); return { ended: true }; });

// ---- the fetch interceptor
const realFetch = window.fetch.bind(window);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
window.fetch = async function (input, init) {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('/api/')) return realFetch(input, init);
  const u = new URL(url, location.origin), method = (init && init.method) || 'GET';
  const body = init && init.body ? JSON.parse(init.body) : {};
  const q = Object.fromEntries(u.searchParams);
  const route = routes.find(r => r.method === method && r.re.test(u.pathname));
  if (!route) return json(404, { detail: 'Not part of this demo' });
  try {
    const out = await route.fn(u.pathname.match(route.re), body, q);
    if (out && out.stream) {
      const enc = new TextEncoder();
      const rs = new ReadableStream({ async start(ctl) { await out.stream(ev => ctl.enqueue(enc.encode(JSON.stringify(ev) + '\n'))); ctl.close(); } });
      return new Response(rs, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
    }
    return json(200, out);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { detail: e.message });
    console.error(e); return json(500, { detail: String(e.message || e) });
  }
};
})();
