import React from 'react';
import { AbsoluteFill, OffthreadVideo, Img, Sequence, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { loadFont as loadFell } from '@remotion/google-fonts/IMFellEnglishSC';
import { loadFont as loadSpectral } from '@remotion/google-fonts/Spectral';
import marks from './marks.json';
import tapsGm from './taps-gm.json';
import tapsHero from './taps-hero.json';
import tapsTraitor from './taps-traitor.json';
import marksCard from './marks-card.json';
import tapsCard from './taps-hero-card.json';
import dragCard from './drag-hero-card.json';

const { fontFamily: FELL } = loadFell();
const { fontFamily: SPECTRAL } = loadSpectral();
export const FPS = 30;
export const W = 1920, H = 1080;

type Who = 'gm' | 'hero' | 'traitor';
const ALL: Who[] = ['gm', 'hero', 'traitor'];
const TAPS: Record<string, number[][]> = { gm: tapsGm, hero: tapsHero, traitor: tapsTraitor, 'hero-card': tapsCard };
const m = marks as Record<string, number>;

// A segment is a slice of the recordings (seconds; every phone was recorded on the same script clock) played at one speed.
// A hold (from === to) freezes that moment for `hold` seconds.
type Seg = [from: number, to: number, rate: number, hold?: number];
// Layout: one phone large on the left with the step reel, or all three phones across the screen with a caption bar.
type Lay = 'three' | Who;
type Bar = { title: string; line: string; art: string };
type Scene = { clip?: string; candle?: { title: string; line: string }; segs: Seg[]; lay: [at: number, lay: Lay][]; tag?: [at: number, text: string][]; bar?: [at: number, bar: Bar][] };

const mc = marksCard as Record<string, number>;
const SCENES: Scene[] = [
  { segs: [[2.3, 3.6, 1], [3.6, 7.6, 1], [7.6, 9.6, 1]],
    lay: [[0, 'three'], [3.45, 'hero'], [7.6, 'three']], tag: [[0, 'Picks Vivian, then seat 3']],
    bar: [[7.6, { title: 'Everyone takes a seat', line: 'Vivian sits down last: her seat fills on the other two phones.', art: 'table.jpg' }]] },
  { segs: [[19.9, 20.6, 1.5], [20.6, 21.9, 1], [21.9, m.dice_land - 0.3, 2], [m.dice_land - 0.3, m.dice_end, 1]],
    lay: [[0, 'three']],
    bar: [[0, { title: 'One roll, every phone', line: 'Vivian rolls once; all three phones play the same throw.', art: 'back_event.png' }]] },
  // recorded on its own (record-card.mjs): Vivian slides the letter bar to O and takes the card
  { clip: 'hero-card', segs: [[1.0, mc.scrub_end + 0.1, 1.4], [mc.scrub_end + 0.1, mc.open - 0.2, 2.2], [mc.open - 0.2, mc.add - 0.1, 1.8], [mc.add - 0.1, mc.add - 0.1, 0, 0.25], [mc.add - 0.1, mc.add + 2, 1.2]],
    lay: [[0, 'hero']], tag: [[0, 'Finds her new card by its first letter']] },
  { segs: [[m.haunt, 11.0, 1.6], [11.0, 13.0, 1], [16.6, 19.0, 1]],
    lay: [[0, 'hero']], tag: [[0, 'Reads the heroes’ book']] },
  // the scene opens on a held frame under candlelight: what the table is arguing about
  { candle: { title: 'The table can’t agree.', line: 'Longfellow dragged Vivian into the flood. Does she still roll for the water?' },
    segs: [[m.ruling - 0.1, m.ruling - 0.1, 0, 3.4], [m.ruling - 0.1, m.silence + 0.1, 1], [m.silence + 0.1, m.silence + 0.7, 1], [m.silence + 0.7, m.silence + 0.7, 0, 0.5], [m.silence + 0.7, m.silence + 1.8, 1], [m.silence + 1.8, m.verdict - 0.1, 3],
      [m.verdict - 0.1, m.verdict + 1, 1], [m.verdict + 1, m.verdict + 3.5, 2], [m.verdict + 3.5, m.verdict + 5.5, 1]],
    lay: [[0, 'hero'], [m.silence - 0.1, 'three']], tag: [[0, 'Pulled into the flood: does she still roll?']],
    bar: [[0, { title: 'Silence on every phone', line: 'Every phone waits while the AI referee checks both secret books.', art: 'back_omen.png' }],
      [m.verdict - 0.1, { title: 'One ruling, every phone', line: 'Vivian asks if she still rolls. The same straight answer reaches all three phones.', art: 'back_omen.png' }]] },
  { segs: [[25.4, m.traitor_ask, 2.5], [m.traitor_ask, m.traitor_ask_end - 1.2, 2], [m.traitor_ask_end - 1.2, m.traitor_ask_end, 1]],
    lay: [[0, 'traitor']], tag: [[0, 'Plotting: can the Wet Rope drag Vivian into the flood?']] },
];
// the reel beside a single phone: one entry per scene
const STEPS: { title: string; what: string; tech: string; art?: string }[] = [
  { title: 'Everyone takes a seat', what: 'One phone is the GM; each player picks a character and the seat they sit in.', tech: 'Each phone is one identity. The server never records who is on which side.' },
  { title: 'One roll, every phone', what: 'Vivian rolls; every phone plays the same throw.', tech: 'Rolled once on the server.' },
  { title: 'Vivian adds a card to her hand', what: 'She slides the letter bar down to O, opens the Oilskin Coat and takes it.', tech: 'Cards in front of each player are shared table state.', art: 'back_item.png' },
  { title: 'She reads her side’s book', what: 'Only the heroes’ book opens on her phone.', tech: 'The server sends one side’s book per request.', art: 'back_omen.png' },
  { title: 'One ruling, every phone', what: 'Pulled into the flood, Vivian asks if she still rolls. One ruling on all three phones.', tech: 'Verdict first, never a quote from either book.' },
  { title: 'The traitor asks in private', what: 'Can the Wet Rope drag Vivian into the flood? Only his phone gets the answer.', tech: 'The referee reads both books but never leaks the other side’s secrets.', art: 'back_item.png' },
];

// the title, its three views and two small lines stay ~3 s together so a first-time viewer can read them all
const INTRO = 4.1, OUTRO = 1.2;
// frames a layout change takes to settle (phones, labels, reel, caption)
const MOVE = 22;
const nf = (s: Seg) => Math.round((s[0] === s[1] ? s[3] ?? 0 : (s[1] - s[0]) / s[2]) * FPS);
const CUT: { seg: Seg; scene: number; start: number }[] = [];
{ let t = Math.round(INTRO * FPS); SCENES.forEach((sc, i) => sc.segs.forEach(seg => { CUT.push({ seg, scene: i, start: t }); t += nf(seg); })); }
const last = CUT[CUT.length - 1];
export const TOTAL = last.start + nf(last.seg) + Math.round(OUTRO * FPS);

// output frame -> scene and the recording time on screen
function at(f: number) {
  if (f < CUT[0].start) return { scene: -1, src: CUT[0].seg[0] };
  for (let i = CUT.length - 1; i >= 0; i--) { const c = CUT[i]; if (f >= c.start) return { scene: c.scene, src: c.seg[0] === c.seg[1] ? c.seg[0] : Math.min(c.seg[1], c.seg[0] + ((f - c.start) / FPS) * c.seg[2]) }; }
  return { scene: 0, src: 0 };
}
// recording time -> output frame (null when that moment was cut)
const fileOf = (scene: number, k: Who) => (k === 'hero' && SCENES[scene].clip) || k;
const frameOf = (src: number, file: string) => { for (const c of CUT) if (c.seg[0] !== c.seg[1] && src >= c.seg[0] && src < c.seg[1] && (SCENES[c.scene].clip ? file === SCENES[c.scene].clip : file !== 'hero-card')) return c.start + ((src - c.seg[0]) / c.seg[2]) * FPS; return null; };
const pick = <T,>(xs: [number, T][] | undefined, src: number) => { if (!xs) return undefined; let v: T | undefined; xs.forEach(([a, x]) => { if (src >= a) v = x; }); return v; };
const layAt = (f: number): Lay | 'title' => { const { scene, src } = at(f); return scene < 0 ? 'title' : pick(SCENES[scene].lay, src)!; };
const sceneAt = (f: number) => Math.max(0, at(f).scene);
// a change eases in over the last n frames: the average of their values, averaged once more for a soft start and stop
const smooth = (f: number, n: number, v: (g: number) => number) => {
  const a = (g: number) => { let s = 0; for (let h = g - n + 1; h <= g; h++) s += v(Math.max(0, h)); return s / n; };
  let s = 0; for (let g = f - 5; g <= f; g++) s += a(Math.max(0, g)); return s / 6;
};

const C = { ink: '#0E0C0B', ink2: '#181513', bone: '#E8E1D5', bone2: '#C9C0B3', muted: '#9A9087', gm: '#D9CBB0', hero: '#8FA8C8', traitor: '#C9786B', blood: '#B5574C', line: 'rgba(232,225,213,.12)' };
const PH_W = 390, PH_H = 844, BEZ = 11, DW = PH_W + BEZ * 2, DH = PH_H + BEZ * 2;
// where each phone sits: in a row of three (big), alone on the left, or hidden in the fog beside its slot
const S3 = 1.15, G3 = 80, X3 = (W - (3 * DW * S3 + 2 * G3)) / 2, Y3 = 78;
const X1 = 230;
const slot = (i: number) => ({ x: X3 + i * (DW * S3 + G3), y: Y3, s: S3 });
const target = (f: number, k: Who) => {
  const l = layAt(f), i = ALL.indexOf(k), sl = slot(i);
  if (l === 'three' || l === 'title') return [sl.x, sl.y, sl.s, 1];
  if (l === k) return [X1, Y3, S3, 1];
  // the others slide off the edge on their own side of the one in focus
  return [i < ALL.indexOf(l) ? -DW * S3 - 120 : W + 120, Y3, S3, 1];
};

const ROLE: Record<Who, { view: string; name: string; face?: string }> = {
  gm: { view: 'Game Master’s view', name: 'reads both books' },
  hero: { view: 'Heroes’ view', name: 'Vivian', face: 'vivian_lopez.png' },
  traitor: { view: 'Traitor’s view', name: 'Longfellow', face: 'professor_longfellow.png' },
};

// every segment plays its own slice of this phone's recording; the intro and outro hold a still frame
const Seqs: React.FC<{ k: Who }> = ({ k }) => {
  const src = staticFile(`${k}.mp4`);
  // a scene recorded on its own plays its clip on its phone; the other phones hold where they last were
  let held = CUT[0].seg[0];
  const play = CUT.map(c => { const f = fileOf(c.scene, k), own = f === k && !SCENES[c.scene].clip;
    if (own) held = c.seg[1] - 0.05;
    return f !== k ? { src: staticFile(`${f}.mp4`), from: c.seg[0], rate: c.seg[0] === c.seg[1] ? 0.0001 : c.seg[2] }
      : own ? { src, from: c.seg[0], rate: c.seg[0] === c.seg[1] ? 0.0001 : c.seg[2] } : { src, from: held, rate: 0.0001 }; });
  return (
    <>
      <Sequence durationInFrames={CUT[0].start}><OffthreadVideo src={src} startFrom={Math.round(CUT[0].seg[0] * FPS)} playbackRate={0.0001} muted /></Sequence>
      {CUT.map((c, i) => (
        <Sequence key={i} from={c.start} durationInFrames={nf(c.seg)}>
          <OffthreadVideo src={play[i].src} startFrom={Math.round(play[i].from * FPS)} playbackRate={play[i].rate} muted />
        </Sequence>
      ))}
      <Sequence from={last.start + nf(last.seg)}><OffthreadVideo src={src} startFrom={Math.round(last.seg[1] * FPS) - 2} playbackRate={0.0001} muted /></Sequence>
    </>
  );
};

// the finger on the letter bar while Vivian slides it (card clip only)
const Finger: React.FC<{ f: number }> = ({ f }) => {
  const { scene, src } = at(f); if (scene < 0 || SCENES[scene].clip !== 'hero-card') return null;
  const d = dragCard as number[][]; if (!d.length || src < d[0][0] || src > d[d.length - 1][0] + 0.25) return null;
  let q = d[0]; for (const x of d) if (x[0] <= src) q = x;
  return <div style={{ position: 'absolute', left: q[1] - 24, top: q[2] - 24, width: 48, height: 48, borderRadius: '50%', border: '3px solid rgba(232,225,213,.95)', background: 'rgba(232,225,213,.25)' }} />;
};

// taps on "Ask the referee" get a bigger answer: an oxblood glow and two rings that spread out
const ASKS: [Who, number, number, number][] = [['hero', 54.755, 55, 808], ['traitor', 29.324, 280, 797]];
const AskPulse: React.FC<{ f: number; fo: number | null; x: number; y: number }> = ({ f, fo, x, y }) => {
  if (fo === null || f < fo || f > fo + 26) return null;
  const p = (f - fo) / 26;
  const ring = (d: number) => { const q = Math.min(1, Math.max(0, (p - d) / (1 - d))); const r = 20 + 110 * (1 - (1 - q) * (1 - q));
    return <div style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${4 - 2 * q}px solid rgba(214,120,104,${1 - q})` }} />; };
  return <>
    <div style={{ position: 'absolute', left: x - 90, top: y - 90, width: 180, height: 180, borderRadius: '50%', background: `radial-gradient(closest-side, rgba(181,87,76,${0.55 * (1 - p)}), transparent)` }} />
    {ring(0)}{ring(0.25)}
  </>;
};

const Phone: React.FC<{ k: Who; f: number; intro: number }> = ({ k, f, intro }) => {
  const [x, y, s, o0] = [0, 1, 2, 3].map(j => smooth(f, MOVE, g => target(g, k)[j]));
  const o = o0 * intro;
  if (o < 0.01) return null;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: DW, height: DH, transformOrigin: '0 0', transform: `scale(${s})`, opacity: o }}>
      <div style={{ width: DW, height: DH, padding: BEZ, boxSizing: 'border-box', borderRadius: 46, background: '#14110f', boxShadow: '0 0 0 1px #3a332d, 0 30px 70px rgba(0,0,0,.75)' }}>
        <div style={{ width: PH_W, height: PH_H, borderRadius: 34, overflow: 'hidden', position: 'relative', background: '#111' }}>
          <Seqs k={k} />
          {(k === 'hero' ? ['hero', 'hero-card'] : [k]).flatMap(file => TAPS[file].map(([t, tx, ty], i) => { const fo = frameOf(t, file); if (fo === null || f < fo || f > fo + 16) return null; const p = (f - fo) / 16, r = 16 + 26 * p;
            return <div key={file + i} style={{ position: 'absolute', left: tx - r, top: ty - r, width: 2 * r, height: 2 * r, borderRadius: '50%',
              border: '3px solid rgba(232,225,213,.95)', background: `rgba(232,225,213,${0.28 * (1 - p)})`, opacity: 1 - p * p }} />; }))}
          {k === 'hero' && <Finger f={f} />}
          {ASKS.filter(a => a[0] === k).map(([, t, tx, ty]) => <AskPulse key={t} f={f} fo={frameOf(t, k)} x={tx} y={ty} />)}
        </div>
      </div>
    </div>
  );
};

// the phone's name above it: its view in the role colour, then the character
const Label: React.FC<{ k: Who; f: number; intro: number; fly: number }> = ({ k, f, intro, fly }) => {
  const [x, y, s, o] = [0, 1, 2, 3].map(j => smooth(f, MOVE, g => target(g, k)[j]));
  const cx = x + (DW * s) / 2, ty = y - 62;
  // in the intro the three views leave the title and settle above their phones
  const i = ALL.indexOf(k), sx = W / 2 + (i - 1) * 470, sy = 640;
  const px = interpolate(fly, [0, 1], [sx, cx]), py = interpolate(fly, [0, 1], [sy, ty]);
  const r = ROLE[k];
  return (
    <div style={{ position: 'absolute', left: px - 300, top: py, width: 600, textAlign: 'center', opacity: o * Math.min(1, intro * 1.6) }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontFamily: FELL, fontSize: 34, color: C[k], lineHeight: 1 }}>
        {r.face && <Img src={staticFile(`art/${r.face}`)} style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', boxShadow: `0 0 0 2px ${C[k]}` }} />}
        <span>{r.view}</span>
        <span style={{ fontFamily: SPECTRAL, fontSize: 21, color: C.muted, marginLeft: 2 }}>{r.name}</span>
      </div>
    </div>
  );
};

// one line under the single phone: why this person is doing this
const Tag: React.FC<{ f: number }> = ({ f }) => {
  const key = (g: number) => { const l = layAt(g); if (l === 'three' || l === 'title') return ''; const { scene, src } = at(g); return pick(SCENES[scene].tag, src) ?? ''; };
  const text = key(f), on = smooth(f, 10, g => (key(g) === text && text ? 1 : 0));
  if (!text || on < 0.01) return null;
  const k = layAt(f) as Who;
  return (
    <div style={{ position: 'absolute', left: 900, top: 948, width: 760, textAlign: 'left', opacity: on, transform: `translateY(${(1 - on) * 12}px)` }}>
      <span style={{ display: 'inline-block', fontFamily: SPECTRAL, fontWeight: 500, fontSize: 25, lineHeight: 1.3, color: C.bone, background: C.ink2, border: `1px solid ${C[k]}`, borderRadius: 3, padding: '9px 18px' }}>{text}</span>
    </div>
  );
};

// the step reel: previous, current, next; the current one centred and open, the others in fog
const Reel: React.FC<{ f: number; show: number }> = ({ f, show }) => {
  const idx = smooth(f, MOVE, sceneAt);
  return (
    <div style={{ position: 'absolute', left: 900, top: 0, width: 900, height: H, opacity: show, WebkitMaskImage: 'linear-gradient(transparent 14%, #000 34%, #000 66%, transparent 86%)', maskImage: 'linear-gradient(transparent 14%, #000 34%, #000 66%, transparent 86%)' }}>
      {STEPS.map((st, i) => {
        const d = i - idx, ad = Math.abs(d); if (ad > 2.2) return null;
        const open = Math.max(0, 1 - ad * 2), y = H / 2 + d * 190 + Math.sign(d) * Math.min(ad, 1) * 120;
        return (
          <div key={i} style={{ position: 'absolute', left: 0, width: 760, top: y, transform: `translateY(-50%) scale(${1 - 0.05 * Math.min(ad, 1)})`, transformOrigin: 'left center',
            opacity: 0.35 + 0.65 * open, border: `1px solid ${open > 0.5 ? 'rgba(181,87,76,.7)' : C.line}`, borderRadius: 12, padding: `22px ${st.art && open > 0 ? 24 + 150 * open : 26}px 22px 26px`,
            background: open > 0.5 ? C.ink2 : 'rgba(24,21,19,.7)', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
              <span style={{ fontFamily: FELL, fontSize: 32, color: C.blood, lineHeight: 1 }}>{i + 1}</span>
              <span style={{ fontFamily: FELL, fontSize: 42, color: '#f1eadc', lineHeight: 1.15 }}>{st.title}</span>
            </div>
            {open > 0 && <div style={{ opacity: open, maxHeight: 400 * open, overflow: 'hidden' }}>
              <div style={{ fontFamily: SPECTRAL, fontSize: 28, lineHeight: 1.45, color: C.bone2, marginTop: 12 }}>{st.what}</div>
              <div style={{ fontFamily: SPECTRAL, fontSize: 24, lineHeight: 1.4, color: C.bone, borderLeft: `3px solid ${C.blood}`, paddingLeft: 14, marginTop: 14 }}>
                <i style={{ color: C.muted }}>Under the hood: </i>{st.tech}</div>
            </div>}
            {st.art && open > 0 && <Img src={staticFile(`art/${st.art}`)} style={{ position: 'absolute', right: -8, top: '50%', width: 140, height: 233, marginTop: -116, borderRadius: 9, objectFit: 'cover',
              boxShadow: '0 0 0 1px #3a332d, 0 18px 40px rgba(0,0,0,.7)', transform: `rotate(${6 * open}deg) translateY(${(1 - open) * 30}px)`, opacity: open }} />}
          </div>
        );
      })}
    </div>
  );
};

// the caption over the phones' empty lower half when all three matter
const CaptionBar: React.FC<{ f: number; show: number }> = ({ f, show }) => {
  const barAt = (g: number) => { const { scene, src } = at(g); return scene < 0 ? undefined : pick(SCENES[scene].bar, src); };
  // while the bar fades out it keeps the caption (and number) it had
  const g0 = barAt(f) ? f : barAt(f - 20) ? f - 20 : f + 20, b = barAt(g0);
  if (!b || show < 0.01) return null;
  const n = sceneAt(g0) + 1, swap = smooth(f, 8, g => (barAt(g)?.title === b.title ? 1 : 0));
  return (
    <div style={{ position: 'absolute', left: (W - 1100) / 2, top: 846 + (1 - show) * 30, width: 1100, height: 170, display: 'flex', gap: 30, alignItems: 'center', opacity: show,
      background: 'rgba(24,21,19,.92)', border: '1px solid rgba(181,87,76,.6)', borderRadius: 12, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.8)' }}>
      <Img src={staticFile(`art/${b.art}`)} style={{ width: 180, height: '100%', objectFit: 'cover', flex: 'none' }} />
      <div style={{ flex: 1, paddingRight: 30, opacity: swap }}>
        <span style={{ fontFamily: FELL, fontSize: 32, color: C.blood, marginRight: 12 }}>{n}</span>
        <span style={{ fontFamily: FELL, fontSize: 42, color: '#f1eadc' }}>{b.title}</span>
        <div style={{ fontFamily: SPECTRAL, fontSize: 27, lineHeight: 1.4, color: C.bone2, marginTop: 8 }}>{b.line}</div>
      </div>
      <span style={{ position: 'absolute', right: 22, top: 16, fontFamily: SPECTRAL, fontStyle: 'italic', fontSize: 21, color: C.muted }}>{n} of {STEPS.length}</span>
    </div>
  );
};

// candlelight: the screen darkens, a warm glow flickers up and the words light one by one
const Candle: React.FC<{ f: number }> = ({ f }) => {
  const i = CUT.findIndex(c => f >= c.start && f < c.start + nf(c.seg)); if (i < 0) return null;
  const c = CUT[i], sc = SCENES[c.scene]; if (!sc.candle || c !== CUT.find(x => x.scene === c.scene)) return null;
  const t = f - c.start, n = nf(c.seg);
  const on = Math.min(1, t / 8, (n - t) / 10);
  const glow = Math.min(1, t / 14) * (0.85 + 0.1 * Math.sin(t / 2.3) + 0.05 * Math.sin(t / 0.9));
  const lit = (text: string, from: number, per: number, style: React.CSSProperties) => (
    <div style={style}>{[...text].map((ch, j) => { const a = Math.max(0, Math.min(1, (t - from - j * per) / 5));
      return <span key={j} style={{ opacity: a, textShadow: `0 0 ${18 * (1 - a) + 6}px rgba(232,185,106,${0.9 * (1 - a) + 0.25})` }}>{ch}</span>; })}</div>);
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: on, background: 'rgba(8,6,5,.94)' }}>
      <div style={{ position: 'absolute', left: W / 2 - 700, top: H / 2 - 420, width: 1400, height: 840, borderRadius: '50%', opacity: glow,
        background: 'radial-gradient(closest-side, rgba(232,185,106,.22), rgba(181,87,76,.08) 55%, transparent)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 410, textAlign: 'center' }}>
        {lit(sc.candle.title, 6, 0.9, { fontFamily: FELL, fontSize: 96, color: '#f1eadc', lineHeight: 1.1 })}
        {lit(sc.candle.line, 26, 0.55, { fontFamily: SPECTRAL, fontSize: 36, color: C.bone2, marginTop: 26 })}
      </div>
    </div>
  );
};

const Fog: React.FC<{ f: number }> = ({ f }) => {
  const bank = (b: number, op: number, top: boolean, dx: number): React.CSSProperties => ({ position: 'absolute', left: '-20%', width: '140%', height: top ? '38%' : '50%', [top ? 'top' : 'bottom']: top ? '-20%' : '-14%',
    filter: 'blur(46px)', opacity: op, transform: `translateX(${Math.sin((f + b) / 160) * dx}px)`,
    background: 'radial-gradient(40% 60% at 20% 60%,#9aa3a8,transparent 70%),radial-gradient(35% 50% at 60% 70%,#7f878c,transparent 70%),radial-gradient(30% 45% at 90% 55%,#a9b0b3,transparent 70%)' });
  return <><div style={bank(0, 0.22, false, 60)} /><div style={bank(300, 0.1, true, 40)} /></>;
};

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  const fade = interpolate(f, [0, 10], [0, 1], { extrapolateRight: 'clamp' }) * interpolate(f, [TOTAL - 18, TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp' });
  // intro: the title holds, then breaks into the three views, which settle above their phones
  const t0 = Math.round(INTRO * FPS);
  const title = interpolate(f, [4, 16, 76, 90], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const views = interpolate(f, [10, 20], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fly = interpolate(f, [82, 112], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: t => t * t * (3 - 2 * t) });
  const notes = interpolate(f, [16, 28], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const phonesIn = interpolate(f, [90, 120], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const three = smooth(f, MOVE, g => (layAt(g) === 'three' ? 1 : 0));
  const one = smooth(f, MOVE, g => { const l = layAt(g); return l !== 'three' && l !== 'title' ? 1 : 0; });
  return (
    <AbsoluteFill style={{ background: C.ink, backgroundImage: 'radial-gradient(1300px 700px at 50% -10%, rgba(232,225,213,.05), transparent 60%), radial-gradient(1200px 650px at 50% 115%, rgba(122,46,42,.2), transparent 60%)', opacity: fade, overflow: 'hidden' }}>
      <Fog f={f} />
      <Reel f={f} show={one} />
      {ALL.map(k => <Phone key={k} k={k} f={f} intro={phonesIn} />)}
      {ALL.map(k => <Label key={k} k={k} f={f} intro={f < t0 ? views : 1} fly={fly} />)}
      <Tag f={f} />
      <CaptionBar f={f} show={three * (f < t0 ? 0 : 1)} />
      <Candle f={f} />
      {title > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: 420, textAlign: 'center', opacity: title, transform: `translateY(${(1 - title) * 14}px)` }}>
        <div style={{ fontFamily: FELL, fontSize: 104, color: '#f1eadc', lineHeight: 1.05 }}>Each phone is one identity.</div>
      </div>}
      {title > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: 730, textAlign: 'center', opacity: Math.min(title, notes), fontFamily: SPECTRAL, fontSize: 28, lineHeight: 1.6, color: C.bone2 }}>
        <div>Friends’ phones join one room on the host’s Mac, over home Wi-Fi.</div>
        <div>Each phone keeps its own seat and asks only for its own side’s book.</div>
      </div>}
    </AbsoluteFill>
  );
};
