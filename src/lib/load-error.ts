/** What kind of problem a failed load was, from the code and the words the core gave. */
export type LoadErrorKind = 'unauthorized' | 'notFound' | 'unreadable' | 'network' | 'other';

export type LoadFailure = {
  kind: LoadErrorKind;
  /** The reason as the core wrote it. */
  reason: string;
  /** The HTTP status when the reason names one. */
  status: number | null;
};

/** The first HTTP status a reason names, such as `(HTTP 404)` or `answered with 502`. */
export function statusIn(text: string): number | null {
  const found = /\bHTTP (\d{3})\b|\banswered with (\d{3})\b/.exec(text);
  const value = found?.[1] ?? found?.[2];
  return value ? Number(value) : null;
}

/** Sort a reason and the error code of the core into a kind and a status. */
export function classifyFailure(reason: string, code: string): LoadFailure {
  const status = statusIn(reason);
  let kind: LoadErrorKind = 'other';
  if (code === 'unauthorized' || status === 401 || status === 403) kind = 'unauthorized';
  else if (code === 'notFound' || status === 404) kind = 'notFound';
  else if (/could not read|did not answer like/i.test(reason)) kind = 'unreadable';
  else if (/could not reach|network/i.test(reason)) kind = 'network';
  return { kind, reason, status };
}

type DetailInput = {
  failure: LoadFailure;
  host: string;
  address: string;
  request: string;
  webUrl: string | null;
};

/** The plain text that goes into an issue: no tokens and no comment text, only what failed. */
export function failureDetails({ failure, host, address, request, webUrl }: DetailInput): string {
  return [
    `Host: ${host}${address ? ` (${address})` : ''}`,
    `Request: ${request}`,
    `HTTP status: ${failure.status ?? 'none'}`,
    `Kind: ${failure.kind}`,
    `Reason: ${failure.reason}`,
    webUrl ? `Web address: ${webUrl}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}
