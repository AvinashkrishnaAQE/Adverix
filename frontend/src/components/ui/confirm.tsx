'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  /** The confirm button's words, naming the action ("Archive project"). */
  confirmLabel: string;
  /** Red confirm button for actions that are hard to undo. */
  danger?: boolean;
}

/**
 * An in-app "Are you sure?" that opens centred, unlike the browser's own confirm box.
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title: 'Stop C-0001?', confirmLabel: 'Stop test' }))) return;
 *   …and render {confirmDialog} once in the page.
 */
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOpts(o);
      }),
    [],
  );

  const finish = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  };

  const dialog = (
    <Dialog
      open={Boolean(opts)}
      onClose={() => finish(false)}
      title={opts?.title ?? ''}
      description={opts?.body}
    >
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => finish(false)}>
          Cancel
        </Button>
        <Button
          variant={opts?.danger ? 'danger' : 'primary'}
          onClick={() => finish(true)}
          autoFocus
        >
          {opts?.confirmLabel}
        </Button>
      </div>
    </Dialog>
  );

  return [confirm, dialog] as const;
}
