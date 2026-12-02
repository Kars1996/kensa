import type { IconType } from 'react-icons';
import {
  FaAt,
  FaCodeBranch,
  FaFlag,
  FaFolderOpen,
  FaInbox,
  FaRegCheckCircle,
  FaRegCircle,
  FaRegEye
} from 'react-icons/fa';

import { COPY, PERSONAL_COPY } from '@/constants';

/** How an item shows in the sidebar. `active` hides it while it has nothing to show. */
export type Visibility = 'always' | 'active' | 'never';

/** How the number beside an item looks. */
export type BadgeStyle = 'count' | 'dot' | 'none';

export type SidebarPage = {
  id: 'inbox' | 'reviewing' | 'mine' | 'mentions' | 'flagged' | 'issues' | 'todos';
  to: '/inbox' | '/reviewing' | '/mine' | '/mentions' | '/flagged' | '/issues' | '/todos';
  icon: IconType;
  label: string;
};

/** The pages that can be moved, hidden or shown only when they have something. */
export const SIDEBAR_PAGES: SidebarPage[] = [
  { id: 'inbox', to: '/inbox', icon: FaInbox, label: COPY.sidebar.reviewRequests },
  { id: 'reviewing', to: '/reviewing', icon: FaRegEye, label: COPY.sidebar.reviewing },
  { id: 'mine', to: '/mine', icon: FaCodeBranch, label: COPY.sidebar.mine },
  { id: 'mentions', to: '/mentions', icon: FaAt, label: COPY.sidebar.mentions },
  { id: 'flagged', to: '/flagged', icon: FaFlag, label: COPY.sidebar.flagged },
  { id: 'issues', to: '/issues', icon: FaRegCircle, label: COPY.sidebar.issues },
  { id: 'todos', to: '/todos', icon: FaRegCheckCircle, label: PERSONAL_COPY.page.title }
];

/** The local repositories section, which can be hidden as a whole. */
export const SIDEBAR_REPOS = { id: 'repos', icon: FaFolderOpen, label: COPY.localRepo.section };

/** The pages in the user's order. A page they never placed goes after the ones they did. */
export function sortPages(order: string[]) {
  const rank = (id: string) => {
    const index = order.indexOf(id);
    return index === -1 ? order.length + SIDEBAR_PAGES.findIndex((page) => page.id === id) : index;
  };
  return [...SIDEBAR_PAGES].sort((a, b) => rank(a.id) - rank(b.id));
}
