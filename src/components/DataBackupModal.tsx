import React, { useRef, useState } from 'react';
import { 
  Database, 
  Download, 
  Upload, 
  FileSpreadsheet, 
  Trash2, 
  CheckCircle2, 
  AlertTriangle,
  HardDrive,
  Cloud,
  CloudLightning,
  Loader2
} from 'lucide-react';
import { Patient, Clinic, Examination, HolidayDiscount, PatientSection } from '../types';

interface DataBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  patients: Patient[];
  clinics: Clinic[];
  examinations: Examination[];
  holidays: HolidayDiscount[];
  patientSections?: PatientSection[];
  onRestoreData: (data: {
    patients: Patient[];
    clinics: Clinic[];
    examinations: Examination[];
    holidays: HolidayDiscount[];
    patientSections?: PatientSection[];
  }) => void;
  onWipeAllData: (options: {
    clearPatients: boolean;
    clearExaminations: boolean;
    clearCustomColumns: boolean;
    clearSections: boolean;
    clearClinics: boolean;
    clearHolidays: boolean;
  }) => Promise<{
    patientsDeleted: number;
    examinationsDeleted: number;
    columnsDeleted: number;
    sectionsDeleted: number;
    clinicsDeleted: number;
    holidaysDeleted: number;
  }>;
  onSyncAllToFirebase: () => Promise<void>;
  isFirebaseConnected: boolean;
  customColumnsCount?: number;
}

export const DataBackupModal: React.FC<DataBackupModalProps> = ({
  isOpen,
  onClose,
  patients,
  clinics,
  examinations,
  holidays,
  patientSections = [],
  onRestoreData,
  onWipeAllData,
  onSyncAllToFirebase,
  isFirebaseConnected,
  customColumnsCount = 0
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isWiping, setIsWiping] = useState(false);
  const [clearPatients, setClearPatients] = useState(true);
  const [clearExaminations, setClearExaminations] = useState(true);
  const [clearCustomColumns, setClearCustomColumns] = useState(true);
  const [clearSections, setClearSections] = useState(true);
  const [clearClinics, setClearClinics] = useState(true);
  const [clearHolidays, setClearHolidays] = useState(true);

  // Export JSON (Records technique)
  const handleExportJSON = () => {
    const backupData = {
      appName: 'Retaj Today - مركز رتاج الطبي (الإمارات)',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      employeeName: 'وعد السيد (مدير قسم التسويق)',
      currency: 'AED',
      data: {
        patients,
        clinics,
        examinations,
        holidays,
        patientSections
      }
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `retaj_today_backup_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    setSuccessMsg('تم تصدير النسخة الاحتياطية بنجاح بصيغة JSON!');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  // Import JSON
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);
        
        if (parsed.data && Array.isArray(parsed.data.patients) && Array.isArray(parsed.data.examinations)) {
          onRestoreData(parsed.data);
          setSuccessMsg('تمت استعادة البيانات بنجاح من ملف النسخة الاحتياطية!');
          setTimeout(() => setSuccessMsg(null), 3000);
        } else if (Array.isArray(parsed.patients)) {
          onRestoreData(parsed);
          setSuccessMsg('تمت استعادة البيانات بنجاح!');
          setTimeout(() => setSuccessMsg(null), 3000);
        } else {
          setErrorMsg('صيغة الملف غير متوافقة مع نظام Retaj Today.');
          setTimeout(() => setErrorMsg(null), 4000);
        }
      } catch (err) {
        setErrorMsg('حدث خطأ أثناء قراءة الملف، يرجى التأكد من اختيار ملف JSON صحيح.');
        setTimeout(() => setErrorMsg(null), 4000);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Export CSV for Excel
  const handleExportCSV = () => {
    const headers = [
      'رقم الإيصال',
      'اسم المريض',
      'الهاتف',
      'العيادة',
      'الطبيب',
      'التاريخ',
      'الوقت',
      'نوع الكشف',
      'المبلغ الأصلي (AED)',
      'الخصم (AED)',
      'الصافي المسدد (AED)',
      'طريقة الدفع',
      'موعد إعادة الكشف',
      'حالة إعادة الكشف'
    ];

    const csvEscape = (value: unknown): string => {
      const str = String(value ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };

    const rows = examinations.map((e) => [
      csvEscape(e.receiptNumber),
      csvEscape(e.patientName),
      csvEscape(e.patientPhone),
      csvEscape(e.clinicName),
      csvEscape(e.doctorName),
      csvEscape(e.date),
      csvEscape(e.time),
      csvEscape(e.examType),
      e.baseFee,
      e.discountValue,
      e.paidAmount,
      csvEscape(e.paymentMethod),
      csvEscape(e.followUpDate),
      csvEscape(e.followUpStatus)
    ]);

    const csvContent = '\uFEFF' + [headers.map(csvEscape).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `retaj_today_examinations_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    setSuccessMsg('تم تصدير سجل الكشوفات بالدرهم الإماراتي بنجاح بصيغة Excel CSV!');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleManualFirebaseSync = async () => {
    setIsSyncing(true);
    try {
      await onSyncAllToFirebase();
      setSuccessMsg('تمت مزامنة كافة بيانات المرضى والكشوفات والعيادات مع Firebase بنجاح!');
    } catch {
      setErrorMsg('حدث خطأ أثناء المزامنة مع خادم Firebase.');
    } finally {
      setIsSyncing(false);
      setTimeout(() => {
        setSuccessMsg(null);
        setErrorMsg(null);
      }, 4000);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-hidden" dir="rtl">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[92dvh] sm:h-auto sm:max-h-[90vh]">
        
        {/* Header */}
        <div className="p-3.5 sm:p-5 bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-sky-600/30 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-xl font-black">إدارة البيانات والمزامنة السحابية</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/20">🇦🇪 الإمارات</span>
              </div>
              <p className="text-[11px] sm:text-xs text-sky-200 mt-0.5">
                مزامنة وحفظ سحابي فوري وتصدير واستيراد النسخ الاحتياطية
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors text-base font-bold shrink-0 cursor-pointer"
            title="إغلاق"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto overscroll-contain flex-1">
          
          {/* Notifications */}
          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 rounded-xl text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Cloud Live Status */}
          <div className="bg-gradient-to-r from-sky-50 to-blue-50 dark:from-slate-800 dark:to-slate-800/80 p-4 rounded-2xl border border-sky-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center">
                <Cloud className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  حالة المزامنة وقاعدة البيانات المركزية
                </h4>
                <p className="text-xs text-sky-700 dark:text-sky-300 font-medium">
                  {isFirebaseConnected 
                    ? 'متصل ومفعل: يتم تسجيل وحفظ أي مريض أو كشف في السحابة فوراً'
                    : 'جاري التحقق من الاتصال السحابي'}
                </p>
              </div>
            </div>

            <button
              onClick={handleManualFirebaseSync}
              disabled={isSyncing}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5 shrink-0"
            >
              <CloudLightning className="w-4 h-4" />
              <span>{isSyncing ? 'جاري المزامنة...' : 'مزامنة السجلات الآن'}</span>
            </button>
          </div>

          {/* Current Local & Cloud Statistics */}
          <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>إجمالي السجلات المسجلة في Retaj Today</span>
              </span>
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                جاهزة ومحفوظة
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 text-center text-xs">
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">المرضى</span>
                <strong className="text-sm font-black text-slate-800 dark:text-white">{patients.length}</strong>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الأقسام</span>
                <strong className="text-sm font-black text-slate-800 dark:text-white">{patientSections.length}</strong>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الكشوفات</span>
                <strong className="text-sm font-black text-slate-800 dark:text-white">{examinations.length}</strong>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">العيادات</span>
                <strong className="text-sm font-black text-slate-800 dark:text-white">{clinics.length}</strong>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">أعياد الإمارات</span>
                <strong className="text-sm font-black text-slate-800 dark:text-white">{holidays.length}</strong>
              </div>
            </div>
          </div>

          {/* Export / Import Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            
            {/* Export JSON */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-sky-300 transition-all flex flex-col justify-between gap-3">
              <div>
                <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold mb-2">
                  <Download className="w-5 h-5" />
                </div>
                <h5 className="text-sm font-bold text-slate-900 dark:text-white">تصدير نسخة كاملة (JSON)</h5>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  تحميل ملف نسخة احتياطية يحوي جميع السجلات والملفات الطبية والعيادات.
                </p>
              </div>

              <button
                onClick={handleExportJSON}
                className="w-full py-2 px-3 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>تصدير ملف النسخة (.json)</span>
              </button>
            </div>

            {/* Import JSON */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-300 transition-all flex flex-col justify-between gap-3">
              <div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold mb-2">
                  <Upload className="w-5 h-5" />
                </div>
                <h5 className="text-sm font-bold text-slate-900 dark:text-white">استعادة نسخة احتياطية</h5>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  رفع ملف JSON تم تصديره مسبقاً لاسترجاع كافة البيانات للمركز.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                className="hidden"
              />

              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>اختيار ملف والاستعادة</span>
              </button>
            </div>

            {/* Export CSV for Excel */}
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-amber-300 transition-all flex flex-col justify-between gap-3 sm:col-span-2">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h5 className="text-sm font-bold text-slate-900 dark:text-white">تصدير إلى إكسيل (CSV Excel - درهم إماراتي)</h5>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    تصدير جدول الكشوفات والمبالغ والخصومات ومواعيد إعادة الكشف بملف متوافق مع Excel للمحاسبة والتقارير.
                  </p>
                </div>
              </div>

              <button
                onClick={handleExportCSV}
                className="w-full py-2.5 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>تصدير تقرير الكشوفات (Excel CSV)</span>
              </button>
            </div>

          </div>

          {/* Full Cloud + Local Handover Wipe (From Zero) */}
          <div className="p-4 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/20 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h5 className="font-black text-red-700 dark:text-red-400 flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>تصفير شامل لكل البيانات (تسليم التطبيق من الصفر)</span>
                </h5>
                <p className="text-[11px] text-red-700/80 dark:text-red-300/80 leading-relaxed">
                  يحذف السجلات المختارة نهائياً من قاعدة البيانات السحابية (Firebase) ومن ذاكرة الجهاز والكاش المحلي، ولن تُعاد أي بيانات افتراضية على أي جهاز جديد.
                </p>
              </div>
              {patients.length === 0 &&
                examinations.length === 0 &&
                customColumnsCount === 0 &&
                patientSections.length === 0 &&
                clinics.length === 0 &&
                holidays.length === 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold shrink-0">
                    التطبيق فارغ وجاهز للتسليم (0)
                  </span>
                )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearPatients}
                  onChange={(e) => setClearPatients(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>العملاء/المرضى ({patients.length})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearExaminations}
                  onChange={(e) => setClearExaminations(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>الكشوفات ({examinations.length})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearSections}
                  onChange={(e) => setClearSections(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>الأقسام ({patientSections.length})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearCustomColumns}
                  onChange={(e) => setClearCustomColumns(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>الأعمدة المخصصة ({customColumnsCount})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearClinics}
                  onChange={(e) => setClearClinics(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>العيادات ({clinics.length})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearHolidays}
                  onChange={(e) => setClearHolidays(e.target.checked)}
                  className="rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>العروض والأعياد ({holidays.length})</span>
              </label>
            </div>

            {!confirmReset ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  يُنصح بتصدير نسخة JSON قبل الحذف النهائي.
                </span>
                <button
                  type="button"
                  disabled={
                    !clearPatients &&
                    !clearExaminations &&
                    !clearCustomColumns &&
                    !clearSections &&
                    !clearClinics &&
                    !clearHolidays
                  }
                  onClick={() => setConfirmReset(true)}
                  className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>تصفير شامل من الصفر</span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-red-300 dark:border-red-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-red-700 dark:text-red-400 font-extrabold text-[11px]">
                  تحذير نهائي: سيتم حذف كافة الأقسام المختارة نهائياً من Firebase ولا يمكن التراجع!
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isWiping}
                    onClick={async () => {
                      setIsWiping(true);
                      setErrorMsg(null);
                      try {
                        const result = await onWipeAllData({
                          clearPatients,
                          clearExaminations,
                          clearCustomColumns,
                          clearSections,
                          clearClinics,
                          clearHolidays
                        });
                        setConfirmReset(false);
                        const summaryParts = [
                          result.patientsDeleted > 0 ? `${result.patientsDeleted} عميل/مريض` : '',
                          result.examinationsDeleted > 0 ? `${result.examinationsDeleted} كشف` : '',
                          result.sectionsDeleted > 0 ? `${result.sectionsDeleted} قسم` : '',
                          result.columnsDeleted > 0 ? `${result.columnsDeleted} عمود` : '',
                          result.clinicsDeleted > 0 ? `${result.clinicsDeleted} عيادة` : '',
                          result.holidaysDeleted > 0 ? `${result.holidaysDeleted} عرض` : ''
                        ].filter(Boolean);
                        setSuccessMsg(
                          summaryParts.length > 0
                            ? `تم التصفير النهائي بنجاح: ${summaryParts.join('، ')}.`
                            : 'تم التحقق: قاعدة البيانات السحابية والمحلية فارغة تماماً وجاهزة للتسليم.'
                        );
                        setTimeout(() => setSuccessMsg(null), 6000);
                      } catch {
                        setErrorMsg('تعذر حذف بعض السجلات من Firebase. تحقق من الاتصال وصلاحيات الحساب ثم حاول مجدداً.');
                        setTimeout(() => setErrorMsg(null), 5000);
                      } finally {
                        setIsWiping(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isWiping && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isWiping ? 'جاري التصفير...' : 'نعم، تصفير نهائي'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isWiping}
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap justify-between items-center gap-2 shrink-0">
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Retaj Today • الموظف المسؤول: وعد السيد (مدير قسم التسويق)
          </p>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>

      </div>
    </div>
  );
};
