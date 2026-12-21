import { useEffect, useRef, useState } from 'react';

import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Outlet, redirect, useLocation } from '@tanstack/react-router';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';

import { DevToolbar } from '@/components/dev/dev-toolbar';
import { AgentPromptDialog } from '@/components/global/agent-prompt-dialog';
import { CommandMenu } from '@/components/global/command-menu';
import { CreateIssueDialog } from '@/components/global/create-issue-dialog';
import { CreatePrDialog } from '@/components/global/create-pr-dialog';
import { ErrorDialog } from '@/components/global/error-dialog';
import { HandoverDialog } from '@/components/global/handover-dialog';
import { LightboxProvider } from '@/components/global/lightbox';
import { PageFind } from '@/components/global/page-find';
import { PrivacyIndicator, PrivacyProvider, usePrivacyShortcut } from '@/components/global/private';
import { Sidebar } from '@/components/global/sidebar';
import { CollapsedToolbarMac, TabRowMac } from '@/components/global/title-bar-mac';
import { OnboardingControls } from '@/components/global/title-bar-onboarding';
import { TitleBarWin } from '@/components/global/title-bar-win';
import { Toaster } from '@/components/global/toaster';
import { TooltipLayer } from '@/components/global/tooltip-layer';
import { UpdatePrompt, useAutoUpdate } from '@/components/global/update-prompt';
import { WorkFlowDialog } from '@/components/global/work-flow-dialog';
import { PersonalHost } from '@/components/personal/personal-host';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useApplyDisplay } from '@/hooks/use-apply-display';
import { useAttention } from '@/hooks/use-attention';
import { useAutoGuides } from '@/hooks/use-auto-guides';
import { useInboxSync } from '@/hooks/use-inbox-sync';
import { useNativeMenuBlock } from '@/hooks/use-native-menu-block';
import { useNotificationOpen } from '@/hooks/use-notification-open';
import { useOnboardingWindow } from '@/hooks/use-onboarding-window';
import { useRememberPage } from '@/hooks/use-remember-page';
import { useRequestSounds } from '@/hooks/use-request-sounds';
import { useSetting } from '@/hooks/use-setting';
import { useShellShortcuts } from '@/hooks/use-shell-shortcuts';
import { useTabClicks, useTabSync } from '@/hooks/use-tabs';
import { useApplyTheme } from '@/hooks/use-theme';
import { useWarmRepos } from '@/hooks/use-warm-repos';
import { isMac } from '@/lib/platform';
import { instancesQuery, settingsQuery } from '@/lib/queries';
import { ShellProvider, useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { WIN_TITLE_BAR_HEIGHT } from '@/constants';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // First run: with no connection and onboarding never finished, start there.
  beforeLoad: async ({ context, location }) => {
    if (location.pathname.startsWith('/onboarding') || location.pathname === '/tray') return;
    const [settings, instances] = await Promise.all([
      context.queryClient.ensureQueryData(settingsQuery),
      context.queryClient.ensureQueryData(instancesQuery)
    ]);
    const finished = settings.onboardingCompletedAt !== undefined;
    if (!finished && instances.length === 0) throw redirect({ to: '/onboarding' });
  },
  // Load settings before the first paint so the shell opens at the saved size.
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  component: RootLayout
});

function RootLayout() {
  // The tray popover is a window of its own and draws only its page.
  const popover = useLocation({ select: (location) => location.pathname === '/tray' });
  if (popover) {
    return (
      <PrivacyProvider>
        <Outlet />
      </PrivacyProvider>
    );
  }
  return (
    <PrivacyProvider>
      <ShellProvider>
        <LightboxProvider>
          <Shell />
        </LightboxProvider>
      </ShellProvider>
    </PrivacyProvider>
  );
}

/** How the Reduce motion setting maps to the motion library. */
const MOTION_CONFIG = { system: 'user', on: 'always', off: 'never' } as const;

function Shell() {
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    sidebarWidth,
    sidebarDragging,
    devToolbarVisible
  } = useShell();
  useShellShortcuts();
  usePrivacyShortcut();
  useApplyTheme();
  useApplyDisplay();
  useRememberPage();
  const [motionMode] = useSetting('reduceMotion');
  const [tabsOn] = useSetting('tabs');
  useTabSync();
  useTabClicks();
  useAttention();
  useAutoUpdate();
  useNativeMenuBlock();
  useNotificationOpen();
  const onboarding = useLocation({
    select: (location) => location.pathname.startsWith('/onboarding')
  });
  useOnboardingWindow(onboarding);
  // Leaving onboarding, the app grows in around the panel the user was looking at.
  const [arriving, setArriving] = useState(false);
  const wasOnboarding = useRef(false);
  useEffect(() => {
    if (onboarding) {
      wasOnboarding.current = true;
      return;
    }
    if (!wasOnboarding.current) return;
    wasOnboarding.current = false;
    setArriving(true);
    const timer = window.setTimeout(() => setArriving(false), 900);
    return () => window.clearTimeout(timer);
  }, [onboarding]);
  useInboxSync();
  useRequestSounds();
  useWarmRepos();
  useAutoGuides();
  return (
    <MotionConfig reducedMotion={MOTION_CONFIG[motionMode]}>
      <div className='flex h-screen flex-col bg-background'>
        {!onboarding && !isMac && <TitleBarWin />}
        {onboarding ? (
          <motion.main
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className='relative m-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] ring-1 ring-line-subtle'
          >
            <OnboardingControls />
            <Outlet />
          </motion.main>
        ) : (
          <SidebarProvider
            open={!sidebarCollapsed}
            onOpenChange={(open) => setSidebarCollapsed(!open)}
            data-dragging={sidebarDragging || undefined}
            className={cn(
              'min-h-0 flex-1',
              arriving && 'kensa-arrive',
              // No width animation while the edge follows the pointer.
              'data-dragging:[&_[data-slot=sidebar-container]]:transition-none data-dragging:[&_[data-slot=sidebar-gap]]:transition-none'
            )}
            style={
              {
                '--sidebar-width': `${sidebarWidth}px`,
                '--shell-top': isMac ? '0px' : `${WIN_TITLE_BAR_HEIGHT}px`
              } as React.CSSProperties
            }
          >
            <Sidebar />
            <SidebarInset
              className={cn(
                'mr-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-[14px] bg-inset ring-1 ring-line-subtle',
                isMac && 'mt-2',
                sidebarCollapsed && 'ml-2'
              )}
            >
              {isMac && sidebarCollapsed && <CollapsedToolbarMac />}
              {isMac && !sidebarCollapsed && tabsOn && <TabRowMac />}
              <Outlet />
            </SidebarInset>
          </SidebarProvider>
        )}
        <CommandMenu />
        <PageFind />
        <PersonalHost />
        <WorkFlowDialog />
        <HandoverDialog />
        <AgentPromptDialog />
        <CreateIssueDialog />
        <CreatePrDialog />
        <ErrorDialog />
        <UpdatePrompt />
        <TooltipLayer />
        <Toaster />
        <PrivacyIndicator className={isMac ? 'top-1.5 right-3' : 'top-[10px] right-[150px]'} />
        <AnimatePresence initial={false}>
          {import.meta.env.DEV && devToolbarVisible && <DevToolbar key='dev' />}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
