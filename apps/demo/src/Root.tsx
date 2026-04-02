import React from 'react';
import { Composition } from 'remotion';
import { ContactCreation } from './compositions/ContactCreation';
import { NetworkGraph } from './compositions/NetworkGraph';
import { CommandPalette } from './compositions/CommandPalette';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ContactCreation"
        component={ContactCreation}
        durationInFrames={180}
        fps={30}
        width={1280}
        height={720}
      />
      <Composition
        id="NetworkGraph"
        component={NetworkGraph}
        durationInFrames={240}
        fps={30}
        width={1280}
        height={720}
      />
      <Composition
        id="CommandPalette"
        component={CommandPalette}
        durationInFrames={180}
        fps={30}
        width={1280}
        height={720}
      />
    </>
  );
};
