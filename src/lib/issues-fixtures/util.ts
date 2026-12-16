

export const wait = <T>(value: T, ms = 140) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Adding `?offline` to the address makes every refresh fail, to see the saved-list hint. */
export const offline = () => new URLSearchParams(window.location.search).has('offline');

/** Adding `?partial` to the address makes the related items of an issue fail to load. */
export const partial = () => new URLSearchParams(window.location.search).has('partial');

/** Adding `?failDelete` to the address makes every delete fail, to see the row come back. */
export const failDelete = () => new URLSearchParams(window.location.search).has('failDelete');
