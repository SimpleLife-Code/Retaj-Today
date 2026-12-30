import React, { useState, useEffect } from 'react';
import { FolderKanban, Plus, Edit2, Trash2, Check, X, AlertCircle, Users, FileUp } from 'lucide-react';
import { Patient, PatientSection, SectionColor } from '../types';
import { SECTION_COLOR_OPTIONS, getSectionTheme } from '../utils/sectionColors';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface PatientSectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sections: PatientSection[];
  patients: Patient[];
  onSaveSection: (section: PatientSection) => Promise<void> | void;
  onDeleteSection: (sectionId: string) => Promise<void> | void;
  onImportToSection?: (sectionId: string) => void;
}

export const PatientSectionsModal: React.FC<PatientSectionsModalProps> = ({
  isOpen,
  onClose,
  sections,
  patients,
  onSaveSection,
  onDeleteSection,
  onImportToSection
}) => {
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<SectionColor>('emerald');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [sectionToDelete, setSectionToDelete] = useState<PatientSection | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEditingSectionId(null);
    setName('');
    setDescription('');
    setColor('emerald');
    setFormError(null);
    setFeedback(null);
    setIsSaving(false);
    setSectionToDelete(null);
  }, [isOpen]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3000);
    return () => clearTimeout(timer);
  }, [feedback]);

  if (!isOpen) return null;

  const sortedSections = [...sections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const getPatientCountForSection = (sectionId: string) => {
    return patients.filter((p) => p.sectionId === sectionId).length;
  };

  const unassignedCount = patients.filter(
    (p) => !p.sectionId || !sections.some((s) => s.id === p.sectionId)
  ).length;

  const resetForm = () => {
    setEditingSectionId(null);
    setName('');
    setDescription('');
    setColor('emerald');
    setFormError(null);
  };

  const handleStartEdit = (sec: PatientSection) => {
    setEditingSectionId(sec.id);
    setName(sec.name);
    setDescription(sec.description || '');
    setColor(sec.color || 'slate');
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('يرجى إدخال اسم القسم');
      return;
    }

    const duplicate = sections.some(
      (s) => s.id !== editingSectionId && s.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setFormError('يوجد قسم آخر بنفس الاسم بالفعل');
      return;
    }

    const existing = editingSectionId ? sections.find((s) => s.id === editingSectionId) : undefined;
    const maxOrder = sections.reduce((max, s) => Math.max(max, s.order ?? 0), 0);

    const payload: PatientSection = {
      id: existing ? existing.id : `sec-${Date.now()}`,
      name: trimmedName,
      description: description.trim(),
      color,
      order: existing ? existing.order : maxOrder + 1,
      createdAt: existing ? existing.createdAt : new Date().toLocaleDateString('en-CA')
    };

    setIsSaving(true);
    try {
      await onSaveSection(payload);
      setFeedback(existing ? `تم تحديث قسم «${trimmedName}» بنجاح` : `تم إنشاء قسم «${trimmedName}» بنجاح`);
      resetForm();
    } catch {
      setFormError('حدث خطأ أثناء حفظ القسم، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSaving(false);
    }
  };

  const deletePatientCount = sectionToDelete ? getPatientCountForSection(sectionToDelete.id) : 0;

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-hidden"
        dir="rtl"
      >
        <div className="bg-white dark:bg-slate-900 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[92dvh] sm:h-auto sm:max-h-[88vh]">
          {/* Header */}
          <div className="p-3.5 sm:p-5 bg-gradient-to-r from-sky-700 via-sky-800 to-slate-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20 shrink-0">
                <FolderKanban className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-base sm:text-xl font-black">إدارة أقسام العملاء والمرضى</h3>
                <p className="text-[11px] sm:text-xs text-sky-200 mt-0.5">
                  أضف أقساماً مخصصة مثل: العملاء الفعليون، المحتملون، عملاء VIP وغيرها
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors text-base font-bold shrink-0 cursor-pointer"
              title="إغلاق"
            >
              ✕
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 overscroll-contain">
            {feedback && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {/* Add / Edit Form */}
            <form
              onSubmit={handleSubmit}
              className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {editingSectionId ? (
                    <>
                      <Edit2 className="w-4 h-4 text-amber-500" />
                      <span>تعديل القسم</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>إضافة قسم جديد</span>
                    </>
                  )}
                </h4>
                {editingSectionId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>إلغاء التعديل</span>
                  </button>
                )}
              </div>

              {formError && (
                <div className="p-2.5 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اسم القسم <span className="text-red-500">*</span>:
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: عملاء VIP، متابعة دورية، تأمين خاص..."
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    وصف مختصر (اختياري):
                  </label>
                  <input
                    type="text"
                    placeholder="مثال: العملاء أصحاب الأولوية القصوى"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  لون التمييز:
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {SECTION_COLOR_OPTIONS.map((opt) => {
                    const theme = getSectionTheme(opt.value);
                    const isSelected = color === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setColor(opt.value)}
                        className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                          isSelected
                            ? `${theme.badge} ring-2 ring-offset-1 ring-sky-500 dark:ring-offset-slate-900`
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full shrink-0 ${theme.swatch}`} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                {editingSectionId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-95 text-white text-xs font-black shadow-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />
                  ) : editingSectionId ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>{editingSectionId ? 'حفظ تعديلات القسم' : 'إضافة القسم'}</span>
                </button>
              </div>
            </form>

            {/* Current Sections List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>الأقسام الحالية ({sortedSections.length})</span>
                </h4>
                {unassignedCount > 0 && (
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                    غير مصنف: {unassignedCount} عميل
                  </span>
                )}
              </div>

              {sortedSections.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                  لا توجد أقسام مخصصة حالياً. أضف قسمك الأول من النموذج أعلاه لتنظيم ملفات العملاء والمرضى.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sortedSections.map((sec) => {
                    const theme = getSectionTheme(sec.color);
                    const count = getPatientCountForSection(sec.id);
                    const isBeingEdited = editingSectionId === sec.id;

                    return (
                      <div
                        key={sec.id}
                        className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                          isBeingEdited
                            ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-400 dark:border-sky-700'
                            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className={`w-3.5 h-3.5 rounded-full mt-1 shrink-0 ${theme.dot}`} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                {sec.name}
                              </h5>
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 shrink-0 ${theme.badge}`}
                              >
                                <Users className="w-3 h-3" />
                                <span>{count} ملف</span>
                              </span>
                            </div>
                            {sec.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {sec.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onImportToSection && (
                            <button
                              type="button"
                              onClick={() => onImportToSection(sec.id)}
                              className="p-2 rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                              title={`استيراد ملف (Excel / Word / PDF) إلى قسم ${sec.name}`}
                            >
                              <FileUp className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStartEdit(sec)}
                            className="p-2 rounded-xl text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                            title="تعديل القسم"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSectionToDelete(sec)}
                            className="p-2 rounded-xl text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                            title="حذف القسم"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              حذف أي قسم لا يحذف ملفات المرضى، بل ينقلهم إلى «غير مصنف».
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={Boolean(sectionToDelete)}
        onClose={() => setSectionToDelete(null)}
        onConfirm={async () => {
          if (sectionToDelete) {
            await onDeleteSection(sectionToDelete.id);
            if (editingSectionId === sectionToDelete.id) {
              resetForm();
            }
          }
        }}
        title="تأكيد حذف القسم"
        targetName={sectionToDelete?.name || ''}
        description={
          deletePatientCount > 0
            ? `يوجد حالياً ${deletePatientCount} عميل/مريض ضمن هذا القسم. لن يتم حذف ملفاتهم، وسيتم تحويل تصنيفهم تلقائياً إلى «غير مصنف».`
            : 'سيتم حذف هذا القسم نهائياً من قاعدة البيانات دون التأثير على أي ملفات مرضى.'
        }
        confirmButtonText="نعم، حذف القسم"
      />
    </>
  );
};
