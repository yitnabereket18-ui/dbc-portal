import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { TeamDepartment, TeamRoleTitle } from './types/logistics';

// Replace these placeholders with your Firebase project's Web App config
// from Firebase Console -> Project Settings -> General -> Your apps
const firebaseConfig = {
  apiKey: 'AIzaSyDXiCI2WrRZNicNMOOSKbd3qHJt945HSNQ',
  authDomain: 'dbb-logistics.firebaseapp.com',
  projectId: 'dbb-logistics',
  storageBucket: 'dbb-logistics.firebasestorage.app',
  messagingSenderId: '320882266585',
  appId: '1:320882266585:web:9530c210243b8c468009c8',
  measurementId: 'G-5QHSFRZ9SK',
};

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  !firebaseConfig.apiKey.startsWith('YOUR_') &&
  !firebaseConfig.projectId.startsWith('YOUR_');

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let cachedDbPromise: Promise<Firestore> | null = null;
export async function getDb(): Promise<Firestore> {
  if (!cachedDbPromise) {
    cachedDbPromise = import('firebase/firestore').then(({ getFirestore }) =>
      getFirestore(app)
    );
  }
  return cachedDbPromise;
}

export interface AllowedEmailProfile {
  name: string;
  roleTitle: TeamRoleTitle;
  department: TeamDepartment;
  isSharedAccount?: boolean;
}

// Authorized team emails mapped to their Daye Bensa profile name and role.
// Includes the 4 shared/role emails plus individual officer placeholders if needed.
export const ALLOWED_EMAIL_PROFILES: Record<string, AllowedEmailProfile> = {
  'operations@dayebensacoffee.com': {
    name: 'Emnet Girma',
    roleTitle: 'Logistics & Documentation Supervisor',
    department: 'Supervisor',
  },
  'export@dayebensacoffee.com': {
    name: 'Rhobot',
    roleTitle: 'Senior Logistics',
    department: 'Logistics',
  },
  'docs@dayebensacoffee.com': {
    name: 'Bontu',
    roleTitle: 'Senior Documentation',
    department: 'Documentation',
    isSharedAccount: true,
  },
  'kirubel@dayebensacoffee.com': {
    name: 'Kirubel',
    roleTitle: 'Coffee Director',
    department: 'Management',
  },
  'bereket@dayebensacoffee.com': {
    name: 'Bereket',
    roleTitle: 'Junior Logistics',
    department: 'Logistics',
  },
  'chaltu@dayebensacoffee.com': {
    name: 'Chaltu',
    roleTitle: 'Junior Logistics',
    department: 'Logistics',
  },
  'bontu@dayebensacoffee.com': {
    name: 'Bontu',
    roleTitle: 'Senior Documentation',
    department: 'Documentation',
  },
  'george@dayebensacoffee.com': {
    name: 'George',
    roleTitle: 'Junior Documentation Officer',
    department: 'Documentation',
  },
};

export const ALLOWED_EMAILS: string[] = Object.keys(ALLOWED_EMAIL_PROFILES);

export function normalizeEmail(email: string | null | undefined): string {
  return (email || '').trim().toLowerCase();
}

export function isAllowedEmail(email: string | null | undefined): boolean {
  const norm = normalizeEmail(email);
  return Boolean(norm) && ALLOWED_EMAILS.includes(norm);
}

export function getAllowedProfileForEmail(
  email: string | null | undefined
): AllowedEmailProfile | undefined {
  const norm = normalizeEmail(email);
  return norm ? ALLOWED_EMAIL_PROFILES[norm] : undefined;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (!isFirebaseConfigured) {
    return false;
  }
  try {
    const [{ doc, getDocFromServer }, db] = await Promise.all([
      import('firebase/firestore'),
      getDb(),
    ]);
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore client is offline. Check Firebase configuration.');
      return false;
    }
    // Permission denied means we reached Firestore online
    return true;
  }
}
