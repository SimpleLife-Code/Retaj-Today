import { SectionColor } from '../types';

export interface SectionColorTheme {
  label: string;
  dot: string;
  badge: string;
  tabActive: string;
  swatch: string;
  border: string;
}

export const SECTION_COLOR_OPTIONS: { value: SectionColor; label: string }[] = [
  { value: 'emerald', label: 'أخضر (فعلي)' },
  { value: 'sky', label: 'أزرق (محتمل)' },
  { value: 'amber', label: 'ذهبي (VIP)' },
  { value: 'rose', label: 'وردي / أحمر' },
  { value: 'purple', label: 'بنفسجي' },
  { value: 'indigo', label: 'نيلي' },
  { value: 'teal', label: 'تركواز' },
  { value: 'slate', label: 'رمادي' }
];

export const SECTION_COLOR_THEMES: Record<SectionColor, SectionColorTheme> = {
  emerald: {
    label: 'أخضر',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    tabActive: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    swatch: 'bg-emerald-500',
    border: 'border-emerald-200 dark:border-emerald-800'
  },
  sky: {
    label: 'أزرق',
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    tabActive: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    swatch: 'bg-sky-500',
    border: 'border-sky-200 dark:border-sky-800'
  },
  amber: {
    label: 'ذهبي',
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700',
    tabActive: 'bg-amber-500 text-white border-amber-500 shadow-xs',
    swatch: 'bg-amber-500',
    border: 'border-amber-300 dark:border-amber-700'
  },
  rose: {
    label: 'وردي',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    tabActive: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    swatch: 'bg-rose-500',
    border: 'border-rose-200 dark:border-rose-800'
  },
  purple: {
    label: 'بنفسجي',
    dot: 'bg-purple-500',
    badge: 'bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
    tabActive: 'bg-purple-600 text-white border-purple-600 shadow-xs',
    swatch: 'bg-purple-500',
    border: 'border-purple-200 dark:border-purple-800'
  },
  indigo: {
    label: 'نيلي',
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
    tabActive: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    swatch: 'bg-indigo-500',
    border: 'border-indigo-200 dark:border-indigo-800'
  },
  teal: {
    label: 'تركواز',
    dot: 'bg-teal-500',
    badge: 'bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
    tabActive: 'bg-teal-600 text-white border-teal-600 shadow-xs',
    swatch: 'bg-teal-500',
    border: 'border-teal-200 dark:border-teal-800'
  },
  slate: {
    label: 'رمادي',
    dot: 'bg-slate-500',
    badge: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    tabActive: 'bg-slate-700 text-white border-slate-700 shadow-xs',
    swatch: 'bg-slate-500',
    border: 'border-slate-200 dark:border-slate-700'
  }
};

export function getSectionTheme(color?: string): SectionColorTheme {
  if (color && color in SECTION_COLOR_THEMES) {
    return SECTION_COLOR_THEMES[color as SectionColor];
  }
  return SECTION_COLOR_THEMES.slate;
}
