import React from 'react';
import {Composition} from 'remotion';
import {ReelQua, TOTAL_QUA} from './ReelQua';
import {ReelSex, TOTAL_SEX} from './ReelSex';
export const Root: React.FC = () => (
  <>
    <Composition id="ReelQua" component={ReelQua} durationInFrames={TOTAL_QUA} fps={30} width={1080} height={1920} />
    <Composition id="ReelSex" component={ReelSex} durationInFrames={TOTAL_SEX} fps={30} width={1080} height={1920} />
  </>
);
