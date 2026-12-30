import { ContactStatus } from '../types';

export interface ContactStatusMeta {
  value: ContactStatus;
  label: string;
  shortLabel: string;
  badge: string;
  dot: string;
  tabActive: string;
  selectClass: string;
}

export const CONTACT_STATUS_OPTIONS: ContactStatusMeta[] = [
  {
    value: 'not_contacted',
    label: 'لم يتم التواصل',
    shortLabel: 'لم يُتواصل',
    badge:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600',
    dot: 'bg-slate-400',
    tabActive: 'bg-slate-700 text-white border-slate-700 shadow-xs',
    selectClass:
      'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
  },
  {
    value: 'contacted',
    label: 'تم التواصل',
    shortLabel: 'تم التواصل',
    badge:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
    dot: 'bg-emerald-500',
    tabActive: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    selectClass:
      'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
  },
  {
    value: 'no_answer',
    label: 'لم يتم الرد',
    shortLabel: 'لم يُرد',
    badge:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700',
    dot: 'bg-amber-500',
    tabActive: 'bg-amber-600 text-white border-amber-600 shadow-xs',
    selectClass:
      'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
  },
  {
    value: 'callback',
    label: 'طلب معاودة الاتصال',
    shortLabel: 'معاودة اتصال',
    badge:
      'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700',
    dot: 'bg-sky-500',
    tabActive: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    selectClass:
      'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-300'
  },
  {
    value: 'converted',
    label: 'تم الحجز / تحويل',
    shortLabel: 'تم الحجز',
    badge:
      'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700',
    dot: 'bg-indigo-500',
    tabActive: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    selectClass:
      'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-300'
  },
  {
    value: 'not_interested',
    label: 'غير مهتم',
    shortLabel: 'غير مهتم',
    badge:
      'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700',
    dot: 'bg-rose-500',
    tabActive: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    selectClass:
      'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-300'
  }
];

export function resolveContactStatus(status?: ContactStatus): ContactStatus {
  if (!status) return 'not_contacted';
  return CONTACT_STATUS_OPTIONS.some((opt) => opt.value === status)
    ? status
    : 'not_contacted';
}

export function getContactStatusMeta(status?: ContactStatus): ContactStatusMeta {
  const resolved = resolveContactStatus(status);
  return CONTACT_STATUS_OPTIONS.find((opt) => opt.value === resolved) || CONTACT_STATUS_OPTIONS[0];
}

export function formatContactTimestamp(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('ar-AE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return iso.slice(0, 10);
  }
}
