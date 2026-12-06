import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame, interpolate, Easing } from 'remotion';
import { loadFont as loadFell } from '@remotion/google-fonts/IMFellEnglishSC';
import { loadFont as loadFellItalic } from '@remotion/google-fonts/IMFellEnglish';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import marks from './marks.json';

const { fontFamily: FELL } = loadFell();
const { fontFamily: FELL_I } = loadFellItalic();
const { fontFamily: INTER } = loadInter();
export const FPS = 30;

type Who = 'gm' | 'hero' | 'traitor';
type Scene = { from: number; to: number; rate: number; n: string; title: string; sub: string; phases?: { at: number; sub: string }[]; lit: Who[]; lit2?: Who[]; at?: number; tags?: Partial<Record<Who, string>>; tagAt?: number };
const m = marks as Record<string, number>;
// source ranges (seconds in the recordings); every phone was recorded on the same script clock
export const SCENES: Scene[] = [
  { from: m.seat - 0.2, to: m.haunt, rate: 1.5, n: '1', title: 'Everyone takes a seat', sub: 'One phone becomes the GM; each player picks a character and a seat.', lit: ['gm', 'hero', 'traitor'] },
  { from: m.haunt, to: m.haunt_end, rate: 1.1, n: '2', title: 'The haunt begins', sub: 'The table picks the haunt; each player opens only their own side’s book.', phases: [{ at: 0.42, sub: 'The traitor confirms before the book opens. The heroes’ phones never receive the traitor’s book, and the other way round.' }], lit: ['hero', 'traitor'], tags: { hero: 'Heroes’ book only', traitor: 'Traitor’s book only' }, tagAt: 0.25 },
  { from: m.dice - 0.3, to: m.traitor_card - 0.4, rate: 1, n: '3', title: 'One roll, every phone', sub: 'The dice are rolled once for the table; every phone plays the same throw.', lit: ['gm', 'hero', 'traitor'], tags: { gm: 'Same throw', hero: 'Same throw', traitor: 'Same throw' }, tagAt: 0.55 },
  { from: m.traitor_card, to: m.traitor_ask_end, rate: 1.9, n: '4', title: 'The traitor checks a card and asks privately', sub: 'Only the traitor sees the answer, and it keeps the heroes’ secrets.', lit: ['traitor'], tags: { traitor: 'Only this phone gets the answer' }, tagAt: 0.4 },
  { from: m.ruling - 0.2, to: m.ruling_end - 0.8, rate: 1, n: '5', title: 'A hero calls a table ruling', sub: 'The hero disputes it: does she still roll for the water after being pulled in?', phases: [{ at: 0.14, sub: '“Silence!” on every phone while the referee checks both books.' }, { at: 0.42, sub: 'One ruling for the whole table: a direct verdict and its basis, quoting neither book.' }], lit: ['hero'], lit2: ['gm', 'hero', 'traitor'], at: 0.14, tags: { gm: 'Same ruling', hero: 'Same ruling', traitor: 'Same ruling' }, tagAt: 0.45 },
  { from: m.search, to: m.peek, rate: 1.3, n: '6', title: 'Search a card, take it', sub: 'The hero types the initials “oc” and puts the Oilskin Coat in front of her seat.', lit: ['hero'], tags: { hero: 'Oilskin Coat → in front of Vivian' }, tagAt: 0.75 },
  { from: m.peek, to: m.end, rate: 1, n: '7', title: 'Across the table', sub: 'The traitor taps the hero’s portrait and sees her traits and cards.', lit: ['traitor'], tags: { traitor: 'Vivian’s traits and cards' }, tagAt: 0.35 },
];
const INTRO = 1.8, OUTRO = 1.5;
const len = (s: Scene) => Math.round(((s.to - s.from) / s.rate) * FPS);
export const TOTAL = Math.round(INTRO * FPS) + SCENES.reduce((a, s) => a + len(s), 0) + Math.round(OUTRO * FPS);

const C = { ink: '#0d0b0a', paper: '#e9dcc0', paper2: '#cbb894', brass: '#c9a35a', muted: '#9c8f7a', blood: '#8e2b23' };
const DAMASK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='160' viewBox='0 0 120 160'%3E%3Cg fill='none' stroke='%23c9a35a' stroke-opacity='.07' stroke-width='1.2'%3E%3Cpath d='M60 10c18 18 18 42 0 60c-18-18-18-42 0-60z'/%3E%3Cpath d='M60 90c18 18 18 42 0 60c-18-18-18-42 0-60z'/%3E%3Cpath d='M0 80c18-18 42-18 60 0c-18 18-42 18-60 0zM60 80c18-18 42-18 60 0c-18 18-42 18-60 0z'/%3E%3Ccircle cx='60' cy='80' r='4'/%3E%3C/g%3E%3C/svg%3E\")";

const PH_W = 390, PH_H = 844, BEZ = 12, GAP = 34;
const PHONES: { k: Who; label: string; sub: string }[] = [
  { k: 'gm', label: 'The GM', sub: 'has read both books' },
  { k: 'hero', label: 'A hero', sub: 'Vivian · Heroes’ book' },
  { k: 'traitor', label: 'The traitor', sub: 'Longfellow · Traitor’s book' },
];

// which scene is on screen, and how far into it
function sceneAt(f: number) {
  let t = f - Math.round(INTRO * FPS);
  if (t < 0) return { i: -1, t };
  for (let i = 0; i < SCENES.length; i++) { const l = len(SCENES[i]); if (t < l) return { i, t }; t -= l; }
  return { i: SCENES.length, t };
}

const Phone: React.FC<{ k: Who; lit: number; label: string; sub: string; tag?: string; tagOn: number }> = ({ k, lit, label, sub, tag, tagOn }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
    <div style={{ textAlign: 'center', opacity: interpolate(lit, [0, 1], [0.45, 1]) }}>
      <div style={{ fontFamily: FELL, fontSize: 30, color: '#f3e7cc', lineHeight: 1 }}>{label}</div>
      <div style={{ fontFamily: INTER, fontSize: 15, color: C.muted, marginTop: 4 }}>{sub}</div>
    </div>
    <div style={{
      width: PH_W + BEZ * 2, height: PH_H + BEZ * 2, padding: BEZ, borderRadius: 46, position: 'relative',
      background: 'linear-gradient(145deg,#2a231d,#0e0b09)',
      boxShadow: '0 0 0 1px #3d3227, 0 26px 60px rgba(0,0,0,.7)',
    }}>
      <div style={{ width: PH_W, height: PH_H, borderRadius: 34, overflow: 'hidden', position: 'relative', background: '#111' }}>
        <Seqs k={k} />
        <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: interpolate(lit, [0, 1], [0.6, 0]) }} />
      </div>
    </div>
    <div style={{ height: 40, display: 'flex', alignItems: 'center' }}>
      {tag && <div style={{ opacity: tagOn, transform: `translateY(${(1 - tagOn) * 10}px)`, fontFamily: INTER, fontWeight: 600, fontSize: 17, color: '#1b140c', background: '#d9b56a', borderRadius: 999, padding: '7px 16px', boxShadow: '0 6px 20px rgba(0,0,0,.5)' }}>{tag}</div>}
    </div>
  </div>
);

// each scene plays its own slice of this phone's recording; the intro and outro hold a still frame
const Seqs: React.FC<{ k: Who }> = ({ k }) => {
  let at = Math.round(INTRO * FPS);
  const src = staticFile(`${k}.mp4`);
  const last = SCENES[SCENES.length - 1];
  return (
    <>
      <Sequence durationInFrames={at}><OffthreadVideo src={src} startFrom={Math.round(SCENES[0].from * FPS)} playbackRate={0.0001} muted /></Sequence>
      {SCENES.map((s, i) => { const from = at; at += len(s); return (
        <Sequence key={i} from={from} durationInFrames={len(s)}>
          <OffthreadVideo src={src} startFrom={Math.round(s.from * FPS)} playbackRate={s.rate} muted />
        </Sequence>
      ); })}
      <Sequence from={at}><OffthreadVideo src={src} startFrom={Math.round(last.to * FPS) - 2} playbackRate={0.0001} muted /></Sequence>
    </>
  );
};

// the caption under the step title can change partway through a step (phases)
const Sub: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const ps = [{ at: 0, sub: s.sub }, ...(s.phases || [])];
  let k = 0; ps.forEach((p, i) => { if (t >= p.at * len(s)) k = i; });
  const o = interpolate(t - ps[k].at * len(s), [0, 8], [k ? 0 : 1, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ fontFamily: INTER, fontSize: 21, lineHeight: 1.5, color: C.paper2, marginTop: 16, opacity: o, minHeight: 96 }}>{ps[k].sub}</div>;
};

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  const { i, t } = sceneAt(f);
  const s = i >= 0 && i < SCENES.length ? SCENES[i] : null;
  // highlight: ease in over 8 frames at each scene start
  const prev = i > 0 && i <= SCENES.length ? SCENES[i - 1] : null;
  const ease = interpolate(t, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
  const litOf = (k: Who) => {
    if (!s) return 1;
    const litSet = (x: Scene, tt: number) => (x.lit2 && tt >= (x.at || 0) * len(x) ? x.lit2 : x.lit);
    const endSet = (x: Scene) => x.lit2 || x.lit;
    if (s.lit2 && t >= (s.at || 0) * len(s)) {
      const t2 = t - Math.round((s.at || 0) * len(s));
      const e2 = interpolate(t2, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
      const b0 = s.lit.includes(k) ? 1 : 0, n0 = s.lit2.includes(k) ? 1 : 0;
      return b0 + (n0 - b0) * e2;
    }
    const now = litSet(s, t).includes(k) ? 1 : 0, before = prev ? (endSet(prev).includes(k) ? 1 : 0) : 1;
    return before + (now - before) * ease;
  };
  const capIn = interpolate(t, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeIn = interpolate(f, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(f, [TOTAL - 20, TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ background: C.ink, backgroundImage: `radial-gradient(900px 600px at 70% 0%, rgba(201,163,90,.12), transparent 60%), radial-gradient(900px 700px at 20% 110%, rgba(142,43,35,.18), transparent 60%), ${DAMASK}`, opacity: fadeIn * fadeOut }}>
      {/* left column: the game, the app, the step */}
      <div style={{ position: 'absolute', left: 70, top: 92, width: 470 }}>
        <div style={{ fontFamily: INTER, fontSize: 14, letterSpacing: '.3em', textTransform: 'uppercase', color: C.brass }}>A table referee for game night</div>
        <div style={{ fontFamily: FELL, fontSize: 70, color: '#f3e7cc', lineHeight: 1, whiteSpace: 'nowrap', marginTop: 14, textShadow: '0 0 30px rgba(255,190,110,.18)' }}>Betrayal GM</div>
        <div style={{ fontFamily: FELL_I, fontStyle: 'italic', fontSize: 25, lineHeight: 1.4, color: C.paper2, marginTop: 18 }}>
          In <i>Betrayal at House on the Hill</i>, one friend turns traitor halfway through, and each side plays from a secret book.
        </div>
        <div style={{ fontFamily: INTER, fontSize: 19, lineHeight: 1.5, color: C.paper, marginTop: 16 }}>
          Betrayal GM gives the table one AI referee that has read both books, and gives each phone only its own side.
        </div>
        <div style={{ height: 1, background: 'linear-gradient(90deg, #8d6d34, transparent)', margin: '34px 0 30px' }} />
        {s && (
          <div style={{ opacity: capIn, transform: `translateY(${(1 - capIn) * 14}px)` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 52, height: 52, borderRadius: '50%', border: `1.5px solid ${C.brass}`, color: C.brass, fontFamily: FELL, fontSize: 28, display: 'grid', placeItems: 'center' }}>{s.n}</div>
              <div style={{ fontFamily: FELL, fontSize: 40, color: '#f3e7cc', lineHeight: 1.05 }}>{s.title}</div>
            </div>
            <Sub s={s} t={t} />
          </div>
        )}
        {!s && i < 0 && (
          <div style={{ fontFamily: INTER, fontSize: 19, color: C.muted, opacity: interpolate(f, [10, 30], [0, 1], { extrapolateRight: 'clamp' }) }}>Three phones at one table: the GM, a hero and the traitor.</div>
        )}
      </div>
      {/* the three phones */}
      <div style={{ position: 'absolute', right: 56, top: 22, display: 'flex', gap: GAP }}>
        {PHONES.map(p => <Phone key={p.k} k={p.k} lit={litOf(p.k)} label={p.label} sub={p.sub} tag={s && s.tags ? s.tags[p.k] : undefined} tagOn={s ? interpolate(t, [(s.tagAt || 0) * len(s), (s.tagAt || 0) * len(s) + 9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0} />)}
      </div>
      <div style={{ position: 'absolute', left: 70, bottom: 46, width: 470, fontFamily: INTER, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        Sample haunt and cards written for this demo; no official game material.
      </div>
    </AbsoluteFill>
  );
};
