import React from 'react';
import { Composition } from 'remotion';
import { Demo, TOTAL, FPS, W, H } from './Demo';
export const Root: React.FC = () => (
  <Composition id="Demo" component={Demo} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />
);
