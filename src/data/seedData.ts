import { Patient, Clinic, Examination, HolidayDiscount, PatientSection } from '../types';

// Clean zeroed handover state: no sample/seed records auto-inserted on new devices.
export const INITIAL_CLINICS: Clinic[] = [];

export const INITIAL_HOLIDAYS_DISCOUNTS: HolidayDiscount[] = [];

export const INITIAL_PATIENTS: Patient[] = [];

export const INITIAL_EXAMINATIONS: Examination[] = [];

export const INITIAL_PATIENT_SECTIONS: PatientSection[] = [];
