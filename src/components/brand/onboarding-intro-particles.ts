import { seeded } from '@/lib/seeded-random';

import { TAU } from './onboarding-intro-math';

const rs = seeded(17);

export const STREAKS = Array.from({ length: 170 }, () => {
  const dur = 0.32 + rs() * 0.45;
  return {
    ang: rs() * TAU,
    t0: 0.35 + rs() * (1.52 - 0.35 - dur),
    dur,
    far: 0.75 + rs() * 0.55,
    len: 0.08 + rs() * 0.28,
    w: 0.6 + rs() * 1.8,
    hue: rs()
  };
});

const rp = seeded(29);

const GLYPHS = ['+', '−', '·', '±', '+', '−'];

export const SPARKS = Array.from({ length: 280 }, () => {
  const pick = rp();
  let ang: number;
  let curl: number;
  if (pick < 0.36) {
    ang = Math.PI + 0.3 + (rp() - 0.5) * 0.9;
    curl = 0.9;
  } else if (pick < 0.72) {
    ang = -0.3 + (rp() - 0.5) * 0.9;
    curl = -0.9;
  } else if (pick < 0.86) {
    ang = Math.PI / 2 + (rp() - 0.5) * 1.1;
    curl = 0;
  } else {
    ang = rp() * TAU;
    curl = (rp() - 0.5) * 0.6;
  }
  return {
    ang,
    curl: curl * (0.4 + rp() * 0.8),
    t0: 1.5 + rp() * 0.22,
    v: 0.25 + rp() * 0.6,
    life: 0.8 + rp() * 1.1,
    g: GLYPHS[(rp() * GLYPHS.length) | 0],
    size: 9 + rp() * 15,
    hue: rp(),
    hot: rp() < 0.18,
    spin: (rp() - 0.5) * 4
  };
});
