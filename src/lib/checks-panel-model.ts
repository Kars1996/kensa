export type PanelVisibility = 'hooks' | 'always';

const HOOK_OUTPUT = /husky|lint-staged|pre-push|pre-commit|\[STARTED\]|hook/i;

/** Whether the checks drawer shows for a run. A failure always shows it. */
export function showChecksPanel(input: {
  when: PanelVisibility;
  failed: boolean;
  hooksConfigured: boolean;
  output: string;
}): boolean {
  if (input.when === 'always' || input.failed) return true;
  return input.hooksConfigured || HOOK_OUTPUT.test(input.output);
}
