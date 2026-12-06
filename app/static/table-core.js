// Pure helpers for the table UI (D60 simplified table). No DOM, no fetch — tested with `node --test` (server/tests/js/).
// Shapes follow docs/plans/digital_table/CONTRACT.md (v2).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TableCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Order on the seat and in the sheet: 速 力 知 神 (plan_v2 §⑥; 神 = 神志, the word the card texts use).
  const TRAITS = [
    ['speed', 'Sp', 'Spd'],
    ['might', 'Mi', 'Mgt'],
    ['knowledge', 'Kn', 'Kno'],
    ['sanity', 'Sa', 'San'],
  ];
  // The three piles on the table (D60): no counts, a tap opens the card search filtered to that type.
  const DECKS = [
    ['event', 'Event'],
    ['item', 'Item'],
    ['omen', 'Omen'],
  ];
  const DECK_NAME = Object.fromEntries(DECKS);

  // All six seats are always on the table (D60: seats are only places to sit; no turn order, no clockwise count).
  function tableSeats(view) {
    return ((view && view.seats) || []).slice();
  }

  // Rotate so this phone's seat sits at the bottom of the board. GM / helper / spectator: seat 1 at the bottom.
  function rotateForMe(seats, mySeat) {
    const list = seats.slice().sort((a, b) => a.seat - b.seat);
    const i = list.findIndex(s => s.seat === mySeat);
    return i <= 0 ? list : list.slice(i).concat(list.slice(0, i));
  }

  // Seat block centres on an ellipse inside a W×H board. Index 0 at the bottom, then around the ring.
  // bw/bh = seat block size, kept inside the board. avoid = {w, h}: a box in the middle (the three piles) that a
  // seat block is pushed up/down out of.
  function seatLayout(n, W, H, bw, bh, avoid) {
    const rx = W / 2 - bw / 2, ry = H / 2 - bh / 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (2 * Math.PI * i) / n;
      let x = W / 2 + rx * Math.cos(a), y = H / 2 + ry * Math.sin(a);
      if (avoid) {
        const xo = Math.min(x + bw / 2, (W + avoid.w) / 2) - Math.max(x - bw / 2, (W - avoid.w) / 2);
        const top = (H - avoid.h) / 2, bot = (H + avoid.h) / 2;
        if (xo > 0 && y + bh / 2 > top && y - bh / 2 < bot) {
          y = y < H / 2 ? Math.max(bh / 2, top - bh / 2) : Math.min(H - bh / 2, bot + bh / 2);
        }
      }
      out.push({ x, y, angle: a, span: (2 * Math.PI) / n });
    }
    return out;
  }

  // Board height. Normally W - bw + bh, so the seat ring is a circle (round table). The top and bottom seat rows
  // need bh each plus the piles in between, so the board grows taller when that is more (an upright oval).
  function boardHeight(W, bw, bh, deckH) {
    return Math.max(Math.round(W - bw + bh), Math.ceil(2 * bh + deckH));
  }

  // D61: how much the three piles grow (1 = the old 68 × 128). Seats come first (their blocks, the rows and the
  // avoid-box push are unchanged); the piles then take the room left, at most 2× (Austin: 「大100% 以内 看着不要太
  // 夸张」). The row of three piles + gaps takes at most `fill` of the inlay's width, the inlay measured on the board
  // the piles would have at scale 1 (board → 4 px → wooden rim 13 px → inlay). deck = {w, h, gap} at scale 1.
  function pileScale(W, bw, bh, deck, fill) {
    const H0 = boardHeight(W, bw, bh, deck.h + 8);
    const inlay = Math.min(W, H0) - 2 * (4 + 13);
    const s = (fill * inlay - 2 * deck.gap) / (3 * deck.w);
    return Math.max(1, Math.min(2, Math.floor(s * 100) / 100));
  }

  // Wedge path for one seat's sector on the table ellipse (SVG "d").
  function sectorPath(cx, cy, rx, ry, a0, a1) {
    const p = a => [(cx + rx * Math.cos(a)).toFixed(1), (cy + ry * Math.sin(a)).toFixed(1)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${cx},${cy} L${x0},${y0} A${rx},${ry} 0 ${large} 1 ${x1},${y1} Z`;
  }

  // Character picker (D37): six cards × two faces, one face per card. A face is free unless it or the
  // other face of the same card is taken. `chars` = data/characters.json.
  function characterCards(chars) {
    const byColor = new Map();
    for (const c of chars) {
      if (!byColor.has(c.card_color)) byColor.set(c.card_color, []);
      byColor.get(c.card_color).push(c);
    }
    return [...byColor.entries()].map(([color, faces]) => ({ color, faces }));
  }
  function faceState(charId, chars, seats) {
    const takenBy = new Map((seats || []).filter(s => s.character).map(s => [s.character, s.seat]));
    if (takenBy.has(charId)) return { free: false, why: 'taken', seat: takenBy.get(charId) };
    const me = chars.find(c => c.id === charId);
    const other = me && chars.find(c => c.card_color === me.card_color && c.id !== charId);
    if (other && takenBy.has(other.id)) return { free: false, why: 'other_face', seat: takenBy.get(other.id) };
    return { free: true };
  }

  // D55 ④ batch trait edit: tap cells on several tracks, confirm once. `staged` = {trait: index}; tapping the
  // current cell again drops that trait from the batch. Returns a new object.
  function stageTrait(staged, trait, index, currentIndex) {
    const out = Object.assign({}, staged);
    if (index === currentIndex) delete out[trait]; else out[trait] = index;
    return out;
  }

  function seatOf(view, n) {
    return ((view && view.seats) || []).find(s => s.seat === n) || null;
  }

  // Short display name: first word, without nickname quotes ("Darrin \"Flash\" Williams" -> Darrin).
  function shortName(name) {
    return String(name || '').replace(/"[^"]*"\s*/g, '').trim().split(/\s+/)[0] || '';
  }

  // Which roles the join screen offers, and why not: refuse up front what the server would refuse at the last tap.
  // The server still checks atomically; this only moves the sentence earlier. Spectators are never full (D60).
  function joinRoles(view) {
    const seats = (view && view.seats) || [];
    const h = (view && view.helpers) || null;
    const helperFull = !!(h && h.count >= h.max);
    return {
      player: seats.some(s => !s.character) ? { open: true } : { open: false, why: 'full' },
      gm: view && view.gm && view.gm.taken ? { open: false, why: 'taken' } : { open: true },
      helper: helperFull ? { open: false, why: 'full', max: h.max } : { open: true, max: h ? h.max : 2 },
      spectator: { open: true },
    };
  }

  // Who sits where, as one string: a box that acts on a seat closes itself when this changes.
  function seatSig(view) {
    return ((view && view.seats) || []).map(s => `${s.seat}:${s.character || ''}`).join(',');
  }

  // D60 §2 a: one physical card is in front of one seat at most. The seat it is in front of, or null.
  function cardHolder(view, id) {
    for (const s of (view && view.seats) || []) if ((s.cards || []).includes(id)) return s.seat;
    return null;
  }

  // CONTRACT v2 §2: who may change a seat's traits / take its cards away. A player: their own seat. The 主持人（GM）:
  // every seat someone sits in. Helpers, spectators and phones without a role: none.
  function canEdit(view, seat) {
    const me = view && view.me, s = seatOf(view, seat);
    if (!me || !s || !s.character) return false;
    if (me.role === 'gm') return true;
    return me.role === 'player' && me.seat === seat;
  }

  // 「加入」 (CONTRACT v2 §4.4): only a seated player adds a card, and only to their own seat.
  //   {can: false}                 this phone has no 加入
  //   {can: true, mine: true}      already in front of me (the button says so, nothing to send)
  //   {can: true, from: N}         in front of seat N: ask 「这张在 N 号 X 面前，拿过来？」 and send take:true
  //   {can: true}                  on the table: add it
  function addState(view, id) {
    const me = view && view.me;
    if (!me || me.role !== 'player' || !me.seat) return { can: false };
    const h = cardHolder(view, id);
    if (h === me.seat) return { can: true, mine: true };
    return h ? { can: true, from: h } : { can: true };
  }
  // 「拿掉」 (§4.5): the card's own seat, or the 主持人（GM） for any seat.
  function canRemove(view, id) {
    const h = cardHolder(view, id);
    return h != null && canEdit(view, h);
  }

  // Only a seated player is called 「你」 on the board.
  function isMe(view, seat) { return !!(view && view.me && view.me.role === 'player' && view.me.seat === seat); }

  // Card search (D60: one box for all cards): Chinese, English, aliases, full pinyin, pinyin initials (also of a part
  // of the name: 「bs」 finds 匕首). 0 = no match, higher = better.
  const norm = t => String(t || '').toLowerCase().replace(/[\s·・'’"“”「」（）()\-–—]/g, '');
  function cardScore(c, q) {
    if (!q) return 0;
    const names = [c.name_zh, c.name_en, ...(c.aliases_zh || [])].map(norm);
    if (names.some(n => n === q)) return 4;
    if (names.some(n => n.startsWith(q))) return 3;
    if (names.some(n => n.includes(q))) return 2;
    if (/^[a-z]+$/.test(q) && c.pinyin) {
      const py = c.pinyin.replace(/ /g, ''), ini = c.pinyin.split(' ').map(s => s[0]).join('');
      if (py === q || ini === q) return 4;
      if (py.startsWith(q) || ini.startsWith(q)) return 3;
      if (py.includes(q) || (q.length >= 2 && ini.includes(q))) return 2;
    }
    if (q.length >= 2 && norm((c.text_zh || '') + (c.text_en || '')).includes(q)) return 1;
    return 0;
  }
  function searchCards(cards, query, type) {
    const q = norm(query);
    let list = (cards || []).filter(c => !type || type === 'all' || c.type === type);
    if (q) return list.map(c => [cardScore(c, q), c]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    const key = c => c.pinyin || c.name_zh;
    return list.slice().sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : String(a.name_zh).localeCompare(b.name_zh, 'zh'));
  }
  // 「最近查过的」 (per phone): newest first, no repeats, at most `max`.
  function pushRecent(list, id, max = 8) {
    return [id].concat((list || []).filter(x => x !== id)).slice(0, max);
  }

  return {
    TRAITS, DECKS, DECK_NAME, tableSeats, rotateForMe, seatLayout, boardHeight, pileScale, sectorPath,
    characterCards, faceState, stageTrait, seatOf, shortName, joinRoles, seatSig,
    cardHolder, canEdit, addState, canRemove, isMe, norm, cardScore, searchCards, pushRecent,
  };
});
