import type { Issue } from '@/lib/bindings.gen';
import { distinct, NO_ITERATION, UNASSIGNED } from '@/lib/issues-model';
import { REQUEST_FILTERS } from '@/lib/issues-requests';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView } from '@/constants/settings';

/** The fields a filter chip can be about. Each is a list of chosen values in `IssuesView`. */
export type FilterField =
  | 'status'
  | 'assignee'
  | 'priority'
  | 'labels'
  | 'projects'
  | 'kinds'
  | 'iterations'
  | 'requests';

/** The order of the Filter menu. */
export const FILTER_FIELDS: FilterField[] = [
  'status',
  'assignee',
  'priority',
  'labels',
  'projects',
  'kinds',
  'iterations',
  'requests'
];

export type FilterOption = { value: string; label: string; person?: Issue['assignee'] };

/** A saved view from an older version has no value for a field that came later. */
export const completeView = (view: Partial<IssuesView>): IssuesView => ({
  ...DEFAULT_ISSUES_VIEW,
  ...view
});

/** The chosen values of a field, as text. A priority is a number in the view and text here. */
export function valuesOf(view: IssuesView, field: FilterField): string[] {
  switch (field) {
    case 'status':
      return view.status;
    case 'assignee':
      return view.assignee;
    case 'priority':
      return view.priority.map(String);
    case 'labels':
      return view.labels;
    case 'projects':
      return view.projects;
    case 'kinds':
      return view.kinds;
    case 'iterations':
      return view.iterations;
    case 'requests':
      return view.requests;
  }
}

/** The view with the chosen values of a field replaced. A field with none left is no longer "is not". */
export function withValues(view: IssuesView, field: FilterField, values: string[]): IssuesView {
  const exclude =
    values.length === 0 ? view.exclude.filter((name) => name !== field) : view.exclude;
  const next = { ...view, exclude };
  switch (field) {
    case 'status':
      return { ...next, status: values };
    case 'assignee':
      return { ...next, assignee: values };
    case 'priority':
      return { ...next, priority: values.map(Number) };
    case 'labels':
      return { ...next, labels: values };
    case 'projects':
      return { ...next, projects: values };
    case 'kinds':
      return { ...next, kinds: values };
    case 'iterations':
      return { ...next, iterations: values };
    case 'requests':
      return { ...next, requests: values };
  }
}

/** One value added to a field, or taken away when it is there already. */
export function toggleValue(view: IssuesView, field: FilterField, value: string): IssuesView {
  const current = valuesOf(view, field);
  return withValues(
    view,
    field,
    current.includes(value) ? current.filter((item) => item !== value) : [...current, value]
  );
}

export const isExcluded = (view: IssuesView, field: FilterField) => view.exclude.includes(field);

export function withExcluded(view: IssuesView, field: FilterField, excluded: boolean): IssuesView {
  const rest = view.exclude.filter((name) => name !== field);
  return { ...view, exclude: excluded ? [...rest, field] : rest };
}

/** The chips that are on: the fields with at least one value chosen, in menu order. */
export const activeFields = (view: IssuesView) =>
  FILTER_FIELDS.filter((field) => valuesOf(view, field).length > 0);

/** What the operator of a chip says: "is" or "is not" for one value, "is any of" or "is none of" for more. */
export function operatorLabel(count: number, excluded: boolean) {
  const copy = COPY.issues.filterMenu.operators;
  if (count > 1) return excluded ? copy.noneOf : copy.anyOf;
  return excluded ? copy.isNot : copy.is;
}

/** The choices of a field, taken from the issues in the scope, so no chip ever offers an empty list. */
export function filterOptions(issues: Issue[], field: FilterField): FilterOption[] {
  const plain = (values: string[]) => distinct(values).map((value) => ({ value, label: value }));
  switch (field) {
    case 'status':
      return plain(issues.map((issue) => issue.state));
    case 'priority':
      return [1, 2, 3, 4, 0].map((value) => ({
        value: String(value),
        label: COPY.issues.priorities[value]
      }));
    case 'assignee': {
      const people = new Map<string, FilterOption>();
      for (const issue of issues) {
        if (issue.assignee) {
          people.set(issue.assignee.id, {
            value: issue.assignee.id,
            label: issue.assignee.name,
            person: issue.assignee
          });
        }
      }
      return [
        { value: UNASSIGNED, label: COPY.issues.filters.unassigned },
        ...[...people.values()].sort((a, b) => a.label.localeCompare(b.label))
      ];
    }
    case 'labels':
      return plain(issues.flatMap((issue) => issue.labels.map((label) => label.name)));
    case 'projects':
      return plain(issues.map((issue) => issue.project));
    case 'kinds':
      return plain(issues.map((issue) => issue.kind));
    case 'iterations': {
      const named = issues.flatMap((issue) => (issue.iteration ? [issue.iteration] : []));
      return [{ value: NO_ITERATION, label: COPY.issues.pickers.noIteration }, ...plain(named)];
    }
    case 'requests':
      return REQUEST_FILTERS.map((value) => ({
        value,
        label: COPY.issues.filterMenu.requestOptions[value]
      }));
  }
}

/** The words of a chip's value part: the one value, or the first two and a count. */
export function valueLabel(values: string[], options: FilterOption[]) {
  const names = values.map(
    (value) => options.find((option) => option.value === value)?.label ?? value
  );
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}
