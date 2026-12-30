import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { TimeOrganizer } from './components/TimeOrganizer';
import { ExaminationsTable } from './components/ExaminationsTable';
import { PatientsTable } from './components/PatientsTable';
import { NewExaminationModal } from './components/NewExaminationModal';
import { ReExamAlertsModal } from './components/ReExamAlertsModal';
import { PatientFileModal } from './components/PatientFileModal';
import { PatientFormModal } from './components/PatientFormModal';
import { ControlPanel } from './components/ControlPanel';
import { ClinicManagementModal } from './components/ClinicManagementModal';
import { HolidaysDiscountsModal } from './components/HolidaysDiscountsModal';
import { PrintReceiptModal } from './components/PrintReceiptModal';
import { DataBackupModal } from './components/DataBackupModal';
import { PatientSectionsModal } from './components/PatientSectionsModal';
import { PatientColumnsModal } from './components/PatientColumnsModal';
import { ImportClientsModal } from './components/ImportClientsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { LoginPage } from './components/LoginPage';
import { LogoLoader } from './components/LogoLoader';
import { BrandLogo } from './components/BrandLogo';
import { 
  INITIAL_CLINICS, 
  INITIAL_HOLIDAYS_DISCOUNTS, 
  INITIAL_PATIENTS, 
  INITIAL_EXAMINATIONS,
  INITIAL_PATIENT_SECTIONS
} from './data/seedData';
import { Patient, Clinic, Examination, HolidayDiscount, ActiveTab, PatientSection, PatientCustomColumn, ContactStatus } from './types';
import { getContactStatusMeta } from './utils/contactStatus';
import { 
  auth,
  firestoreService, 
  patientsCol, 
  examsCol, 
  clinicsCol, 
  holidaysCol,
  patientSectionsCol,
  patientColumnsCol,
  handleFirestoreError,
  OperationType,
  isEmailAllowed,
  logoutUser,
  checkGoogleRedirectResult
} from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { onSnapshot } from 'firebase/firestore';
import { 
  Plus, 
  CheckCircle2, 
  Building2,
  Sparkles
} from 'lucide-react';

export default function App() {
  // Authentication state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  // Dark Mode State (الوضع الليلي)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('retaj_dark_mode');
      if (saved !== null) return saved === 'true';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('retaj_dark_mode', String(isDarkMode));
    } catch (e) {
      console.error(e);
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  const [deniedEmail, setDeniedEmail] = useState<string | null>(null);

  // Listen to Firebase Auth state & handle mobile redirect sign-in result
  useEffect(() => {
    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) setAuthLoading(false);
    }, 5000);

    checkGoogleRedirectResult().then(async (redirectUser) => {
      if (!mounted || !redirectUser) return;
      if (!isEmailAllowed(redirectUser.email)) {
        setDeniedEmail(redirectUser.email || 'غير معروف');
        await logoutUser();
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      clearTimeout(safetyTimer);
      if (user && isEmailAllowed(user.email)) {
        setDeniedEmail(null);
        setCurrentUser(user);
      } else if (user && !isEmailAllowed(user.email)) {
        setDeniedEmail(user.email || 'غير معروف');
        await logoutUser();
        setCurrentUser(null);
      } else {
        setCurrentUser(null);
      }
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  // State: Zeroed out dummy data for patients & examinations as requested
  const [patients, setPatients] = useState<Patient[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_patients');
      return saved ? JSON.parse(saved) : INITIAL_PATIENTS;
    } catch {
      return INITIAL_PATIENTS;
    }
  });

  const [clinics, setClinics] = useState<Clinic[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_clinics');
      return saved ? JSON.parse(saved) : INITIAL_CLINICS;
    } catch {
      return INITIAL_CLINICS;
    }
  });

  const [examinations, setExaminations] = useState<Examination[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_examinations');
      return saved ? JSON.parse(saved) : INITIAL_EXAMINATIONS;
    } catch {
      return INITIAL_EXAMINATIONS;
    }
  });

  const [holidays, setHolidays] = useState<HolidayDiscount[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_holidays');
      return saved ? JSON.parse(saved) : INITIAL_HOLIDAYS_DISCOUNTS;
    } catch {
      return INITIAL_HOLIDAYS_DISCOUNTS;
    }
  });

  const [patientSections, setPatientSections] = useState<PatientSection[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_patient_sections');
      return saved ? JSON.parse(saved) : INITIAL_PATIENT_SECTIONS;
    } catch {
      return INITIAL_PATIENT_SECTIONS;
    }
  });

  const [patientColumns, setPatientColumns] = useState<PatientCustomColumn[]>(() => {
    try {
      const saved = localStorage.getItem('retaj_today_patient_columns');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(false);

  // Sync to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_patients', JSON.stringify(patients));
    } catch (e) {
      console.error(e);
    }
  }, [patients]);

  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_clinics', JSON.stringify(clinics));
    } catch (e) {
      console.error(e);
    }
  }, [clinics]);

  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_examinations', JSON.stringify(examinations));
    } catch (e) {
      console.error(e);
    }
  }, [examinations]);

  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_holidays', JSON.stringify(holidays));
    } catch (e) {
      console.error(e);
    }
  }, [holidays]);

  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_patient_sections', JSON.stringify(patientSections));
    } catch (e) {
      console.error(e);
    }
  }, [patientSections]);

  useEffect(() => {
    try {
      localStorage.setItem('retaj_today_patient_columns', JSON.stringify(patientColumns));
    } catch (e) {
      console.error(e);
    }
  }, [patientColumns]);

  // Connect & listen to real-time Firebase Firestore collections ONLY when authenticated
  useEffect(() => {
    if (!currentUser) return;

    let unsubs: (() => void)[] = [];

    try {
      // Listen to Patients
      const unsubPatients = onSnapshot(patientsCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedPatients: Patient[] = snapshot.docs.map((doc) => ({
          ...(doc.data() as Patient),
          id: doc.id
        }));
        setPatients(loadedPatients);
        try {
          localStorage.setItem('retaj_today_patients', JSON.stringify(loadedPatients));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'patients');
      });
      unsubs.push(unsubPatients);

      // Listen to Examinations
      const unsubExams = onSnapshot(examsCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedExams: Examination[] = snapshot.docs.map((doc) => ({
          ...(doc.data() as Examination),
          id: doc.id
        }));
        setExaminations(loadedExams);
        try {
          localStorage.setItem('retaj_today_examinations', JSON.stringify(loadedExams));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'examinations');
      });
      unsubs.push(unsubExams);

      // Listen to Clinics (no auto-seeding so handover stays truly empty from zero)
      const unsubClinics = onSnapshot(clinicsCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedClinics: Clinic[] = snapshot.docs.map((doc) => ({
          ...(doc.data() as Clinic),
          id: doc.id
        }));
        setClinics(loadedClinics);
        try {
          localStorage.setItem('retaj_today_clinics', JSON.stringify(loadedClinics));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'clinics');
      });
      unsubs.push(unsubClinics);

      // Listen to Holidays (no auto-seeding so handover stays truly empty from zero)
      const unsubHolidays = onSnapshot(holidaysCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedHolidays: HolidayDiscount[] = snapshot.docs.map((doc) => ({
          ...(doc.data() as HolidayDiscount),
          id: doc.id
        }));
        setHolidays(loadedHolidays);
        try {
          localStorage.setItem('retaj_today_holidays', JSON.stringify(loadedHolidays));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'holidays');
      });
      unsubs.push(unsubHolidays);

      // Listen to Patient Sections (no auto-seeding so handover stays truly empty from zero)
      const unsubSections = onSnapshot(patientSectionsCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedSections: PatientSection[] = snapshot.docs
          .map((doc) => ({
            ...(doc.data() as PatientSection),
            id: doc.id
          }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setPatientSections(loadedSections);
        try {
          localStorage.setItem('retaj_today_patient_sections', JSON.stringify(loadedSections));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'patientSections');
      });
      unsubs.push(unsubSections);

      // Listen to Custom Patient Columns
      const unsubColumns = onSnapshot(patientColumnsCol, (snapshot) => {
        setIsFirebaseConnected(true);
        const loadedColumns: PatientCustomColumn[] = snapshot.docs
          .map((doc) => ({
            ...(doc.data() as PatientCustomColumn),
            id: doc.id
          }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setPatientColumns(loadedColumns);
        try {
          localStorage.setItem('retaj_today_patient_columns', JSON.stringify(loadedColumns));
        } catch {}
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'patientColumns');
      });
      unsubs.push(unsubColumns);

    } catch (err) {
      console.warn('Firebase real-time connection notice:', err);
    }

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [currentUser]);

  // Sync all records manually to Firebase
  const syncAllToFirebase = async (override?: {
    patients?: Patient[];
    examinations?: Examination[];
    clinics?: Clinic[];
    holidays?: HolidayDiscount[];
    patientSections?: PatientSection[];
  }) => {
    const pList = override?.patients ?? patients;
    const eList = override?.examinations ?? examinations;
    const cList = override?.clinics ?? clinics;
    const hList = override?.holidays ?? holidays;
    const sList = override?.patientSections ?? patientSections;

    for (const p of pList) {
      await firestoreService.savePatient(p);
    }
    for (const e of eList) {
      await firestoreService.saveExamination(e);
    }
    for (const c of cList) {
      await firestoreService.saveClinic(c);
    }
    for (const h of hList) {
      await firestoreService.saveHoliday(h);
    }
    for (const sec of sList) {
      await firestoreService.savePatientSection(sec);
    }
    setIsFirebaseConnected(true);
  };

  // UI state
  const [activeTab, setActiveTab] = useState<ActiveTab>('organizer');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Modals state
  const [isNewExamOpen, setIsNewExamOpen] = useState(false);
  const [examToEdit, setExamToEdit] = useState<Examination | null>(null);
  const [defaultPatientIdForExam, setDefaultPatientIdForExam] = useState<string | undefined>(undefined);
  const [isPatientFormOpen, setIsPatientFormOpen] = useState(false);
  const [patientToEdit, setPatientToEdit] = useState<Patient | null>(null);
  const [defaultSectionIdForPatient, setDefaultSectionIdForPatient] = useState<string | undefined>(undefined);
  const [isSectionsModalOpen, setIsSectionsModalOpen] = useState(false);
  const [isColumnsModalOpen, setIsColumnsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [defaultSectionIdForImport, setDefaultSectionIdForImport] = useState<string | undefined>(undefined);
  const [isReExamAlertsOpen, setIsReExamAlertsOpen] = useState(false);
  const [isClinicsModalOpen, setIsClinicsModalOpen] = useState(false);
  const [isHolidaysModalOpen, setIsHolidaysModalOpen] = useState(false);
  const [isDataBackupOpen, setIsDataBackupOpen] = useState(false);
  const [isPrintReceiptOpen, setIsPrintReceiptOpen] = useState(false);
  const [currentPrintExam, setCurrentPrintExam] = useState<Examination | null>(null);
  const [selectedPatientFile, setSelectedPatientFile] = useState<Patient | null>(null);

  // Close top modal or step back in tabs (دعم زر الرجوع من الهاتف أو Esc من اللاب)
  const closeTopModalOrGoBack = () => {
    if (isPrintReceiptOpen) {
      setIsPrintReceiptOpen(false);
    } else if (isImportModalOpen) {
      setIsImportModalOpen(false);
      setDefaultSectionIdForImport(undefined);
    } else if (isColumnsModalOpen) {
      setIsColumnsModalOpen(false);
    } else if (isSectionsModalOpen) {
      setIsSectionsModalOpen(false);
    } else if (isPatientFormOpen) {
      setIsPatientFormOpen(false);
      setPatientToEdit(null);
      setDefaultSectionIdForPatient(undefined);
    } else if (isNewExamOpen) {
      setIsNewExamOpen(false);
      setExamToEdit(null);
    } else if (selectedPatientFile) {
      setSelectedPatientFile(null);
    } else if (isReExamAlertsOpen) {
      setIsReExamAlertsOpen(false);
    } else if (isClinicsModalOpen) {
      setIsClinicsModalOpen(false);
    } else if (isHolidaysModalOpen) {
      setIsHolidaysModalOpen(false);
    } else if (isDataBackupOpen) {
      setIsDataBackupOpen(false);
    } else if (activeTab !== 'organizer') {
      setActiveTab('organizer');
    }
  };

  // Push history entry whenever opening a modal so mobile back button pops it
  const pushModalHistory = () => {
    try {
      window.history.pushState({ modalOpen: true }, '');
    } catch {}
  };

  // Listen for Mobile Phone Back Button (popstate) & Laptop Esc Key
  useEffect(() => {
    const handlePopState = () => {
      closeTopModalOrGoBack();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTopModalOrGoBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    isPrintReceiptOpen,
    isImportModalOpen,
    isColumnsModalOpen,
    isSectionsModalOpen,
    isPatientFormOpen,
    selectedPatientFile,
    isNewExamOpen,
    isReExamAlertsOpen,
    isClinicsModalOpen,
    isHolidaysModalOpen,
    isDataBackupOpen,
    activeTab
  ]);

  // Warning prompt before closing or refreshing the platform (رسالة تحذيرية قبل غلق المنصة)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (currentUser) {
        e.preventDefault();
        e.returnValue = 'هل أنت متأكد من مغادرة منصة Retaj Today؟ يرجى التأكد من اكتمال حفظ كافة الكشوفات والمواعيد.';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser]);

  // Handlers with direct Firebase saving
  const handleOpenNewExam = (patientId?: string) => {
    pushModalHistory();
    setExamToEdit(null);
    setDefaultPatientIdForExam(patientId);
    setIsNewExamOpen(true);
  };

  const handleOpenEditExam = (exam: Examination) => {
    pushModalHistory();
    setExamToEdit(exam);
    setDefaultPatientIdForExam(exam.patientId);
    setIsNewExamOpen(true);
  };

  const handleOpenAddPatient = (defaultSectionId?: string) => {
    pushModalHistory();
    setPatientToEdit(null);
    setDefaultSectionIdForPatient(defaultSectionId);
    setIsPatientFormOpen(true);
  };

  const handleOpenManageSections = () => {
    pushModalHistory();
    setIsSectionsModalOpen(true);
  };

  const handleOpenManageColumns = () => {
    pushModalHistory();
    setIsColumnsModalOpen(true);
  };

  const handleOpenEditPatient = (patient: Patient) => {
    pushModalHistory();
    setPatientToEdit(patient);
    setDefaultSectionIdForPatient(undefined);
    setIsPatientFormOpen(true);
  };

  const handleSelectPatient = (patientId: string) => {
    const pat = patients.find((p) => p.id === patientId);
    if (pat) {
      pushModalHistory();
      setSelectedPatientFile(pat);
    }
  };

  const handlePrintExam = (exam: Examination) => {
    pushModalHistory();
    setCurrentPrintExam(exam);
    setIsPrintReceiptOpen(true);
  };

  const handleSaveExam = async (
    exam: Examination, 
    isNewPatient: boolean, 
    patientData?: Partial<Patient> | undefined, 
    printImmediately?: boolean
  ) => {
    if (isNewPatient && patientData) {
      const fullPatient: Patient = {
        id: exam.patientId,
        fileNumber: patientData.fileNumber || `RMC-${1000 + patients.length + 1}`,
        fullName: exam.patientName,
        phone: exam.patientPhone,
        age: patientData.age || 30,
        gender: patientData.gender || 'ذكر',
        nationalId: patientData.nationalId || '',
        address: patientData.address || 'دولة الإمارات',
        medicalHistory: patientData.medicalHistory || '',
        sectionId: patientData.sectionId || '',
        createdAt: exam.date,
        notes: ''
      };
      setPatients((prev) => [fullPatient, ...prev]);
      // Save directly to Firebase
      firestoreService.savePatient(fullPatient).catch(console.error);
    }

    setExaminations((prev) => [exam, ...prev]);
    // Save directly to Firebase
    firestoreService.saveExamination(exam).catch(console.error);
    showToast(`تم تسجيل الكشف (${exam.receiptNumber}) وحفظه بنجاح`);

    if (printImmediately) {
      setCurrentPrintExam(exam);
      setIsPrintReceiptOpen(true);
    }
  };

  const handleUpdateExam = async (updatedExam: Examination, printImmediately?: boolean) => {
    setExaminations((prev) =>
      prev.map((e) => (e.id === updatedExam.id ? updatedExam : e))
    );
    firestoreService.saveExamination(updatedExam).catch(console.error);
    showToast(`تم تحديث بيانات الكشف (${updatedExam.receiptNumber}) بنجاح`);

    if (printImmediately) {
      setCurrentPrintExam(updatedExam);
      setIsPrintReceiptOpen(true);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    setExaminations((prev) => prev.filter((e) => e.id !== examId));
    try {
      await firestoreService.deleteExamination(examId);
      showToast('تم حذف الكشف نهائياً من السجل وقاعدة البيانات');
    } catch (err) {
      console.error('Error deleting examination from Firestore:', err);
    }
  };

  const handleSettleExamBalance = (exam: Examination) => {
    const updated: Examination = {
      ...exam,
      paidAmount: exam.finalFee,
      remainingAmount: 0,
      paymentStatus: exam.finalFee === 0 ? 'مجاني (إعادة كشف)' : 'مدفوع بالكامل'
    };
    setExaminations((prev) => prev.map((e) => (e.id === exam.id ? updated : e)));
    firestoreService.saveExamination(updated).catch(console.error);
    showToast(`تم تحصيل المبلغ المتبقي لكشف (${exam.patientName}) بنجاح`);
  };

  const handleMarkFollowUpComplete = (examId: string) => {
    setExaminations((prev) =>
      prev.map((e) => {
        if (e.id === examId) {
          const updated = { ...e, followUpStatus: 'completed' as const };
          firestoreService.saveExamination(updated).catch(console.error);
          return updated;
        }
        return e;
      })
    );
  };

  const handleRescheduleFollowUp = (examId: string, newDate: string, notes?: string) => {
    setExaminations((prev) =>
      prev.map((e) => {
        if (e.id === examId) {
          const updated = {
            ...e,
            followUpDate: newDate,
            followUpStatus: 'pending' as const,
            followUpNotes: notes || e.followUpNotes
          };
          firestoreService.saveExamination(updated).catch(console.error);
          return updated;
        }
        return e;
      })
    );
  };

  const handleSaveClinic = async (clinic: Clinic) => {
    setClinics((prev) => {
      const index = prev.findIndex((c) => c.id === clinic.id);
      let updated: Clinic[];
      if (index >= 0) {
        updated = [...prev];
        updated[index] = clinic;
      } else {
        updated = [...prev, clinic];
      }
      try {
        localStorage.setItem('retaj_today_clinics', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await firestoreService.saveClinic(clinic);
    } catch (err) {
      console.error('Error saving clinic to Firestore:', err);
    }
  };

  const handleDeleteClinic = async (clinicId: string) => {
    setClinics((prev) => {
      const updated = prev.filter((c) => c.id !== clinicId);
      try {
        localStorage.setItem('retaj_today_clinics', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await firestoreService.deleteClinic(clinicId);
    } catch (err) {
      console.error('Error deleting clinic from Firestore:', err);
    }
  };

  const handleToggleHoliday = (holidayId: string) => {
    setHolidays((prev) =>
      prev.map((h) => {
        if (h.id === holidayId) {
          const updated = { ...h, isActive: !h.isActive };
          firestoreService.saveHoliday(updated).catch(console.error);
          return updated;
        }
        return h;
      })
    );
  };

  const handleAddHoliday = (newH: HolidayDiscount) => {
    setHolidays((prev) => [newH, ...prev]);
    firestoreService.saveHoliday(newH).catch(console.error);
  };

  const handleUpdateHoliday = (updatedH: HolidayDiscount) => {
    setHolidays((prev) => prev.map((h) => (h.id === updatedH.id ? updatedH : h)));
    firestoreService.saveHoliday(updatedH).catch(console.error);
  };

  const handleDeleteHoliday = (holidayId: string) => {
    setHolidays((prev) => prev.filter((h) => h.id !== holidayId));
    firestoreService.deleteHoliday(holidayId).catch(console.error);
  };

  const handleToggleClinicActive = async (clinic: Clinic) => {
    const updated = { ...clinic, active: !clinic.active };
    await handleSaveClinic(updated);
    showToast(updated.active ? `تم تفعيل ${updated.name}` : `تم إيقاف ${updated.name}`);
  };

  const handleUpdatePatient = (updatedPatient: Patient) => {
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    setSelectedPatientFile((prev) =>
      prev && prev.id === updatedPatient.id ? updatedPatient : prev
    );
    firestoreService.savePatient(updatedPatient).catch(console.error);

    // Sync updated name & phone to linked examinations
    setExaminations((prev) =>
      prev.map((e) => {
        if (
          e.patientId === updatedPatient.id &&
          (e.patientName !== updatedPatient.fullName || e.patientPhone !== updatedPatient.phone)
        ) {
          const syncedExam = {
            ...e,
            patientName: updatedPatient.fullName,
            patientPhone: updatedPatient.phone
          };
          firestoreService.saveExamination(syncedExam).catch(console.error);
          return syncedExam;
        }
        return e;
      })
    );
    showToast(`تم تحديث بيانات المريض (${updatedPatient.fullName}) بنجاح`);
  };

  const handleSavePatientFromForm = async (patientData: Patient, isEdit: boolean) => {
    if (isEdit) {
      handleUpdatePatient(patientData);
    } else {
      setPatients((prev) => [patientData, ...prev]);
      await firestoreService.savePatient(patientData).catch(console.error);
      showToast(`تم تسجيل المريض الجديد (${patientData.fullName}) بنجاح`);
    }
  };

  const handleDeletePatient = async (patientId: string, deleteRelatedExams = true) => {
    const target = patients.find((p) => p.id === patientId);
    setPatients((prev) => prev.filter((p) => p.id !== patientId));
    if (selectedPatientFile?.id === patientId) {
      setSelectedPatientFile(null);
    }

    try {
      await firestoreService.deletePatient(patientId);
      if (deleteRelatedExams) {
        const linked = examinations.filter((e) => e.patientId === patientId);
        setExaminations((prev) => prev.filter((e) => e.patientId !== patientId));
        for (const exam of linked) {
          await firestoreService.deleteExamination(exam.id).catch(console.error);
        }
      }
      showToast(`تم حذف ملف المريض (${target?.fullName || ''}) نهائياً`);
    } catch (err) {
      console.error('Error deleting patient from Firestore:', err);
    }
  };

  const handleSavePatientSection = async (section: PatientSection) => {
    setPatientSections((prev) => {
      const idx = prev.findIndex((s) => s.id === section.id);
      const updated = idx >= 0
        ? prev.map((s) => (s.id === section.id ? section : s))
        : [...prev, section];
      updated.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      try {
        localStorage.setItem('retaj_today_patient_sections', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    await firestoreService.savePatientSection(section);
    showToast(`تم حفظ قسم «${section.name}» بنجاح`);
  };

  const handleDeletePatientSection = async (sectionId: string) => {
    const targetSection = patientSections.find((s) => s.id === sectionId);
    const affectedPatients = patients.filter((p) => p.sectionId === sectionId);

    setPatientSections((prev) => {
      const updated = prev.filter((s) => s.id !== sectionId);
      try {
        localStorage.setItem('retaj_today_patient_sections', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (affectedPatients.length > 0) {
      setPatients((prev) =>
        prev.map((p) => (p.sectionId === sectionId ? { ...p, sectionId: '' } : p))
      );
      setSelectedPatientFile((prev) =>
        prev && prev.sectionId === sectionId ? { ...prev, sectionId: '' } : prev
      );
    }

    await firestoreService.deletePatientSection(sectionId);
    for (const pat of affectedPatients) {
      await firestoreService.savePatient({ ...pat, sectionId: '' }).catch(console.error);
    }
    showToast(`تم حذف قسم «${targetSection?.name || ''}» ونقل ملفاته إلى غير مصنف`);
  };

  const handleAssignPatientSection = (patientId: string, sectionId: string) => {
    const targetPatient = patients.find((p) => p.id === patientId);
    if (!targetPatient) return;

    const updatedPatient: Patient = { ...targetPatient, sectionId };
    setPatients((prev) => prev.map((p) => (p.id === patientId ? updatedPatient : p)));
    setSelectedPatientFile((prev) =>
      prev && prev.id === patientId ? updatedPatient : prev
    );
    firestoreService.savePatient(updatedPatient).catch(console.error);

    const secName = sectionId
      ? patientSections.find((s) => s.id === sectionId)?.name || 'القسم'
      : 'غير مصنف';
    showToast(`تم نقل «${targetPatient.fullName}» إلى قسم: ${secName}`);
  };

  const handleUpdatePatientContactStatus = (patientId: string, contactStatus: ContactStatus) => {
    const targetPatient = patients.find((p) => p.id === patientId);
    if (!targetPatient) return;

    const updatedPatient: Patient = {
      ...targetPatient,
      contactStatus,
      lastContactAt: new Date().toISOString()
    };
    setPatients((prev) => prev.map((p) => (p.id === patientId ? updatedPatient : p)));
    setSelectedPatientFile((prev) =>
      prev && prev.id === patientId ? updatedPatient : prev
    );
    firestoreService.savePatient(updatedPatient).catch(console.error);

    const statusMeta = getContactStatusMeta(contactStatus);
    showToast(`تم تحديث حالة التواصل لـ «${targetPatient.fullName}»: ${statusMeta.label}`);
  };

  const handleSavePatientColumn = async (column: PatientCustomColumn) => {
    setPatientColumns((prev) => {
      const idx = prev.findIndex((c) => c.id === column.id);
      const updated = idx >= 0
        ? prev.map((c) => (c.id === column.id ? column : c))
        : [...prev, column];
      updated.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      try {
        localStorage.setItem('retaj_today_patient_columns', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    await firestoreService.savePatientColumn(column);
    showToast(`تم حفظ عمود «${column.label}» بنجاح`);
  };

  const handleDeletePatientColumn = async (columnId: string) => {
    const target = patientColumns.find((c) => c.id === columnId);
    setPatientColumns((prev) => {
      const updated = prev.filter((c) => c.id !== columnId);
      try {
        localStorage.setItem('retaj_today_patient_columns', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    await firestoreService.deletePatientColumn(columnId);
    showToast(`تم حذف عمود «${target?.label || ''}»`);
  };

  const handleOpenImportForSection = (defaultSectionId?: string) => {
    pushModalHistory();
    setDefaultSectionIdForImport(defaultSectionId);
    setIsImportModalOpen(true);
  };

  const handleCommitImportedPatient = async (patient: Patient) => {
    await firestoreService.savePatient(patient);
  };

  const handlePatientsBatchUpdated = (added: Patient[], updated: Patient[]) => {
    setPatients((prev) => {
      const updatedMap = new Map(updated.map((p) => [p.id, p]));
      const next = prev.map((p) => updatedMap.get(p.id) || p);
      const existingIds = new Set(next.map((p) => p.id));
      const newUnique = added.filter((p) => !existingIds.has(p.id));
      const merged = [...newUnique, ...next];
      try {
        localStorage.setItem('retaj_today_patients', JSON.stringify(merged));
      } catch {}
      return merged;
    });

    if (added.length > 0 || updated.length > 0) {
      showToast(
        `تم استيراد ${added.length} عميل جديد${updated.length > 0 ? ` وتحديث حقول فارغة لـ ${updated.length}` : ''} بنجاح`
      );
    }
  };

  const handleRestoreData = (backup: {
    patients: Patient[];
    clinics: Clinic[];
    examinations: Examination[];
    holidays: HolidayDiscount[];
    patientSections?: PatientSection[];
  }) => {
    if (backup.patients) setPatients(backup.patients);
    if (backup.clinics) setClinics(backup.clinics);
    if (backup.examinations) setExaminations(backup.examinations);
    if (backup.holidays) setHolidays(backup.holidays);
    if (backup.patientSections) setPatientSections(backup.patientSections);
    // Push restored data directly to Firebase
    syncAllToFirebase({
      patients: backup.patients,
      clinics: backup.clinics,
      examinations: backup.examinations,
      holidays: backup.holidays,
      patientSections: backup.patientSections
    }).catch(console.error);
  };

  const handleWipeAllData = async (options: {
    clearPatients: boolean;
    clearExaminations: boolean;
    clearCustomColumns: boolean;
    clearSections: boolean;
    clearClinics: boolean;
    clearHolidays: boolean;
  }) => {
    let patientsDeleted = 0;
    let examinationsDeleted = 0;
    let columnsDeleted = 0;
    let sectionsDeleted = 0;
    let clinicsDeleted = 0;
    let holidaysDeleted = 0;

    if (options.clearPatients) {
      patientsDeleted = await firestoreService.clearCollection('patients');
      setPatients([]);
      setSelectedPatientFile(null);
      localStorage.setItem('retaj_today_patients', JSON.stringify([]));
    }

    if (options.clearExaminations) {
      examinationsDeleted = await firestoreService.clearCollection('examinations');
      setExaminations([]);
      localStorage.setItem('retaj_today_examinations', JSON.stringify([]));
    }

    if (options.clearCustomColumns) {
      columnsDeleted = await firestoreService.clearCollection('patientColumns');
      setPatientColumns([]);
      localStorage.setItem('retaj_today_patient_columns', JSON.stringify([]));
    }

    if (options.clearSections) {
      sectionsDeleted = await firestoreService.clearCollection('patientSections');
      setPatientSections([]);
      localStorage.setItem('retaj_today_patient_sections', JSON.stringify([]));
    }

    if (options.clearClinics) {
      clinicsDeleted = await firestoreService.clearCollection('clinics');
      setClinics([]);
      localStorage.setItem('retaj_today_clinics', JSON.stringify([]));
    }

    if (options.clearHolidays) {
      holidaysDeleted = await firestoreService.clearCollection('holidays');
      setHolidays([]);
      localStorage.setItem('retaj_today_holidays', JSON.stringify([]));
    }

    // Remove legacy seeding flags and purge old SW caches so the browser is completely clean
    localStorage.removeItem('retaj_clinics_seeded_db_v2');
    localStorage.removeItem('retaj_holidays_seeded_db_v2');
    localStorage.removeItem('retaj_sections_seeded_db_v1');
    if ('caches' in window) {
      const keys = await caches.keys().catch(() => [] as string[]);
      await Promise.all(
        keys
          .filter((k) => k.startsWith('retaj-medical'))
          .map((k) => caches.delete(k).catch(() => false))
      );
    }

    showToast('تم تنفيذ التصفير الشامل بنجاح وأصبح التطبيق جاهزاً للتسليم');

    return {
      patientsDeleted,
      examinationsDeleted,
      columnsDeleted,
      sectionsDeleted,
      clinicsDeleted,
      holidaysDeleted
    };
  };

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
  };

  // 1. Initial Loading Screen with Logo Loader
  if (authLoading) {
    return <LogoLoader message="جاري التحقق من هوية المستخدم..." />;
  }

  // 2. Login Page with Google/Gmail (if not logged in or not authorized)
  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={() => {}}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        initialDeniedEmail={deniedEmail}
      />
    );
  }

  // 3. Main Authenticated Platform
  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-100 dark:bg-slate-950 flex flex-col text-slate-800 dark:text-slate-100 font-sans transition-colors duration-200" dir="rtl">
      
      {/* Top Header */}
      <Header
        examinations={examinations}
        onOpenNewExam={() => handleOpenNewExam()}
        onOpenReExamAlerts={() => { pushModalHistory(); setIsReExamAlertsOpen(true); }}
        onOpenClinics={() => { pushModalHistory(); setIsClinicsModalOpen(true); }}
        onOpenHolidays={() => { pushModalHistory(); setIsHolidaysModalOpen(true); }}
        onOpenDataBackup={() => { pushModalHistory(); setIsDataBackupOpen(true); }}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        isFirebaseConnected={isFirebaseConnected}
        currentUserEmail={currentUser.email}
        onLogout={handleLogout}
      />

      {/* Toast Feedback Banner */}
      {toastMessage && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100vw-1.5rem)] px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs sm:text-sm font-bold shadow-xl flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="text-center leading-snug">{toastMessage}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        
        {/* Active Tab View */}
        {activeTab === 'control-panel' && (
          <ControlPanel
            patients={patients}
            examinations={examinations}
            clinics={clinics}
            holidays={holidays}
            patientSections={patientSections}
            globalSearchQuery={searchQuery}
            onOpenAddPatient={handleOpenAddPatient}
            onEditPatient={handleOpenEditPatient}
            onDeletePatient={handleDeletePatient}
            onSelectPatient={handleSelectPatient}
            onOpenManageSections={handleOpenManageSections}
            onOpenImportForSection={handleOpenImportForSection}
            onAssignPatientSection={handleAssignPatientSection}
            onUpdateContactStatus={handleUpdatePatientContactStatus}
            onOpenNewExam={handleOpenNewExam}
            onEditExam={handleOpenEditExam}
            onDeleteExam={handleDeleteExam}
            onPrintExam={handlePrintExam}
            onMarkFollowUpComplete={handleMarkFollowUpComplete}
            onSettleExamBalance={handleSettleExamBalance}
            onOpenClinicsModal={() => { pushModalHistory(); setIsClinicsModalOpen(true); }}
            onToggleClinicActive={handleToggleClinicActive}
            onDeleteClinic={handleDeleteClinic}
            onOpenHolidaysModal={() => { pushModalHistory(); setIsHolidaysModalOpen(true); }}
            onToggleHoliday={handleToggleHoliday}
            onDeleteHoliday={handleDeleteHoliday}
            onOpenReExamAlerts={() => { pushModalHistory(); setIsReExamAlertsOpen(true); }}
            onOpenDataBackup={() => { pushModalHistory(); setIsDataBackupOpen(true); }}
          />
        )}

        {activeTab === 'organizer' && (
          <TimeOrganizer
            examinations={examinations}
            clinics={clinics}
            holidays={holidays}
            patients={patients}
            onOpenNewExam={() => handleOpenNewExam()}
            onSelectPatient={handleSelectPatient}
            onPrintExam={handlePrintExam}
            onOpenReExamAlerts={() => { pushModalHistory(); setIsReExamAlertsOpen(true); }}
            onOpenHolidays={() => { pushModalHistory(); setIsHolidaysModalOpen(true); }}
            onMarkFollowUpComplete={handleMarkFollowUpComplete}
            onEditExam={handleOpenEditExam}
            onDeleteExam={handleDeleteExam}
          />
        )}

        {activeTab === 'examinations' && (
          <ExaminationsTable
            examinations={examinations}
            clinics={clinics}
            searchQuery={searchQuery}
            onOpenNewExam={() => handleOpenNewExam()}
            onSelectPatient={handleSelectPatient}
            onPrintExam={handlePrintExam}
            onMarkFollowUpComplete={handleMarkFollowUpComplete}
            onEditExam={handleOpenEditExam}
            onDeleteExam={handleDeleteExam}
          />
        )}

        {activeTab === 'patients' && (
          <PatientsTable
            patients={patients}
            examinations={examinations}
            patientSections={patientSections}
            customColumns={patientColumns}
            searchQuery={searchQuery}
            onOpenNewExamForPatient={handleOpenNewExam}
            onSelectPatient={handleSelectPatient}
            onOpenAddPatient={handleOpenAddPatient}
            onEditPatient={handleOpenEditPatient}
            onDeletePatient={handleDeletePatient}
            onOpenManageSections={handleOpenManageSections}
            onOpenManageColumns={handleOpenManageColumns}
            onOpenImportForSection={handleOpenImportForSection}
            onAssignPatientSection={handleAssignPatientSection}
            onUpdateContactStatus={handleUpdatePatientContactStatus}
          />
        )}

        {activeTab === 'clinics' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">العيادات الطبية التخصصية • Retaj Today (ريتاج اليوم)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  قائمة العيادات المعتمدة، أسعار الكشف بالدرهم الإماراتي (AED)، ومدة إعادة الكشف المجانية
                </p>
              </div>
              <button
                onClick={() => { pushModalHistory(); setIsClinicsModalOpen(true); }}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة أو تعديل عيادة</span>
              </button>
            </div>

            {clinics.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
                <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  لا توجد عيادات مسجلة حالياً
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اضغط على «إضافة أو تعديل عيادة» أعلاه لإضافة عيادات المركز من الصفر.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {clinics.map((c) => (
                <div key={c.id} className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex justify-between items-start">
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-base">{c.name}</h4>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {c.active ? 'نشطة' : 'متوقفة'}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-sky-700 dark:text-sky-400 mt-1">{c.doctorName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{c.specialty}</p>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-50 dark:bg-slate-800 p-2 rounded-xl text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">سعر الكشف</span>
                        <strong className="text-slate-900 dark:text-white font-extrabold">{c.defaultFee} د.إ</strong>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800 p-2 rounded-xl text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">فترة الإعادة</span>
                        <strong className="text-red-600 dark:text-red-400 font-extrabold">{c.followUpDays} يوم</strong>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => { pushModalHistory(); setIsClinicsModalOpen(true); }}
                    className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    تعديل بيانات العيادة
                  </button>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

        {activeTab === 'holidays' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">أعياد ومناسبات دولة الإمارات والخصومات</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0">🇦🇪 عروض الإمارات</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  تحديد مواسم الأعياد الوطنية والدينية بدولة الإمارات لتفعيل خصومات حصرية لمرضى المركز
                </p>
              </div>
              <button
                onClick={() => { pushModalHistory(); setIsHolidaysModalOpen(true); }}
                className="px-4 py-2 bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-700 hover:to-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة مناسبة يدوياً</span>
              </button>
            </div>

            {holidays.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
                <Sparkles className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  لا توجد عروض أو خصومات مسجلة حالياً
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اضغط على «إضافة مناسبة يدوياً» أعلاه لإضافة العروض الخاصة بك.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {holidays.map((h) => (
                <div 
                  key={h.id} 
                  className={`p-5 rounded-3xl border transition-all flex flex-col justify-between gap-3 ${
                    h.isActive 
                      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 shadow-md ring-1 ring-amber-300 dark:ring-amber-700' 
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-start">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {h.category}
                      </span>
                      <button
                        onClick={() => handleToggleHoliday(h.id)}
                        className={`text-xs font-extrabold px-3 py-1 rounded-full cursor-pointer ${
                          h.isActive ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {h.isActive ? 'مفعل الآن' : 'غير مفعل'}
                      </button>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-baseline justify-between">
                        <h4 className="font-extrabold text-slate-900 dark:text-white text-base">{h.title}</h4>
                        <span className="text-lg font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          -{h.discountPercent}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-0.5">{h.hijriOrGregorianDate}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 bg-white/70 dark:bg-slate-800/60 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                        {h.description}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleHoliday(h.id)}
                    className="w-full py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    {h.isActive ? 'إيقاف هذا العرض' : 'تفعيل هذا العرض للكشوفات'}
                  </button>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

      </main>

      {/* Floating Direct PWA Install Bar */}
      <footer className="mt-auto bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] px-3 sm:px-5 lg:px-6 print:hidden transition-colors">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-xs text-slate-500 dark:text-slate-400 text-center sm:text-right">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
            <div className="w-6 h-6 shrink-0 flex items-center justify-center">
              <BrandLogo className="w-full h-full object-contain" />
            </div>
            <span className="font-bold text-slate-800 dark:text-white">Retaj Today | ريتاج اليوم • مركز رتاج الطبي (الإمارات 🇦🇪)</span>
            <span className="hidden md:inline">•</span>
            <span className="truncate max-w-[260px] sm:max-w-none" dir="ltr">{currentUser.email}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <PWAInstallButton variant="compact" />
            <button
              onClick={() => { pushModalHistory(); setIsDataBackupOpen(true); }}
              className="text-sky-600 dark:text-sky-400 hover:underline font-bold cursor-pointer"
            >
              النسخ الاحتياطي والمزامنة السحابية
            </button>
          </div>
        </div>
      </footer>

      {/* MODALS */}
      <NewExaminationModal
        isOpen={isNewExamOpen}
        onClose={() => {
          setIsNewExamOpen(false);
          setExamToEdit(null);
        }}
        patients={patients}
        clinics={examToEdit ? clinics : clinics.filter((c) => c.active)}
        holidays={examToEdit ? holidays : holidays.filter((h) => h.isActive)}
        patientSections={patientSections}
        onSaveExam={handleSaveExam}
        onUpdateExam={handleUpdateExam}
        onOpenNewClinic={() => setIsClinicsModalOpen(true)}
        defaultPatientId={defaultPatientIdForExam}
        examToEdit={examToEdit}
      />

      <PatientFormModal
        isOpen={isPatientFormOpen}
        onClose={() => {
          setIsPatientFormOpen(false);
          setPatientToEdit(null);
          setDefaultSectionIdForPatient(undefined);
        }}
        patientToEdit={patientToEdit}
        patientsCount={patients.length}
        patientSections={patientSections}
        customColumns={patientColumns}
        defaultSectionId={defaultSectionIdForPatient}
        onSavePatient={handleSavePatientFromForm}
      />

      <PatientSectionsModal
        isOpen={isSectionsModalOpen}
        onClose={() => setIsSectionsModalOpen(false)}
        sections={patientSections}
        patients={patients}
        onSaveSection={handleSavePatientSection}
        onDeleteSection={handleDeletePatientSection}
        onImportToSection={(sectionId) => {
          setIsSectionsModalOpen(false);
          handleOpenImportForSection(sectionId);
        }}
      />

      <PatientColumnsModal
        isOpen={isColumnsModalOpen}
        onClose={() => setIsColumnsModalOpen(false)}
        columns={patientColumns}
        onSaveColumn={handleSavePatientColumn}
        onDeleteColumn={handleDeletePatientColumn}
      />

      <ImportClientsModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setDefaultSectionIdForImport(undefined);
        }}
        patients={patients}
        patientSections={patientSections}
        customColumns={patientColumns}
        defaultSectionId={defaultSectionIdForImport}
        onSaveCustomColumn={handleSavePatientColumn}
        onCommitPatient={handleCommitImportedPatient}
        onPatientsBatchUpdated={handlePatientsBatchUpdated}
      />

      <ReExamAlertsModal
        isOpen={isReExamAlertsOpen}
        onClose={() => setIsReExamAlertsOpen(false)}
        examinations={examinations}
        clinics={clinics}
        onMarkFollowUpComplete={handleMarkFollowUpComplete}
        onRescheduleFollowUp={handleRescheduleFollowUp}
        onSelectPatient={handleSelectPatient}
      />

      <PatientFileModal
        isOpen={!!selectedPatientFile}
        onClose={() => setSelectedPatientFile(null)}
        patient={
          selectedPatientFile
            ? patients.find((p) => p.id === selectedPatientFile.id) || selectedPatientFile
            : null
        }
        examinations={examinations}
        patientSections={patientSections}
        customColumns={patientColumns}
        onOpenNewExamForPatient={(patId) => handleOpenNewExam(patId)}
        onPrintExam={handlePrintExam}
        onUpdatePatient={handleUpdatePatient}
        onDeletePatient={handleDeletePatient}
        onEditExam={handleOpenEditExam}
        onDeleteExam={handleDeleteExam}
      />

      <ClinicManagementModal
        isOpen={isClinicsModalOpen}
        onClose={() => setIsClinicsModalOpen(false)}
        clinics={clinics}
        onSaveClinic={handleSaveClinic}
        onDeleteClinic={handleDeleteClinic}
      />

      <HolidaysDiscountsModal
        isOpen={isHolidaysModalOpen}
        onClose={() => setIsHolidaysModalOpen(false)}
        holidays={holidays}
        onToggleHoliday={handleToggleHoliday}
        onAddHoliday={handleAddHoliday}
        onUpdateHoliday={handleUpdateHoliday}
        onDeleteHoliday={handleDeleteHoliday}
      />

      <PrintReceiptModal
        isOpen={isPrintReceiptOpen}
        onClose={() => setIsPrintReceiptOpen(false)}
        exam={currentPrintExam}
      />

      <DataBackupModal
        isOpen={isDataBackupOpen}
        onClose={() => setIsDataBackupOpen(false)}
        patients={patients}
        clinics={clinics}
        examinations={examinations}
        holidays={holidays}
        patientSections={patientSections}
        customColumnsCount={patientColumns.length}
        onRestoreData={handleRestoreData}
        onWipeAllData={handleWipeAllData}
        onSyncAllToFirebase={() => syncAllToFirebase()}
        isFirebaseConnected={isFirebaseConnected}
      />

    </div>
  );
}
