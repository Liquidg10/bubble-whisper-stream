import React, { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { NotificationSystem } from '@/components/NotificationSystem';
import { useBubbleStore } from '@/stores/bubbleStore';
import { appHelper } from './helper';
import { chooseHome, useGardenHome } from './home';
import { NAME } from './name';

const Garden = lazy(() => import('./Garden').then((m) => ({ default: m.Garden })));
const oldHome = () => chooseHome(false);

/** Opens the garden at the front door. Every other address keeps the app's usual frame. */
export function HomeGate() {
  const garden = useGardenHome(), { pathname } = useLocation(), still = useBubbleStore((s) => !!s.settings.reducedMotion);
  if (!garden || pathname !== '/') return <AppShell />;
  return (
    <Suspense fallback={<div role="status" className="sr-only">Opening {NAME}</div>}>
      <Garden helper={appHelper} still={still} onOldHome={oldHome} />
      <NotificationSystem />
    </Suspense>
  );
}
