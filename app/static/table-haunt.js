// Helper side pick (D56 ①, D60, CONTRACT v2 §4.7 / §6). The ONLY table file that may say 英雄 / 叛徒:
// table.js and table-core.js stay side-free (test_table_ui_knows_no_sides). Red line, kept here by construction:
//  - the server stores no player sides; the only side there is is a helper's own pick, and it reaches only that
//    helper's phone (View.me.side). Nothing here reads anyone else's side (the View has none);
//  - the shared table shows nothing that differs by side: a helper's own line says only whether they picked.
// The haunt-start form of the full build is gone (D60: no haunt event). Picking is allowed any time (§4.7).
// Loaded before table.js; table.js calls window.TableHaunt(ctx) once and gets the functions below.
(() => {
window.TableHaunt = function (T) {
  const { B, esc } = T;
  let pickEl = null, lastLock;

  // The helper's line on the table: pick a side (once), or a reminder that the books are locked to it.
  function slotHtml(v) {
    const me = v && v.me;
    if (!me || me.role !== 'helper') return '';
    if (me.side) return `<div class="hbar">You're a helper and have picked a side: books and private questions follow that side only.</div>`;
    return `<button class="hgo" id="hPick" type="button">After the haunt is revealed, tap here to pick a side ›</button>`;
  }
  function bind() { const b = document.getElementById('hPick'); if (b) b.onclick = () => showPick(); }

  // Every View: the book lock follows this phone's own side (helpers only; everybody else null = no lock).
  function onView(v) {
    const me = v && v.me;
    const lock = me && me.role === 'helper' && me.side ? me.side : null;
    if (lock !== lastLock) { lastLock = lock; B.lockSide && B.lockSide(lock); }
    if (!me || me.role !== 'helper' || me.side) { closePick(); return; }
    if (pickEl && pickEl.isConnected) paintPick(me.pick);
  }
  function closePick() { if (pickEl) { pickEl.remove(); pickEl = null; } }
  function paintPick(pick) {
    if (!pickEl) return;
    const h = pickEl.querySelector('[data-side=hero]'), t = pickEl.querySelector('[data-side=traitor]');
    if (h) h.disabled = !!pick && pick.hero === false;
    if (t) t.disabled = !!pick && pick.traitor === false;
    const n = pickEl.querySelector('.hnote');
    if (n) n.textContent = pick && pick.hero === false ? 'The other helper already picked the heroes, so you can only help the traitor.' : '';
  }
  function showPick() {
    const v = T.view(), me = v && v.me;
    if (!me || me.role !== 'helper' || me.side) return;
    closePick();
    const m = document.createElement('div'); m.className = 'modal chipmenu hpick';
    m.innerHTML = `<div class="box"><h3 style="color:#fff">Which side do you help?</h3>
      <p>Once picked, it can't change. Two helpers can be one hero and one traitor, or both traitor. After that this phone reads only that side's book and asks the referee privately as that side.</p>
      <div class="row"><button data-side="hero">Heroes</button><button data-side="traitor">Traitor</button></div>
      <p class="tnote hnote"></p><button class="jback" data-x type="button">Pick later</button></div>`;
    m.onclick = null;  // a stray tap outside must not pick anything
    m.querySelector('[data-x]').onclick = closePick;
    m.querySelectorAll('[data-side]').forEach(b => b.onclick = () => {
      const side = b.dataset.side;
      const go = () => T.act('side', { side }, 'Side picked').then(r => {
        if (!r) return;
        closePick(); lastLock = side; B.lockSide && B.lockSide(side);
      });
      if (side === 'traitor') B.choiceBox('Help the traitor?', 'Heroes, look away. This can\'t be changed.', 'Help traitor', 'Cancel', go);
      else B.choiceBox('Help the heroes?', 'This can\'t be changed.', 'Help heroes', 'Cancel', go);
    });
    document.body.appendChild(m); pickEl = m;
    paintPick(me.pick);
  }

  return { slotHtml, bind, onView, showPick, closePick };
};
})();
