import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile} from 'remotion';
import {FONT_CSS, S} from './kit';

export type SceneDef = {voice: string; secs: number; Comp: React.FC};
export const startsOf = (scenes: SceneDef[]) => scenes.reduce<number[]>((a, s, i) => [...a, (a[i] ?? 0) + S(s.secs)], [0]);
// Cada cena toca a própria locução (0,3 s depois do início). Fundo preto evita flash entre os cortes.
export const makeReel = (scenes: SceneDef[], voiceDir: string): React.FC => () => {
  const starts = startsOf(scenes);
  return (
    <AbsoluteFill style={{background: '#0F1B3D'}}>
      <style>{FONT_CSS}</style>
      {scenes.map(({voice, secs, Comp}, i) => (
        <Sequence key={voice} from={starts[i]} durationInFrames={S(secs)}>
          <Comp />
          <Sequence from={S(0.3)}><Audio src={staticFile(`${voiceDir}/${voice}.mp3`)} /></Sequence>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
