import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { loadFont as loadFell } from '@remotion/google-fonts/IMFellEnglishSC';
import { loadFont as loadSpectral } from '@remotion/google-fonts/Spectral';
import marks from './marks.json';

const { fontFamily: FELL } = loadFell();
const { fontFamily: SPECTRAL } = loadSpectral();
export const FPS = 30;

type Who = 'gm' | 'hero' | 'traitor';
const ALL: Who[] = ['gm', 'hero', 'traitor'];
const m = marks as Record<string, number>;
// a segment is a slice of the recordings (seconds; every phone was recorded on the same script clock) played at one speed:
// clicks people need to see run at 1x, transitions faster, results hold at 1x
type Seg = [from: number, to: number, rate: number];
type Tags = Partial<Record<Who, string>>;
type Scene = { segs: Seg[]; lit: Who[]; lit2?: Who[]; lit2At?: number; tags: Tags; tagAt: number; tags2?: Tags; tags2At?: number };
const every = (t: string): Tags => ({ gm: t, hero: t, traitor: t });

export const SCENES: Scene[] = [
  { segs: [[m.seat - 0.2, m.seated, 1], [m.seated, m.haunt, 3]], lit: ALL,
    tags: { gm: 'Joins as the GM', hero: 'Picks Vivian, seat 3', traitor: 'Picks Longfellow, seat 6' }, tagAt: m.seat + 0.6 },
  { segs: [[m.haunt, m.book_open, 3], [m.book_open, m.book_end, 1]], lit: ['hero', 'traitor'],
    tags: { hero: 'Heroes’ book only', traitor: 'Traitor’s book only' }, tagAt: m.book_open },
  { segs: [[m.dice - 0.2, m.dice_thrown + 0.3, 1], [m.dice_thrown + 0.3, m.dice_land - 0.3, 2], [m.dice_land - 0.3, m.dice_end, 1]], lit: ALL,
    tags: every('Same throw'), tagAt: m.dice_land - 0.3 },
  { segs: [[m.traitor_card, m.traitor_ask, 3], [m.traitor_ask, m.traitor_ask_end - 1.2, 2], [m.traitor_ask_end - 1.2, m.traitor_ask_end, 1]], lit: ['traitor'],
    tags: { traitor: 'Plotting: can the Wet Rope drag Vivian into the flood?', gm: 'Nothing on this phone', hero: 'Nothing on this phone' }, tagAt: m.traitor_ask },
  { segs: [[m.search, m.take, 1.5], [m.take, m.take_end, 1]], lit: ['hero'],
    tags: { hero: 'Not sure what her new card does: finds it by initials, keeps it' }, tagAt: m.search + 0.2 },
  { segs: [[m.peek - 0.1, m.peek_end, 1]], lit: ['traitor'],
    tags: { traitor: 'Sizing Vivian up before he attacks' }, tagAt: m.peek + 0.2 },
  { segs: [[m.ruling - 0.1, m.silence - 0.1, 2.5], [m.silence - 0.1, m.silence + 1.6, 1], [m.silence + 1.6, m.verdict - 0.1, 3],
      [m.verdict - 0.1, m.verdict + 1, 1], [m.verdict + 1, m.verdict + 3.5, 2], [m.verdict + 3.5, m.end, 1]],
    lit: ['hero'], lit2: ALL, lit2At: m.silence - 0.1,
    tags: { hero: 'Pulled into the flood: does she still roll?' }, tagAt: m.ruling, tags2: every('Same ruling on every phone'), tags2At: m.verdict },
];
const INTRO = 0.5, OUTRO = 1.2;
const nf = (s: Seg) => Math.round(((s[1] - s[0]) / s[2]) * FPS);
// the cut, flattened: each segment with its scene and its first output frame
const CUT: { seg: Seg; scene: number; start: number }[] = [];
{ let at = Math.round(INTRO * FPS); SCENES.forEach((sc, i) => sc.segs.forEach(seg => { CUT.push({ seg, scene: i, start: at }); at += nf(seg); })); }
const last = CUT[CUT.length - 1];
export const TOTAL = last.start + nf(last.seg) + Math.round(OUTRO * FPS);

// output frame -> scene and the recording time on screen
function at(f: number) {
  if (f < CUT[0].start) return { scene: 0, src: CUT[0].seg[0] };
  for (let i = CUT.length - 1; i >= 0; i--) {
    const c = CUT[i];
    if (f >= c.start) return { scene: c.scene, src: Math.min(c.seg[1], c.seg[0] + ((f - c.start) / FPS) * c.seg[2]) };
  }
  return { scene: 0, src: 0 };
}
const litAt = (f: number, k: Who) => { const { scene, src } = at(f); const s = SCENES[scene];
  return (s.lit2 && src >= (s.lit2At ?? 0) ? s.lit2 : s.lit).includes(k) ? 1 : 0; };
const tagAt = (f: number, k: Who) => { const { scene, src } = at(f); const s = SCENES[scene];
  if (s.tags2 && src >= (s.tags2At ?? 0)) return s.tags2[k]; return src >= s.tagAt ? s.tags[k] : undefined; };
// changes ease over the last few frames: the share of recent frames already in the new state
const eased = (f: number, n: number, same: (g: number) => number) => { let a = 0; for (let g = f - n + 1; g <= f; g++) a += same(Math.max(0, g)); return a / n; };

const C = { ink: '#0E0C0B', ink2: '#181513', bone: '#E8E1D5', muted: '#9A9087', gm: '#D9CBB0', hero: '#8FA8C8', traitor: '#C9786B' };
const PH_W = 390, PH_H = 844, BEZ = 11, GAP = 34;
const PHONES: { k: Who; label: string; sub: string }[] = [
  { k: 'gm', label: 'The GM', sub: 'has read both books' },
  { k: 'hero', label: 'A hero', sub: 'Vivian, Heroes’ book' },
  { k: 'traitor', label: 'The traitor', sub: 'Longfellow, Traitor’s book' },
];

const Phone: React.FC<{ k: Who; f: number; label: string; sub: string }> = ({ k, f, label, sub }) => {
  const lit = eased(f, 8, g => litAt(g, k));
  const tag = tagAt(f, k);
  const tagOn = tag ? eased(f, 9, g => (tagAt(g, k) === tag ? 1 : 0)) : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div style={{ textAlign: 'center', opacity: interpolate(lit, [0, 1], [0.45, 1]) }}>
        <div style={{ fontFamily: FELL, fontSize: 30, color: C[k], lineHeight: 1 }}>{label}</div>
        <div style={{ fontFamily: SPECTRAL, fontSize: 17, color: C.muted, marginTop: 5 }}>{sub}</div>
      </div>
      <div style={{ width: PH_W + BEZ * 2, height: PH_H + BEZ * 2, padding: BEZ, borderRadius: 46, background: '#14110f', boxShadow: '0 0 0 1px #3a332d, 0 26px 60px rgba(0,0,0,.7)' }}>
        <div style={{ width: PH_W, height: PH_H, borderRadius: 34, overflow: 'hidden', position: 'relative', background: '#111' }}>
          <Seqs k={k} />
          <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: interpolate(lit, [0, 1], [0.62, 0]) }} />
        </div>
      </div>
      <div style={{ height: 70, width: PH_W + 10, display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
        {tag && <div style={{ opacity: tagOn, transform: `translateY(${(1 - tagOn) * 8}px)`, fontFamily: SPECTRAL, fontWeight: 500, fontSize: 19, lineHeight: 1.3, textAlign: 'center',
          color: C.bone, background: C.ink2, border: `1px solid ${C[k]}`, borderRadius: 3, padding: '7px 14px', maxWidth: PH_W }}>{tag}</div>}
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

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  const fade = interpolate(f, [0, 12], [0, 1], { extrapolateRight: 'clamp' }) * interpolate(f, [TOTAL - 18, TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ background: C.ink, backgroundImage: 'radial-gradient(1000px 650px at 50% -10%, rgba(232,225,213,.05), transparent 60%), radial-gradient(900px 600px at 50% 115%, rgba(122,46,42,.18), transparent 60%)', opacity: fade }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 18, display: 'flex', justifyContent: 'center', gap: GAP }}>
        {PHONES.map(p => <Phone key={p.k} k={p.k} f={f} label={p.label} sub={p.sub} />)}
      </div>
    </AbsoluteFill>
  );
};
