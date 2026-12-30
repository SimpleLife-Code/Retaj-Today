import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileUp,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  FolderKanban,
  RefreshCw,
  Check,
  Plus,
  Edit2,
  X,
  Columns3,
  Filter,
  RotateCcw,
  Image as ImageIcon,
  ScanText,
  Layers
} from 'lucide-react';
import { Patient, PatientSection, PatientCustomColumn, ContactStatus } from '../types';
import { getSectionTheme } from '../utils/sectionColors';
import { CONTACT_STATUS_OPTIONS } from '../utils/contactStatus';
import {
  parseClientFile,
  ParsedClientFile,
  PatientImportField,
  IMPORT_FIELD_OPTIONS,
  isCustomImportField,
  isNewAutoColumnField,
  getCustomColumnId,
  analyzeSourceStructure,
  autoMapColumns,
  buildImportPreviewRowsFromIndices,
  deriveFieldsFromRawCells,
  normalizeGenderForStorage,
  toWesternDigits,
  recomputeRowStatuses,
  getNextFileNumberSeed,
  downloadRowsAsCsv,
  ImportPreviewRow,
  SkippedSourceRow,
  DuplicatePolicy,
  isPdfFile,
  isSupportedImageFile,
  inspectPdfFile,
  PdfInspectionResult,
  parsePageSelectionInput,
  OcrLanguage,
  ParseProgress
} from '../utils/clientFileParser';

interface ImportClientsModalProps {
  isOpen: boolean;
  onClose: () => void;
  patients: Patient[];
  patientSections: PatientSection[];
  customColumns: PatientCustomColumn[];
  defaultSectionId?: string;
  onSaveCustomColumn: (column: PatientCustomColumn) => Promise<void>;
  onCommitPatient: (patient: Patient) => Promise<void>;
  onPatientsBatchUpdated: (added: Patient[], updated: Patient[]) => void;
}

type WizardStep = 'upload' | 'map' | 'review' | 'result';
type ReviewFilter = 'all' | 'new' | 'duplicate' | 'invalid' | 'selected';

interface ImportReport {
  addedCount: number;
  updatedCount: number;
  skippedRows: { rowIndex: number; fullName: string; phone: string; reason: string }[];
  failedRows: { rowIndex: number; fullName: string; phone: string; reason: string }[];
  targetSectionName: string;
}

export const ImportClientsModal: React.FC<ImportClientsModalProps> = ({
  isOpen,
  onClose,
  patients,
  patientSections,
  customColumns,
  defaultSectionId,
  onSaveCustomColumn,
  onCommitPatient,
  onPatientsBatchUpdated
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<WizardStep>('upload');
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [defaultContactStatus, setDefaultContactStatus] = useState<ContactStatus>('not_contacted');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState<ParseProgress | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  // PDF page selection & local OCR state
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [pdfInspection, setPdfInspection] = useState<PdfInspectionResult | null>(null);
  const [pdfPageMode, setPdfPageMode] = useState<'all' | 'selected' | 'range'>('all');
  const [pdfSelectedPages, setPdfSelectedPages] = useState<number[]>([]);
  const [pdfRangeInput, setPdfRangeInput] = useState<string>('');
  const [pdfThumbnails, setPdfThumbnails] = useState<Record<number, string>>({});
  const [pdfThumbLimit, setPdfThumbLimit] = useState<number>(12);
  const [pdfThumbLoading, setPdfThumbLoading] = useState<boolean>(false);
  const [pdfAutoOcr, setPdfAutoOcr] = useState<boolean>(true);
  const [pdfForceOcr, setPdfForceOcr] = useState<boolean>(false);

  // Image OCR state
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreviewUrl, setPendingImagePreviewUrl] = useState<string | null>(null);
  const [ocrLang, setOcrLang] = useState<OcrLanguage>('ara+eng');

  const pdfInspectionRef = useRef<PdfInspectionResult | null>(null);
  const imageUrlRef = useRef<string | null>(null);

  const [parsedFile, setParsedFile] = useState<ParsedClientFile | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  /** undefined = auto-detect, null = no header row, number = 0-based row index chosen manually */
  const [forcedHeaderRowIdx, setForcedHeaderRowIdx] = useState<number | null | undefined>(undefined);
  const [columnMapping, setColumnMapping] = useState<PatientImportField[]>([]);
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [showRawText, setShowRawText] = useState(false);
  const [showSkippedDrawer, setShowSkippedDrawer] = useState(false);
  /** Row indices (0-based into activeSource.rows) that user manually restored from skipped list */
  const [restoredRowIndices, setRestoredRowIndices] = useState<number[]>([]);

  // Exact header names from file + user manual overrides
  const [headerOverrides, setHeaderOverrides] = useState<Record<number, string>>({});
  const [editingColIdx, setEditingColIdx] = useState<number | null>(null);
  const [editingColText, setEditingColText] = useState<string>('');

  // Manually added extra columns (not from the original file)
  const [extraReviewColIds, setExtraReviewColIds] = useState<string[]>([]);
  const [editingExtraColId, setEditingExtraColId] = useState<string | null>(null);
  const [editingExtraColText, setEditingExtraColText] = useState<string>('');
  const [newColumnName, setNewColumnName] = useState<string>('');
  const [isAddingColumn, setIsAddingColumn] = useState<boolean>(false);
  const [showReviewAddCol, setShowReviewAddCol] = useState<boolean>(false);
  const [columnFeedback, setColumnFeedback] = useState<string | null>(null);

  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');

  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });
  const [report, setReport] = useState<ImportReport | null>(null);

  const sortedSections = useMemo(
    () => [...patientSections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [patientSections]
  );

  const sortedCustomColumns = useMemo(
    () => [...customColumns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [customColumns]
  );

  const clearPendingAssets = () => {
    if (pdfInspectionRef.current) {
      pdfInspectionRef.current.dispose().catch(() => {});
      pdfInspectionRef.current = null;
    }
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
    setPendingPdfFile(null);
    setPdfInspection(null);
    setPdfPageMode('all');
    setPdfSelectedPages([]);
    setPdfRangeInput('');
    setPdfThumbnails({});
    setPdfThumbLimit(12);
    setPdfThumbLoading(false);
    setPendingImageFile(null);
    setPendingImagePreviewUrl(null);
    setParseProgress(null);
  };

  useEffect(() => {
    return () => {
      if (pdfInspectionRef.current) {
        pdfInspectionRef.current.dispose().catch(() => {});
      }
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
      }
    };
  }, []);

  // Reset cleanly every time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    clearPendingAssets();
    setStep('upload');
    setTargetSectionId(
      defaultSectionId && patientSections.some((s) => s.id === defaultSectionId)
        ? defaultSectionId
        : ''
    );
    setDefaultContactStatus('not_contacted');
    setOcrLang('ara+eng');
    setPdfAutoOcr(true);
    setPdfForceOcr(false);
    setIsDragging(false);
    setIsParsing(false);
    setParseError(null);
    setParsedFile(null);
    setSelectedSourceId('');
    setForcedHeaderRowIdx(undefined);
    setColumnMapping([]);
    setDuplicatePolicy('skip');
    setShowRawText(false);
    setShowSkippedDrawer(false);
    setRestoredRowIndices([]);
    setHeaderOverrides({});
    setEditingColIdx(null);
    setEditingColText('');
    setExtraReviewColIds([]);
    setEditingExtraColId(null);
    setEditingExtraColText('');
    setNewColumnName('');
    setIsAddingColumn(false);
    setShowReviewAddCol(false);
    setColumnFeedback(null);
    setPreviewRows([]);
    setReviewFilter('all');
    setIsImporting(false);
    setImportProgress({ current: 0, total: 0 });
    setReport(null);
  }, [isOpen, defaultSectionId, patientSections]);

  // Lazily render PDF thumbnails for the page picker
  useEffect(() => {
    if (!pdfInspection) return;
    let cancelled = false;
    const countToRender = Math.min(pdfInspection.numPages, pdfThumbLimit);

    const loadThumbs = async () => {
      setPdfThumbLoading(true);
      for (let p = 1; p <= countToRender; p++) {
        if (cancelled) break;
        if (pdfThumbnails[p]) continue;
        try {
          const url = await pdfInspection.renderThumbnail(p, 160);
          if (!cancelled && url) {
            setPdfThumbnails((prev) => (prev[p] ? prev : { ...prev, [p]: url }));
          }
        } catch {}
      }
      if (!cancelled) setPdfThumbLoading(false);
    };

    loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [pdfInspection, pdfThumbLimit]);

  const activeSource = useMemo(() => {
    if (!parsedFile) return null;
    return parsedFile.sources.find((s) => s.id === selectedSourceId) || parsedFile.sources[0] || null;
  }, [parsedFile, selectedSourceId]);

  const structure = useMemo(() => {
    if (!activeSource) {
      return { headerRowIndex: -1, detectedHeaders: [], dataRowIndices: [], skippedRows: [] as SkippedSourceRow[] };
    }
    return analyzeSourceStructure(activeSource.rows, forcedHeaderRowIdx);
  }, [activeSource, forcedHeaderRowIdx]);

  const effectiveSkippedRows = useMemo(() => {
    const restoredSet = new Set(restoredRowIndices);
    return structure.skippedRows.filter((sr) => !restoredSet.has(sr.rowIndex - 1));
  }, [structure.skippedRows, restoredRowIndices]);

  const effectiveDataRowIndices = useMemo(() => {
    const combined = Array.from(new Set([...structure.dataRowIndices, ...restoredRowIndices]));
    return combined.sort((a, b) => a - b);
  }, [structure.dataRowIndices, restoredRowIndices]);

  const colCount = activeSource?.rows[0]?.length || 0;

  const targetSection = useMemo(
    () => (targetSectionId ? sortedSections.find((s) => s.id === targetSectionId) : undefined),
    [targetSectionId, sortedSections]
  );
  const targetSectionTheme = getSectionTheme(targetSection?.color);

  const isFullNameMapped = columnMapping.includes('fullName');

  const extraReviewColumns = useMemo(() => {
    return sortedCustomColumns.filter((c) => extraReviewColIds.includes(c.id));
  }, [sortedCustomColumns, extraReviewColIds]);

  const reviewStats = useMemo(() => {
    const total = previewRows.length;
    const newCount = previewRows.filter((r) => r.status === 'new').length;
    const duplicateCount = previewRows.filter((r) => r.status === 'duplicate').length;
    const invalidCount = previewRows.filter((r) => r.status === 'invalid').length;
    const selectedValidCount = previewRows.filter((r) => r.selected && r.status !== 'invalid').length;
    return { total, newCount, duplicateCount, invalidCount, selectedValidCount };
  }, [previewRows]);

  const visiblePreviewRows = useMemo(() => {
    return previewRows.filter((r) => {
      if (reviewFilter === 'new') return r.status === 'new';
      if (reviewFilter === 'duplicate') return r.status === 'duplicate';
      if (reviewFilter === 'invalid') return r.status === 'invalid';
      if (reviewFilter === 'selected') return r.selected;
      return true;
    });
  }, [previewRows, reviewFilter]);

  if (!isOpen) return null;

  /** Always returns exact original file header unless user manually renamed it */
  const getColumnLabel = (colIdx: number): string => {
    if (headerOverrides[colIdx] !== undefined && headerOverrides[colIdx].trim() !== '') {
      return headerOverrides[colIdx].trim();
    }
    return structure.detectedHeaders[colIdx] || `عمود ${colIdx + 1}`;
  };

  const getShortTargetBadge = (field: PatientImportField | undefined): { text: string; cls: string } => {
    if (!field || field === 'ignore') {
      return { text: 'مُتجاهل', cls: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300' };
    }
    if (isNewAutoColumnField(field)) {
      return { text: 'عمود جديد من الملف', cls: 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300' };
    }
    if (isCustomImportField(field)) {
      const id = getCustomColumnId(field);
      const col = sortedCustomColumns.find((c) => c.id === id);
      return {
        text: `محفوظ: ${col?.label || 'عمود'}`,
        cls: 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300'
      };
    }
    const found = IMPORT_FIELD_OPTIONS.find((o) => o.value === field);
    return {
      text: field === 'fullName' ? 'الاسم الأساسي *' : found?.label || field,
      cls:
        field === 'fullName'
          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
          : 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300'
    };
  };

  const showTempColumnNotice = (msg: string) => {
    setColumnFeedback(msg);
    setTimeout(() => {
      setColumnFeedback((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const applySourceDefaults = (
    fileData: ParsedClientFile,
    sourceId: string,
    overrideHeaderIdx: number | null | undefined = undefined
  ) => {
    const source = fileData.sources.find((s) => s.id === sourceId) || fileData.sources[0];
    if (!source || source.rows.length === 0) {
      setForcedHeaderRowIdx(undefined);
      setColumnMapping([]);
      setHeaderOverrides({});
      setRestoredRowIndices([]);
      return;
    }
    const analyzed = analyzeSourceStructure(source.rows, overrideHeaderIdx);
    const detectedMap = autoMapColumns(source.rows, analyzed.headerRowIndex, sortedCustomColumns);
    setSelectedSourceId(source.id);
    setForcedHeaderRowIdx(overrideHeaderIdx);
    setColumnMapping(detectedMap);
    setHeaderOverrides({});
    setEditingColIdx(null);
    setRestoredRowIndices([]);
    setShowSkippedDrawer(false);
  };

  const handleHeaderRowChange = (rawVal: string) => {
    if (!parsedFile || !activeSource) return;
    const nextIdx = rawVal === 'none' ? null : parseInt(rawVal, 10);
    const analyzed = analyzeSourceStructure(activeSource.rows, nextIdx);
    const detectedMap = autoMapColumns(activeSource.rows, analyzed.headerRowIndex, sortedCustomColumns);
    setForcedHeaderRowIdx(nextIdx);
    setColumnMapping(detectedMap);
    setHeaderOverrides({});
    setEditingColIdx(null);
    setRestoredRowIndices([]);
  };

  const finalizeParsedFile = (parsed: ParsedClientFile) => {
    if (parsed.sources.length === 0) {
      setParsedFile(parsed);
      setParseError(
        parsed.warnings[0] ||
          'لم يتم العثور على بيانات قابلة للقراءة داخل الملف. يُرجى التأكد من محتوى الملف والمحاولة مجدداً.'
      );
      return;
    }
    setParsedFile(parsed);
    applySourceDefaults(parsed, parsed.sources[0].id, undefined);
    setStep('map');
  };

  const handleFileChosen = async (file: File) => {
    setParseError(null);
    clearPendingAssets();

    // 1) PDF: inspect page count & show page picker + OCR controls before extracting
    if (isPdfFile(file)) {
      setIsParsing(true);
      setParseProgress({ label: 'جاري قراءة عدد صفحات ملف PDF وتجهيز المعاينة...', progress: 25 });
      try {
        const info = await inspectPdfFile(file);
        pdfInspectionRef.current = info;
        setPendingPdfFile(file);
        setPdfInspection(info);
        setPdfPageMode('all');
        setPdfSelectedPages(info.numPages === 1 ? [1] : [1]);
        setPdfRangeInput(info.numPages > 1 ? `1-${Math.min(info.numPages, 2)}` : '1');
        setPdfThumbnails({});
        setPdfThumbLimit(Math.min(info.numPages, 12));
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'تعذّر فتح ملف PDF.');
      } finally {
        setIsParsing(false);
        setParseProgress(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
      return;
    }

    // 2) Image: show preview & OCR language selector before running local OCR
    if (isSupportedImageFile(file)) {
      const previewUrl = URL.createObjectURL(file);
      imageUrlRef.current = previewUrl;
      setPendingImageFile(file);
      setPendingImagePreviewUrl(previewUrl);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // 3) Excel / CSV / Word (.docx): parse immediately locally
    setIsParsing(true);
    setParseProgress({ label: 'جاري قراءة الملف وتحديد صف العناوين والبيانات بدقة...', progress: 40 });
    try {
      const parsed = await parseClientFile(file);
      finalizeParsedFile(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'حدث خطأ أثناء قراءة الملف.');
    } finally {
      setIsParsing(false);
      setParseProgress(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const togglePdfPageSelection = (pageNum: number) => {
    setPdfPageMode('selected');
    setPdfSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b)
    );
  };

  const handleExtractPendingPdf = async () => {
    if (!pendingPdfFile || !pdfInspection) return;
    setParseError(null);

    let targetPages: number[];
    if (pdfPageMode === 'all') {
      targetPages = Array.from({ length: pdfInspection.numPages }, (_, i) => i + 1);
    } else if (pdfPageMode === 'selected') {
      if (pdfSelectedPages.length === 0) {
        setParseError('يُرجى النقر على صفحة واحدة على الأقل لاستخراج بياناتها.');
        return;
      }
      targetPages = [...pdfSelectedPages].sort((a, b) => a - b);
    } else {
      const parsedRange = parsePageSelectionInput(pdfRangeInput, pdfInspection.numPages);
      if (parsedRange.error) {
        setParseError(parsedRange.error);
        return;
      }
      targetPages = parsedRange.pages;
    }

    setIsParsing(true);
    setParseProgress({ label: 'جاري بدء استخراج الصفحات المحددة...', progress: 5 });
    try {
      const parsed = await parseClientFile(pendingPdfFile, {
        pages: targetPages,
        runOcrIfEmpty: pdfAutoOcr,
        forceOcrOnPdf: pdfForceOcr,
        ocrLang,
        onProgress: (p) => setParseProgress(p)
      });
      finalizeParsedFile(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'حدث خطأ أثناء استخراج صفحات PDF.');
    } finally {
      setIsParsing(false);
      setParseProgress(null);
    }
  };

  const handleExtractPendingImage = async () => {
    if (!pendingImageFile) return;
    setParseError(null);
    setIsParsing(true);
    setParseProgress({ label: 'جاري تجهيز الصورة للقراءة المحلية...', progress: 5 });
    try {
      const parsed = await parseClientFile(pendingImageFile, {
        ocrLang,
        onProgress: (p) => setParseProgress(p)
      });
      finalizeParsedFile(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'حدث خطأ أثناء قراءة الصورة.');
    } finally {
      setIsParsing(false);
      setParseProgress(null);
    }
  };

  const createExtraCustomColumn = async (
    rawLabel: string,
    mapToSourceColIdx?: number
  ): Promise<PatientCustomColumn | null> => {
    const trimmed = rawLabel.trim();
    if (!trimmed) {
      showTempColumnNotice('يُرجى كتابة اسم العمود الجديد أولاً.');
      return null;
    }
    if (trimmed.length > 80) {
      showTempColumnNotice('اسم العمود يجب ألا يتجاوز 80 حرفاً.');
      return null;
    }

    const existing = sortedCustomColumns.find(
      (c) => c.label.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      if (typeof mapToSourceColIdx === 'number') {
        setColumnMapping((prev) => {
          const next = [...prev];
          next[mapToSourceColIdx] = `custom:${existing.id}`;
          return next;
        });
      } else {
        setExtraReviewColIds((prev) => (prev.includes(existing.id) ? prev : [...prev, existing.id]));
      }
      showTempColumnNotice(`تم استخدام العمود الموجود «${existing.label}».`);
      return existing;
    }

    setIsAddingColumn(true);
    try {
      const nextOrder = sortedCustomColumns.reduce((max, c) => Math.max(max, c.order ?? 0), -1) + 1;
      const newCol: PatientCustomColumn = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        order: nextOrder,
        createdAt: new Date().toISOString().split('T')[0]
      };
      await onSaveCustomColumn(newCol);

      if (typeof mapToSourceColIdx === 'number') {
        setColumnMapping((prev) => {
          const next = [...prev];
          next[mapToSourceColIdx] = `custom:${newCol.id}`;
          return next;
        });
      } else {
        setExtraReviewColIds((prev) => (prev.includes(newCol.id) ? prev : [...prev, newCol.id]));
      }
      showTempColumnNotice(`تمت إضافة عمود «${newCol.label}» بنجاح ✓`);
      return newCol;
    } catch {
      showTempColumnNotice('تعذّر حفظ العمود الجديد، يُرجى المحاولة مجدداً.');
      return null;
    } finally {
      setIsAddingColumn(false);
    }
  };

  const handleSaveColumnRename = async (colIdx: number) => {
    const trimmed = editingColText.trim();
    if (trimmed) {
      setHeaderOverrides((prev) => ({ ...prev, [colIdx]: trimmed }));
      const mapped = columnMapping[colIdx];
      if (mapped && isCustomImportField(mapped)) {
        const col = sortedCustomColumns.find((c) => c.id === getCustomColumnId(mapped));
        if (col && col.label !== trimmed) {
          await onSaveCustomColumn({ ...col, label: trimmed.slice(0, 80) }).catch(() => {});
        }
      }
      showTempColumnNotice(`تم تغيير اسم العمود إلى «${trimmed}»`);
    }
    setEditingColIdx(null);
    setEditingColText('');
  };

  const handleSaveExtraColRename = async (col: PatientCustomColumn) => {
    const trimmed = editingExtraColText.trim();
    if (trimmed && trimmed !== col.label) {
      await onSaveCustomColumn({ ...col, label: trimmed.slice(0, 80) }).catch(() => {});
      showTempColumnNotice(`تم تغيير اسم العمود إلى «${trimmed}»`);
    }
    setEditingExtraColId(null);
    setEditingExtraColText('');
  };

  const handleRestoreSkippedRow = (rowIndex1Based: number) => {
    const idx0 = rowIndex1Based - 1;
    setRestoredRowIndices((prev) => (prev.includes(idx0) ? prev : [...prev, idx0]));

    if (step === 'review' && activeSource?.rows[idx0]) {
      const cells = [...activeSource.rows[idx0]];
      const derived = deriveFieldsFromRawCells(cells, columnMapping);
      const addedRow: ImportPreviewRow = {
        rowIndex: rowIndex1Based,
        selected: true,
        rawCells: cells,
        extraCustomValues: {},
        ...derived,
        status: 'new',
        issues: []
      };
      setPreviewRows((prev) => {
        const merged = [...prev, addedRow].sort((a, b) => a.rowIndex - b.rowIndex);
        return recomputeRowStatuses(merged, patients, false);
      });
    }
    showTempColumnNotice(`تمت استعادة الصف رقم ${rowIndex1Based} إلى البيانات`);
  };

  const handleProceedToReview = () => {
    if (!activeSource || !isFullNameMapped) return;
    const rows = buildImportPreviewRowsFromIndices(
      activeSource.rows,
      effectiveDataRowIndices,
      columnMapping,
      patients
    );
    const adjusted = rows.map((row) => {
      if (row.status === 'invalid') return { ...row, selected: false };
      if (row.status === 'duplicate') {
        if (duplicatePolicy === 'skip') return { ...row, selected: false };
        if (duplicatePolicy === 'fill-empty') {
          return { ...row, selected: row.duplicateSource === 'database' };
        }
        return { ...row, selected: true };
      }
      return { ...row, selected: true };
    });
    setPreviewRows(adjusted);
    setReviewFilter('all');
    setEditingColIdx(null);
    setEditingExtraColId(null);
    setShowReviewAddCol(false);
    setStep('review');
  };

  const handleDuplicatePolicyChange = (policy: DuplicatePolicy) => {
    setDuplicatePolicy(policy);
    setPreviewRows((prev) =>
      prev.map((row) => {
        if (row.status === 'invalid') return { ...row, selected: false };
        if (row.status === 'duplicate') {
          if (policy === 'skip') return { ...row, selected: false };
          if (policy === 'fill-empty') return { ...row, selected: row.duplicateSource === 'database' };
          return { ...row, selected: true };
        }
        return row;
      })
    );
  };

  /** Edit ANY exact original column cell inline — updates derived fields while preserving all other cells untouched */
  const handleRawCellChange = (rowIndex: number, colIdx: number, value: string) => {
    setPreviewRows((prev) => {
      const updated = prev.map((r) => {
        if (r.rowIndex !== rowIndex) return r;
        const nextRaw = [...r.rawCells];
        while (nextRaw.length <= colIdx) nextRaw.push('');
        nextRaw[colIdx] = value;
        const derived = deriveFieldsFromRawCells(nextRaw, columnMapping);
        return {
          ...r,
          rawCells: nextRaw,
          ...derived,
          edited: true
        };
      });
      return recomputeRowStatuses(updated, patients, false);
    });
  };

  const handleExtraCellChange = (rowIndex: number, colId: string, value: string) => {
    setPreviewRows((prev) =>
      prev.map((r) =>
        r.rowIndex === rowIndex
          ? {
              ...r,
              extraCustomValues: { ...(r.extraCustomValues || {}), [colId]: value },
              edited: true
            }
          : r
      )
    );
  };

  const handleToggleRow = (rowIndex: number) => {
    setPreviewRows((prev) =>
      prev.map((r) =>
        r.rowIndex === rowIndex && r.status !== 'invalid' ? { ...r, selected: !r.selected } : r
      )
    );
  };

  const handleExecuteImport = async () => {
    const selectedRows = previewRows.filter((r) => r.selected && r.status !== 'invalid' && r.fullName.trim());
    if (selectedRows.length === 0) return;

    setIsImporting(true);
    setStep('result');
    setImportProgress({ current: 0, total: selectedRows.length });

    // 1) Auto-create custom columns for every `new:<colIdx>` column using EXACT original (or renamed) header!
    const resolvedColIdByIndex = new Map<number, string>();
    const workingColumns = [...sortedCustomColumns];
    let nextOrder = workingColumns.reduce((max, c) => Math.max(max, c.order ?? 0), -1) + 1;

    for (let c = 0; c < columnMapping.length; c++) {
      const target = columnMapping[c];
      if (!isNewAutoColumnField(target)) continue;

      const label = getColumnLabel(c).trim().slice(0, 80);
      if (!label) continue;

      const existing = workingColumns.find(
        (col) => col.label.trim().toLowerCase() === label.toLowerCase()
      );
      if (existing) {
        resolvedColIdByIndex.set(c, existing.id);
      } else {
        const newCol: PatientCustomColumn = {
          id: `col-${Date.now()}-${c}-${Math.random().toString(36).slice(2, 6)}`,
          label,
          order: nextOrder++,
          createdAt: new Date().toISOString().split('T')[0]
        };
        try {
          await onSaveCustomColumn(newCol);
          workingColumns.push(newCol);
          resolvedColIdByIndex.set(c, newCol.id);
        } catch (err) {
          console.error('Failed to auto-create column:', label, err);
        }
      }
    }

    const addedPatients: Patient[] = [];
    const updatedPatients: Patient[] = [];
    const skippedRows: ImportReport['skippedRows'] = previewRows
      .filter((r) => !r.selected || r.status === 'invalid')
      .map((r) => ({
        rowIndex: r.rowIndex,
        fullName: r.fullName,
        phone: r.phone,
        reason:
          r.status === 'invalid'
            ? r.issues[0] || 'بيانات ناقصة'
            : r.status === 'duplicate'
              ? `تم التخطي (${r.duplicateMatchLabel || 'مكرر'})`
              : 'غير محدد من قِبل المستخدم'
      }));
    const failedRows: ImportReport['failedRows'] = [];

    const existingFileNums = new Set(
      patients.map((p) => (p.fileNumber || '').trim().toLowerCase()).filter(Boolean)
    );
    let nextFileNum = getNextFileNumberSeed(patients);
    const todayStr = new Date().toLocaleDateString('en-CA');
    const batchTs = Date.now();

    const ensureCustomColumnForLabel = async (rawLabel: string): Promise<string | null> => {
      const label = rawLabel.trim().slice(0, 80);
      if (!label) return null;
      const existing = workingColumns.find(
        (col) => col.label.trim().toLowerCase() === label.toLowerCase()
      );
      if (existing) return existing.id;
      const newCol: PatientCustomColumn = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        order: nextOrder++,
        createdAt: new Date().toISOString().split('T')[0]
      };
      try {
        await onSaveCustomColumn(newCol);
        workingColumns.push(newCol);
        return newCol.id;
      } catch (err) {
        console.error('Failed to auto-create column:', label, err);
        return null;
      }
    };

    for (let i = 0; i < selectedRows.length; i++) {
      const row = selectedRows[i];
      setImportProgress({ current: i + 1, total: selectedRows.length });

      // Collect EXACT custom field values (both mapped original columns AND manually added columns)
      const rowCustomFields: Record<string, string> = {};
      columnMapping.forEach((field, colIdx) => {
        const val = (row.rawCells[colIdx] || '').trim();
        if (!val) return;
        if (isCustomImportField(field)) {
          const id = getCustomColumnId(field);
          rowCustomFields[id] = rowCustomFields[id] ? `${rowCustomFields[id]} - ${val}` : val;
        } else if (isNewAutoColumnField(field)) {
          const id = resolvedColIdByIndex.get(colIdx);
          if (id) {
            rowCustomFields[id] = rowCustomFields[id] ? `${rowCustomFields[id]} - ${val}` : val;
          }
        }
      });

      // Merge manually entered extra columns
      for (const [colId, val] of Object.entries(row.extraCustomValues || {})) {
        const trimmed = (val || '').trim();
        if (trimmed) rowCustomFields[colId] = trimmed;
      }

      try {
        // Safe fill-empty mode (NEVER overwrites or deletes existing records/values)
        if (
          duplicatePolicy === 'fill-empty' &&
          row.status === 'duplicate' &&
          row.duplicateSource === 'database' &&
          row.matchedPatientId
        ) {
          const existing = patients.find((p) => p.id === row.matchedPatientId);
          if (existing) {
            const mergedCustomFields: Record<string, string> = { ...(existing.customFields || {}) };
            for (const [k, v] of Object.entries(rowCustomFields)) {
              if (!mergedCustomFields[k]?.trim()) {
                mergedCustomFields[k] = v;
              }
            }

            const merged: Patient = {
              ...existing,
              phone: existing.phone?.trim() ? existing.phone : row.phone.trim(),
              nationalId: existing.nationalId?.trim() ? existing.nationalId : row.nationalId.trim(),
              address: existing.address?.trim() ? existing.address : row.address.trim(),
              medicalHistory: existing.medicalHistory?.trim()
                ? existing.medicalHistory
                : row.medicalHistory.trim(),
              notes: existing.notes?.trim() ? existing.notes : row.notes.trim(),
              sectionId: existing.sectionId?.trim() ? existing.sectionId : targetSectionId,
              ...(Object.keys(mergedCustomFields).length > 0 ? { customFields: mergedCustomFields } : {})
            };
            await onCommitPatient(merged);
            updatedPatients.push(merged);
            continue;
          }
        }

        if (duplicatePolicy === 'skip' && row.status === 'duplicate') {
          skippedRows.push({
            rowIndex: row.rowIndex,
            fullName: row.fullName,
            phone: row.phone,
            reason: `تم التخطي (${row.duplicateMatchLabel || 'مكرر'})`
          });
          continue;
        }

        // Preserve original fileNumber verbatim when present; if colliding, keep original text in custom field too!
        const originalFileNumber = row.fileNumber.trim();
        let fileNumber = originalFileNumber;
        if (!fileNumber || existingFileNums.has(fileNumber.toLowerCase())) {
          if (originalFileNumber) {
            const fnColIdx = columnMapping.findIndex((f) => f === 'fileNumber');
            const fnLabel = fnColIdx >= 0 ? getColumnLabel(fnColIdx) : 'رقم الملف الأصلي';
            const fnColId = await ensureCustomColumnForLabel(fnLabel);
            if (fnColId) rowCustomFields[fnColId] = originalFileNumber;
          }
          fileNumber = `RMC-${nextFileNum++}`;
        }
        existingFileNums.add(fileNumber.toLowerCase());

        // Parse age safely AND preserve exact raw text if it wasn't just a plain number
        const rawAge = (row.age || '').trim();
        const ageDigits = toWesternDigits(rawAge).replace(/[^\d]/g, '');
        const parsedAge = ageDigits ? parseInt(ageDigits, 10) : 0;
        const safeAge = !Number.isNaN(parsedAge) && parsedAge >= 0 && parsedAge <= 120 ? parsedAge : 0;
        if (rawAge && toWesternDigits(rawAge) !== String(safeAge)) {
          const ageColIdx = columnMapping.findIndex((f) => f === 'age');
          const ageLabel = ageColIdx >= 0 ? getColumnLabel(ageColIdx) : 'العمر (الأصلي)';
          const ageColId = await ensureCustomColumnForLabel(ageLabel);
          if (ageColId) rowCustomFields[ageColId] = rawAge;
        }

        // Parse gender safely AND preserve exact raw text if it wasn't strictly ذكر/أنثى
        const rawGender = (row.gender || '').trim();
        const parsedGender = normalizeGenderForStorage(rawGender);
        if (rawGender && !parsedGender.matched) {
          const genderColIdx = columnMapping.findIndex((f) => f === 'gender');
          const genderLabel = genderColIdx >= 0 ? getColumnLabel(genderColIdx) : 'النوع (الأصلي)';
          const genderColId = await ensureCustomColumnForLabel(genderLabel);
          if (genderColId) rowCustomFields[genderColId] = rawGender;
        }

        // Store EXACT values — ZERO fake defaults like "غير محدد" or "دولة الإمارات"!
        const newPatient: Patient = {
          id: `pat-imp-${batchTs}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          fileNumber,
          fullName: row.fullName.trim(),
          phone: row.phone.trim(),
          nationalId: row.nationalId.trim(),
          age: safeAge,
          gender: parsedGender.value,
          address: row.address.trim(),
          medicalHistory: row.medicalHistory.trim(),
          notes: row.notes.trim(),
          sectionId: targetSectionId || '',
          contactStatus: defaultContactStatus,
          ...(defaultContactStatus !== 'not_contacted'
            ? { lastContactAt: new Date().toISOString() }
            : {}),
          createdAt: todayStr,
          ...(Object.keys(rowCustomFields).length > 0 ? { customFields: rowCustomFields } : {})
        };

        await onCommitPatient(newPatient);
        addedPatients.push(newPatient);
      } catch (err) {
        failedRows.push({
          rowIndex: row.rowIndex,
          fullName: row.fullName,
          phone: row.phone,
          reason: err instanceof Error ? err.message : 'فشل الحفظ في قاعدة البيانات'
        });
      }
    }

    if (addedPatients.length > 0 || updatedPatients.length > 0) {
      onPatientsBatchUpdated(addedPatients, updatedPatients);
    }

    setReport({
      addedCount: addedPatients.length,
      updatedCount: updatedPatients.length,
      skippedRows,
      failedRows,
      targetSectionName: targetSection ? targetSection.name : 'غير مصنف'
    });
    setIsImporting(false);
  };

  const handleCloseSafe = () => {
    if (isImporting) return;
    onClose();
  };

  const stepLabels: { id: WizardStep; label: string }[] = [
    { id: 'upload', label: '1. القسم والملف' },
    { id: 'map', label: '2. العناوين والأعمدة' },
    { id: 'review', label: '3. مطابقة البيانات' },
    { id: 'result', label: '4. التقرير النهائي' }
  ];

  // Visible columns in Step 3: ALL non-ignored original file columns in exact original order!
  const visibleSourceColIndices = Array.from({ length: colCount }, (_, idx) => idx).filter(
    (idx) => columnMapping[idx] !== 'ignore'
  );

  const renderEditableHeaderCell = (colIdx: number) => {
    const label = getColumnLabel(colIdx);
    const badge = getShortTargetBadge(columnMapping[colIdx]);
    const isEditing = editingColIdx === colIdx;

    if (isEditing) {
      return (
        <div className="flex items-center gap-1 min-w-[130px]">
          <input
            type="text"
            autoFocus
            maxLength={80}
            value={editingColText}
            onChange={(e) => setEditingColText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveColumnRename(colIdx);
              } else if (e.key === 'Escape') {
                setEditingColIdx(null);
              }
            }}
            className="w-full px-1.5 py-1 bg-white dark:bg-slate-900 border border-sky-500 rounded-md text-[11px] font-bold text-slate-900 dark:text-white focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => handleSaveColumnRename(colIdx)}
            className="p-1 rounded-md bg-emerald-600 text-white shrink-0 cursor-pointer"
            title="حفظ"
          >
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setEditingColIdx(null)}
            className="p-1 rounded-md bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
            title="إلغاء"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-1 min-w-[125px]">
        <div className="flex items-center justify-between gap-1">
          <span className="font-black text-slate-900 dark:text-white truncate">{label}</span>
          <button
            type="button"
            onClick={() => {
              setEditingColIdx(colIdx);
              setEditingColText(label);
            }}
            className="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
            title="تغيير اسم العمود يدوياً"
          >
            <Edit2 className="w-3 h-3" />
          </button>
        </div>
        <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${badge.cls}`}>
          {badge.text}
        </span>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-hidden"
      dir="rtl"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-6xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[94dvh] sm:h-[92vh]">
        {/* Header */}
        <div className="p-3.5 sm:p-5 bg-gradient-to-r from-emerald-700 via-sky-800 to-slate-900 text-white flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shrink-0">
              <FileUp className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-xl font-black truncate">
                استيراد مطابق للملف الأصلي (Excel / Word / PDF / صور)
              </h3>
              <p className="text-[11px] sm:text-xs text-sky-100/90 mt-0.5 truncate">
                اختيار صفحات PDF • قراءة الصور محلياً • أسماء الأعمدة من الملف • نقل حرفي دون تعديل أو حذف
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isImporting}
            onClick={handleCloseSafe}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors text-base font-bold shrink-0 cursor-pointer disabled:opacity-40"
            title="إغلاق"
          >
            ✕
          </button>
        </div>

        {/* Stepper */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
          {stepLabels.map((s) => {
            const isCurrent = step === s.id;
            const order = ['upload', 'map', 'review', 'result'];
            const isDone = order.indexOf(s.id) < order.indexOf(step);
            return (
              <div
                key={s.id}
                className={`px-3 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                  isCurrent
                    ? 'bg-sky-600 text-white shadow-xs'
                    : isDone
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 text-slate-400 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {isDone && <Check className="w-3 h-3" />}
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 overscroll-contain">
          {columnFeedback && (step === 'map' || step === 'review') && (
            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{columnFeedback}</span>
            </div>
          )}

          {/* STEP 1: UPLOAD, TARGET SECTION, PDF PAGE SELECTOR & IMAGE OCR */}
          {step === 'upload' && (
            <div className="space-y-4 max-w-4xl mx-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <FolderKanban className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>قسم العملاء المستهدف:</span>
                    </label>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                        targetSection
                          ? targetSectionTheme.badge
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          targetSection ? targetSectionTheme.dot : 'bg-slate-400'
                        }`}
                      />
                      <span>{targetSection ? targetSection.name : 'غير مصنف'}</span>
                    </span>
                  </div>

                  <select
                    value={targetSectionId}
                    onChange={(e) => setTargetSectionId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                  >
                    <option value="">بدون قسم (غير مصنف)</option>
                    {sortedSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <label className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <ScanText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>حالة التواصل الابتدائية للعملاء الجدد:</span>
                  </label>
                  <select
                    value={defaultContactStatus}
                    onChange={(e) => setDefaultContactStatus(e.target.value as ContactStatus)}
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                  >
                    {CONTACT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <strong className="font-black block">
                    ضمان المطابقة الحرفية التامة والسرية المطلقة:
                  </strong>
                  <ul className="list-disc pr-4 space-y-0.5 font-medium">
                    <li>تُعالج جميع الملفات <strong>والصور محلياً داخل متصفحك</strong> دون رفعها لأي خادم خارجي.</li>
                    <li>في ملفات <strong>PDF</strong> يمكنك معاينة الصفحات واختيار صفحة محددة أو نطاق صفحات فقط قبل الاستخراج.</li>
                    <li>تؤخذ <strong>أسماء الأعمدة تلقائياً من الملف الأصلي</strong> مع تخطي أسطر العنوان غير المرتبطة بالبيانات.</li>
                  </ul>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.docx,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tif,.tiff,image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChosen(file);
                }}
              />

              {/* Inline PDF Page Selection Panel */}
              {pendingPdfFile && pdfInspection ? (
                <div className="p-4 sm:p-5 rounded-3xl border-2 border-sky-300 dark:border-sky-700 bg-sky-50/40 dark:bg-slate-800/70 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                        <Layers className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                          تحديد صفحات الاستخراج — {pendingPdfFile.name}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          تم اكتشاف <strong>{pdfInspection.numPages}</strong> صفحة داخل الملف • اختر الصفحات المراد استخراجها فقط
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isParsing}
                      onClick={() => {
                        clearPendingAssets();
                        setParseError(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                    >
                      تغيير الملف
                    </button>
                  </div>

                  {/* Page Selection Mode Tabs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPdfPageMode('all')}
                      className={`p-2.5 rounded-xl border font-extrabold transition-all cursor-pointer ${
                        pdfPageMode === 'all'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      كل الصفحات ({pdfInspection.numPages})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPageMode('selected')}
                      className={`p-2.5 rounded-xl border font-extrabold transition-all cursor-pointer ${
                        pdfPageMode === 'selected'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      صفحات مختارة بالمعاينة ({pdfSelectedPages.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPageMode('range')}
                      className={`p-2.5 rounded-xl border font-extrabold transition-all cursor-pointer ${
                        pdfPageMode === 'range'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      نطاق مخصص (مثل: 1-3, 5)
                    </button>
                  </div>

                  {pdfPageMode === 'range' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
                      <label className="font-bold text-slate-700 dark:text-slate-200 shrink-0">
                        اكتب أرقام الصفحات:
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder={`مثال: 1-${Math.min(3, pdfInspection.numPages)} أو 2, 4`}
                        value={pdfRangeInput}
                        onChange={(e) => setPdfRangeInput(e.target.value)}
                        className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-slate-900 dark:text-white focus:border-sky-500 focus:outline-hidden"
                      />
                    </div>
                  )}

                  {/* Clickable Thumbnail Preview Grid */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span>اضغط على أي صفحة لتحديدها أو إلغاء تحديدها:</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPdfPageMode('selected');
                            setPdfSelectedPages(
                              Array.from({ length: pdfInspection.numPages }, (_, i) => i + 1)
                            );
                          }}
                          className="text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          تحديد الكل
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPdfPageMode('selected');
                            setPdfSelectedPages([]);
                          }}
                          className="text-slate-500 hover:underline cursor-pointer"
                        >
                          مسح التحديد
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-60 overflow-y-auto p-1">
                      {Array.from(
                        { length: Math.min(pdfInspection.numPages, pdfThumbLimit) },
                        (_, idx) => {
                          const pNum = idx + 1;
                          const isSelected =
                            pdfPageMode === 'all' ||
                            (pdfPageMode === 'selected' && pdfSelectedPages.includes(pNum));
                          const thumb = pdfThumbnails[pNum];

                          return (
                            <button
                              key={pNum}
                              type="button"
                              onClick={() => togglePdfPageSelection(pNum)}
                              className={`relative rounded-xl border-2 p-1.5 bg-white dark:bg-slate-900 transition-all cursor-pointer flex flex-col items-center gap-1 ${
                                isSelected
                                  ? 'border-sky-600 ring-2 ring-sky-300/60 dark:ring-sky-700/60'
                                  : 'border-slate-200 dark:border-slate-700 opacity-70 hover:opacity-100'
                              }`}
                            >
                              <div className="w-full aspect-[3/4] rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={`صفحة ${pNum}`}
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />
                                )}
                              </div>
                              <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">
                                صفحة {pNum}
                              </span>
                              {isSelected && (
                                <span className="absolute top-2 left-2 w-5 h-5 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-xs">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </button>
                          );
                        }
                      )}
                    </div>

                    {pdfInspection.numPages > pdfThumbLimit && (
                      <button
                        type="button"
                        disabled={pdfThumbLoading}
                        onClick={() => setPdfThumbLimit((prev) => prev + 12)}
                        className="w-full py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-sky-700 dark:text-sky-400 cursor-pointer"
                      >
                        عرض المزيد من الصفحات ({pdfInspection.numPages - pdfThumbLimit} متبقية)
                      </button>
                    )}
                  </div>

                  {/* OCR Options for Scanned PDFs */}
                  <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdfAutoOcr}
                          onChange={(e) => setPdfAutoOcr(e.target.checked)}
                          className="w-4 h-4 rounded-sm text-sky-600"
                        />
                        <span>قراءة ضوئية محلية (OCR) تلقائياً للصفحات المصوّرة</span>
                      </label>
                      <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pdfForceOcr}
                          onChange={(e) => setPdfForceOcr(e.target.checked)}
                          className="w-4 h-4 rounded-sm text-amber-600"
                        />
                        <span>إجبار القراءة الضوئية (إذا كان النص المنسوخ غير سليم)</span>
                      </label>
                    </div>

                    <div className="flex flex-col justify-center gap-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300">
                        لغة القراءة الضوئية (OCR):
                      </label>
                      <select
                        value={ocrLang}
                        onChange={(e) => setOcrLang(e.target.value as OcrLanguage)}
                        className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold"
                      >
                        <option value="ara+eng">عربي + إنجليزي (موصى به)</option>
                        <option value="ara">عربي فقط (أسرع وأدق للعربية)</option>
                        <option value="eng">إنجليزي فقط</option>
                      </select>
                    </div>
                  </div>

                  {isParsing && parseProgress && (
                    <div className="space-y-1.5 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-sky-200 dark:border-sky-800">
                      <div className="flex items-center justify-between text-xs font-bold text-sky-800 dark:text-sky-300">
                        <span className="flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {parseProgress.label}
                        </span>
                        <span className="font-mono">{parseProgress.progress}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-l from-emerald-500 to-sky-600 transition-all duration-200"
                          style={{ width: `${parseProgress.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isParsing}
                      onClick={handleExtractPendingPdf}
                      className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-black shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <ScanText className="w-4 h-4" />
                      <span>
                        {pdfPageMode === 'all'
                          ? `استخراج كل الصفحات (${pdfInspection.numPages})`
                          : pdfPageMode === 'selected'
                            ? `استخراج الصفحات المحددة (${pdfSelectedPages.length})`
                            : 'استخراج النطاق المحدد'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : pendingImageFile && pendingImagePreviewUrl ? (
                /* Inline Image Preview & Local OCR Panel */
                <div className="p-4 sm:p-5 rounded-3xl border-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-slate-800/70 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                          استخراج البيانات من صورة — {pendingImageFile.name}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          قراءة ضوئية محلية داخل جهازك بسرية تامة • لا تُرسل الصورة لأي جهة خارجية
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isParsing}
                      onClick={() => {
                        clearPendingAssets();
                        setParseError(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                    >
                      تغيير الصورة
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 max-h-64 overflow-auto flex items-center justify-center">
                      <img
                        src={pendingImagePreviewUrl}
                        alt="معاينة الصورة"
                        className="max-h-56 w-auto object-contain rounded-lg"
                      />
                    </div>

                    <div className="space-y-3 text-xs">
                      <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                        <label className="block font-bold text-slate-800 dark:text-slate-100">
                          لغة النص داخل الصورة:
                        </label>
                        <select
                          value={ocrLang}
                          onChange={(e) => setOcrLang(e.target.value as OcrLanguage)}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold"
                        >
                          <option value="ara+eng">عربي + إنجليزي (موصى به)</option>
                          <option value="ara">عربي فقط (أسرع وأدق للعربية)</option>
                          <option value="eng">إنجليزي فقط</option>
                        </select>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          عند أول استخدام قد يستغرق تجهيز حزمة اللغة عدة ثوانٍ فقط، وبعدها يمكنك مراجعة كل خلية ومطابقتها حرفياً مع الصورة.
                        </p>
                      </div>

                      {isParsing && parseProgress && (
                        <div className="space-y-1.5 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-indigo-200 dark:border-indigo-800">
                          <div className="flex items-center justify-between text-xs font-bold text-indigo-800 dark:text-indigo-300">
                            <span className="flex items-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              {parseProgress.label}
                            </span>
                            <span className="font-mono">{parseProgress.progress}%</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-l from-indigo-500 to-sky-600 transition-all duration-200"
                              style={{ width: `${parseProgress.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isParsing}
                        onClick={handleExtractPendingImage}
                        className="w-full px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ScanText className="w-4 h-4" />
                        <span>بدء استخراج البيانات من الصورة محلياً</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Default File / Image Dropzone */
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileChosen(file);
                  }}
                  onClick={() => !isParsing && fileInputRef.current?.click()}
                  className={`p-8 sm:p-10 rounded-3xl border-2 border-dashed text-center transition-all cursor-pointer space-y-3 ${
                    isDragging
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 scale-[1.01]'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 hover:bg-sky-50/40 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {isParsing ? (
                    <div className="space-y-3 py-2 max-w-md mx-auto">
                      <Loader2 className="w-10 h-10 text-sky-600 dark:text-sky-400 animate-spin mx-auto" />
                      <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                        {parseProgress?.label || 'جاري قراءة الملف وتحديد صف العناوين والبيانات بدقة...'}
                      </p>
                      {parseProgress && (
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-sky-600 transition-all duration-200"
                            style={{ width: `${parseProgress.progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="w-14 h-14 rounded-2xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center mx-auto">
                        <FileUp className="w-7 h-7" />
                      </div>
                      <div>
                        <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                          اضغط لاختيار ملف أو صورة أو اسحبها وأفلتها هنا
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          الحد الأقصى لحجم الملف: 20 ميجابايت
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        <span className="px-3 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1">
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Excel (.xlsx / .xls / .csv)
                        </span>
                        <span className="px-3 py-1 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 text-[11px] font-bold flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" />
                          Word (.docx)
                        </span>
                        <span className="px-3 py-1 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" />
                          PDF (تحديد الصفحات + OCR)
                        </span>
                        <span className="px-3 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" />
                          صور (PNG / JPG / WEBP / TIFF)
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {parseError && (
                <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 text-xs font-bold flex items-start gap-2 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: EXACT HEADER ROW & COLUMN VERIFICATION */}
          {step === 'map' && parsedFile && activeSource && (
            <div className="space-y-4">
              {/* File Summary Bar */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-black text-slate-900 dark:text-white truncate flex flex-wrap items-center gap-1.5">
                    <span>الملف: {parsedFile.fileName}</span>
                    {parsedFile.extractedPages && parsedFile.totalPages && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-extrabold">
                        الصفحات: {parsedFile.extractedPages.length === parsedFile.totalPages ? `الكل (${parsedFile.totalPages})` : `${parsedFile.extractedPages.join(', ')} من ${parsedFile.totalPages}`}
                      </span>
                    )}
                    {parsedFile.usedOcr && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold">
                        قراءة ضوئية محلية (OCR)
                      </span>
                    )}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    <strong>{effectiveDataRowIndices.length}</strong> صف بيانات فعلي •{' '}
                    <strong>{colCount}</strong> عمود مطابق للملف •{' '}
                    {effectiveSkippedRows.length > 0 && (
                      <span className="text-amber-700 dark:text-amber-400 font-bold">
                        تم تخطي {effectiveSkippedRows.length} سطر غير مرتبط بالبيانات •{' '}
                      </span>
                    )}
                    القسم:{' '}
                    <strong className="text-sky-700 dark:text-sky-300">
                      {targetSection ? targetSection.name : 'غير مصنف'}
                    </strong>
                  </p>
                </div>

                {parsedFile.sources.length > 1 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-slate-600 dark:text-slate-300">المصدر:</span>
                    <select
                      value={activeSource.id}
                      onChange={(e) => applySourceDefaults(parsedFile, e.target.value, undefined)}
                      className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold"
                    >
                      {parsedFile.sources.map((src) => (
                        <option key={src.id} value={src.id}>
                          {src.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Header Row Selector + Duplicate Policy */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/70 border border-sky-200 dark:border-sky-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Filter className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>صف أسماء الأعمدة في الملف:</span>
                  </span>
                  <select
                    value={structure.headerRowIndex >= 0 ? String(structure.headerRowIndex) : 'none'}
                    onChange={(e) => handleHeaderRowChange(e.target.value)}
                    className="max-w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-100"
                  >
                    <option value="none">بدون صف عناوين (كل الأسطر بيانات)</option>
                    {activeSource.rows.slice(0, Math.min(20, activeSource.rows.length)).map((row, idx) => {
                      const preview = row
                        .map((c) => c.trim())
                        .filter(Boolean)
                        .slice(0, 3)
                        .join(' | ');
                      return (
                        <option key={idx} value={String(idx)}>
                          الصف {idx + 1}: {preview.slice(0, 42)}{preview.length > 42 ? '…' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    عند وجود عميل مكرر:
                  </span>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => setDuplicatePolicy(e.target.value as DuplicatePolicy)}
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-100"
                  >
                    <option value="skip">تخطي المكرر (موصى به)</option>
                    <option value="fill-empty">تحديث الحقول الفارغة فقط (آمن)</option>
                    <option value="create-new">إضافته كملف جديد دائماً</option>
                  </select>
                </div>
              </div>

              {/* Transparent Skipped Non-Data Rows Drawer */}
              {effectiveSkippedRows.length > 0 && (
                <div className="border border-amber-200 dark:border-amber-800 rounded-2xl overflow-hidden bg-amber-50/60 dark:bg-amber-950/25">
                  <button
                    type="button"
                    onClick={() => setShowSkippedDrawer((v) => !v)}
                    className="w-full px-4 py-2.5 text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>
                        تم تخطي {effectiveSkippedRows.length} سطر غير مرتبط بالبيانات (عنوان الملف / تفاصيل / إجمالي / أرقام صفحات)
                      </span>
                    </span>
                    {showSkippedDrawer ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                  </button>
                  {showSkippedDrawer && (
                    <div className="px-4 pb-3 space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                      {effectiveSkippedRows.map((sr) => (
                        <div
                          key={sr.rowIndex}
                          className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-mono font-bold text-amber-700 dark:text-amber-400 ml-1.5">
                              صف {sr.rowIndex}:
                            </span>
                            <span className="text-slate-700 dark:text-slate-200 break-words">
                              {sr.rawPreview || '— سطر فارغ —'}
                            </span>
                            <span className="mr-2 text-[10px] font-bold text-slate-500">
                              ({sr.reason})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRestoreSkippedRow(sr.rowIndex)}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>استعادة</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Parser Warnings */}
              {parsedFile.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-start gap-2"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{w}</span>
                </div>
              ))}

              {/* Add Extra New Column Bar */}
              <div className="p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-800 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold text-indigo-900 dark:text-indigo-200 shrink-0">
                  <Columns3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>إضافة عمود إضافي جديد:</span>
                </div>
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="اكتب اسم العمود الجديد..."
                    value={newColumnName}
                    onChange={(e) => setNewColumnName(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const created = await createExtraCustomColumn(newColumnName);
                        if (created) setNewColumnName('');
                      }
                    }}
                    className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-xl text-xs font-semibold focus:border-indigo-500 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    disabled={isAddingColumn || !newColumnName.trim()}
                    onClick={async () => {
                      const created = await createExtraCustomColumn(newColumnName);
                      if (created) setNewColumnName('');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    {isAddingColumn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>إضافة</span>
                  </button>
                </div>
              </div>

              {!isFullNameMapped && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>يجب تحديد العمود الخاص بـ «الاسم الكامل *» قبل المتابعة للمراجعة.</span>
                </div>
              )}

              {/* Column Cards (Exact Original Order & Names) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Array.from({ length: colCount }, (_, colIdx) => {
                  const headerLabel = getColumnLabel(colIdx);
                  const isEditingHeader = editingColIdx === colIdx;
                  const mappedValue = columnMapping[colIdx] || `new:${colIdx}`;
                  const samples = effectiveDataRowIndices
                    .slice(0, 3)
                    .map((rIdx) => activeSource.rows[rIdx]?.[colIdx] || '')
                    .filter((v) => v.trim() !== '');
                  const isAutoNew = isNewAutoColumnField(mappedValue);
                  const isCustomSaved = isCustomImportField(mappedValue);

                  return (
                    <div
                      key={colIdx}
                      className={`p-3.5 rounded-2xl border space-y-2 transition-all ${
                        mappedValue === 'fullName'
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                          : mappedValue === 'ignore'
                            ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-75'
                            : isAutoNew || isCustomSaved
                              ? 'bg-indigo-50/50 dark:bg-indigo-950/25 border-indigo-300 dark:border-indigo-700'
                              : 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-300 dark:border-sky-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        {isEditingHeader ? (
                          <div className="flex-1 flex items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              maxLength={80}
                              value={editingColText}
                              onChange={(e) => setEditingColText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveColumnRename(colIdx);
                                } else if (e.key === 'Escape') {
                                  setEditingColIdx(null);
                                }
                              }}
                              className="flex-1 px-2 py-1 bg-white dark:bg-slate-900 border border-sky-500 rounded-lg text-xs font-bold focus:outline-hidden"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveColumnRename(colIdx)}
                              className="p-1 rounded-lg bg-emerald-600 text-white cursor-pointer shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingColIdx(null)}
                              className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-black text-slate-900 dark:text-white truncate">
                                {headerLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingColIdx(colIdx);
                                  setEditingColText(headerLabel);
                                }}
                                className="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-100/70 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
                                title="تغيير اسم العمود يدوياً"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              عمود {colIdx + 1}
                            </span>
                          </>
                        )}
                      </div>

                      <select
                        value={mappedValue}
                        onChange={(e) => {
                          const val = e.target.value as PatientImportField;
                          setColumnMapping((prev) => {
                            const next = [...prev];
                            next[colIdx] = val;
                            return next;
                          });
                        }}
                        className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                      >
                        <optgroup label="الحفاظ التلقائي باسم الملف الأصلي">
                          <option value={`new:${colIdx}`}>
                            ★ عمود جديد تلقائي: «{headerLabel.slice(0, 26)}»
                          </option>
                        </optgroup>
                        <optgroup label="ربط بحقل أساسي">
                          {IMPORT_FIELD_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </optgroup>
                        {sortedCustomColumns.length > 0 && (
                          <optgroup label="ربط بعمود مخصص محفوظ">
                            {sortedCustomColumns.map((col) => (
                              <option key={col.id} value={`custom:${col.id}`}>
                                ● {col.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>

                      <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                        <span className="text-[10px] font-bold text-slate-400 block">
                          أول القيم المطابقة من الملف الأصلي:
                        </span>
                        {samples.length === 0 ? (
                          <span className="italic text-slate-400">— فارغ —</span>
                        ) : (
                          samples.map((s, si) => (
                            <div
                              key={si}
                              dir="auto"
                              className="truncate font-medium text-slate-800 dark:text-slate-200"
                            >
                              • {s}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {parsedFile.rawText && (
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span>عرض النص الخام المستخرج من الملف للمطابقة</span>
                    {showRawText ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showRawText && (
                    <pre
                      dir="auto"
                      className="p-3 bg-slate-900 text-slate-100 text-[11px] font-mono max-h-48 overflow-auto whitespace-pre-wrap leading-relaxed"
                    >
                      {parsedFile.rawText.slice(0, 12000)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: EXACT 1-TO-1 MIRROR TABLE REVIEW */}
          {step === 'review' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    معاينة حرفية مطابقة للملف ({reviewStats.selectedValidCount} سجل محدد) ← قسم:
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-black ${
                      targetSection
                        ? targetSectionTheme.badge
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        targetSection ? targetSectionTheme.dot : 'bg-slate-400'
                      }`}
                    />
                    {targetSection ? targetSection.name : 'غير مصنف'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowReviewAddCol((v) => !v)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة عمود جديد</span>
                </button>
              </div>

              {showReviewAddCol && (
                <div className="p-3 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    autoFocus
                    maxLength={80}
                    placeholder="اسم العمود الجديد..."
                    value={newColumnName}
                    onChange={(e) => setNewColumnName(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const created = await createExtraCustomColumn(newColumnName);
                        if (created) {
                          setNewColumnName('');
                          setShowReviewAddCol(false);
                        }
                      }
                    }}
                    className="flex-1 min-w-[200px] px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-xl font-semibold focus:outline-hidden"
                  />
                  <button
                    type="button"
                    disabled={isAddingColumn || !newColumnName.trim()}
                    onClick={async () => {
                      const created = await createExtraCustomColumn(newColumnName);
                      if (created) {
                        setNewColumnName('');
                        setShowReviewAddCol(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-45"
                  >
                    إضافة للجدول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowReviewAddCol(false);
                      setNewColumnName('');
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              {/* Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all', label: `الكل (${reviewStats.total})`, cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200' },
                    { id: 'new', label: `جديد (${reviewStats.newCount})`, cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' },
                    { id: 'duplicate', label: `مكرر (${reviewStats.duplicateCount})`, cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300' },
                    { id: 'invalid', label: `ناقص (${reviewStats.invalidCount})`, cls: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300' },
                    { id: 'selected', label: `مُحدد (${reviewStats.selectedValidCount})`, cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300' }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setReviewFilter(f.id as ReviewFilter)}
                      className={`px-3 py-1 rounded-xl font-bold border transition-all cursor-pointer ${
                        reviewFilter === f.id
                          ? 'ring-2 ring-sky-500 border-sky-500 ' + f.cls
                          : 'border-slate-200 dark:border-slate-700 ' + f.cls
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewRows((prev) =>
                        prev.map((r) => ({ ...r, selected: r.status !== 'invalid' }))
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewRows((prev) =>
                        prev.map((r) => ({ ...r, selected: r.status === 'new' }))
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    الجديد فقط
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewRows((prev) => prev.map((r) => ({ ...r, selected: false })))
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    إلغاء الكل
                  </button>
                </div>
              </div>

              {reviewStats.duplicateCount > 0 && (
                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>تم اكتشاف {reviewStats.duplicateCount} صف مكرر — اختر الإجراء الآمن:</span>
                  </span>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => handleDuplicatePolicyChange(e.target.value as DuplicatePolicy)}
                    className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl font-bold"
                  >
                    <option value="skip">تخطي المكرر (موصى به)</option>
                    <option value="fill-empty">تحديث الحقول الفارغة فقط (آمن بدون حذف)</option>
                    <option value="create-new">إضافتهم كملفات جديدة دون حذف أي شيء</option>
                  </select>
                </div>
              )}

              {/* Exact 1-to-1 Editable Mirror Table */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                <div className="overflow-x-auto max-h-[46vh]">
                  <table className="w-full text-right text-xs min-w-[760px]">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-extrabold border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2.5 px-2 w-10 text-center align-top">إدراج</th>
                        <th className="py-2.5 px-2 w-12 text-center align-top">صف</th>
                        <th className="py-2.5 px-2 w-28 align-top">الحالة</th>
                        {visibleSourceColIndices.map((colIdx) => (
                          <th key={colIdx} className="py-2 px-2 align-top border-r border-slate-200/70 dark:border-slate-700/70">
                            {renderEditableHeaderCell(colIdx)}
                          </th>
                        ))}
                        {extraReviewColumns.map((col) => (
                          <th
                            key={col.id}
                            className="py-2 px-2 min-w-[140px] align-top bg-indigo-50/70 dark:bg-indigo-950/40 border-r border-indigo-200 dark:border-indigo-800"
                          >
                            {editingExtraColId === col.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  maxLength={80}
                                  value={editingExtraColText}
                                  onChange={(e) => setEditingExtraColText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveExtraColRename(col);
                                    } else if (e.key === 'Escape') {
                                      setEditingExtraColId(null);
                                    }
                                  }}
                                  className="w-full px-1.5 py-1 bg-white dark:bg-slate-900 border border-indigo-500 rounded-md text-[11px] font-bold"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveExtraColRename(col)}
                                  className="p-1 rounded-md bg-emerald-600 text-white cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-indigo-900 dark:text-indigo-200 font-black">
                                    {col.label}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingExtraColId(col.id);
                                      setEditingExtraColText(col.label);
                                    }}
                                    className="p-1 rounded-md text-indigo-400 hover:text-indigo-700 cursor-pointer"
                                    title="تغيير اسم العمود يدوياً"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                </div>
                                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300">
                                  عمود إضافي
                                </span>
                              </div>
                            )}
                          </th>
                        ))}
                        <th className="py-2 px-2 w-10 text-center align-top">
                          <button
                            type="button"
                            onClick={() => setShowReviewAddCol(true)}
                            className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 hover:bg-indigo-200 text-indigo-700 dark:text-indigo-300 flex items-center justify-center mx-auto cursor-pointer"
                            title="إضافة عمود جديد"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {visiblePreviewRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4 + visibleSourceColIndices.length + extraReviewColumns.length}
                            className="py-8 text-center text-slate-400"
                          >
                            لا توجد صفوف في هذا التصنيف.
                          </td>
                        </tr>
                      ) : (
                        visiblePreviewRows.map((row) => (
                          <tr
                            key={row.rowIndex}
                            className={`${
                              row.status === 'invalid'
                                ? 'bg-red-50/40 dark:bg-red-950/20'
                                : row.status === 'duplicate'
                                  ? 'bg-amber-50/40 dark:bg-amber-950/15'
                                  : row.selected
                                    ? 'bg-white dark:bg-slate-900'
                                    : 'bg-slate-50/70 dark:bg-slate-800/30 opacity-65'
                            }`}
                          >
                            <td className="py-2 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                disabled={row.status === 'invalid'}
                                onChange={() => handleToggleRow(row.rowIndex)}
                                className="w-4 h-4 text-sky-600 rounded-sm cursor-pointer disabled:opacity-40"
                              />
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-slate-400">
                              {row.rowIndex}
                            </td>
                            <td className="py-2 px-2 align-top">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                  row.status === 'new'
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                    : row.status === 'duplicate'
                                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                      : 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                                }`}
                              >
                                {row.status === 'new' ? 'جديد' : row.status === 'duplicate' ? 'مكرر' : 'ناقص'}
                              </span>
                              {row.duplicateMatchLabel && (
                                <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5 leading-tight">
                                  {row.duplicateMatchLabel}
                                </p>
                              )}
                              {row.issues.length > 0 && (
                                <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5 leading-tight">
                                  {row.issues[0]}
                                </p>
                              )}
                            </td>

                            {visibleSourceColIndices.map((colIdx) => {
                              const isPhone = columnMapping[colIdx] === 'phone' || columnMapping[colIdx] === 'nationalId';
                              return (
                                <td
                                  key={colIdx}
                                  className="py-1 px-1 border-r border-slate-100 dark:border-slate-800"
                                >
                                  <input
                                    type="text"
                                    dir={isPhone ? 'ltr' : 'auto'}
                                    value={row.rawCells[colIdx] ?? ''}
                                    onChange={(e) => handleRawCellChange(row.rowIndex, colIdx, e.target.value)}
                                    className={`w-full min-w-[110px] px-2 py-1.5 bg-transparent border border-transparent hover:border-slate-300 focus:border-sky-500 focus:bg-white dark:focus:bg-slate-800 rounded-lg focus:outline-hidden ${
                                      columnMapping[colIdx] === 'fullName'
                                        ? 'font-bold text-slate-900 dark:text-white'
                                        : isPhone
                                          ? 'font-mono text-right'
                                          : 'text-slate-800 dark:text-slate-200'
                                    }`}
                                  />
                                </td>
                              );
                            })}

                            {extraReviewColumns.map((col) => (
                              <td
                                key={col.id}
                                className="py-1 px-1 bg-indigo-50/20 dark:bg-indigo-950/15 border-r border-indigo-100 dark:border-indigo-900/60"
                              >
                                <input
                                  type="text"
                                  dir="auto"
                                  value={row.extraCustomValues?.[col.id] || ''}
                                  onChange={(e) => handleExtraCellChange(row.rowIndex, col.id, e.target.value)}
                                  className="w-full min-w-[110px] px-2 py-1.5 bg-transparent border border-transparent hover:border-indigo-300 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 rounded-lg focus:outline-hidden"
                                />
                              </td>
                            ))}
                            <td />
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Skipped rows quick review / restore inside Step 3 as well */}
              {effectiveSkippedRows.length > 0 && (
                <div className="border border-amber-200 dark:border-amber-800 rounded-2xl overflow-hidden bg-amber-50/50 dark:bg-amber-950/20">
                  <button
                    type="button"
                    onClick={() => setShowSkippedDrawer((v) => !v)}
                    className="w-full px-4 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      الأسطر المتخطاة تلقائياً ({effectiveSkippedRows.length}) — اضغط للمراجعة أو الاستعادة
                    </span>
                    {showSkippedDrawer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showSkippedDrawer && (
                    <div className="px-4 pb-3 space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
                      {effectiveSkippedRows.map((sr) => (
                        <div
                          key={sr.rowIndex}
                          className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="truncate flex-1">
                            <strong>صف {sr.rowIndex}:</strong> {sr.rawPreview || '— فارغ —'} ({sr.reason})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRestoreSkippedRow(sr.rowIndex)}
                            className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>استعادة</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {parsedFile?.rawText && (
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span>عرض النص الخام المستخرج من الملف لمطابقته مع الجدول</span>
                    {showRawText ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showRawText && (
                    <pre
                      dir="auto"
                      className="p-3 bg-slate-900 text-slate-100 text-[11px] font-mono max-h-48 overflow-auto whitespace-pre-wrap leading-relaxed"
                    >
                      {parsedFile.rawText.slice(0, 12000)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 4: PROGRESS & FINAL REPORT */}
          {step === 'result' && (
            <div className="max-w-2xl mx-auto py-4 space-y-5">
              {isImporting || !report ? (
                <div className="text-center space-y-4 py-8">
                  <Loader2 className="w-12 h-12 text-sky-600 dark:text-sky-400 animate-spin mx-auto" />
                  <div>
                    <h4 className="text-lg font-black text-slate-900 dark:text-white">
                      جاري حفظ البيانات المطابقة تماماً في قاعدة البيانات...
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      يُرجى عدم إغلاق هذه النافذة حتى يكتمل النقل ({importProgress.current} / {importProgress.total})
                    </p>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-3 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-l from-emerald-500 to-sky-600 transition-all duration-200"
                      style={{
                        width: `${
                          importProgress.total > 0
                            ? Math.round((importProgress.current / importProgress.total) * 100)
                            : 0
                        }%`
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="text-center space-y-2">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h4 className="text-xl font-black text-slate-900 dark:text-white">
                      تقرير الاستيراد النهائي
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      القسم المستهدف:{' '}
                      <strong className="text-slate-800 dark:text-white">{report.targetSectionName}</strong>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">
                        تمت إضافتهم
                      </span>
                      <strong className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                        {report.addedCount}
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                      <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300 block">
                        استُكملت حقولهم
                      </span>
                      <strong className="text-2xl font-black text-sky-700 dark:text-sky-400">
                        {report.updatedCount}
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 block">
                        تم تخطيهم
                      </span>
                      <strong className="text-2xl font-black text-amber-700 dark:text-amber-400">
                        {report.skippedRows.length}
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
                      <span className="text-[11px] font-bold text-red-700 dark:text-red-300 block">
                        فشل حفظهم
                      </span>
                      <strong className="text-2xl font-black text-red-700 dark:text-red-400">
                        {report.failedRows.length}
                      </strong>
                    </div>
                  </div>

                  {(report.skippedRows.length > 0 || report.failedRows.length > 0) && (
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h5 className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          تفاصيل الصفوف التي لم تُضَف ({report.skippedRows.length + report.failedRows.length})
                        </h5>
                        <button
                          type="button"
                          onClick={() =>
                            downloadRowsAsCsv(
                              [...report.failedRows, ...report.skippedRows],
                              `import_report_${new Date().toISOString().split('T')[0]}.csv`
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>تحميل التقرير (CSV)</span>
                        </button>
                      </div>

                      <div className="max-h-44 overflow-y-auto space-y-1.5 text-[11px]">
                        {[...report.failedRows, ...report.skippedRows].slice(0, 50).map((item, idx) => (
                          <div
                            key={idx}
                            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                              صف {item.rowIndex}: {item.fullName || 'بدون اسم'}{' '}
                              {item.phone ? `(${item.phone})` : ''}
                            </span>
                            <span className="text-amber-700 dark:text-amber-400 shrink-0">
                              {item.reason}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {step === 'upload' && (
            <>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                استخراج حرفي دقيق مطابق للملف الأصلي
              </span>
              <button
                type="button"
                onClick={handleCloseSafe}
                className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </>
          )}

          {step === 'map' && (
            <>
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>تغيير الصفحات / الملف</span>
              </button>
              <button
                type="button"
                disabled={!isFullNameMapped}
                onClick={handleProceedToReview}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-black shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>التالي: معاينة مطابقة للملف ({effectiveDataRowIndices.length} صف)</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 'review' && (
            <>
              <button
                type="button"
                onClick={() => setStep('map')}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للعناوين والأعمدة</span>
              </button>
              <button
                type="button"
                disabled={reviewStats.selectedValidCount === 0}
                onClick={handleExecuteImport}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs sm:text-sm font-black shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>تأكيد استيراد ({reviewStats.selectedValidCount}) بدون تعديل أو حذف</span>
              </button>
            </>
          )}

          {step === 'result' && (
            <>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => {
                  clearPendingAssets();
                  setStep('upload');
                  setParsedFile(null);
                  setReport(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>استيراد ملف آخر</span>
              </button>
              <button
                type="button"
                disabled={isImporting}
                onClick={handleCloseSafe}
                className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-black cursor-pointer disabled:opacity-40"
              >
                تم وإغلاق
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
