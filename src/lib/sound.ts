export const SOUND_NAMES = ['soft', 'bell', 'pop'] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

// Each sound is a few notes: frequency in Hz, start in seconds, length in seconds.
const NOTES: Record<SoundName, Array<[number, number, number]>> = {
  soft: [
    [523.25, 0, 0.18],
    [659.25, 0.12, 0.28]
  ],
  bell: [
    [880, 0, 0.5],
    [1318.5, 0, 0.35]
  ],
  pop: [[440, 0, 0.07]]
};

let context: AudioContext | null = null;

/** Play a short chime made in the browser, so no sound files ship with the app. */
export function playSound(name: SoundName) {
  try {
    context ??= new AudioContext();
    const start = context.currentTime;
    for (const [frequency, offset, length] of NOTES[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, start + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + length + 0.02);
    }
  } catch {
    /* no audio device, or the window has not been used yet */
  }
}
