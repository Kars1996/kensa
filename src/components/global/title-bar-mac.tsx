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
  return (
    <div
      data-tauri-drag-region
      className='flex h-[52px] shrink-0 items-center gap-1 px-3.5 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]'
    >
      <span style={{ width: TRAFFIC_LIGHTS_WIDTH - 14 }} />
      <NavCluster showSearch />
    </div>
  );
}
