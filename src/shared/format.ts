import type { CompletionStatus, MenuAddon, MenuImages, MenuVariant } from './types';

export function addonServingGrams(addon: Pick<MenuAddon, 'name' | 'section'> | string): number {
  if (typeof addon !== 'string') {
    const sec = addon.section;
    if (sec === 'protein') return 100;
    if (sec === 'sauce') return 30;
    if (sec === 'cheese' || sec === 'veggie') return 50;
  }
  const name = typeof addon === 'string' ? addon : addon.name;
  if (/chicken|shawarma|brisket|beef|tender|patty|shrimp|pepperoni|ribeye|skewer/i.test(name)) return 100;
  if (/aioli|mayo|sauce|glaze|harissa|tahini|soy|teriyaki|dressing|pesto/i.test(name)) return 30;
  return 50;
}

export function scaleAddonNutrition(addon: MenuAddon, grams: number) {
  const ratio = grams / addonServingGrams(addon);
  return {
    price: Math.round(addon.price * ratio),
    calories: Math.round(addon.calories * ratio),
    proteinG: Math.round(addon.protein_g * ratio),
    fiberG: Math.round(addon.fiber_g * ratio)
  };
}

export function money(minor: number): string {
  return new Intl.NumberFormat('en-TR', {
    style: 'currency',
    currency: 'TRY'
  }).format((Number.isFinite(minor) ? minor : 0) / 100);
}

export function backgroundStyle(url?: string) {
  return url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined;
}

export function resolveItemImage(
  images: MenuImages,
  variant: Pick<MenuVariant, 'id' | 'category'> & { item_key?: string }
): string | undefined {
  return (
    images.items?.[String(variant.id)]
    ?? (variant.item_key ? images.items?.[variant.item_key] : undefined)
    ?? images.categories?.[variant.category]
    ?? images.defaultItem
  );
}

export function generateRequestId(): string {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const random = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
    return (c === 'x' ? random : (random & 3) | 8).toString(16);
  });
}

export type TimingState = {
  tone: 'gray' | 'green' | 'yellow' | 'red';
  label: string;
  clock: string;
};

export function timing(
  ticket: { estimate_minutes: number; started_at: string | null; ready_at: string | null; completion_status?: CompletionStatus | null },
  now: number
): TimingState {
  if (!ticket.started_at) {
    return { tone: 'gray', label: 'Waiting to start', clock: `${ticket.estimate_minutes} min` };
  }
  const deadline = Date.parse(ticket.started_at) + ticket.estimate_minutes * 60_000;
  const remaining = deadline - (ticket.ready_at ? Date.parse(ticket.ready_at) : now);
  const tone = remaining < 0 ? 'red' : remaining <= 120_000 ? 'yellow' : 'green';
  const seconds = Math.ceil(Math.abs(remaining) / 1000);
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  if (ticket.ready_at) {
    const status = ticket.completion_status ?? (tone === 'red' ? 'late' : tone === 'yellow' ? 'on_time' : 'early');
    const label = status === 'late' ? 'Ready late' : status === 'on_time' ? 'Ready on time' : 'Ready early';
    return {
      tone: status === 'late' ? 'red' : status === 'on_time' ? 'yellow' : 'green',
      label,
      clock: remaining === 0 ? '0:00' : `${duration}${remaining < 0 ? ' late' : ' early'}`
    };
  }

  return {
    tone,
    label: tone === 'red' ? 'Overdue' : tone === 'yellow' ? 'Due soon' : 'On track',
    clock: `${remaining < 0 ? '+' : ''}${duration}`
  };
}

export function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export type DateFilterPreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'day' | '7d' | '30d' | 'custom';

export function toLocalYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftLocalYmd(ymd: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  return toLocalYmd(base);
}

export function formatShiftDuration(clockIn: string, clockOut: string | null): string {
  if (!clockOut) return 'On shift';
  const start = Date.parse(clockIn);
  const end = Date.parse(clockOut);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const mins = Math.round((end - start) / 60_000);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

export function resolveDateFilterBounds(
  preset: DateFilterPreset,
  selectedDay = '',
  fromDate = '',
  toDate = '',
  nowMs = Date.now()
): { fromIso: string | null; toIso: string | null; label: string } {
  const now = new Date(nowMs);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'all') {
    return { fromIso: null, toIso: null, label: 'All Time' };
  }
  if (preset === 'today') {
    return {
      fromIso: startToday.toISOString(),
      toIso: endToday.toISOString(),
      label: `Today (${formatDate(toLocalYmd(now))})`
    };
  }
  if (preset === 'yesterday') {
    const ys = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
    const ye = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    return {
      fromIso: ys.toISOString(),
      toIso: ye.toISOString(),
      label: `Yesterday (${formatDate(toLocalYmd(ys))})`
    };
  }
  if (preset === 'week') {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const startWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek, 0, 0, 0, 0);
    return {
      fromIso: startWeek.toISOString(),
      toIso: endToday.toISOString(),
      label: `This Week (${formatDate(toLocalYmd(startWeek))} – ${formatDate(toLocalYmd(now))})`
    };
  }
  if (preset === 'month') {
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return {
      fromIso: startMonth.toISOString(),
      toIso: endToday.toISOString(),
      label: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    };
  }
  if (preset === '7d') {
    const from = new Date(startToday.getTime() - 6 * 86_400_000);
    return { fromIso: from.toISOString(), toIso: endToday.toISOString(), label: 'Last 7 days' };
  }
  if (preset === '30d') {
    const from = new Date(startToday.getTime() - 29 * 86_400_000);
    return { fromIso: from.toISOString(), toIso: endToday.toISOString(), label: 'Last 30 days' };
  }
  if (preset === 'day') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(selectedDay.trim());
    if (!match) return { fromIso: null, toIso: null, label: 'All Time' };
    const ds = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
    const de = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
    return { fromIso: ds.toISOString(), toIso: de.toISOString(), label: formatDate(selectedDay) };
  }

  let fromIso: string | null = null;
  let toIso: string | null = null;
  const fm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
  if (fm) fromIso = new Date(Number(fm[1]), Number(fm[2]) - 1, Number(fm[3]), 0, 0, 0, 0).toISOString();
  const tm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
  if (tm) toIso = new Date(Number(tm[1]), Number(tm[2]) - 1, Number(tm[3]), 23, 59, 59, 999).toISOString();
  if (!fromIso && !toIso) return { fromIso: null, toIso: null, label: 'All Time' };
  const label = `${fromDate ? formatDate(fromDate) : 'Start'} – ${toDate ? formatDate(toDate) : 'Today'}`;
  return { fromIso, toIso, label };
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.000)?Z?$)/;

function parseDateValue(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const match = DATE_ONLY_RE.exec(iso.trim());
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString(undefined, {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
}

export function formatDate(iso: string | null | undefined): string {
  const date = parseDateValue(iso);
  return date
    ? date.toLocaleDateString(undefined, {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      })
    : '—';
}

export function matchesDateFilter(
  iso: string | null | undefined,
  preset: DateFilterPreset,
  fromDate = '',
  toDate = '',
  nowMs = Date.now(),
  selectedDay = ''
): boolean {
  if (preset === 'all') return true;
  const date = parseDateValue(iso);
  if (!date) return false;

  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();

  if (preset === 'today') {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }
  if (preset === 'yesterday') {
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return (
      date.getFullYear() === yest.getFullYear() &&
      date.getMonth() === yest.getMonth() &&
      date.getDate() === yest.getDate()
    );
  }
  if (preset === 'week') {
    const dayOfWeek = (now.getDay() + 6) % 7;
    return time >= startOfToday - dayOfWeek * 86_400_000;
  }
  if (preset === 'month') {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  if (preset === 'day') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((selectedDay || fromDate).trim());
    if (!match) return true;
    return (
      date.getFullYear() === Number(match[1]) &&
      date.getMonth() === Number(match[2]) - 1 &&
      date.getDate() === Number(match[3])
    );
  }
  if (preset === '7d') {
    return time >= startOfToday - 6 * 86_400_000;
  }
  if (preset === '30d') {
    return time >= startOfToday - 29 * 86_400_000;
  }

  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
  if (fromMatch) {
    const startMs = new Date(Number(fromMatch[1]), Number(fromMatch[2]) - 1, Number(fromMatch[3]), 0, 0, 0, 0).getTime();
    if (time < startMs) return false;
  }
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
  if (toMatch) {
    const endMs = new Date(Number(toMatch[1]), Number(toMatch[2]) - 1, Number(toMatch[3]), 23, 59, 59, 999).getTime();
    if (time > endMs) return false;
  }
  return true;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val == null ? '' : String(val);
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map(row => row.map(escapeCell).join(','))
  ].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
