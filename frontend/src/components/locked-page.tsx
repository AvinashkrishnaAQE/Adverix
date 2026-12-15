'use client';

import type { ReactNode } from 'react';

import { LockedScreen } from '@/components/ui/locked';
import { PageSkeleton } from '@/components/ui/skeleton';
import { useConfig } from '@/hooks/useApi';

/** A screen from the architecture that is switched off in this build. */
export function LockedPage({
  screen,
  preview,
  children,
}: {
  screen: string;
  preview: ReactNode;
  children?: ReactNode;
}) {
  const { data: config } = useConfig();
  if (!config) return <PageSkeleton />;
  const s = config.screens.find((x) => x.key === screen);
  if (!s) return null;
  // If ENABLED_STAGE ever switches it on, render the real screen.
  if (s.stage <= config.enabledStage && children) return <>{children}</>;
  return (
    <LockedScreen
      title={s.label}
      stageName={config.stages[s.stage]}
      description={s.description}
      preview={preview}
    />
  );
}

/** Generic grey placeholder blocks for the blurred previews. */
export function Ghost({ className = '' }: { className?: string }) {
  return <div className={`rounded-md bg-raised ${className}`} />;
}
