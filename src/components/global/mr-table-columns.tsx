import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react';

/** What a row has for the columns that not every host or project fills. */
type RowFacts = { loading: boolean; flags: boolean; ci: boolean; approvals: boolean };
type OptionalColumn = Exclude<keyof RowFacts, 'loading'>;

const ReportContext = createContext<(key: string, facts: RowFacts | null) => void>(() => undefined);

const WIDTHS: Record<OptionalColumn, string> = {
  flags: '96px',
  ci: '48px',
  approvals: '76px'
};

/**
 * The table of requests. Flags, CI and approvals close when no row on screen has any, and stay
 * open while a row still loads.
 */
export function TableColumns({ children }: { children: ReactNode }) {
  const [rows, setRows] = useState<Record<string, RowFacts>>({});
  const report = useCallback(
    (key: string, facts: RowFacts | null) =>
      setRows((old) => {
        const next = { ...old };
        if (facts) next[key] = facts;
        else delete next[key];
        return next;
      }),
    []
  );
  const style = useMemo(() => {
    const all = Object.values(rows);
    const width = (column: OptionalColumn) =>
      all.length === 0 || all.some((row) => row.loading || row[column]) ? WIDTHS[column] : '0px';
    return {
      '--table-columns': `48px 170px minmax(0,1fr) ${width('flags')} 116px ${width('ci')} ${width('approvals')} 56px 82px 24px`
    } as CSSProperties;
  }, [rows]);
  return (
    <ReportContext value={report}>
      <div style={style} className='flex min-h-0 flex-1 flex-col'>
        {children}
      </div>
    </ReportContext>
  );
}

/** Tells the table what a row has, from when it is first on screen until it leaves the list. */
export function useReportColumns(key: string, seen: boolean, facts: RowFacts) {
  const report = useContext(ReportContext);
  const { loading, flags, ci, approvals } = facts;
  useEffect(() => {
    if (!seen) return;
    report(key, { loading, flags, ci, approvals });
    return () => report(key, null);
  }, [report, key, seen, loading, flags, ci, approvals]);
}
