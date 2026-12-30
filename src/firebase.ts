import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect, 
  getRedirectResult, 
  setPersistence, 
  browserLocalPersistence, 
  browserSessionPersistence, 
  signOut, 
  User 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  getDocFromServer,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { Patient, Clinic, Examination, HolidayDiscount, PatientSection, PatientCustomColumn } from './types';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db =
  !firebaseConfig.firestoreDatabaseId || firebaseConfig.firestoreDatabaseId === '(default)'
    ? getFirestore(app)
    : getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Ensure auth persistence gracefully adapts to mobile Safari / private browsing
setPersistence(auth, browserLocalPersistence).catch(() => {
  setPersistence(auth, browserSessionPersistence).catch(() => {});
});

// Validate Connection to Firestore on boot
export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testFirestoreConnection();

// Google Auth Provider (Gmail Login Only)
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

// The only 5 allowed authorized emails
export const ALLOWED_EMAILS = [
  'retajmarketing892@gmail.com',
  'waadelsayed267@gmail.com',
  'mohammedheshamsedik@gmail.com',
  'mohammedhesham872@gmail.com',
  'mr.mohamed.hesham93@gmail.com'
].map((e) => e.toLowerCase().trim());

export const isEmailAllowed = (email: string | null | undefined): boolean => {
  if (!email) return false;
  return ALLOWED_EMAILS.includes(email.toLowerCase().trim());
};

export const signInWithGoogle = async (): Promise<User | null> => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err: any) {
    // On mobile browsers where popups are blocked or unsupported, fall back cleanly to redirect
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
};

export const signInWithGoogleRedirect = async () => {
  await signInWithRedirect(auth, googleProvider);
};

export const checkGoogleRedirectResult = async (): Promise<User | null> => {
  try {
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } catch (err) {
    console.warn('Redirect sign-in check notice:', err);
    return null;
  }
};

export const logoutUser = async () => {
  return await signOut(auth);
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

// Collection references
export const patientsCol = collection(db, 'patients');
export const examsCol = collection(db, 'examinations');
export const clinicsCol = collection(db, 'clinics');
export const holidaysCol = collection(db, 'holidays');
export const patientSectionsCol = collection(db, 'patientSections');
export const patientColumnsCol = collection(db, 'patientColumns');

// Real-time synchronization service
export const firestoreService = {
  // Patients
  async savePatient(patient: Patient) {
    try {
      await setDoc(doc(db, 'patients', patient.id), patient, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `patients/${patient.id}`);
      throw e;
    }
  },

  async deletePatient(patientId: string) {
    try {
      await deleteDoc(doc(db, 'patients', patientId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `patients/${patientId}`);
      throw e;
    }
  },

  // Examinations
  async saveExamination(exam: Examination) {
    try {
      await setDoc(doc(db, 'examinations', exam.id), exam, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `examinations/${exam.id}`);
      throw e;
    }
  },

  async deleteExamination(examId: string) {
    try {
      await deleteDoc(doc(db, 'examinations', examId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `examinations/${examId}`);
      throw e;
    }
  },

  // Clinics
  async saveClinic(clinic: Clinic) {
    try {
      await setDoc(doc(db, 'clinics', clinic.id), clinic, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `clinics/${clinic.id}`);
      throw e;
    }
  },

  async deleteClinic(clinicId: string) {
    try {
      await deleteDoc(doc(db, 'clinics', clinicId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `clinics/${clinicId}`);
      throw e;
    }
  },

  // Holidays
  async saveHoliday(holiday: HolidayDiscount) {
    try {
      await setDoc(doc(db, 'holidays', holiday.id), holiday, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `holidays/${holiday.id}`);
      throw e;
    }
  },

  async deleteHoliday(holidayId: string) {
    try {
      await deleteDoc(doc(db, 'holidays', holidayId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `holidays/${holidayId}`);
      throw e;
    }
  },

  // Patient Sections (Custom categories like Actual, Potential, VIP, etc.)
  async savePatientSection(section: PatientSection) {
    try {
      await setDoc(doc(db, 'patientSections', section.id), section, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `patientSections/${section.id}`);
      throw e;
    }
  },

  async deletePatientSection(sectionId: string) {
    try {
      await deleteDoc(doc(db, 'patientSections', sectionId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `patientSections/${sectionId}`);
      throw e;
    }
  },

  // Patient Custom Columns (User-defined dynamic fields)
  async savePatientColumn(column: PatientCustomColumn) {
    try {
      const payload: PatientCustomColumn = {
        id: column.id,
        label: column.label.trim().slice(0, 80),
        order: Number.isFinite(column.order) ? column.order : 0,
        createdAt: (column.createdAt || new Date().toISOString().split('T')[0]).slice(0, 40)
      };
      await setDoc(doc(db, 'patientColumns', column.id), payload, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `patientColumns/${column.id}`);
      throw e;
    }
  },

  async deletePatientColumn(columnId: string) {
    try {
      await deleteDoc(doc(db, 'patientColumns', columnId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `patientColumns/${columnId}`);
      throw e;
    }
  },

  // Bulk delete all documents in a collection (used for clean handover wipe)
  async clearCollection(
    collectionName:
      | 'patients'
      | 'examinations'
      | 'patientColumns'
      | 'patientSections'
      | 'clinics'
      | 'holidays'
  ): Promise<number> {
    try {
      const colRef = collection(db, collectionName);
      const snapshot = await getDocs(colRef);
      if (snapshot.empty) return 0;

      const BATCH_LIMIT = 400;
      const docs = snapshot.docs;
      for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        const chunk = docs.slice(i, i + BATCH_LIMIT);
        for (const d of chunk) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
      return docs.length;
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, collectionName);
      throw e;
    }
  }
};
