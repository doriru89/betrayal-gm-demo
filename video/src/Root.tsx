import React from 'react';
import { Composition } from 'remotion';
import { Demo, TOTAL, FPS } from './Demo';
export const Root: React.FC = () => (
  <Composition id="Demo" component={Demo} durationInFrames={TOTAL} fps={FPS} width={1400} height={1040} />
);
