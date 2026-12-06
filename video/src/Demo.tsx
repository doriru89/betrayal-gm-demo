import React from 'react';
import { AbsoluteFill, OffthreadVideo, Img, Sequence, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { loadFont as loadFell } from '@remotion/google-fonts/IMFellEnglishSC';
import { loadFont as loadSpectral } from '@remotion/google-fonts/Spectral';
import marks from './marks.json';
import tapsGm from './taps-gm.json';
import tapsHero from './taps-hero.json';
import tapsTraitor from './taps-traitor.json';

const { fontFamily: FELL } = loadFell();
const { fontFamily: SPECTRAL } = loadSpectral();
export const FPS = 30;

type Who = 'gm' | 'hero' | 'traitor';
const ALL: Who[] = ['gm', 'hero', 'traitor'];
const TAPS: Record<Who, number[][]> = { gm: tapsGm, hero: tapsHero, traitor: tapsTraitor };
const m = marks as Record<string, number>;
// a segment is a slice of the recordings (seconds; every phone was recorded on the same script clock) played at one speed:
// clicks people need to see run at 1x, transitions faster, results hold at 1x
type Seg = [from: number, to: number, rate: number];
// the card that explains the moment: beside the one phone that matters (covering a dimmed one), or low and wide when all three matter
type Card = { at: number; n: number; title: string; line: string; art: string; who?: 'hero' | 'traitor' };
// cam: the camera leans in on one phone (or between hero and traitor); none = all three
type Cam = { k: Who | 'pair'; y: number; s: number; side: 'left' | 'right' };
type Scene = { segs: Seg[]; lit: Who[]; lit2?: Who[]; lit2At?: number; cam?: Cam; camUntil?: number; cards: Card[] };

const SCENES: Scene[] = [
  { segs: [[m.seat - 0.2, m.seated, 1], [m.seated, m.haunt, 3]], lit: ALL,
    cards: [{ at: 0, n: 1, title: 'Everyone takes a seat', line: 'Each friend joins on their own phone: one is the GM, the others pick a character and a seat.', art: 'table_bg.jpg' }] },
  { segs: [[m.haunt, m.book_open, 3], [m.book_open, m.book_end, 1]], lit: ['hero', 'traitor'], cam: { k: 'pair', y: 0.4, s: 1.25, side: 'right' },
    cards: [{ at: 0, n: 2, title: 'The haunt begins', line: 'One player has secretly turned traitor. Each side reads only its own secret book.', art: 'back_omen.png' }] },
  { segs: [[m.dice - 0.2, m.dice_thrown + 0.3, 1], [m.dice_thrown + 0.3, m.dice_land - 0.3, 2], [m.dice_land - 0.3, m.dice_end, 1]], lit: ALL,
    cards: [{ at: 0, n: 3, title: 'One roll, every phone', line: 'Vivian rolls the dice; all three phones show the same throw.', art: 'back_event.png' }] },
  { segs: [[m.traitor_card, m.traitor_ask, 3], [m.traitor_ask, m.traitor_ask_end - 1.2, 2], [m.traitor_ask_end - 1.2, m.traitor_ask_end, 1]], lit: ['traitor'],
    cam: { k: 'traitor', y: 0.5, s: 1.6, side: 'left' },
    cards: [{ at: 0, n: 4, who: 'traitor', title: 'Plots in private', line: 'Can his Wet Rope drag Vivian into the flood? Only his phone gets the referee’s answer.', art: 'back_item.png' }] },
  { segs: [[m.search, m.take, 1], [m.take, m.take_end, 1]], lit: ['hero'], cam: { k: 'hero', y: 0.3, s: 1.75, side: 'right' },
    cards: [{ at: 0, n: 5, who: 'hero', title: 'Checks her new card', line: 'Not sure what it does, she types its first letters, “oc”, and keeps it.', art: 'back_item.png' }] },
  { segs: [[m.peek - 0.1, m.peek_end, 1]], lit: ['traitor'], cam: { k: 'traitor', y: 0.7, s: 1.65, side: 'left' },
    cards: [{ at: 0, n: 6, who: 'traitor', title: 'Sizes her up', line: 'He taps Vivian’s portrait to check her strength before he attacks.', art: 'back_event.png' }] },
  { segs: [[m.ruling - 0.1, m.silence - 0.1, 1.4], [m.silence - 0.1, m.silence + 1.8, 1], [m.silence + 1.8, m.verdict - 0.1, 3],
      [m.verdict - 0.1, m.verdict + 1, 1], [m.verdict + 1, m.verdict + 3.5, 2], [m.verdict + 3.5, m.end - 0.5, 1]],
    lit: ['hero'], lit2: ALL, lit2At: m.silence - 0.1, cam: { k: 'hero', y: 0.72, s: 1.5, side: 'right' }, camUntil: m.silence - 0.1,
    cards: [
      { at: 0, n: 7, who: 'hero', title: 'Calls a table ruling', line: 'Pulled into the flood, she asks: do I still roll for the water?', art: 'back_omen.png' },
      { at: m.silence - 0.1, n: 7, title: 'Silence on every phone', line: 'The AI referee checks both secret books.', art: 'back_omen.png' },
      { at: m.verdict, n: 7, title: 'One ruling, every phone', line: 'A straight answer that gives away neither side’s secrets.', art: 'back_omen.png' },
    ] },
];
const INTRO = 0.5, OUTRO = 1.2;
const nf = (s: Seg) => Math.round(((s[1] - s[0]) / s[2]) * FPS);
// the cut, flattened: each segment with its scene and its first output frame
const CUT: { seg: Seg; scene: number; start: number }[] = [];
{ let t = Math.round(INTRO * FPS); SCENES.forEach((sc, i) => sc.segs.forEach(seg => { CUT.push({ seg, scene: i, start: t }); t += nf(seg); })); }
const last = CUT[CUT.length - 1];
export const TOTAL = last.start + nf(last.seg) + Math.round(OUTRO * FPS);
// where each step starts in the cut (seconds), for the page's step list
export const STEP_STARTS = SCENES.map((_, i) => +(CUT.find(c => c.scene === i)!.start / FPS).toFixed(2));

// output frame -> scene and the recording time on screen
function at(f: number) {
  if (f < CUT[0].start) return { scene: 0, src: CUT[0].seg[0] };
  for (let i = CUT.length - 1; i >= 0; i--) { const c = CUT[i]; if (f >= c.start) return { scene: c.scene, src: Math.min(c.seg[1], c.seg[0] + ((f - c.start) / FPS) * c.seg[2]) }; }
  return { scene: 0, src: 0 };
}
// recording time -> output frame (null when that moment was cut)
const frameOf = (src: number) => { for (const c of CUT) if (src >= c.seg[0] && src < c.seg[1]) return c.start + ((src - c.seg[0]) / c.seg[2]) * FPS; return null; };
const litAt = (f: number, k: Who) => { const { scene, src } = at(f); const s = SCENES[scene]; return (s.lit2 && src >= (s.lit2At ?? 0) ? s.lit2 : s.lit).includes(k) ? 1 : 0; };
const camOf = (f: number) => { const { scene, src } = at(f); const s = SCENES[scene]; return s.cam && (s.camUntil === undefined || src < s.camUntil) ? s.cam : null; };
const cardAt = (f: number) => { const { scene, src } = at(f); let c = SCENES[scene].cards[0]; SCENES[scene].cards.forEach(x => { if (src >= x.at) c = x; }); return c; };
// changes ease over the last few frames: the share of recent frames already in the new state
const eased = (f: number, n: number, same: (g: number) => number) => { let a = 0; for (let g = f - n + 1; g <= f; g++) a += same(Math.max(0, g)); return a / n; };

const C = { ink: '#0E0C0B', ink2: '#15120f', bone: '#E8E1D5', bone2: '#C9C0B3', muted: '#9A9087', gm: '#D9CBB0', hero: '#8FA8C8', traitor: '#C9786B', blood: '#B5574C' };
const PH_W = 390, PH_H = 844, BEZ = 11, GAP = 34;
export const W = 1400, H = 1080;
const TOP = 18, SCREEN_Y = TOP + 57 + 12 + BEZ;
const PX: Record<Who | 'pair', number> = { gm: 0, hero: 0, traitor: 0, pair: 0 };
{ const left = (W - (3 * (PH_W + BEZ * 2) + 2 * GAP)) / 2; ALL.forEach((k, i) => { PX[k] = left + (PH_W + BEZ * 2) / 2 + i * (PH_W + BEZ * 2 + GAP); }); PX.pair = (PX.hero + PX.traitor) / 2; }
// with a side card, the phone sits off-centre so the card can lie beside it
const camTarget = (f: number) => { const c = camOf(f); if (!c) return [W / 2, H / 2, 1];
  const vx = c.k === 'pair' ? W / 2 : c.side === 'right' ? 470 : W - 470;
  return [PX[c.k] - (vx - W / 2) / c.s, SCREEN_Y + PH_H * c.y, c.s]; };

const PHONES: { k: Who; label: string; sub: string }[] = [
  { k: 'gm', label: 'The GM', sub: 'has read both books' },
  { k: 'hero', label: 'A hero', sub: 'Vivian, Heroes’ book' },
  { k: 'traitor', label: 'The traitor', sub: 'Longfellow, Traitor’s book' },
];

const Phone: React.FC<{ k: Who; f: number; label: string; sub: string }> = ({ k, f, label, sub }) => {
  const lit = eased(f, 8, g => litAt(g, k));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div style={{ textAlign: 'center', opacity: interpolate(lit, [0, 1], [0.45, 1]) }}>
        <div style={{ fontFamily: FELL, fontSize: 30, color: C[k], lineHeight: 1 }}>{label}</div>
        <div style={{ fontFamily: SPECTRAL, fontSize: 17, color: C.muted, marginTop: 5 }}>{sub}</div>
      </div>
      <div style={{ width: PH_W + BEZ * 2, height: PH_H + BEZ * 2, padding: BEZ, borderRadius: 46, background: '#14110f', boxShadow: '0 0 0 1px #3a332d, 0 26px 60px rgba(0,0,0,.7)' }}>
        <div style={{ width: PH_W, height: PH_H, borderRadius: 34, overflow: 'hidden', position: 'relative', background: '#111' }}>
          <Seqs k={k} />
          {TAPS[k].map(([t, x, y], i) => { const fo = frameOf(t); if (fo === null || f < fo || f > fo + 16) return null; const p = (f - fo) / 16, r = 16 + 26 * p;
            return <div key={i} style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%',
              border: '3px solid rgba(232,225,213,.95)', background: `rgba(232,225,213,${0.28 * (1 - p)})`, opacity: 1 - p * p }} />; })}
          <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: interpolate(lit, [0, 1], [0.66, 0]) }} />
        </div>
      </div>
    </div>
  );
};

// every segment plays its own slice of this phone's recording; the intro and outro hold a still frame
const Seqs: React.FC<{ k: Who }> = ({ k }) => {
  const src = staticFile(`${k}.mp4`);
  return (
    <>
      <Sequence durationInFrames={CUT[0].start}><OffthreadVideo src={src} startFrom={Math.round(CUT[0].seg[0] * FPS)} playbackRate={0.0001} muted /></Sequence>
      {CUT.map((c, i) => (
        <Sequence key={i} from={c.start} durationInFrames={nf(c.seg)}>
          <OffthreadVideo src={src} startFrom={Math.round(c.seg[0] * FPS)} playbackRate={c.seg[2]} muted />
        </Sequence>
      ))}
      <Sequence from={last.start + nf(last.seg)}><OffthreadVideo src={src} startFrom={Math.round(last.seg[1] * FPS) - 2} playbackRate={0.0001} muted /></Sequence>
    </>
  );
};

const FACE = { hero: 'vivian_lopez.png', traitor: 'professor_longfellow.png' };
const WHO = { hero: 'Vivian, a hero', traitor: 'Longfellow, the traitor' };
// the side card: the game's own card back as its header, the player's portrait where art meets text
const SideCard: React.FC<{ c: Card; side: 'left' | 'right' }> = ({ c, side }) => (
  <div style={{ position: 'absolute', top: 250, [side === 'right' ? 'left' : 'right']: 820, width: 470, borderRadius: 18, overflow: 'hidden', background: C.ink2,
    transform: `rotate(${side === 'right' ? -1.5 : 1.5}deg)`, boxShadow: '0 40px 80px rgba(0,0,0,.75), 0 0 0 1px #3a332d' } as React.CSSProperties}>
    <div style={{ height: 230, position: 'relative', overflow: 'hidden' }}>
      <Img src={staticFile(`art/${c.art}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 38%' }} />
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(transparent 40%, ${C.ink2})` }} />
    </div>
    {c.who && <Img src={staticFile(`art/${FACE[c.who]}`)} style={{ position: 'absolute', left: 36, top: 180, width: 96, height: 96, borderRadius: '50%', objectFit: 'cover', boxShadow: `0 0 0 3px ${C[c.who]}, 0 0 0 7px ${C.ink2}` }} />}
    <div style={{ padding: c.who ? '66px 38px 34px' : '10px 38px 34px' }}>
      {c.who && <div style={{ fontFamily: FELL, fontSize: 23, color: C[c.who] }}>{WHO[c.who]}</div>}
      <div style={{ fontFamily: FELL, fontSize: 46, lineHeight: 1.1, color: '#f1eadc', margin: '10px 0 14px' }}>{c.title}</div>
      <div style={{ fontFamily: SPECTRAL, fontSize: 27, lineHeight: 1.45, color: C.bone2 }}>{c.line}</div>
      <div style={{ fontFamily: SPECTRAL, fontStyle: 'italic', fontSize: 21, color: C.muted, marginTop: 20 }}>{c.n} of 7</div>
    </div>
  </div>
);
// the low card, when all three phones matter: same parts, laid out wide across the phones' feet
const LowCard: React.FC<{ c: Card }> = ({ c }) => (
  <div style={{ position: 'absolute', left: (W - 900) / 2, bottom: 26, width: 900, height: 150, borderRadius: 16, overflow: 'hidden', background: C.ink2, display: 'flex',
    boxShadow: '0 30px 70px rgba(0,0,0,.8), 0 0 0 1px #3a332d' }}>
    <div style={{ width: 190, position: 'relative', flex: 'none' }}>
      <Img src={staticFile(`art/${c.art}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 38%' }} />
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(90deg, transparent 45%, ${C.ink2})` }} />
    </div>
    <div style={{ padding: '22px 32px 0 18px', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
        <div style={{ fontFamily: FELL, fontSize: 40, lineHeight: 1.1, color: '#f1eadc' }}>{c.title}</div>
        <div style={{ fontFamily: SPECTRAL, fontStyle: 'italic', fontSize: 20, color: C.muted, marginLeft: 'auto' }}>{c.n} of 7</div>
      </div>
      <div style={{ fontFamily: SPECTRAL, fontSize: 25, lineHeight: 1.4, color: C.bone2, marginTop: 8 }}>{c.line}</div>
    </div>
  </div>
);

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  const fade = interpolate(f, [0, 12], [0, 1], { extrapolateRight: 'clamp' }) * interpolate(f, [TOTAL - 18, TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp' });
  // the camera glides between framings: the average of the last 22 frames' targets, averaged once more for a soft start and stop
  const N = 22, avg = (g: number) => { const a = [0, 0, 0]; for (let h = g - N + 1; h <= g; h++) { const c = camTarget(Math.max(0, h)); a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; } return a.map(v => v / N); };
  const cam = [0, 0, 0]; for (let g = f - 7; g <= f; g++) { const c = avg(Math.max(0, g)); cam[0] += c[0] / 8; cam[1] += c[1] / 8; cam[2] += c[2] / 8; }
  const [cx, cy, sc] = cam;
  const card = cardAt(f), cam0 = camOf(f), side = cam0 && cam0.k !== 'pair' ? cam0.side : null;
  const key = card.title + (side || 'low');
  const on = eased(f, 10, g => { const c2 = cardAt(g), k2 = camOf(g); return c2.title + (k2 && k2.k !== 'pair' ? k2.side : 'low') === key ? 1 : 0; });
  return (
    <AbsoluteFill style={{ background: C.ink, backgroundImage: 'radial-gradient(1000px 650px at 50% -10%, rgba(232,225,213,.05), transparent 60%), radial-gradient(900px 600px at 50% 115%, rgba(122,46,42,.18), transparent 60%)', opacity: fade, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: `translate(${W / 2 - sc * cx}px, ${H / 2 - sc * cy}px) scale(${sc})` }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: TOP, display: 'flex', justifyContent: 'center', gap: GAP }}>
          {PHONES.map(p => <Phone key={p.k} k={p.k} f={f} label={p.label} sub={p.sub} />)}
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 0, opacity: on, transform: `translateY(${(1 - on) * 18}px)` }}>
        {side ? <SideCard c={card} side={side} /> : <LowCard c={card} />}
      </div>
    </AbsoluteFill>
  );
};
