import { clsx, type ClassValue } from 'clsx';
import { formatDistanceToNowStrict } from 'date-fns';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function ago(at: string | Date | null | undefined): string {
  if (!at) return '—';
  return `${formatDistanceToNowStrict(new Date(at))} ago`;
}

export function dateTime(at: string | Date | null | undefined): string {
  if (!at) return '—';
  return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function usd(n: number | null | undefined): string {
  return `$${Number(n ?? 0).toFixed(n && n < 0.1 ? 4 : 2)}`;
}

export function today(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}
