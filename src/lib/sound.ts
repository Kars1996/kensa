/** What can make a sound. Each event has its own default voice, so they tell apart by ear. */
export const SOUND_EVENTS = [
  'review',
  'rereview',
  'mention',
  'comments',
  'approved',
  'changes',
  'pipelinePassed',
  'pipelineFailed',
  'merged',
  'push',
  'snooze'
] as const;
export type SoundEvent = (typeof SOUND_EVENTS)[number];

/** The four events that also have a pop-up and a red dot. The matrix on the page holds their switch. */
export const MATRIX_EVENTS = ['review', 'rereview', 'mention', 'comments'] as const;

/** Events that were silent before sounds grew. They default to on, since nothing else tells the user. */
export const SOUND_DEFAULT_ON: Record<SoundEvent, boolean> = {
  review: false,
  rereview: false,
  mention: false,
  comments: false,
  approved: true,
  changes: true,
  pipelinePassed: true,
  pipelineFailed: true,
  merged: true,
  push: true,
  snooze: true
};

export const SOUND_VOICES = [
  'soft',
  'bell',
  'pop',
  'ping',
  'double',
  'call',
  'rise',
  'knock',
  'drop',
  'fanfare',
  'glide',
  'tick'
] as const;
export type SoundVoice = (typeof SOUND_VOICES)[number];

export const DEFAULT_VOICES: Record<SoundEvent, SoundVoice> = {
  review: 'soft',
  rereview: 'bell',
  mention: 'call',
  comments: 'double',
  approved: 'rise',
  changes: 'knock',
  pipelinePassed: 'ping',
  pipelineFailed: 'drop',
  merged: 'fanfare',
  push: 'pop',
  snooze: 'glide'
};

// One note: start in seconds, length in seconds, frequency in Hz, and optionally the wave, a
// frequency to glide to, and a loudness from 0 to 1. Every voice stays under 0.8 seconds.
type Note = {
  at: number;
  length: number;
  hz: number;
  wave?: OscillatorType;
  to?: number;
  level?: number;
};

const VOICES: Record<SoundVoice, Note[]> = {
  soft: [
    { at: 0, length: 0.18, hz: 523.25 },
    { at: 0.12, length: 0.28, hz: 659.25 }
  ],
  bell: [
    { at: 0, length: 0.5, hz: 880 },
    { at: 0, length: 0.35, hz: 1318.5 }
  ],
  pop: [{ at: 0, length: 0.07, hz: 440 }],
  ping: [{ at: 0, length: 0.32, hz: 1174.66, level: 0.8 }],
  double: [
    { at: 0, length: 0.09, hz: 783.99, wave: 'triangle' },
    { at: 0.11, length: 0.14, hz: 783.99, wave: 'triangle' }
  ],
  call: [
    { at: 0, length: 0.12, hz: 659.25, wave: 'triangle' },
    { at: 0.1, length: 0.34, hz: 987.77, wave: 'triangle' }
  ],
  rise: [
    { at: 0, length: 0.14, hz: 523.25 },
    { at: 0.09, length: 0.14, hz: 659.25 },
    { at: 0.18, length: 0.3, hz: 783.99 }
  ],
  knock: [
    { at: 0, length: 0.09, hz: 196, wave: 'triangle', level: 1.1 },
    { at: 0.13, length: 0.12, hz: 174.61, wave: 'triangle', level: 1.1 }
  ],
  drop: [
    { at: 0, length: 0.16, hz: 392, wave: 'triangle' },
    { at: 0.12, length: 0.34, hz: 311.13, wave: 'triangle' }
  ],
  fanfare: [
    { at: 0, length: 0.5, hz: 523.25, level: 0.7 },
    { at: 0.07, length: 0.45, hz: 659.25, level: 0.7 },
    { at: 0.14, length: 0.4, hz: 783.99, level: 0.7 },
    { at: 0.22, length: 0.5, hz: 1046.5, level: 0.7 }
  ],
  glide: [{ at: 0, length: 0.26, hz: 740, to: 392, wave: 'triangle' }],
  tick: [{ at: 0, length: 0.035, hz: 1800, level: 0.7 }]
};

const PEAK = 0.18;

let context: AudioContext | null = null;

/** The volume setting, 0 to 100, as a gain. A curve makes the low end of the slider usable. */
export const volumeGain = (volume: number) => (Math.max(0, Math.min(100, volume)) / 100) ** 2;

/** Play one voice, made in the browser, so no sound files ship with the app. */
export function playSound(voice: SoundVoice, volume = 70) {
  const master = volumeGain(volume);
  if (master === 0) return;
  try {
    context ??= new AudioContext();
    const start = context.currentTime;
    const out = context.createGain();
    out.gain.value = master;
    out.connect(context.destination);
    for (const note of VOICES[voice]) {
      const at = start + note.at;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = note.wave ?? 'sine';
      oscillator.frequency.setValueAtTime(note.hz, at);
      if (note.to) oscillator.frequency.exponentialRampToValueAtTime(note.to, at + note.length);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(PEAK * (note.level ?? 1), at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + note.length);
      oscillator.connect(gain).connect(out);
      oscillator.start(at);
      oscillator.stop(at + note.length + 0.02);
    }
  } catch {
    /* no audio device, or the window has not been used yet */
  }
}
