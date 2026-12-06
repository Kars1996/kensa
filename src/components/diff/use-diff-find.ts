import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { useDebounced } from '@/hooks/use-debounced';
import { useShortcuts } from '@/lib/shortcuts';

import {
  buildFindIndex,
  compileFind,
  findMatches,
  type FindMatch,
  type FindOptions
} from './find-index';

/** The command menu sends this to open the find bar of the diff on screen. */
export const FIND_EVENT = 'kensa:diff-find';

export type FindScope = 'all' | 'file';

/** What each file section needs to paint and reveal matches. */
export type FindShare = {
  byFile: Map<string, FindMatch[]>;
  current: FindMatch | null;
  /** Counts up on every step, so stepping onto the same match scrolls to it again. */
  token: number;
};

const FindContext = createContext<FindShare | null>(null);
export const FindProvider = FindContext.Provider;

/** The matches of the open find bar, or `null` when it is closed. */
export function useFindShare() {
  return useContext(FindContext);
}

const EDITABLE = 'input, textarea, select, [contenteditable="true"]';

type Params = {
  patch: string | undefined;
  names: string[];
  /** The id of each file's section, to tell which file is in view. */
  anchorOf: (name: string) => string;
  enabled: boolean;
  /** The element around the files. Its place on screen tells whether this diff is the one in view. */
  wrapper: RefObject<HTMLDivElement | null>;
};

/** State of the find bar of one patch view, and the matches it shares with its files. */
export function useDiffFind({ patch, names, anchorOf, enabled, wrapper }: Params) {
  const opener = useRef<Element | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [scope, setScope] = useState<FindScope>('all');
  const [scopeFile, setScopeFile] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [token, setToken] = useState(0);
  const { keys } = useShortcuts();

  // The lines of the patch are read once per patch, when the bar opens.
  const index = useMemo(() => (open ? buildFindIndex(patch, names) : []), [open, patch, names]);
  const typed = useDebounced(query, 120);
  const pattern = useMemo(
    () => compileFind({ query: typed, matchCase, wholeWord, regex }),
    [typed, matchCase, wholeWord, regex]
  );
  const invalid =
    regex && query !== '' && compileFind({ query, matchCase, wholeWord, regex }) === null;
  const scopeFiles = useMemo(
    () => (scope === 'file' && scopeFile ? new Set([scopeFile]) : null),
    [scope, scopeFile]
  );
  const { matches, capped } = useMemo(
    () => findMatches(index, pattern, scopeFiles),
    [index, pattern, scopeFiles]
  );
  const position = matches.length === 0 ? 0 : Math.min(cursor, matches.length - 1);
  const current = open ? (matches[position] ?? null) : null;
  const byFile = useMemo(() => {
    const map = new Map<string, FindMatch[]>();
    if (!open) return map;
    for (const match of matches) {
      const list = map.get(match.file);
      if (list) list.push(match);
      else map.set(match.file, [match]);
    }
    return map;
  }, [open, matches]);
  const share = useMemo<FindShare | null>(
    () => (open ? { byFile, current, token } : null),
    [open, byFile, current, token]
  );

  /** The file whose header is nearest the top of the scroll area. */
  const fileInView = useCallback(() => {
    const scroller = document.getElementById('diff-scroll');
    if (!scroller) return names[0] ?? null;
    const top = scroller.getBoundingClientRect().top + 40;
    let found = names[0] ?? null;
    for (const name of names) {
      const section = document.getElementById(anchorOf(name));
      if (section && section.getBoundingClientRect().top <= top) found = name;
    }
    return found;
  }, [names, anchorOf]);

  const show = useCallback(() => {
    if (!enabled) return;
    const box = wrapper.current;
    if (!box) return;
    // Only the diff on screen answers, so two diffs on a page do not both open a bar.
    const rect = box.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    const active = document.activeElement;
    if (active && active.matches(EDITABLE) && !box.contains(active)) return;
    if (open) {
      const field = box.querySelector<HTMLInputElement>('[role="search"] input');
      field?.focus();
      field?.select();
      return;
    }
    opener.current = active;
    const chosen = window.getSelection()?.toString().trim() ?? '';
    if (chosen && !chosen.includes('\n') && chosen.length < 200) {
      setQuery(chosen);
      setCursor(0);
    }
    setScopeFile(fileInView());
    setOpen(true);
    setToken((value) => value + 1);
  }, [enabled, open, fileInView, wrapper]);

  const close = useCallback(() => {
    setOpen(false);
    const target = opener.current;
    opener.current = null;
    // Give focus back to where the reader was. The scroll area takes it when that is gone.
    requestAnimationFrame(() => {
      if (target instanceof HTMLElement && target.isConnected) target.focus();
      else document.getElementById('diff-scroll')?.focus({ preventScroll: true });
    });
  }, []);

  const step = useCallback(
    (by: 1 | -1) => {
      if (matches.length === 0) return;
      setCursor((position + by + matches.length) % matches.length);
      setToken((value) => value + 1);
    },
    [matches.length, position]
  );

  const restart = useCallback(() => {
    setCursor(0);
    setToken((value) => value + 1);
  }, []);

  const changeScope = useCallback(
    (next: FindScope) => {
      setScope(next);
      if (next === 'file') setScopeFile(fileInView());
      restart();
    },
    [fileInView, restart]
  );

  useHotkeys(keys('findInDiff'), show, { preventDefault: true, enableOnFormTags: true }, [show]);
  useHotkeys(
    'f3, mod+g',
    () => step(1),
    { enabled: open, preventDefault: true, enableOnFormTags: true },
    [step]
  );
  useHotkeys(
    'shift+f3, mod+shift+g',
    () => step(-1),
    { enabled: open, preventDefault: true, enableOnFormTags: true },
    [step]
  );

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(FIND_EVENT, show);
    return () => window.removeEventListener(FIND_EVENT, show);
  }, [enabled, show]);

  const options: FindOptions = { query, matchCase, wholeWord, regex };
  return {
    open,
    close,
    share,
    bar: {
      query,
      options,
      scope,
      count: matches.length,
      position,
      capped,
      invalid,
      onQuery: (value: string) => {
        setQuery(value);
        restart();
      },
      onToggle: (key: 'matchCase' | 'wholeWord' | 'regex') => {
        if (key === 'matchCase') setMatchCase(!matchCase);
        else if (key === 'wholeWord') setWholeWord(!wholeWord);
        else setRegex(!regex);
        restart();
      },
      onScope: changeScope,
      onStep: step,
      onClose: close
    }
  };
}
