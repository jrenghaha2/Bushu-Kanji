import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirestoreCodedError extends Error {
  code?: string;
  path?: string | null;
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) {
      return code;
    }
  }
  return 'unknown';
}

export function handleFirestoreError(error: unknown, path: string | null): never {
  const code = extractErrorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  console.error('Firestore error:', { code, path });

  const wrapped: FirestoreCodedError = new Error(`Firestore (${code}): ${message}`);
  wrapped.code = code;
  wrapped.path = path;
  throw wrapped;
}
