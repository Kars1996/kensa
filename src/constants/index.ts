export { AI_TOKENS } from './ai';
export { COPY } from './copy';
export { COMMAND_COPY } from './copy-command';
export { CONFLICT_COPY } from './copy-conflicts';
export { LSP_COPY } from './copy-lsp';
export { PERSONAL_COPY } from './copy-personal';
export { PR_COPY } from './copy-pr';
export { S3_COPY } from './copy-s3';
export { WORK_COPY } from './copy-work';
export { SHORTCUT_PRESETS, SHORTCUTS } from './shortcuts';

export const SIDEBAR_WIDTH = 232;
export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 360;
// Dragging the edge left of this collapses the sidebar on release.
export const SIDEBAR_COLLAPSE_AT = 150;
export const WIN_TITLE_BAR_HEIGHT = 40;
export const DEV_TOOLBAR_FOOTER_HEIGHT = 32;
export const DEV_DRAWER_HEIGHT = 300;
export const REPO_LIST_MIN_WIDTH = 240;
export const REPO_LIST_MAX_WIDTH = 640;
// The local cache keeps itself under this size. The core enforces it. The UI shows it.
export const CACHE_CAP_BYTES = 512 * 1024 * 1024;
