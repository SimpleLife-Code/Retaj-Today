import React, { useState } from 'react';
import { 
  Users, 
  Plus, 
  FileText, 
  Phone, 
  Send, 
  Edit2, 
  Trash2,
  FolderKanban,
  FileUp,
  Columns3,
  PhoneCall
} from 'lucide-react';
import { Patient, Examination, PatientSection, PatientCustomColumn, ContactStatus } from '../types';
import { getSectionTheme } from '../utils/sectionColors';
import {
  CONTACT_STATUS_OPTIONS,
  getContactStatusMeta,
  resolveContactStatus,
  formatContactTimestamp
} from '../utils/contactStatus';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface PatientsTableProps {
  patients: Patient[];
  examinations: Examination[];
  patientSections: PatientSection[];
  customColumns?: PatientCustomColumn[];
  searchQuery: string;
  onOpenNewExamForPatient: (patientId: string) => void;
  onSelectPatient: (patientId: string) => void;
  onOpenAddPatient: (defaultSectionId?: string) => void;
  onEditPatient: (patient: Patient) => void;
  onDeletePatient: (patientId: string, deleteRelatedExams?: boolean) => Promise<void> | void;
  onOpenManageSections: () => void;
  onOpenManageColumns?: () => void;
  onOpenImportForSection: (defaultSectionId?: string) => void;
  onAssignPatientSection: (patientId: string, sectionId: string) => void;
  onUpdateContactStatus?: (patientId: string, status: ContactStatus) => void;
}

export const PatientsTable: React.FC<PatientsTableProps> = ({
  patients,
  examinations,
  patientSections,
  customColumns = [],
  searchQuery,
  onOpenNewExamForPatient,
  onSelectPatient,
  onOpenAddPatient,
  onEditPatient,
  onDeletePatient,
  onOpenManageSections,
  onOpenManageColumns,
  onOpenImportForSection,
  onAssignPatientSection,
  onUpdateContactStatus
}) => {
  const [patientToDelete, setPatientToDelete] = useState<Patient | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>('all');
  const [activeContactFilter, setActiveContactFilter] = useState<'all' | ContactStatus>('all');

  const sortedSections = [...patientSections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const sectionIdsSet = new Set(sortedSections.map((s) => s.id));
  const getPatientSection = (sectionId?: string) =>
    sectionId ? sortedSections.find((s) => s.id === sectionId) : undefined;

  const unassignedCount = patients.filter(
    (p) => !p.sectionId || !sectionIdsSet.has(p.sectionId)
  ).length;

  const effectiveSectionId =
    activeSectionId === 'all' ||
    activeSectionId === 'unassigned' ||
    sectionIdsSet.has(activeSectionId)
      ? activeSectionId
      : 'all';

  const sectionMatchedPatients = patients.filter((p) => {
    if (effectiveSectionId === 'all') return true;
    if (effectiveSectionId === 'unassigned') {
      return !p.sectionId || !sectionIdsSet.has(p.sectionId);
    }
    return p.sectionId === effectiveSectionId;
  });

  const contactStatusCounts = CONTACT_STATUS_OPTIONS.reduce<Record<ContactStatus, number>>(
    (acc, opt) => {
      acc[opt.value] = 0;
      return acc;
    },
    {
      not_contacted: 0,
      contacted: 0,
      no_answer: 0,
      callback: 0,
      not_interested: 0,
      converted: 0
    }
  );
  for (const p of sectionMatchedPatients) {
    contactStatusCounts[resolveContactStatus(p.contactStatus)]++;
  }

  const filteredPatients = sectionMatchedPatients.filter((p) => {
    if (
      activeContactFilter !== 'all' &&
      resolveContactStatus(p.contactStatus) !== activeContactFilter
    ) {
      return false;
    }

    const q = searchQuery.toLowerCase();
    if (!q) return true;
    const matchesCustom =
      Boolean(p.customFields) &&
      Object.values(p.customFields || {}).some((val) =>
        (val || '').toLowerCase().includes(q)
      );
    return (
      p.fullName.toLowerCase().includes(q) ||
      p.phone.includes(searchQuery) ||
      p.fileNumber.toLowerCase().includes(q) ||
      (p.nationalId && p.nationalId.includes(searchQuery)) ||
      matchesCustom
    );
  });

  const sortedColumns = [...customColumns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const getPatientExamsCount = (patientId: string) => {
    return examinations.filter((e) => e.patientId === patientId).length;
  };

  const getLastVisitDate = (patientId: string) => {
    const pExams = examinations
      .filter((e) => e.patientId === patientId)
      .sort((a, b) => b.date.localeCompare(a.date));
    return pExams[0]?.date || 'لا يوجد كشف بعد';
  };

  const handleWhatsApp = (phone: string, name: string) => {
    const cleanPhone = phone.replace(/\D/g, '');
    let intlPhone = cleanPhone;
    if (cleanPhone.startsWith('0')) {
      intlPhone = '971' + cleanPhone.slice(1);
    } else if (!cleanPhone.startsWith('971')) {
      intlPhone = '971' + cleanPhone;
    }
    const text = encodeURIComponent(
      `مرحباً أستاذ/ة ${name}، نتواصل معك من *مركز رتاج الطبي (Retaj Today)* بدولة الإمارات للاطمئنان على صحتكم ومتابعة مواعيدكم.`
    );
    window.open(`https://wa.me/${intlPhone}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const linkedExamsCount = patientToDelete ? getPatientExamsCount(patientToDelete.id) : 0;

  return (
    <>
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden space-y-4">
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span>سجل ملفات المرضى والعملاء ({filteredPatients.length})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ملفات العملاء السحابية في Firebase • إضافة، تعديل، وحذف ملفات المرضى والاطلاع على الكشوفات
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() =>
                onOpenImportForSection(
                  effectiveSectionId !== 'all' && effectiveSectionId !== 'unassigned'
                    ? effectiveSectionId
                    : undefined
                )
              }
              className="px-3.5 py-2 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              title="استيراد ملف Excel / Word / PDF مباشرة إلى القسم"
            >
              <FileUp className="w-4 h-4" />
              <span>استيراد ملف</span>
            </button>

            <button
              type="button"
              onClick={onOpenManageSections}
              className="px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <FolderKanban className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>إدارة الأقسام</span>
            </button>

            {onOpenManageColumns && (
              <button
                type="button"
                onClick={onOpenManageColumns}
                className="px-3.5 py-2 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                title="إضافة أعمدة جديدة وتغيير أسماء الأعمدة يدوياً"
              >
                <Columns3 className="w-4 h-4" />
                <span>الأعمدة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onOpenAddPatient(
                  effectiveSectionId !== 'all' && effectiveSectionId !== 'unassigned'
                    ? effectiveSectionId
                    : undefined
                )
              }
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل مريض جديد</span>
            </button>
          </div>
        </div>

        {/* Section Filter Tabs */}
        <div className="px-4 sm:px-5 pt-1 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveSectionId('all')}
            className={`px-3.5 py-1.5 rounded-xl border text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              effectiveSectionId === 'all'
                ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <span>الكل</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                effectiveSectionId === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {patients.length}
            </span>
          </button>

          {sortedSections.map((sec) => {
            const theme = getSectionTheme(sec.color);
            const isActive = effectiveSectionId === sec.id;
            const count = patients.filter((p) => p.sectionId === sec.id).length;

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSectionId(sec.id)}
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? theme.tabActive
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${isActive ? 'bg-white' : theme.dot}`}
                />
                <span>{sec.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          {unassignedCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveSectionId('unassigned')}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                effectiveSectionId === 'unassigned'
                  ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>غير مصنف</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                  effectiveSectionId === 'unassigned'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {unassignedCount}
              </span>
            </button>
          )}
        </div>

        {/* Contact Status Filter Tabs */}
        <div className="px-4 sm:px-5 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 ml-1">
            <PhoneCall className="w-3.5 h-3.5" />
            <span>حالة التواصل:</span>
          </span>
          <button
            type="button"
            onClick={() => setActiveContactFilter('all')}
            className={`px-3 py-1 rounded-xl border text-[11px] font-extrabold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeContactFilter === 'all'
                ? 'bg-slate-800 dark:bg-sky-600 text-white border-slate-800 dark:border-sky-600 shadow-xs'
                : 'bg-white dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>الكل</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                activeContactFilter === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {sectionMatchedPatients.length}
            </span>
          </button>

          {CONTACT_STATUS_OPTIONS.map((opt) => {
            const isActive = activeContactFilter === opt.value;
            const count = contactStatusCounts[opt.value];
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setActiveContactFilter(opt.value)}
                className={`px-3 py-1 rounded-xl border text-[11px] font-extrabold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? opt.tabActive
                    : 'bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${isActive ? 'bg-white' : opt.dot}`} />
                <span>{opt.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Grid of Patient Cards */}
        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPatients.length === 0 ? (
            <div className="col-span-full py-16 text-center text-slate-400 dark:text-slate-500 space-y-2">
              <Users className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700" />
              <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {activeContactFilter !== 'all'
                  ? `لا يوجد عملاء بحالة «${getContactStatusMeta(activeContactFilter).label}»`
                  : effectiveSectionId !== 'all'
                    ? 'لا توجد ملفات عملاء أو مرضى داخل هذا القسم حالياً'
                    : 'لا توجد ملفات مرضى مطابقة حالياً'}
              </h4>
              <p className="text-xs max-w-md mx-auto">
                {activeContactFilter !== 'all'
                  ? 'جرّب اختيار حالة تواصل أخرى أو اضغط على «الكل» لعرض جميع العملاء.'
                  : 'اضغط على زر "+ تسجيل مريض جديد" أعلاه لإضافة عميل مباشرة إلى القسم المحدد وحفظ بياناته في قاعدة بيانات Firebase السحابية.'}
              </p>
            </div>
          ) : (
            filteredPatients.map((patient) => {
              const visitsCount = getPatientExamsCount(patient.id);
              const lastVisit = getLastVisitDate(patient.id);
              const patientSection = getPatientSection(patient.sectionId);
              const sectionTheme = getSectionTheme(patientSection?.color);
              const contactMeta = getContactStatusMeta(patient.contactStatus);
              const contactDate = formatContactTimestamp(patient.lastContactAt);

              return (
                <div
                  key={patient.id}
                  className="bg-white dark:bg-slate-800/90 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 shadow-xs hover:border-sky-300 hover:shadow-md transition-all flex flex-col justify-between gap-3 group"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-100 dark:border-sky-800 flex items-center justify-center font-black text-sm shrink-0">
                        {patient.fullName.charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4
                          onClick={() => onSelectPatient(patient.id)}
                          dir="auto"
                          className="text-sm font-extrabold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors cursor-pointer break-words leading-snug text-right"
                        >
                          {patient.fullName}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[10px] font-bold text-slate-400 font-mono">
                            {patient.fileNumber}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${
                              patientSection
                                ? sectionTheme.badge
                                : 'bg-slate-100 dark:bg-slate-700/70 text-slate-500 dark:text-slate-300 border-slate-200 dark:border-slate-600'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                patientSection ? sectionTheme.dot : 'bg-slate-400'
                              }`}
                            />
                            <span>{patientSection ? patientSection.name : 'غير مصنف'}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                            {patient.age > 0 ? `${patient.gender} • ${patient.age} سنة` : patient.gender}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">الهاتف:</span>
                        <strong className="text-slate-800 dark:text-slate-200 font-mono" dir="ltr">
                          {patient.phone || '—'}
                        </strong>
                      </div>

                      {patient.nationalId && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">الهوية:</span>
                          <strong className="text-slate-700 dark:text-slate-300 font-mono" dir="ltr">
                            {patient.nationalId}
                          </strong>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">إجمالي الزيارات:</span>
                        <span className="font-bold text-sky-700 dark:text-sky-400">{visitsCount} كشف</span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">آخر موعد كشف:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{lastVisit}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-slate-400 shrink-0">القسم:</span>
                        <select
                          aria-label={`نقل ${patient.fullName} إلى قسم`}
                          value={patientSection ? patientSection.id : ''}
                          onChange={(e) => onAssignPatientSection(patient.id, e.target.value)}
                          className="max-w-[65%] px-2 py-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-hidden cursor-pointer"
                        >
                          <option value="">غير مصنف</option>
                          {sortedSections.map((sec) => (
                            <option key={sec.id} value={sec.id}>
                              {sec.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 shrink-0">التواصل:</span>
                        <div className="flex flex-col items-end gap-0.5 max-w-[70%]">
                          {onUpdateContactStatus ? (
                            <select
                              aria-label={`حالة التواصل مع ${patient.fullName}`}
                              value={contactMeta.value}
                              onChange={(e) =>
                                onUpdateContactStatus(patient.id, e.target.value as ContactStatus)
                              }
                              className={`px-2 py-1 border rounded-lg text-[11px] font-extrabold focus:outline-hidden cursor-pointer ${contactMeta.selectClass}`}
                            >
                              {CONTACT_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-lg text-[11px] font-extrabold ${contactMeta.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${contactMeta.dot}`} />
                              {contactMeta.label}
                            </span>
                          )}
                          {contactDate && (
                            <span className="text-[10px] text-slate-400">آخر تحديث: {contactDate}</span>
                          )}
                        </div>
                      </div>

                      {sortedColumns.map((col) => {
                        const val = patient.customFields?.[col.id]?.trim();
                        if (!val) return null;
                        return (
                          <div key={col.id} className="flex items-start justify-between gap-2">
                            <span className="text-indigo-600 dark:text-indigo-400 font-semibold break-words shrink-0 max-w-[46%]">
                              {col.label}:
                            </span>
                            <span
                              dir="auto"
                              className="font-bold text-slate-800 dark:text-slate-100 text-left break-words leading-snug min-w-0"
                            >
                              {val}
                            </span>
                          </div>
                        );
                      })}

                      {patient.medicalHistory && (
                        <div className="mt-2 p-2 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-300">
                          <strong>تنبيه طبي: </strong> {patient.medicalHistory}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-700">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleWhatsApp(patient.phone, patient.fullName)}
                        className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        title="واتساب"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                      <a
                        href={`tel:${patient.phone}`}
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                        title="اتصال"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                      <button
                        onClick={() => onEditPatient(patient)}
                        className="p-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        title="تعديل بيانات المريض"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setPatientToDelete(patient)}
                        className="p-1.5 rounded-lg text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                        title="حذف المريض نهائياً"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onOpenNewExamForPatient(patient.id)}
                        className="px-2.5 py-1.5 bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 hover:bg-sky-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      >
                        كشف جديد
                      </button>

                      <button
                        onClick={() => onSelectPatient(patient.id)}
                        className="px-3 py-1.5 bg-sky-600 text-white hover:bg-sky-700 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>الملف</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={Boolean(patientToDelete)}
        onClose={() => setPatientToDelete(null)}
        onConfirm={async (deleteLinked) => {
          if (patientToDelete) {
            await onDeletePatient(patientToDelete.id, Boolean(deleteLinked));
          }
        }}
        title="تحذير: حذف ملف المريض نهائياً"
        targetName={patientToDelete?.fullName || ''}
        description={`سيتم حذف ملف المريض (${patientToDelete?.fileNumber}) نهائياً من قاعدة بيانات Firebase والسجل المحلي.`}
        extraCheckboxLabel={
          linkedExamsCount > 0
            ? `حذف جميع الكشوفات المرتبطة بهذا المريض أيضاً (${linkedExamsCount} كشف)`
            : undefined
        }
        defaultExtraChecked={true}
      />
    </>
  );
};
