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
    if (me.side) return `<div class="hbar">你是协助者，已经选好了帮哪一边：看剧本、私下问裁判都只按你那一边。</div>`;
    return `<button class="hgo" id="hPick" type="button">作祟揭示后，点这里选你帮哪一边 ›</button>`;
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
    if (n) n.textContent = pick && pick.hero === false ? '另一名协助者已经选了英雄，所以你只能帮叛徒。' : '';
  }
  function showPick() {
    const v = T.view(), me = v && v.me;
    if (!me || me.role !== 'helper' || me.side) return;
    closePick();
    const m = document.createElement('div'); m.className = 'modal chipmenu hpick';
    m.innerHTML = `<div class="box"><h3 style="color:#fff">你帮哪一边？</h3>
      <p>选了就不能改。两名协助者只能一英雄一叛徒，或两个都帮叛徒。选好以后这部手机只看这一边的书、按这一边私下问裁判。</p>
      <div class="row"><button data-side="hero">英雄</button><button data-side="traitor">叛徒</button></div>
      <p class="tnote hnote"></p><button class="jback" data-x type="button">以后再选</button></div>`;
    m.onclick = null;  // a stray tap outside must not pick anything
    m.querySelector('[data-x]').onclick = closePick;
    m.querySelectorAll('[data-side]').forEach(b => b.onclick = () => {
      const side = b.dataset.side;
      const go = () => T.act('side', { side }, '已选好').then(r => {
        if (!r) return;
        closePick(); lastLock = side; B.lockSide && B.lockSide(side);
      });
      if (side === 'traitor') B.choiceBox('确认你帮叛徒？', '英雄请勿查看。选了就不能改。', '我帮叛徒', '取消', go);
      else B.choiceBox('确认你帮英雄？', '选了就不能改。', '我帮英雄', '取消', go);
    });
    document.body.appendChild(m); pickEl = m;
    paintPick(me.pick);
  }

  return { slotHtml, bind, onView, showPick, closePick };
};
})();
