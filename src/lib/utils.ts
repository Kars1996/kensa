export { cn } from 'cn';

/** Keep a number between `min` and `max`. */
export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
