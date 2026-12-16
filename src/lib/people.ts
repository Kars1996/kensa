/** GitLab dates are ISO text. The age helper takes Unix seconds. */
export function toUnixSeconds(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time / 1000;
}
