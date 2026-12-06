import { TabStrip } from '@/components/global/tab-strip';
import { useSetting } from '@/hooks/use-setting';

import { NavCluster } from './nav-cluster';
// todo: better mac drag area (inspo from slack?)
const TRAFFIC_LIGHTS_WIDTH = 68; // native lights width (x16 y15)

export function SidebarTopRowMac() {
  return (
    <div data-tauri-drag-region className='flex h-[30px] items-center gap-1 pr-0.5'>
      <div
        data-tauri-drag-region
        className='h-full flex-1'
        style={{ minWidth: TRAFFIC_LIGHTS_WIDTH }}
      />
      <NavCluster showSearch />
    </div>
  );
}

export function CollapsedToolbarMac() {
  const [tabs] = useSetting('tabs');
  return (
    <div data-tauri-drag-region className='flex h-[52px] shrink-0 items-center gap-1 px-3.5 edge-b'>
      <span style={{ width: TRAFFIC_LIGHTS_WIDTH - 14 }} />
      <NavCluster showSearch />
      {tabs && (
        <>
          <span className='w-1' />
          <TabStrip />
          <div data-tauri-drag-region className='h-full min-w-6 flex-1' />
        </>
      )}
    </div>
  );
}

/** The tab strip above the page, on macOS, which has no title bar to hold it. */
export function TabRowMac() {
  return (
    <div data-tauri-drag-region className='flex h-[38px] shrink-0 items-center px-2 edge-b'>
      <TabStrip />
      <div data-tauri-drag-region className='h-full min-w-6 flex-1' />
    </div>
  );
}
