import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type ReactElement,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

import { cn } from '@/lib/utils';

const control =
  'w-full rounded-md border border-line bg-surface px-3 text-sm text-fg placeholder:text-faint transition-colors hover:border-faint/60 focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(control, 'h-9 [@media(pointer:coarse)]:h-11', className)}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(control, 'min-h-[84px] py-2 leading-relaxed', className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(control, 'h-9 pr-8 [@media(pointer:coarse)]:h-11', className)}
      {...props}
    >
      {children}
    </select>
  ),
);
Select.displayName = 'Select';

/** Controls Field can link its label to: one of these as its only child gets an automatic id. */
const LINKABLE: unknown[] = [Input, Textarea, Select, 'input', 'textarea', 'select'];

export function Field({
  label,
  hint,
  error,
  htmlFor,
  optional,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const autoId = useId();
  // Link the label to the control (screen readers announce it; clicking it focuses the box),
  // and the hint or error to it as its description.
  const only = Children.count(children) === 1 && isValidElement(children) ? children : null;
  const linked =
    only && LINKABLE.includes(only.type)
      ? (only as ReactElement<{ id?: string; 'aria-describedby'?: string }>)
      : null;
  const controlId = linked ? (linked.props.id ?? htmlFor ?? autoId) : htmlFor;
  const noteId = `${controlId ?? autoId}-note`;
  const note = error ?? hint;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={controlId} className="flex items-baseline gap-2 text-sm font-medium text-fg">
        {label}
        {optional && <span className="text-xs font-normal text-faint">optional</span>}
      </label>
      {linked
        ? cloneElement(linked, {
            id: controlId,
            ...(note && !linked.props['aria-describedby'] ? { 'aria-describedby': noteId } : {}),
          })
        : children}
      {error ? (
        <p id={noteId} className="text-xs text-crit">
          {error}
        </p>
      ) : hint ? (
        <p id={noteId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: ReactNode;
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-3',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
          checked ? 'border-accent bg-accent' : 'border-line bg-raised',
        )}
      >
        <span
          className={cn(
            'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
          )}
        />
      </button>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn('flex items-start gap-2.5 text-sm', disabled ? 'opacity-50' : 'cursor-pointer')}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}
