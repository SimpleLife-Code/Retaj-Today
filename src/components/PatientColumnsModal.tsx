import React, { useState, useEffect } from 'react';
import { Columns3, Plus, Edit2, Trash2, Check, X, AlertCircle } from 'lucide-react';
import { PatientCustomColumn } from '../types';

interface PatientColumnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  columns: PatientCustomColumn[];
  onSaveColumn: (column: PatientCustomColumn) => Promise<void>;
  onDeleteColumn: (columnId: string) => Promise<void>;
}

export const PatientColumnsModal: React.FC<PatientColumnsModalProps> = ({
  isOpen,
  onClose,
  columns,
  onSaveColumn,
  onDeleteColumn
}) => {
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNewLabel('');
    setEditingId(null);
    setEditingLabel('');
    setConfirmDeleteId(null);
    setBusyId(null);
    setErrorMsg(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const sortedColumns = [...columns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      setErrorMsg('يُرجى إدخال اسم العمود الجديد.');
      return;
    }
    if (trimmed.length > 80) {
      setErrorMsg('اسم العمود يجب ألا يتجاوز 80 حرفاً.');
      return;
    }
    const exists = sortedColumns.some(
      (c) => c.label.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setErrorMsg('يوجد عمود بنفس هذا الاسم بالفعل.');
      return;
    }

    setErrorMsg(null);
    setBusyId('add');
    try {
      const nextOrder =
        sortedColumns.reduce((max, c) => Math.max(max, c.order ?? 0), -1) + 1;
      const newCol: PatientCustomColumn = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        order: nextOrder,
        createdAt: new Date().toISOString().split('T')[0]
      };
      await onSaveColumn(newCol);
      setNewLabel('');
    } catch {
      setErrorMsg('تعذّر حفظ العمود الجديد، يُرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveRename = async (col: PatientCustomColumn) => {
    const trimmed = editingLabel.trim();
    if (!trimmed) {
      setErrorMsg('اسم العمود لا يمكن أن يكون فارغاً.');
      return;
    }
    if (trimmed.length > 80) {
      setErrorMsg('اسم العمود يجب ألا يتجاوز 80 حرفاً.');
      return;
    }
    const duplicate = sortedColumns.some(
      (c) => c.id !== col.id && c.label.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setErrorMsg('يوجد عمود آخر بنفس هذا الاسم بالفعل.');
      return;
    }

    setErrorMsg(null);
    setBusyId(col.id);
    try {
      await onSaveColumn({ ...col, label: trimmed });
      setEditingId(null);
      setEditingLabel('');
    } catch {
      setErrorMsg('تعذّر تعديل اسم العمود، يُرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (colId: string) => {
    setErrorMsg(null);
    setBusyId(colId);
    try {
      await onDeleteColumn(colId);
      setConfirmDeleteId(null);
    } catch {
      setErrorMsg('تعذّر حذف العمود، يُرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-hidden"
      dir="rtl"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col h-[88dvh] sm:h-auto sm:max-h-[85vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-700 via-sky-800 to-slate-900 text-white flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Columns3 className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black truncate">
                إدارة الأعمدة المخصصة
              </h3>
              <p className="text-[11px] sm:text-xs text-sky-100/90 mt-0.5 truncate">
                إضافة أعمدة جديدة وتغيير أسمائها يدوياً للملفات والاستيراد
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-base font-bold shrink-0 cursor-pointer"
            title="إغلاق"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 overscroll-contain">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Add new column form */}
          <form
            onSubmit={handleAddColumn}
            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5"
          >
            <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-100">
              إضافة عمود جديد:
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={80}
                placeholder="مثال: مصدر العميل، الخدمة المطلوبة، الشركة..."
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
              />
              <button
                type="submit"
                disabled={busyId === 'add'}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة</span>
              </button>
            </div>
          </form>

          {/* Existing custom columns */}
          <div className="space-y-2">
            <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              الأعمدة المخصصة الحالية ({sortedColumns.length}):
            </h4>

            {sortedColumns.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                لا توجد أعمدة إضافية بعد. أضف أي عمود تحتاجه وسيظهر فوراً في استمارة المريض وفي استيراد الملفات.
              </div>
            ) : (
              <div className="space-y-2">
                {sortedColumns.map((col) => {
                  const isEditing = editingId === col.id;
                  const isConfirmingDelete = confirmDeleteId === col.id;
                  const isBusy = busyId === col.id;

                  return (
                    <div
                      key={col.id}
                      className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-col gap-2"
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={80}
                            autoFocus
                            value={editingLabel}
                            onChange={(e) => setEditingLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveRename(col);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            className="flex-1 px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-sky-400 rounded-xl text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveRename(col)}
                            className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                            title="حفظ الاسم الجديد"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingLabel('');
                            }}
                            className="p-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                            title="إلغاء"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate block">
                              {col.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(col.id);
                                setEditingLabel(col.label);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              title="تغيير اسم العمود"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>تغيير الاسم</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteId(isConfirmingDelete ? null : col.id)
                              }
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                              title="حذف العمود"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {isConfirmingDelete && (
                        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-red-800 dark:text-red-300">
                            هل تريد إزالة عمود «{col.label}»؟ (لن تُحذف ملفات المرضى)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 font-bold cursor-pointer"
                            >
                              تراجع
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(col.id)}
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              تأكيد الحذف
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
