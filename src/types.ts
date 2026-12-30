export type ContactStatus =
  | 'not_contacted'
  | 'contacted'
  | 'no_answer'
  | 'callback'
  | 'not_interested'
  | 'converted';

export interface Patient {
  id: string;
  fileNumber: string; // e.g. RMC-1001
  fullName: string;
  phone: string;
  nationalId?: string;
  age: number;
  gender: 'ذكر' | 'أنثى';
  address?: string;
  medicalHistory?: string;
  createdAt: string; // ISO date
  notes?: string;
  sectionId?: string; // Custom client/patient section ID
  customFields?: Record<string, string>; // Dynamic user-defined column values keyed by column ID
  contactStatus?: ContactStatus; // Outreach/follow-up contact status
  lastContactAt?: string; // ISO date/time of last contact status update
}

export interface PatientCustomColumn {
  id: string;
  label: string;
  order: number;
  createdAt: string;
}

export type SectionColor = 'sky' | 'emerald' | 'amber' | 'rose' | 'purple' | 'indigo' | 'teal' | 'slate';

export interface PatientSection {
  id: string;
  name: string;
  description?: string;
  color: SectionColor;
  order: number;
  createdAt: string;
}

export interface Clinic {
  id: string;
  name: string;
  doctorName: string;
  specialty: string;
  defaultFee: number;
  followUpDays: number; // Duration in days within which re-examination is valid
  isFollowUpFree: boolean;
  color: string;
  iconName: string;
  active: boolean;
  roomNumber?: string;
}

export type ExaminationType = 'كشف أول' | 'إعادة كشف' | 'استشارة' | 'فحص دوري' | 'طوارئ';

export type PaymentStatus = 'مدفوع بالكامل' | 'متبقي' | 'مجاني (إعادة كشف)' | 'معفي';

export type FollowUpStatus = 'pending' | 'completed' | 'overdue' | 'cancelled';

export interface Examination {
  id: string;
  receiptNumber: string; // e.g. REC-2026-001
  patientId: string;
  patientName: string;
  patientPhone: string;
  clinicId: string;
  clinicName: string;
  doctorName: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  examType: ExaminationType;
  baseFee: number;
  discountType: 'percentage' | 'fixed' | 'none';
  discountValue: number;
  discountReason?: string;
  finalFee: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: 'نقداً' | 'فيزا / بطاقة' | 'تحويل بنكي' | 'فودافون كاش / إنستاباي' | 'تأمين طبي';
  diagnosis?: string;
  prescription?: string;
  notes?: string;
  
  // Follow-up / Re-examination details (الأمر الهام)
  followUpDate: string; // YYYY-MM-DD
  followUpStatus: FollowUpStatus;
  followUpNotes?: string;
  employeeName: string;
}

export type ActiveTab = 'control-panel' | 'organizer' | 'patients' | 'examinations' | 'clinics' | 'holidays';

export interface HolidayDiscount {
  id: string;
  title: string;
  hijriOrGregorianDate: string;
  discountPercent: number;
  category: 'عيد ديني' | 'عيد وطني' | 'مناسبة عالمية' | 'عرض خاص';
  description: string;
  isActive: boolean;
  startDate?: string;
  endDate?: string;
  badgeColor: string;
}

export interface EmployeeProfile {
  name: string;
  role: string;
  shift: string;
  startTime: string;
  endTime: string;
}
