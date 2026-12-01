import { Reorder, useDragControls } from 'motion/react';
import { FaGripVertical } from 'react-icons/fa';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import {
  SIDEBAR_REPOS,
  sortPages,
  type BadgeStyle,
  type SidebarPage,
  type Visibility
} from '@/lib/sidebar-items';

import { COPY } from '@/constants';

const copy = COPY.sidebar.customize;

const VISIBILITY = [
  { value: 'always', label: copy.always },
  { value: 'active', label: copy.active },
  { value: 'never', label: copy.never }
] satisfies Array<{ value: Visibility; label: string }>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className='mb-2 text-[15px] font-semibold'>{title}</h3>
      {children}
    </section>
  );
}

function PageRow({
  page,
  value,
  onChange
}: {
  page: SidebarPage;
  value: Visibility;
  onChange: (value: Visibility) => void;
}) {
  const controls = useDragControls();
  const Icon = page.icon;
  return (
    <Reorder.Item
      value={page.id}
      dragListener={false}
      dragControls={controls}
      className='flex items-center gap-3 bg-well px-3.5 py-2.5'
      whileDrag={{ scale: 1.01, boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}
    >
      <span
        onPointerDown={(event) => controls.start(event)}
        aria-hidden
        className='cursor-grab touch-none text-foreground-subtle active:cursor-grabbing'
      >
        <FaGripVertical size={12} />
      </span>
      <Icon size={14} className='text-foreground-muted' />
      <span className='flex-1 text-[13.5px] font-medium'>{page.label}</span>
      <SelectField
        aria-label={`${page.label}: ${copy.visibility}`}
        className='h-8 min-w-[168px] bg-transparent ring-0 hover:bg-surface-1'
        value={value}
        onValueChange={onChange}
        options={VISIBILITY}
      />
    </Reorder.Item>
  );
}

/**
 * Choose which pages the sidebar shows, in what order, and how the numbers look. Drag a row by
 * its grip to move it. The same settings are behind the right-click menu on each page.
 */
export function CustomizeSidebarDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [order, setOrder] = useSetting('sidebarOrder');
  const [visibility, setVisibility] = useSetting('sidebarVisibility');
  const [badge, setBadge] = useSetting('sidebarBadge');
  const pages = sortPages(order);
  const Repos = SIDEBAR_REPOS.icon;
  const modeOf = (id: string): Visibility => visibility[id] ?? 'always';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='gap-5 sm:max-w-[520px]'>
        <DialogHeader>
          <DialogTitle className='text-[17px]'>{copy.title}</DialogTitle>
        </DialogHeader>
        <div className='flex items-center gap-3 rounded-xl bg-well px-3.5 py-2.5 ring-1 ring-line'>
          <span className='flex-1 text-[13.5px] font-medium'>{copy.badge}</span>
          <SelectField
            aria-label={copy.badge}
            className='h-8 min-w-[110px] bg-transparent ring-0 hover:bg-surface-1'
            value={badge}
            onValueChange={(value: BadgeStyle) => setBadge(value)}
            options={[
              { value: 'count', label: copy.badges.count },
              { value: 'dot', label: copy.badges.dot },
              { value: 'none', label: copy.badges.none }
            ]}
          />
        </div>
        <Section title={copy.pages}>
          <Reorder.Group
            axis='y'
            values={pages.map((page) => page.id)}
            onReorder={setOrder}
            className='divide-y divide-line-subtle overflow-hidden rounded-xl bg-well ring-1 ring-line'
          >
            {pages.map((page) => (
              <PageRow
                key={page.id}
                page={page}
                value={modeOf(page.id)}
                onChange={(value) => setVisibility({ ...visibility, [page.id]: value })}
              />
            ))}
          </Reorder.Group>
        </Section>
        <Section title={copy.repos}>
          <div className='flex items-center gap-3 rounded-xl bg-well px-3.5 py-2.5 ring-1 ring-line'>
            <Repos size={14} className='ml-[24px] text-foreground-muted' />
            <span className='flex-1 text-[13.5px] font-medium'>{SIDEBAR_REPOS.label}</span>
            <SelectField
              aria-label={`${SIDEBAR_REPOS.label}: ${copy.visibility}`}
              className='h-8 min-w-[168px] bg-transparent ring-0 hover:bg-surface-1'
              value={modeOf(SIDEBAR_REPOS.id)}
              onValueChange={(value) => setVisibility({ ...visibility, [SIDEBAR_REPOS.id]: value })}
              options={VISIBILITY}
            />
          </div>
        </Section>
      </DialogContent>
    </Dialog>
  );
}
