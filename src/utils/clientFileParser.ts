import * as XLSX from 'xlsx';
import * as mammothModule from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Patient, PatientCustomColumn } from '../types';

// Configure PDF.js worker locally (no external CDN, zero data leaves the browser)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type SupportedFileKind = 'excel' | 'csv' | 'word' | 'pdf' | 'image';

export type OcrLanguage = 'ara+eng' | 'ara' | 'eng';

export interface ParseProgress {
  label: string;
  progress: number; // 0..100
}

export interface ParseClientFileOptions {
  /** 1-based page numbers to extract from a PDF (default: all pages) */
  pages?: number[];
  /** Automatically run local in-browser OCR on PDF pages with no selectable text */
  runOcrIfEmpty?: boolean;
  /** Force local OCR on selected PDF pages even if text layer exists */
  forceOcrOnPdf?: boolean;
  /** OCR language for image/scanned-PDF extraction */
  ocrLang?: OcrLanguage;
  /** Optional progress callback for multi-page / OCR extraction */
  onProgress?: (progress: ParseProgress) => void;
}

export interface PdfInspectionResult {
  numPages: number;
  renderThumbnail: (pageNum: number, maxWidth?: number) => Promise<string>;
  dispose: () => Promise<void>;
}

export type BuiltInPatientImportField =
  | 'ignore'
  | 'fullName'
  | 'phone'
  | 'fileNumber'
  | 'nationalId'
  | 'age'
  | 'gender'
  | 'address'
  | 'medicalHistory'
  | 'notes';

/**
 * Column mapping target:
 * - built-in Patient field ('fullName', 'phone', etc.)
 * - existing saved custom column ('custom:<columnId>')
 * - auto-created new custom column from original file header ('new:<colIdx>')
 * - 'ignore' (only when user explicitly chooses to exclude a column)
 */
export type PatientImportField =
  | BuiltInPatientImportField
  | `custom:${string}`
  | `new:${number}`;

export function isCustomImportField(field: PatientImportField): field is `custom:${string}` {
  return field.startsWith('custom:');
}

export function isNewAutoColumnField(field: PatientImportField): field is `new:${number}` {
  return field.startsWith('new:');
}

export function getCustomColumnId(field: `custom:${string}`): string {
  return field.slice('custom:'.length);
}

export const IMPORT_FIELD_OPTIONS: { value: BuiltInPatientImportField; label: string; required?: boolean }[] = [
  { value: 'ignore', label: '— تجاهل هذا العمود —' },
  { value: 'fullName', label: 'الاسم الكامل *', required: true },
  { value: 'phone', label: 'رقم الهاتف / واتساب' },
  { value: 'fileNumber', label: 'رقم الملف الطبي' },
  { value: 'nationalId', label: 'رقم الهوية الإماراتية' },
  { value: 'age', label: 'العمر' },
  { value: 'gender', label: 'النوع (ذكر / أنثى)' },
  { value: 'address', label: 'العنوان / الإمارة' },
  { value: 'medicalHistory', label: 'التاريخ المرضي / الحساسيات' },
  { value: 'notes', label: 'ملاحظات إضافية' }
];

export interface ParsedSourceTable {
  id: string;
  label: string;
  rows: string[][];
}

export interface ParsedClientFile {
  fileName: string;
  fileSize: number;
  kind: SupportedFileKind;
  sources: ParsedSourceTable[];
  rawText: string;
  warnings: string[];
  totalPages?: number;
  extractedPages?: number[];
  usedOcr?: boolean;
}

export interface SkippedSourceRow {
  rowIndex: number; // 1-based original row number in source
  reason: string;
  rawPreview: string;
  cells: string[];
}

export interface SourceStructureAnalysis {
  headerRowIndex: number; // 0-based index into source.rows, or -1 if no header row detected
  detectedHeaders: string[]; // exact column headers from original file
  dataRowIndices: number[]; // 0-based indices into source.rows that are real data rows
  skippedRows: SkippedSourceRow[]; // title/metadata/summary/page/repeat-header rows skipped
}

export interface ImportPreviewRow {
  rowIndex: number; // 1-based original row index in source
  selected: boolean;
  /** Exact untouched cells ordered 1-to-1 with source columns (index = colIdx) */
  rawCells: string[];
  /** Extra cells added manually in Step 3 keyed by PatientCustomColumn.id */
  extraCustomValues: Record<string, string>;
  // Derived values for duplicate detection & saving (NEVER alter rawCells!)
  fullName: string;
  phone: string;
  fileNumber: string;
  nationalId: string;
  age: string;
  gender: string; // exact raw gender text (NEVER silently forced to 'ذكر'!)
  address: string;
  medicalHistory: string;
  notes: string;
  status: 'new' | 'duplicate' | 'invalid';
  duplicateSource?: 'database' | 'in-file';
  duplicateMatchLabel?: string;
  matchedPatientId?: string;
  matchedPatientName?: string;
  issues: string[];
  edited?: boolean;
}

export type DuplicatePolicy = 'skip' | 'fill-empty' | 'create-new';

export const MAX_IMPORT_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

// Convert Arabic-Indic and Eastern Arabic digits ONLY for comparison/matching keys (never modifies displayed data!)
export function toWesternDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

// Normalize Arabic text ONLY for comparison & header keyword matching (never modifies displayed data!)
export function normalizeArabicText(input: string): string {
  return toWesternDigits(input)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // remove diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '') // remove invisible bidi chars
    .replace(/\s+/g, ' ')
    .trim();
}

// Normalize phone number ONLY for duplicate comparison (handles +971 / 00971 / 05x)
export function normalizePhoneKey(phone: string): string {
  const digits = toWesternDigits(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.startsWith('00971') && digits.length >= 12) return digits.slice(5);
  if (digits.startsWith('971') && digits.length >= 11) return digits.slice(3);
  if (digits.startsWith('0') && digits.length >= 9) return digits.slice(1);
  return digits;
}

/**
 * Clean ONLY invisible control/bidi characters & line breaks while preserving exact original text,
 * digits, leading zeros, punctuation, symbols, and formatting verbatim.
 */
function cleanCellExact(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\r\n|\r|\n/g, ' ')
    .trim();
}

// Pad all rows to equal column length so columns NEVER shift relative to each other
function normalizeMatrix(rows: string[][]): string[][] {
  const nonEmpty = rows.filter((row) => row.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const maxCols = nonEmpty.reduce((max, r) => Math.max(max, r.length), 0);
  if (maxCols === 0) return [];
  return nonEmpty.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

// Strip completely trailing/leading empty columns ONLY if empty across ALL rows (keeps every real column intact)
function trimAlwaysEmptyOuterColumns(rows: string[][]): string[][] {
  if (rows.length === 0) return rows;
  const colCount = rows[0].length;
  let firstUsed = 0;
  while (firstUsed < colCount && rows.every((r) => !(r[firstUsed] || '').trim())) {
    firstUsed++;
  }
  let lastUsed = colCount - 1;
  while (lastUsed >= firstUsed && rows.every((r) => !(r[lastUsed] || '').trim())) {
    lastUsed--;
  }
  if (firstUsed === 0 && lastUsed === colCount - 1) return rows;
  return rows.map((r) => r.slice(firstUsed, lastUsed + 1));
}

// Header keyword rules (normalized Arabic & English)
const HEADER_PATTERNS: { field: Exclude<BuiltInPatientImportField, 'ignore'>; keywords: string[] }[] = [
  {
    field: 'fileNumber',
    keywords: [
      'رقم الملف', 'ملف طبي', 'كود', 'معرف', 'file number', 'file no', 'file #', 'mrn', 'code', 'patient id', 'client id'
    ]
  },
  {
    field: 'nationalId',
    keywords: [
      'الهويه', 'هويه', 'الرقم القومي', 'رقم الهويه', 'emirates id', 'national id', 'eid', 'id number', 'identity'
    ]
  },
  {
    field: 'fullName',
    keywords: [
      'الاسم الكامل', 'اسم المريض', 'اسم العميل', 'الاسم بالكامل', 'الاسم الثلاثي', 'الاسم الرباعي',
      'الاسم', 'اسم', 'المريض', 'العميل', 'full name', 'patient name', 'client name', 'customer name', 'name'
    ]
  },
  {
    field: 'phone',
    keywords: [
      'رقم الهاتف', 'رقم الجوال', 'رقم الموبايل', 'رقم التواصل', 'الهاتف', 'هاتف', 'الجوال', 'جوال',
      'الموبايل', 'موبايل', 'تليفون', 'واتساب', 'رقم الواتساب', 'تواصل', 'phone', 'mobile', 'tel', 'whatsapp', 'contact', 'cell'
    ]
  },
  {
    field: 'age',
    keywords: ['العمر', 'عمر', 'السن', 'سن', 'age']
  },
  {
    field: 'gender',
    keywords: ['النوع', 'نوع', 'الجنس', 'جنس', 'gender', 'sex']
  },
  {
    field: 'address',
    keywords: [
      'العنوان', 'عنوان', 'الاماره', 'اماره', 'المدينه', 'مدينه', 'المنطقه', 'منطقه', 'السكن',
      'address', 'emirate', 'city', 'location', 'area'
    ]
  },
  {
    field: 'medicalHistory',
    keywords: [
      'التاريخ المرضي', 'تاريخ مرضي', 'الحساسيه', 'حساسيه', 'الامراض', 'امراض مزمنه', 'تنبيه طبي',
      'medical history', 'allergies', 'allergy', 'history', 'chronic'
    ]
  },
  {
    field: 'notes',
    keywords: ['ملاحظات', 'ملاحظه', 'تفاصيل', 'وصف', 'notes', 'note', 'comment', 'comments', 'remarks']
  }
];

// Serial / index column names (not patient data fields, still preserved verbatim in table!)
function isSerialIndexHeader(norm: string): boolean {
  return ['م', 'ت', '#', 'no', 'no.', 'num', 'sr', 'sr.', 's/n', 'sn', 'id', 'مسلسل', 'الرقم', 'رقم', 'ترتيب', 'التسلسل'].includes(norm);
}

// Common title/metadata/report/footer keywords indicating a non-data row
const METADATA_LINE_PATTERNS: RegExp[] = [
  /^(تقرير|كشف\s+ب|قائمه|سجل\s+عام|بيانات\s+العملاء|جدول\s+بيانات|ملخص|تاريخ\s+الطباعه|تاريخ\s+التقرير|تاريخ\s+الاصدار|تاريخ\s+التحديث|اعداد\s*:|تم\s+الاصدار|فرع\s*:|القسم\s*:|مركز\s+رتاج|ريتاج|عياده|اجمالي\s+العدد|العدد\s+الكلي|عدد\s+السجلات|عدد\s+العملاء|عدد\s+المرضي)/,
  /^(report|summary|printed\s+on|print\s+date|date\s*:|generated\s+on|total\s+records|total\s+count|page\s+\d+|confidential|exported\s+from|branch\s*:|prepared\s+by)/i,
  /^صفحه\s*\d+(\s*(من|\/)\s*\d+)?$/,
  /^---\s*صفحه\s*\d+\s*---$/,
  /^\d+\s*\/\s*\d+$/
];

const FOOTER_SUMMARY_PATTERNS: RegExp[] = [
  /^(الاجمالي|المجموع|الاجماليات|العدد\s+الكلي|مجموع|اجمالي\s+السجلات|اجمالي\s+المرضي|اجمالي\s+العملاء|نهايه\s+التقرير|توقيع|المدير\s+المسؤول|المحاسب|الموظف\s+المختص)/,
  /^(total|grand\s+total|subtotal|sum|end\s+of\s+report|signature|approved\s+by)/i
];

function matchHeaderToBuiltInField(cell: string): BuiltInPatientImportField {
  const norm = normalizeArabicText(cell);
  if (!norm || norm.length > 45) return 'ignore';

  // Avoid confusing "اسم الشركة" / "اسم الدكتور" / "اسم الموظف" / "اسم الفرع" / "نوع الخدمة" / "نوع الكشف" with patient fields
  if (
    /^(اسم\s+(الشركه|المؤسسه|الدكتور|الطبيب|الموظف|المسؤول|الفرع|المشروع|الحمله|الخدمه|المصدر|الوسيط|الباقه|العرض|المنطقه|المدينه|العياده))/.test(norm)
  ) {
    return 'ignore';
  }
  if (/^(نوع\s+(الخدمه|الكشف|الحجز|العميل|العرض|الباقه|الاشتراك|الزياره|الطلب|الدفع|التامين|الاتصال))/.test(norm)) {
    return 'ignore';
  }
  if (/^(رقم\s+(الايصال|الفاتوره|الطلب|الحجز|المرجع|السند|العمليه|العقد|العضويه|البوليصه|التامين|التحويل|الترخيص|الغرفه|الدور|الطابق))/.test(norm)) {
    return 'ignore';
  }

  for (const rule of HEADER_PATTERNS) {
    for (const kw of rule.keywords) {
      const normKw = normalizeArabicText(kw);
      if (norm === normKw) return rule.field;
    }
  }
  for (const rule of HEADER_PATTERNS) {
    for (const kw of rule.keywords) {
      const normKw = normalizeArabicText(kw);
      // Match whole word or clear phrase containment
      if (normKw.length >= 3 && norm.includes(normKw)) {
        return rule.field;
      }
    }
  }
  return 'ignore';
}

function matchHeaderToField(
  cell: string,
  customColumns: PatientCustomColumn[] = []
): BuiltInPatientImportField | `custom:${string}` {
  const builtIn = matchHeaderToBuiltInField(cell);
  if (builtIn !== 'ignore') return builtIn;

  const norm = normalizeArabicText(cell);
  if (!norm) return 'ignore';

  for (const col of customColumns) {
    const normLabel = normalizeArabicText(col.label);
    if (normLabel && norm === normLabel) {
      return `custom:${col.id}`;
    }
  }
  return 'ignore';
}

function looksLikeDataCell(cell: string): boolean {
  const trimmed = cell.trim();
  if (!trimmed) return false;
  const western = toWesternDigits(trimmed);
  if (/(\+?971[\s-]?\d|00971|05\d[\s-]?\d{3})/.test(western)) return true;
  if (/^784[-\s]?\d{4}[-\s]?\d{7}[-\s]?\d$/.test(western)) return true;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(western) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(western)) return true;
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(western)) return true;
  if (/^\d{7,}$/.test(western.replace(/[\s\-()]/g, ''))) return true;
  return false;
}

function looksLikeHeaderLabelCell(cell: string): boolean {
  const trimmed = cell.trim();
  if (!trimmed) return false;
  if (trimmed.length > 50) return false;
  if (looksLikeDataCell(trimmed)) return false;
  const western = toWesternDigits(trimmed);
  if (/^\d+([.,]\d+)?$/.test(western)) return false; // pure number is data, not a header
  return /[\u0600-\u06FFa-zA-Z#]/.test(trimmed);
}

function countNonEmpty(row: string[]): number {
  return row.reduce((n, c) => n + ((c || '').trim() ? 1 : 0), 0);
}

/**
 * Compute the dominant column fill count of the table body (ignoring single-cell banners).
 */
function getDominantRowWidth(rows: string[][]): number {
  const counts = new Map<number, number>();
  for (const r of rows) {
    const n = countNonEmpty(r);
    if (n >= 2) {
      counts.set(n, (counts.get(n) || 0) + 1);
    }
  }
  if (counts.size === 0) return 1;
  let bestWidth = 1;
  let bestFreq = -1;
  for (const [width, freq] of counts.entries()) {
    if (freq > bestFreq || (freq === bestFreq && width > bestWidth)) {
      bestFreq = freq;
      bestWidth = width;
    }
  }
  return bestWidth;
}

/**
 * Check if a row is clearly a title banner, file metadata line, page marker, or footer summary.
 */
function classifyNonDataRow(
  row: string[],
  rowIdx: number,
  headerRowIndex: number,
  headerNormalizedSet: string[],
  dominantWidth: number
): string | null {
  const nonEmptyCells = row.map((c) => c.trim()).filter(Boolean);
  if (nonEmptyCells.length === 0) return 'سطر فارغ';

  const joinedNorm = normalizeArabicText(nonEmptyCells.join(' '));
  const firstNorm = normalizeArabicText(nonEmptyCells[0]);

  // 1) Rows BEFORE the detected header row are file titles / report headers / metadata
  if (headerRowIndex > 0 && rowIdx < headerRowIndex) {
    return nonEmptyCells.length === 1
      ? 'عنوان الملف / ترويسة غير مرتبطة بالبيانات'
      : 'تفاصيل أو بيانات وصفية قبل جدول البيانات';
  }

  // 2) Exact page numbers / page markers anywhere in document
  if (/^(صفحه|page)\s*\d+(\s*(من|of|\/)\s*\d+)?$/i.test(joinedNorm) || /^---\s*صفحه\s*\d+\s*---$/.test(joinedNorm)) {
    return 'رقم صفحة';
  }

  // 3) Single-cell banner/section divider inside a multi-column table (>= 3 columns)
  if (dominantWidth >= 3 && nonEmptyCells.length === 1) {
    const single = nonEmptyCells[0];
    if (
      METADATA_LINE_PATTERNS.some((rx) => rx.test(joinedNorm)) ||
      FOOTER_SUMMARY_PATTERNS.some((rx) => rx.test(firstNorm)) ||
      single.length >= 12 ||
      /[:—–\-]{1}/.test(single)
    ) {
      return 'عنوان فرعي / سطر فاصل بدون بيانات عميل';
    }
  }

  // 4) Repeated table header row (common in multi-page PDFs / Word exports)
  if (headerRowIndex >= 0 && rowIdx > headerRowIndex && headerNormalizedSet.length >= 2) {
    let matches = 0;
    let compared = 0;
    for (let c = 0; c < Math.min(row.length, headerNormalizedSet.length); c++) {
      const h = headerNormalizedSet[c];
      const v = normalizeArabicText(row[c] || '');
      if (!h && !v) continue;
      compared++;
      if (h && v && h === v) matches++;
    }
    if (compared >= 2 && matches >= Math.max(2, Math.floor(compared * 0.75))) {
      return 'صف عناوين مكرر';
    }
  }

  // 5) Footer / summary / totals row (e.g. الإجمالي / المجموع / عدد السجلات / Total)
  if (FOOTER_SUMMARY_PATTERNS.some((rx) => rx.test(firstNorm))) {
    // Only skip if it does NOT contain a real phone number (in case a person actually had an unusual name)
    const hasPhone = nonEmptyCells.some((c) => normalizePhoneKey(c).length >= 8);
    if (!hasPhone) {
      return 'صف إجمالي / ملخص / تذييل';
    }
  }

  // 6) Standalone report metadata rows (e.g., "تاريخ الطباعة: 2026-12-30")
  if (
    nonEmptyCells.length <= 2 &&
    METADATA_LINE_PATTERNS.some((rx) => rx.test(joinedNorm)) &&
    !nonEmptyCells.some((c) => normalizePhoneKey(c).length >= 8)
  ) {
    return 'تفاصيل الملف / تاريخ طباعة أو وصف';
  }

  // 7) Signature / decorative separator lines (e.g., "-----" or "====")
  if (nonEmptyCells.every((c) => /^[\s\-_=*•·.|/\\:]+$/.test(c))) {
    return 'خط فاصل / تنسيق فقط';
  }

  return null;
}

/**
 * Smartly find the TRUE table header row across the first 15 rows (skipping file titles,
 * report banners, print dates, empty descriptions, etc.).
 */
export function detectHeaderRowIndex(rows: string[][]): number {
  if (rows.length < 2) return -1;

  const dominantWidth = getDominantRowWidth(rows);
  const scanLimit = Math.min(15, rows.length - 1);

  let bestIdx = -1;
  let bestScore = -999;

  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;

    // A single-cell row in a multi-column table is almost always a title banner, NEVER the column header row
    if (dominantWidth >= 2 && nonEmpty.length === 1) continue;

    let knownHeaderHits = 0;
    let serialHits = 0;
    let labelLikeCount = 0;
    let dataLikeCount = 0;

    for (const cell of nonEmpty) {
      const norm = normalizeArabicText(cell);
      if (matchHeaderToBuiltInField(cell) !== 'ignore') knownHeaderHits++;
      else if (isSerialIndexHeader(norm)) serialHits++;

      if (looksLikeHeaderLabelCell(cell)) labelLikeCount++;
      if (looksLikeDataCell(cell)) dataLikeCount++;
    }

    // Score heavily against data-looking rows (phones, IDs, dates, pure numbers)
    if (dataLikeCount >= 1 && knownHeaderHits === 0) continue;

    let score = 0;
    score += knownHeaderHits * 12;
    score += serialHits * 4;
    score += (labelLikeCount / nonEmpty.length) * 10;
    score -= dataLikeCount * 15;

    // Strongly reward matching the dominant column count of the data table below
    if (dominantWidth >= 2) {
      const ratio = nonEmpty.length / dominantWidth;
      if (ratio >= 0.75 && ratio <= 1.25) {
        score += 12;
      } else if (ratio < 0.5) {
        score -= 10;
      }
    }

    // Bonus if the NEXT row looks like actual data (same or similar column count, contains data values)
    const nextRow = rows[i + 1];
    if (nextRow) {
      const nextNonEmpty = nextRow.map((c) => c.trim()).filter(Boolean);
      const nextDataHits = nextNonEmpty.filter((c) => looksLikeDataCell(c)).length;
      if (nextNonEmpty.length >= Math.max(2, Math.floor(nonEmpty.length * 0.6))) {
        score += 4;
      }
      if (nextDataHits >= 1) {
        score += 8;
      }
    }

    // Slight penalty for metadata-like wording inside a candidate row
    const joinedNorm = normalizeArabicText(nonEmpty.join(' '));
    if (nonEmpty.length <= 2 && METADATA_LINE_PATTERNS.some((rx) => rx.test(joinedNorm))) {
      score -= 18;
    }

    // Prefer earlier row on ties (closest to top of real table)
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  // Accept the detected header only if it has a solid positive score
  if (bestScore >= 12) return bestIdx;
  return -1;
}

/**
 * Backwards-compatible wrapper used by older callers.
 */
export function detectHasHeaderRow(rows: string[][]): boolean {
  return detectHeaderRowIndex(rows) === 0;
}

/**
 * Full structural analysis of a parsed sheet/table:
 * - Finds the real header row (even if preceded by title/report banners)
 * - Uses EXACT column header names from that row
 * - Classifies every non-data row transparently so ZERO rows vanish silently
 */
export function analyzeSourceStructure(
  rows: string[][],
  forcedHeaderRowIndex?: number | null
): SourceStructureAnalysis {
  if (rows.length === 0) {
    return { headerRowIndex: -1, detectedHeaders: [], dataRowIndices: [], skippedRows: [] };
  }

  const colCount = rows[0].length;
  const dominantWidth = getDominantRowWidth(rows);

  const headerRowIndex =
    forcedHeaderRowIndex === undefined
      ? detectHeaderRowIndex(rows)
      : forcedHeaderRowIndex === null
        ? -1
        : Math.max(-1, Math.min(forcedHeaderRowIndex, rows.length - 1));

  // Build exact column header names verbatim from the original file's header row
  const detectedHeaders: string[] = [];
  for (let c = 0; c < colCount; c++) {
    if (headerRowIndex >= 0) {
      const exact = cleanCellExact(rows[headerRowIndex]?.[c] || '');
      detectedHeaders.push(exact || `عمود ${c + 1}`);
    } else {
      detectedHeaders.push(`عمود ${c + 1}`);
    }
  }

  const headerNormalizedSet =
    headerRowIndex >= 0
      ? rows[headerRowIndex].map((h) => normalizeArabicText(h || ''))
      : [];

  const dataRowIndices: number[] = [];
  const skippedRows: SkippedSourceRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    if (i === headerRowIndex) continue;
    const row = rows[i];
    const reason = classifyNonDataRow(row, i, headerRowIndex, headerNormalizedSet, dominantWidth);
    if (reason) {
      skippedRows.push({
        rowIndex: i + 1,
        reason,
        rawPreview: row.map((c) => c.trim()).filter(Boolean).join(' | ').slice(0, 140),
        cells: row
      });
    } else {
      dataRowIndices.push(i);
    }
  }

  return {
    headerRowIndex,
    detectedHeaders,
    dataRowIndices,
    skippedRows
  };
}

// Split plain text lines into columns smartly (tabs, pipes, semicolons, commas, or multi-spaces)
export function parseTextLinesToRows(rawText: string): string[][] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim())
    .filter((l) => l.length > 0 && !/^---\s*صفحة\s*\d+\s*---$/.test(l));

  if (lines.length === 0) return [];

  const sample = lines.slice(0, Math.min(25, lines.length));
  const countMatches = (delim: RegExp) =>
    sample.reduce((sum, l) => sum + ((l.match(delim) || []).length > 0 ? 1 : 0), 0);

  const tabCount = countMatches(/\t/);
  const pipeCount = countMatches(/\|/);
  const semiCount = countMatches(/;/);
  const commaCount = countMatches(/,/);

  let splitter: RegExp | null = null;
  if (tabCount >= Math.max(1, Math.floor(sample.length * 0.35))) {
    splitter = /\t/;
  } else if (pipeCount >= Math.max(1, Math.floor(sample.length * 0.35))) {
    splitter = /\s*\|\s*/;
  } else if (semiCount >= Math.max(1, Math.floor(sample.length * 0.35))) {
    splitter = /\s*;\s*/;
  } else if (commaCount >= Math.max(1, Math.floor(sample.length * 0.35))) {
    splitter = /\s*,\s*/;
  }

  const rows = lines.map((line) => {
    if (splitter) {
      return line
        .split(splitter)
        .map((c) => cleanCellExact(c.replace(/^["']|["']$/g, '')));
    }
    const multiSpaceCells = line.split(/\s{2,}/).map(cleanCellExact).filter(Boolean);
    if (multiSpaceCells.length >= 2) {
      return multiSpaceCells;
    }
    return [cleanCellExact(line)];
  });

  return trimAlwaysEmptyOuterColumns(normalizeMatrix(rows));
}

// 1) Parse Excel / CSV (.xlsx, .xls, .csv) preserving EXACT formatted text verbatim
async function parseExcelOrCsvFile(file: File, kind: 'excel' | 'csv'): Promise<ParsedClientFile> {
  const warnings: string[] = [];
  const buffer = await file.arrayBuffer();

  const workbook =
    kind === 'csv'
      ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''), {
          type: 'string',
          raw: false
        })
      : XLSX.read(buffer, {
          type: 'array',
          cellDates: false,
          raw: false
        });

  const sources: ParsedSourceTable[] = [];
  const rawLines: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: false
    });

    const cleaned = trimAlwaysEmptyOuterColumns(
      normalizeMatrix(
        rawRows.map((row) =>
          Array.isArray(row) ? row.map(cleanCellExact) : [cleanCellExact(row)]
        )
      )
    );

    if (cleaned.length > 0) {
      sources.push({
        id: `sheet-${sources.length}`,
        label: `ورقة العمل: ${sheetName} (${cleaned.length} صف)`,
        rows: cleaned
      });
      rawLines.push(`--- ${sheetName} ---`);
      for (const r of cleaned.slice(0, 120)) {
        rawLines.push(r.join(' | '));
      }
    }
  }

  if (sources.length === 0) {
    warnings.push('لم يتم العثور على أي بيانات داخل ملف Excel/CSV المرفوع.');
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    kind,
    sources,
    rawText: rawLines.join('\n'),
    warnings
  };
}

// 2) Parse Word (.docx) via mammoth — respects colspan so merged title rows NEVER shift columns!
async function parseWordFile(file: File): Promise<ParsedClientFile> {
  const warnings: string[] = [];
  const buffer = await file.arrayBuffer();
  const mammothApi =
    (mammothModule as unknown as { default?: typeof mammothModule }).default || mammothModule;

  const [htmlResult, textResult] = await Promise.all([
    mammothApi.convertToHtml({ arrayBuffer: buffer }),
    mammothApi.extractRawText({ arrayBuffer: buffer })
  ]);

  const sources: ParsedSourceTable[] = [];

  // Safely parse HTML using DOMParser (never injects HTML into page DOM)
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlResult.value || '', 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));

  tables.forEach((table, idx) => {
    const trs = Array.from(table.querySelectorAll('tr'));
    const rawMatrix: string[][] = trs.map((tr) => {
      const cells: string[] = [];
      Array.from(tr.querySelectorAll('th, td')).forEach((cell) => {
        const text = cleanCellExact(cell.textContent || '');
        const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
        cells.push(text);
        for (let k = 1; k < colspan; k++) {
          cells.push('');
        }
      });
      return cells;
    });

    const matrix = trimAlwaysEmptyOuterColumns(normalizeMatrix(rawMatrix));
    if (matrix.length > 0) {
      sources.push({
        id: `word-table-${idx}`,
        label: `جدول رقم ${idx + 1} (${matrix.length} صف)`,
        rows: matrix
      });
    }
  });

  const rawText = (textResult.value || '').trim();
  const textRows = parseTextLinesToRows(rawText);
  if (textRows.length > 0) {
    sources.push({
      id: 'word-text',
      label: `النص والأسطر (${textRows.length} سطر)`,
      rows: textRows
    });
  }

  if (sources.length === 0) {
    warnings.push('لم يتم العثور على نص أو جداول قابلة للقراءة داخل ملف Word.');
  } else if (tables.length > 0) {
    warnings.push('تم اكتشاف جداول داخل ملف Word وإعطاؤها الأولوية لضمان مطابقة الأعمدة تماماً مع الملف الأصلي.');
  } else {
    warnings.push('لا يحتوي ملف Word على جداول؛ تم تقسيم الأسطر تلقائياً — يُرجى مراجعة الأعمدة بعناية.');
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    kind: 'word',
    sources,
    rawText,
    warnings
  };
}

interface PdfPositionedItem {
  str: string;
  x: number;
  xEnd: number;
  xCenter: number;
  y: number;
  width: number;
  height: number;
}

interface PdfColumnBucket {
  xStart: number;
  xEnd: number;
  center: number;
}

/**
 * Group a single PDF row's items into cell spans using horizontal gap detection.
 */
function mergePdfRowIntoSpans(bucket: PdfPositionedItem[]): PdfPositionedItem[] {
  const ltr = [...bucket].sort((a, b) => a.x - b.x);
  if (ltr.length === 0) return [];

  const totalChars = ltr.reduce((s, i) => s + Math.max(1, i.str.length), 0);
  const totalWidth = ltr.reduce((s, i) => s + Math.max(2, i.width), 0);
  const avgCharWidth = Math.max(3, totalWidth / Math.max(1, totalChars));
  const gapThreshold = Math.max(9, avgCharWidth * 2.1);

  const spans: PdfPositionedItem[] = [];
  let curr = { ...ltr[0] };

  for (let i = 1; i < ltr.length; i++) {
    const item = ltr[i];
    const gap = item.x - curr.xEnd;
    if (gap >= gapThreshold) {
      curr.str = cleanCellExact(curr.str);
      curr.xCenter = (curr.x + curr.xEnd) / 2;
      if (curr.str) spans.push(curr);
      curr = { ...item };
    } else {
      const needsSpace =
        gap >= avgCharWidth * 0.3 &&
        !curr.str.endsWith(' ') &&
        !item.str.startsWith(' ');
      curr.str = needsSpace ? `${curr.str} ${item.str}` : `${curr.str}${item.str}`;
      curr.xEnd = Math.max(curr.xEnd, item.xEnd);
      curr.width = curr.xEnd - curr.x;
      curr.height = Math.max(curr.height, item.height);
    }
  }
  curr.str = cleanCellExact(curr.str);
  curr.xCenter = (curr.x + curr.xEnd) / 2;
  if (curr.str) spans.push(curr);

  return spans;
}

/**
 * Build stable X-column intervals from multi-column rows across the PDF
 * so empty cells in any row leave their slot BLANK instead of shifting later cells!
 */
function buildPdfColumnAnchors(allRowSpans: PdfPositionedItem[][]): PdfColumnBucket[] {
  // Find dominant row span count >= 2
  const spanCounts = new Map<number, number>();
  for (const spans of allRowSpans) {
    if (spans.length >= 2) {
      spanCounts.set(spans.length, (spanCounts.get(spans.length) || 0) + 1);
    }
  }
  if (spanCounts.size === 0) return [];

  let bestCount = 2;
  let bestFreq = -1;
  for (const [count, freq] of spanCounts.entries()) {
    if (freq > bestFreq || (freq === bestFreq && count > bestCount)) {
      bestFreq = freq;
      bestCount = count;
    }
  }

  // Use rows with dominant span count (or higher) to compute accurate X-center clusters
  const candidateSpans: PdfPositionedItem[] = [];
  for (const spans of allRowSpans) {
    if (spans.length >= bestCount) {
      candidateSpans.push(...spans);
    }
  }
  if (candidateSpans.length === 0) return [];

  // Sort by X-center and merge overlapping/nearby intervals into stable columns
  const sorted = [...candidateSpans].sort((a, b) => a.xCenter - b.xCenter);
  const clusters: { items: PdfPositionedItem[]; minX: number; maxX: number; sumCenter: number }[] = [];

  for (const sp of sorted) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const lastCenter = last.sumCenter / last.items.length;
      const overlaps = sp.x <= last.maxX + 6 && sp.xEnd >= last.minX - 6;
      const closeCenter = Math.abs(sp.xCenter - lastCenter) <= 22;
      if (overlaps || closeCenter) {
        last.items.push(sp);
        last.minX = Math.min(last.minX, sp.x);
        last.maxX = Math.max(last.maxX, sp.xEnd);
        last.sumCenter += sp.xCenter;
        continue;
      }
    }
    clusters.push({
      items: [sp],
      minX: sp.x,
      maxX: sp.xEnd,
      sumCenter: sp.xCenter
    });
  }

  return clusters
    .map((cl) => ({
      xStart: cl.minX,
      xEnd: cl.maxX,
      center: cl.sumCenter / cl.items.length
    }))
    .sort((a, b) => a.center - b.center);
}

/**
 * Parse a user-entered page selection string (e.g. "1", "1-3", "2, 4", "١-٣، ٥")
 * into sorted unique 1-based page numbers within [1, maxPages].
 */
export function parsePageSelectionInput(
  input: string,
  maxPages: number
): { pages: number[]; error: string | null } {
  const cleaned = toWesternDigits(input || '')
    .replace(/،/g, ',')
    .replace(/[–—]/g, '-')
    .trim();

  if (!cleaned) {
    return { pages: [], error: 'يُرجى إدخال رقم صفحة أو نطاق مثل: 1 أو 1-3 أو 2, 4' };
  }

  const parts = cleaned
    .split(/[\s,]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const selected = new Set<number>();
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        return {
          pages: [],
          error: `النطاق «${part}» خارج عدد صفحات الملف (1 إلى ${maxPages}).`
        };
      }
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p++) selected.add(p);
      continue;
    }

    if (/^\d+$/.test(part)) {
      const num = parseInt(part, 10);
      if (num < 1 || num > maxPages) {
        return {
          pages: [],
          error: `الصفحة رقم ${num} غير موجودة (عدد صفحات الملف: ${maxPages}).`
        };
      }
      selected.add(num);
      continue;
    }

    return {
      pages: [],
      error: `صيغة غير مفهومة «${part}». استخدم أرقاماً أو نطاقاً مثل: 1-3 أو 2, 4`
    };
  }

  const pages = Array.from(selected).sort((a, b) => a - b);
  if (pages.length === 0) {
    return { pages: [], error: 'لم يتم تحديد أي صفحة صالحة.' };
  }
  return { pages, error: null };
}

/**
 * Check whether a file is a supported image format for local OCR extraction.
 */
export function isSupportedImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (/\.(png|jpe?g|webp|bmp|gif|tiff?)$/.test(lower)) return true;
  if (file.type && file.type.startsWith('image/')) return true;
  return false;
}

export function isPdfFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
}

/**
 * Inspect a PDF locally to read its total page count and render lightweight page thumbnails
 * before running extraction. Caller should invoke dispose() when finished.
 */
export async function inspectPdfFile(file: File): Promise<PdfInspectionResult> {
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('حجم الملف كبير جداً (الحد الأقصى 20 ميجابايت). يُرجى تقسيم الملف والمحاولة مجدداً.');
  }
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const thumbCache = new Map<string, string>();

  const renderThumbnail = async (pageNum: number, maxWidth = 180): Promise<string> => {
    const safePage = Math.max(1, Math.min(pageNum, pdf.numPages));
    const cacheKey = `${safePage}:${maxWidth}`;
    const cached = thumbCache.get(cacheKey);
    if (cached) return cached;

    const page = await pdf.getPage(safePage);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, Math.max(0.15, maxWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    thumbCache.set(cacheKey, dataUrl);
    return dataUrl;
  };

  const dispose = async () => {
    thumbCache.clear();
    try {
      await loadingTask.destroy();
    } catch {}
  };

  return {
    numPages: pdf.numPages,
    renderThumbnail,
    dispose
  };
}

function mapTesseractStatusToArabic(status: string): string {
  switch (status) {
    case 'loading tesseract core':
      return 'جاري تجهيز محرك القراءة المحلي...';
    case 'initializing tesseract':
      return 'جاري تهيئة محرك القراءة الضوئية...';
    case 'loading language traineddata':
      return 'جاري تحميل حزمة اللغة للتعرّف على النص...';
    case 'initializing api':
      return 'جاري بدء تحليل الصورة محلياً...';
    case 'recognizing text':
      return 'جاري استخراج النصوص والجدول من الصورة...';
    default:
      return 'جاري معالجة الصورة محلياً داخل جهازك...';
  }
}

/**
 * Convert positioned OCR words (top-down canvas coordinates) into row spans
 * compatible with buildPdfColumnAnchors().
 */
function ocrBlocksToRowSpans(
  blocks: Array<{
    paragraphs?: Array<{
      lines?: Array<{
        text?: string;
        bbox?: { x0: number; y0: number; x1: number; y1: number };
        words?: Array<{
          text?: string;
          bbox?: { x0: number; y0: number; x1: number; y1: number };
        }>;
      }>;
    }>;
  }> | null
): {
  rowSpans: PdfPositionedItem[][];
  linesText: string[];
  arabicChars: number;
  latinChars: number;
} {
  const items: PdfPositionedItem[] = [];
  let arabicChars = 0;
  let latinChars = 0;

  if (blocks) {
    for (const block of blocks) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          for (const word of line.words || []) {
            const cleaned = (word.text || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
            if (!cleaned.trim() || !word.bbox) continue;

            const arabicMatches = cleaned.match(/[\u0600-\u06FF]/g);
            const latinMatches = cleaned.match(/[a-zA-Z]/g);
            arabicChars += arabicMatches ? arabicMatches.length : 0;
            latinChars += latinMatches ? latinMatches.length : 0;

            const x = Number(word.bbox.x0) || 0;
            const xEnd = Math.max(Number(word.bbox.x1) || x + 4, x + 2);
            const y0 = Number(word.bbox.y0) || 0;
            const y1 = Math.max(Number(word.bbox.y1) || y0 + 10, y0 + 4);
            const height = y1 - y0;
            const yCenter = (y0 + y1) / 2;

            items.push({
              str: cleaned,
              x,
              xEnd,
              xCenter: (x + xEnd) / 2,
              y: yCenter,
              width: xEnd - x,
              height
            });
          }
        }
      }
    }
  }

  if (items.length === 0) {
    return { rowSpans: [], linesText: [], arabicChars, latinChars };
  }

  // OCR coordinates are top-down (smaller Y = higher row)
  items.sort((a, b) => a.y - b.y || a.x - b.x);

  const rowBuckets: PdfPositionedItem[][] = [];
  for (const item of items) {
    const tolerance = Math.max(6, item.height * 0.65);
    const lastBucket = rowBuckets[rowBuckets.length - 1];
    if (lastBucket && Math.abs(lastBucket[0].y - item.y) <= tolerance) {
      lastBucket.push(item);
    } else {
      rowBuckets.push([item]);
    }
  }

  const rowSpans: PdfPositionedItem[][] = [];
  const linesText: string[] = [];

  for (const bucket of rowBuckets) {
    const spans = mergePdfRowIntoSpans(bucket);
    if (spans.length === 0) continue;
    rowSpans.push(spans);
    linesText.push(spans.map((s) => s.str).join(' | '));
  }

  return { rowSpans, linesText, arabicChars, latinChars };
}

/**
 * Convert positioned row spans into aligned matrix + sequential fallback sources
 * using uniform document RTL direction.
 */
function buildSourcesFromPositionedSpans(
  allRowSpans: PdfPositionedItem[][],
  isRtlDocument: boolean,
  sourcePrefix: 'pdf' | 'ocr'
): ParsedSourceTable[] {
  const columnAnchors = buildPdfColumnAnchors(allRowSpans);
  const alignedRows: string[][] = [];
  const sequentialRows: string[][] = [];

  for (const spans of allRowSpans) {
    if (columnAnchors.length >= 2) {
      const totalTableWidth =
        columnAnchors[columnAnchors.length - 1].xEnd - columnAnchors[0].xStart;
      if (spans.length === 1 && spans[0].width > totalTableWidth * 0.45) {
        const bannerRow = new Array(columnAnchors.length).fill('');
        bannerRow[0] = spans[0].str;
        alignedRows.push(bannerRow);
      } else {
        const rowCells = new Array(columnAnchors.length).fill('');
        for (const sp of spans) {
          let bestCol = 0;
          let bestDist = Infinity;
          for (let c = 0; c < columnAnchors.length; c++) {
            const anchor = columnAnchors[c];
            const dist =
              sp.xCenter >= anchor.xStart && sp.xCenter <= anchor.xEnd
                ? 0
                : Math.min(
                    Math.abs(sp.xCenter - anchor.center),
                    Math.abs(sp.x - anchor.xEnd),
                    Math.abs(sp.xEnd - anchor.xStart)
                  );
            if (dist < bestDist) {
              bestDist = dist;
              bestCol = c;
            }
          }
          rowCells[bestCol] = rowCells[bestCol]
            ? `${rowCells[bestCol]} ${sp.str}`
            : sp.str;
        }
        const ordered = isRtlDocument ? [...rowCells].reverse() : rowCells;
        alignedRows.push(ordered.map(cleanCellExact));
      }
    }

    const seqOrdered = isRtlDocument ? [...spans].reverse() : spans;
    sequentialRows.push(seqOrdered.map((s) => cleanCellExact(s.str)));
  }

  const sources: ParsedSourceTable[] = [];
  const noun = sourcePrefix === 'pdf' ? 'PDF' : 'الصورة';

  if (alignedRows.length > 0) {
    const matrix = trimAlwaysEmptyOuterColumns(normalizeMatrix(alignedRows));
    sources.push({
      id: `${sourcePrefix}-aligned`,
      label: `أعمدة ${noun} المحاذية تلقائياً (${matrix.length} صف × ${matrix[0]?.length || 0} عمود)`,
      rows: matrix
    });
  }

  if (sequentialRows.length > 0) {
    const seqMatrix = trimAlwaysEmptyOuterColumns(normalizeMatrix(sequentialRows));
    const isSame =
      sources.length > 0 &&
      sources[0].rows.length === seqMatrix.length &&
      sources[0].rows[0]?.length === seqMatrix[0]?.length &&
      JSON.stringify(sources[0].rows.slice(0, 5)) === JSON.stringify(seqMatrix.slice(0, 5));
    if (!isSame) {
      sources.push({
        id: `${sourcePrefix}-sequential`,
        label: `صفوف ${noun} المتسلسلة (${seqMatrix.length} صف)`,
        rows: seqMatrix
      });
    }
  }

  return sources;
}

/**
 * Prepare an image file onto a canvas with gentle bounds so OCR stays crisp & fast
 * (falls back to raw File for formats like TIFF that browser <img> may not decode).
 */
async function prepareImageForOcr(file: File): Promise<HTMLCanvasElement | File> {
  if (/\.tiff?$/i.test(file.name)) return file;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const maxDim = 2600;
    const minDim = 900;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    const largest = Math.max(width, height);
    if (largest > maxDim) {
      const ratio = maxDim / largest;
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    } else if (largest > 0 && largest < minDim) {
      const ratio = Math.min(2, minDim / largest);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// 3) Parse PDF (.pdf) locally via pdfjs-dist with page selection, X-column alignment & local OCR fallback
async function parsePdfFile(
  file: File,
  options: ParseClientFileOptions = {}
): Promise<ParsedClientFile> {
  const warnings: string[] = [];
  const {
    runOcrIfEmpty = true,
    forceOcrOnPdf = false,
    ocrLang = 'ara+eng',
    onProgress
  } = options;

  onProgress?.({ label: 'جاري فتح ملف PDF محلياً...', progress: 5 });

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  const requestedPages =
    options.pages && options.pages.length > 0
      ? Array.from(
          new Set(
            options.pages.filter((p) => Number.isInteger(p) && p >= 1 && p <= totalPages)
          )
        ).sort((a, b) => a - b)
      : Array.from({ length: totalPages }, (_, i) => i + 1);

  if (requestedPages.length === 0) {
    await loadingTask.destroy().catch(() => {});
    throw new Error('لم يتم اختيار أي صفحة صالحة من ملف PDF.');
  }

  const allRowSpans: PdfPositionedItem[][] = [];
  const rawPagesText: string[] = [];
  let totalArabicChars = 0;
  let totalLatinChars = 0;
  let usedOcr = false;
  let ocrWorker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>> | null = null;
  let activePageIdx = 0;

  try {
    for (let i = 0; i < requestedPages.length; i++) {
      activePageIdx = i;
      const pageNum = requestedPages[i];
      const basePct = Math.round((i / requestedPages.length) * 90);
      onProgress?.({
        label: `جاري قراءة الصفحة ${pageNum} (${i + 1} من ${requestedPages.length})...`,
        progress: Math.max(8, basePct)
      });

      const page = await pdf.getPage(pageNum);
      let items: PdfPositionedItem[] = [];

      if (!forceOcrOnPdf) {
        const textContent = await page.getTextContent();
        for (const rawItem of textContent.items) {
          if ('str' in rawItem && typeof rawItem.str === 'string') {
            const cleaned = rawItem.str.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
            if (!cleaned.trim()) continue;

            const arabicMatches = cleaned.match(/[\u0600-\u06FF]/g);
            const latinMatches = cleaned.match(/[a-zA-Z]/g);
            totalArabicChars += arabicMatches ? arabicMatches.length : 0;
            totalLatinChars += latinMatches ? latinMatches.length : 0;

            const transform = Array.isArray(rawItem.transform)
              ? rawItem.transform
              : [1, 0, 0, 1, 0, 0];
            const x = Number(transform[4]) || 0;
            const y = Number(transform[5]) || 0;
            const width = Math.max(Number(rawItem.width) || cleaned.length * 4, 1);
            const height = Math.max(
              Number(rawItem.height) || Math.abs(Number(transform[3])) || 10,
              4
            );

            items.push({
              str: cleaned,
              x,
              xEnd: x + width,
              xCenter: x + width / 2,
              y,
              width,
              height
            });
          }
        }
      }

      if (items.length > 0) {
        // Sort top-to-bottom (higher Y first in PDF coordinates)
        items.sort((a, b) => b.y - a.y || a.x - b.x);

        const rowBuckets: PdfPositionedItem[][] = [];
        for (const item of items) {
          const tolerance = Math.max(4, item.height * 0.6);
          const lastBucket = rowBuckets[rowBuckets.length - 1];
          if (lastBucket && Math.abs(lastBucket[0].y - item.y) <= tolerance) {
            lastBucket.push(item);
          } else {
            rowBuckets.push([item]);
          }
        }

        const pageLinesText: string[] = [];
        for (const bucket of rowBuckets) {
          const spans = mergePdfRowIntoSpans(bucket);
          if (spans.length === 0) continue;
          allRowSpans.push(spans);
          pageLinesText.push(spans.map((s) => s.str).join(' | '));
        }

        if (pageLinesText.length > 0) {
          rawPagesText.push(`--- صفحة ${pageNum} ---\n${pageLinesText.join('\n')}`);
        }
        continue;
      }

      // Scanned PDF page or forced OCR mode — run 100% local in-browser OCR!
      if (runOcrIfEmpty || forceOcrOnPdf) {
        usedOcr = true;
        onProgress?.({
          label: `الصفحة ${pageNum} مصوّرة — جاري القراءة الضوئية محلياً...`,
          progress: Math.max(10, basePct)
        });

        const baseViewport = page.getViewport({ scale: 1 });
        const ocrScale = Math.min(2.5, Math.max(1.5, 1900 / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale: ocrScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;

        if (!ocrWorker) {
          const { createWorker } = await import('tesseract.js');
          ocrWorker = await createWorker(ocrLang, undefined, {
            logger: (msg) => {
              const pStart = Math.round((activePageIdx / requestedPages.length) * 90);
              const pSpan = Math.round(90 / requestedPages.length);
              const inner = Math.max(0, Math.min(1, msg.progress || 0));
              onProgress?.({
                label: `صفحة ${requestedPages[activePageIdx]}: ${mapTesseractStatusToArabic(msg.status)}`,
                progress: Math.min(96, pStart + Math.round(inner * pSpan))
              });
            }
          });
        }

        const ocrResult = await ocrWorker.recognize(canvas, undefined, {
          text: true,
          blocks: true
        });
        const extracted = ocrBlocksToRowSpans(ocrResult.data.blocks);
        totalArabicChars += extracted.arabicChars;
        totalLatinChars += extracted.latinChars;

        if (extracted.rowSpans.length > 0) {
          allRowSpans.push(...extracted.rowSpans);
          rawPagesText.push(`--- صفحة ${pageNum} (OCR) ---\n${extracted.linesText.join('\n')}`);
        } else if (ocrResult.data.text?.trim()) {
          const fallbackRows = parseTextLinesToRows(ocrResult.data.text);
          rawPagesText.push(`--- صفحة ${pageNum} (OCR) ---\n${ocrResult.data.text.trim()}`);
          for (const fr of fallbackRows) {
            allRowSpans.push(
              fr.map((str, idx) => ({
                str,
                x: idx * 100,
                xEnd: idx * 100 + 80,
                xCenter: idx * 100 + 40,
                y: 0,
                width: 80,
                height: 12
              }))
            );
          }
        }
      }
    }
  } finally {
    if (ocrWorker) {
      await ocrWorker.terminate().catch(() => {});
    }
    await loadingTask.destroy().catch(() => {});
  }

  onProgress?.({ label: 'جاري محاذاة الأعمدة والصفوف...', progress: 97 });

  const isRtlDocument = totalArabicChars > 0 && totalArabicChars >= totalLatinChars * 0.35;
  const sources = buildSourcesFromPositionedSpans(allRowSpans, isRtlDocument, 'pdf');
  const rawText = rawPagesText.join('\n\n').trim();

  if (sources.length === 0) {
    warnings.push(
      runOcrIfEmpty || forceOcrOnPdf
        ? 'لم يتم العثور على نص واضح في الصفحات المحددة حتى بعد القراءة الضوئية. تأكد من وضوح الصفحات أو جرّب اختيار لغة أخرى.'
        : 'لم يتم العثور على نص قابل للنسخ في الصفحات المحددة (قد تكون مصوّرة). فعّل خيار «القراءة الضوئية (OCR)» وأعد المحاولة.'
    );
  } else if (usedOcr) {
    warnings.push(
      `تم استخراج ${requestedPages.length} صفحة باستخدام القراءة الضوئية المحلية (OCR) داخل جهازك دون إرسال الملف للخارج. يُرجى مطابقة الأرقام والأسماء مع «النص الخام» بدقة قبل الحفظ.`
    );
  } else {
    warnings.push(
      `تم استخراج ${requestedPages.length === totalPages ? `جميع الصفحات (${totalPages})` : `الصفحات المحددة (${requestedPages.join(', ')}) من أصل ${totalPages}`} مع محاذاة الأعمدة وفق إحداثيات الجدول الأصلية.`
    );
  }

  onProgress?.({ label: 'اكتمل الاستخراج!', progress: 100 });

  return {
    fileName: file.name,
    fileSize: file.size,
    kind: 'pdf',
    sources,
    rawText,
    warnings,
    totalPages,
    extractedPages: requestedPages,
    usedOcr
  };
}

// 4) Parse Image files (.png, .jpg, .jpeg, .webp, .bmp, .gif, .tif, .tiff) using 100% local Tesseract.js OCR
async function parseImageFile(
  file: File,
  options: ParseClientFileOptions = {}
): Promise<ParsedClientFile> {
  const { ocrLang = 'ara+eng', onProgress } = options;
  const warnings: string[] = [];

  onProgress?.({ label: 'جاري تجهيز الصورة للقراءة المحلية...', progress: 6 });
  const preparedInput = await prepareImageForOcr(file);

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(ocrLang, undefined, {
    logger: (msg) => {
      const pct = Math.max(8, Math.min(95, Math.round((msg.progress || 0) * 90) + 5));
      onProgress?.({
        label: mapTesseractStatusToArabic(msg.status),
        progress: pct
      });
    }
  });

  let rawText = '';
  const sources: ParsedSourceTable[] = [];

  try {
    const result = await worker.recognize(preparedInput, undefined, {
      text: true,
      blocks: true
    });

    rawText = (result.data.text || '').trim();
    const extracted = ocrBlocksToRowSpans(result.data.blocks);
    const isRtl =
      extracted.arabicChars > 0 && extracted.arabicChars >= extracted.latinChars * 0.35;

    if (extracted.rowSpans.length > 0) {
      sources.push(...buildSourcesFromPositionedSpans(extracted.rowSpans, isRtl, 'ocr'));
    }

    const textRows = parseTextLinesToRows(rawText);
    if (textRows.length > 0) {
      const isDuplicate =
        sources.length > 0 &&
        sources[0].rows.length === textRows.length &&
        JSON.stringify(sources[0].rows.slice(0, 4)) === JSON.stringify(textRows.slice(0, 4));
      if (!isDuplicate) {
        sources.push({
          id: 'ocr-lines',
          label: `أسطر النص المستخرجة (${textRows.length} سطر)`,
          rows: textRows
        });
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
  }

  if (sources.length === 0) {
    warnings.push(
      'لم يتم العثور على نص واضح قابل للقراءة داخل الصورة. يُرجى استخدام صورة أوضح أو إضاءة أفضل أو تجربة تغيير لغة القراءة (عربي فقط / إنجليزي فقط).'
    );
  } else {
    warnings.push(
      'تمت قراءة الصورة محلياً داخل متصفحك بسرية تامة دون رفعها لأي خادم خارجي. يُرجى مراجعة ومطابقة الأسماء والأرقام مع الصورة الأصلية قبل التأكيد.'
    );
  }

  onProgress?.({ label: 'اكتملت قراءة الصورة!', progress: 100 });

  return {
    fileName: file.name,
    fileSize: file.size,
    kind: 'image',
    sources,
    rawText,
    warnings,
    usedOcr: true
  };
}

export async function parseClientFile(
  file: File,
  options?: ParseClientFileOptions
): Promise<ParsedClientFile> {
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('حجم الملف كبير جداً (الحد الأقصى 20 ميجابايت). يُرجى تقسيم الملف والمحاولة مجدداً.');
  }

  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    return parseExcelOrCsvFile(file, 'excel');
  }
  if (lower.endsWith('.csv')) {
    return parseExcelOrCsvFile(file, 'csv');
  }
  if (lower.endsWith('.docx')) {
    return parseWordFile(file);
  }
  if (lower.endsWith('.doc')) {
    throw new Error(
      'صيغة Word القديمة (.doc) غير مدعومة مباشرة لضمان عدم تلف النصوص العربية. يُرجى حفظ الملف بصيغة (.docx) أو (.xlsx) ثم إعادة رفعه.'
    );
  }
  if (isPdfFile(file)) {
    return parsePdfFile(file, options);
  }
  if (isSupportedImageFile(file)) {
    return parseImageFile(file, options);
  }

  throw new Error(
    'صيغة الملف غير مدعومة. الصيغ المدعومة هي: Excel (.xlsx, .xls, .csv)، Word (.docx)، PDF (.pdf)، والصور (.png, .jpg, .jpeg, .webp, .bmp, .tiff).'
  );
}

/**
 * Auto-map columns preserving 100% of columns from the original file:
 * - Recognizes built-in Patient fields (fullName, phone, etc.)
 * - Recognizes already-saved custom columns by exact normalized header match
 * - Keeps EVERY OTHER original column as `new:${colIdx}` so ZERO columns or values are dropped!
 *   (Serial index columns like "م" or "#" stay preserved verbatim as `new:${colIdx}` unless user sets ignore.)
 */
export function autoMapColumns(
  rows: string[][],
  headerRowIndexOrHasHeader: number | boolean,
  customColumns: PatientCustomColumn[] = []
): PatientImportField[] {
  if (rows.length === 0) return [];
  const colCount = rows[0].length;
  const headerIdx =
    typeof headerRowIndexOrHasHeader === 'boolean'
      ? headerRowIndexOrHasHeader
        ? 0
        : -1
      : headerRowIndexOrHasHeader;

  const mapping: PatientImportField[] = new Array(colCount).fill('ignore');
  const used = new Set<string>();

  // 1) Map from exact header row names
  if (headerIdx >= 0 && rows[headerIdx]) {
    for (let c = 0; c < colCount; c++) {
      const candidate = matchHeaderToField(rows[headerIdx][c] || '', customColumns);
      if (candidate !== 'ignore' && !used.has(candidate)) {
        mapping[c] = candidate;
        used.add(candidate);
      }
    }
  }

  // 2) Fill remaining key identity fields via safe value heuristics ONLY when unambiguous
  const dataStart = headerIdx >= 0 ? headerIdx + 1 : 0;
  const dataRows = rows.slice(dataStart, dataStart + 25).filter((r) => countNonEmpty(r) >= 2);
  if (dataRows.length > 0) {
    for (let c = 0; c < colCount; c++) {
      if (mapping[c] !== 'ignore') continue;
      const values = dataRows.map((r) => (r[c] || '').trim()).filter(Boolean);
      if (values.length === 0) continue;

      const eidMatches = values.filter((v) => /^784[-\s]?\d{4}[-\s]?\d{7}[-\s]?\d$/.test(toWesternDigits(v))).length;
      const phoneMatches = values.filter(
        (v) => normalizePhoneKey(v).length >= 8 && !/^784/.test(toWesternDigits(v).replace(/\D/g, ''))
      ).length;
      const genderMatches = values.filter((v) => /^(ذكر|انثي|انثى|male|female|m|f)$/i.test(normalizeArabicText(v))).length;
      const fileNumMatches = values.filter((v) => /^[a-zA-Z]{2,5}[-_]\d+$/i.test(v)).length;

      if (!used.has('nationalId') && eidMatches / values.length >= 0.6) {
        mapping[c] = 'nationalId';
        used.add('nationalId');
      } else if (!used.has('phone') && phoneMatches / values.length >= 0.6) {
        mapping[c] = 'phone';
        used.add('phone');
      } else if (!used.has('gender') && genderMatches / values.length >= 0.7) {
        mapping[c] = 'gender';
        used.add('gender');
      } else if (!used.has('fileNumber') && fileNumMatches / values.length >= 0.7) {
        mapping[c] = 'fileNumber';
        used.add('fileNumber');
      } else if (!used.has('fullName')) {
        const headerNorm = headerIdx >= 0 ? normalizeArabicText(rows[headerIdx]?.[c] || '') : '';
        if (!isSerialIndexHeader(headerNorm)) {
          const alphaMatches = values.filter((v) => /[\u0600-\u06FFa-zA-Z]{3,}/.test(v)).length;
          if (alphaMatches / values.length >= 0.7 && values.some((v) => v.includes(' '))) {
            mapping[c] = 'fullName';
            used.add('fullName');
          }
        }
      }
    }
  }

  // 3) CRITICAL GUARANTEE: Preserve every remaining column verbatim using its exact original file header!
  for (let c = 0; c < colCount; c++) {
    if (mapping[c] === 'ignore') {
      const hasAnyValue = rows.slice(dataStart).some((r) => (r[c] || '').trim() !== '');
      const hasHeader = headerIdx >= 0 && (rows[headerIdx]?.[c] || '').trim() !== '';
      if (hasAnyValue || hasHeader) {
        mapping[c] = `new:${c}`;
      }
    }
  }

  return mapping;
}

export function normalizeGenderForStorage(raw: string): { value: 'ذكر' | 'أنثى'; matched: boolean } {
  const norm = normalizeArabicText(raw);
  if (!norm) return { value: 'ذكر', matched: false };
  if (['انثي', 'انثى', 'سيده', 'امراه', 'بنت', 'female', 'f'].includes(norm)) {
    return { value: 'أنثى', matched: true };
  }
  if (['ذكر', 'رجل', 'شاب', 'ولد', 'male', 'm'].includes(norm)) {
    return { value: 'ذكر', matched: true };
  }
  return { value: 'ذكر', matched: false };
}

/**
 * Derive structured Patient fields from rawCells + mapping WITHOUT altering rawCells!
 */
export function deriveFieldsFromRawCells(
  rawCells: string[],
  mapping: PatientImportField[]
): {
  fullName: string;
  phone: string;
  fileNumber: string;
  nationalId: string;
  age: string;
  gender: string;
  address: string;
  medicalHistory: string;
  notes: string;
} {
  const derived = {
    fullName: '',
    phone: '',
    fileNumber: '',
    nationalId: '',
    age: '',
    gender: '',
    address: '',
    medicalHistory: '',
    notes: ''
  };

  mapping.forEach((field, colIdx) => {
    if (field === 'ignore' || isCustomImportField(field) || isNewAutoColumnField(field)) return;
    const val = (rawCells[colIdx] || '').trim();
    if (!val) return;
    derived[field] = derived[field] ? `${derived[field]} - ${val}` : val;
  });

  return derived;
}

/**
 * Build preview rows keeping EXACT rawCells verbatim from the original file!
 * ZERO silent edits, ZERO digit conversion, ZERO fake defaults.
 */
export function buildImportPreviewRowsFromIndices(
  rows: string[][],
  dataRowIndices: number[],
  mapping: PatientImportField[],
  existingPatients: Patient[]
): ImportPreviewRow[] {
  const baseRows: ImportPreviewRow[] = dataRowIndices.map((sourceIdx) => {
    const rawCells = (rows[sourceIdx] || []).map(cleanCellExact);
    const derived = deriveFieldsFromRawCells(rawCells, mapping);

    return {
      rowIndex: sourceIdx + 1,
      selected: true,
      rawCells,
      extraCustomValues: {},
      ...derived,
      status: 'new',
      issues: []
    };
  });

  return recomputeRowStatuses(baseRows, existingPatients, true);
}

// Re-evaluate row validity & duplicates cleanly without altering ANY cell text!
export function recomputeRowStatuses(
  rows: ImportPreviewRow[],
  existingPatients: Patient[],
  updateDefaultSelection = false
): ImportPreviewRow[] {
  const existingByFileNum = new Map<string, Patient>();
  const existingByPhone = new Map<string, Patient>();
  const existingByName = new Map<string, Patient>();

  for (const p of existingPatients) {
    if (p.fileNumber) existingByFileNum.set(p.fileNumber.trim().toLowerCase(), p);
    const pk = normalizePhoneKey(p.phone);
    if (pk) existingByPhone.set(pk, p);
    const nk = normalizeArabicText(p.fullName);
    if (nk) existingByName.set(nk, p);
  }

  const seenFileNums = new Map<string, number>();
  const seenPhones = new Map<string, number>();
  const seenNames = new Map<string, number>();

  return rows.map((row) => {
    const fullName = (row.fullName || '').trim();
    const phone = (row.phone || '').trim();
    const hasAnyData = row.rawCells.some((c) => (c || '').trim() !== '');

    if (!hasAnyData) {
      return {
        ...row,
        status: 'invalid',
        selected: false,
        duplicateSource: undefined,
        duplicateMatchLabel: undefined,
        matchedPatientId: undefined,
        matchedPatientName: undefined,
        issues: ['صف فارغ بالكامل']
      };
    }

    if (!fullName) {
      return {
        ...row,
        status: 'invalid',
        selected: false,
        duplicateSource: undefined,
        duplicateMatchLabel: undefined,
        matchedPatientId: undefined,
        matchedPatientName: undefined,
        issues: ['الاسم الكامل مفقود — حدّد عمود الاسم أو عدّل الخلية']
      };
    }

    const issues: string[] = [];
    if (!phone) {
      issues.push('رقم الهاتف فارغ في الملف الأصلي');
    }

    // Compare using normalized keys ONLY (never mutates row.phone / row.fullName / row.rawCells!)
    const fileKey = (row.fileNumber || '').trim().toLowerCase();
    const phoneKey = normalizePhoneKey(phone);
    const nameKey = normalizeArabicText(fullName);

    let duplicateSource: 'database' | 'in-file' | undefined;
    let duplicateMatchLabel: string | undefined;
    let matchedPatientId: string | undefined;
    let matchedPatientName: string | undefined;

    if (fileKey && existingByFileNum.has(fileKey)) {
      const m = existingByFileNum.get(fileKey)!;
      duplicateSource = 'database';
      duplicateMatchLabel = `تطابق رقم الملف (${m.fileNumber})`;
      matchedPatientId = m.id;
      matchedPatientName = m.fullName;
    } else if (phoneKey && existingByPhone.has(phoneKey)) {
      const m = existingByPhone.get(phoneKey)!;
      duplicateSource = 'database';
      duplicateMatchLabel = `تطابق رقم الهاتف مع «${m.fullName}»`;
      matchedPatientId = m.id;
      matchedPatientName = m.fullName;
    } else if (nameKey && existingByName.has(nameKey)) {
      const m = existingByName.get(nameKey)!;
      duplicateSource = 'database';
      duplicateMatchLabel = `تطابق الاسم مع «${m.fullName}»`;
      matchedPatientId = m.id;
      matchedPatientName = m.fullName;
    } else if (fileKey && seenFileNums.has(fileKey)) {
      duplicateSource = 'in-file';
      duplicateMatchLabel = `مكرر داخل الملف مع الصف ${seenFileNums.get(fileKey)} (رقم الملف)`;
    } else if (phoneKey && seenPhones.has(phoneKey)) {
      duplicateSource = 'in-file';
      duplicateMatchLabel = `مكرر داخل الملف مع الصف ${seenPhones.get(phoneKey)} (الهاتف)`;
    } else if (nameKey && seenNames.has(nameKey)) {
      duplicateSource = 'in-file';
      duplicateMatchLabel = `مكرر داخل الملف مع الصف ${seenNames.get(nameKey)} (الاسم)`;
    }

    if (fileKey && !seenFileNums.has(fileKey)) seenFileNums.set(fileKey, row.rowIndex);
    if (phoneKey && !seenPhones.has(phoneKey)) seenPhones.set(phoneKey, row.rowIndex);
    if (nameKey && !seenNames.has(nameKey)) seenNames.set(nameKey, row.rowIndex);

    return {
      ...row,
      selected: updateDefaultSelection ? !duplicateSource : row.selected,
      status: duplicateSource ? 'duplicate' : 'new',
      duplicateSource,
      duplicateMatchLabel,
      matchedPatientId,
      matchedPatientName,
      issues
    };
  });
}

// Compute safe next numeric RMC-XXXX file number without colliding with existing patients
export function getNextFileNumberSeed(existingPatients: Patient[]): number {
  let maxNum = 1000;
  for (const p of existingPatients) {
    const match = (p.fileNumber || '').match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num >= maxNum && num < 9999999) {
        maxNum = num;
      }
    }
  }
  return maxNum + 1;
}

// Download skipped or failed rows as UTF-8 BOM CSV so ZERO data is ever lost
export function downloadRowsAsCsv(
  rows: { rowIndex: number; fullName: string; phone: string; reason: string }[],
  fileName: string
) {
  const headers = ['رقم الصف في الملف', 'الاسم', 'الهاتف', 'السبب / الحالة'];
  const csvRows = rows.map((r) => [
    r.rowIndex,
    `"${(r.fullName || '').replace(/"/g, '""')}"`,
    `"${(r.phone || '').replace(/"/g, '""')}"`,
    `"${(r.reason || '').replace(/"/g, '""')}"`
  ]);
  const csv = '\uFEFF' + [headers.join(','), ...csvRows.map((x) => x.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
