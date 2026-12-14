import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ThemeMode } from '../types/bushu';
import { MAX_KNOWN_IDS, sanitizeKnownIds } from '../utils/bushuLogic';

const COLLECTION_NAME = 'userProgress';
const VALID_UID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export interface CloudUserProgress {
  ownerId: string;
  knownIds: string[];
  theme: ThemeMode;
  highlightRadical: boolean;
  flashcardIndex: number;
}

export interface SaveProgressInput {
  knownIds: string[];
  theme: ThemeMode;
  highlightRadical: boolean;
  flashcardIndex: number;
}

function assertValidUid(uid: string): void {
  if (!uid || uid.length > 128 || !VALID_UID_PATTERN.test(uid)) {
    throw new Error('Invalid Firebase UID format');
  }
}

export function normalizeCloudPayload(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): CloudUserProgress {
  assertValidUid(uid);
  const safeKnownIds = sanitizeKnownIds(input.knownIds, validIds).slice(0, MAX_KNOWN_IDS);
  const safeTheme: ThemeMode = input.theme === 'dark' ? 'dark' : 'light';
  const safeHighlight = Boolean(input.highlightRadical);
  const safeFlashcardIndex = Math.min(
    MAX_KNOWN_IDS,
    Math.max(0, Math.floor(Number.isFinite(input.flashcardIndex) ? input.flashcardIndex : 0)),
  );

  return {
    ownerId: uid,
    knownIds: safeKnownIds,
    theme: safeTheme,
    highlightRadical: safeHighlight,
    flashcardIndex: safeFlashcardIndex,
  };
}

export function subscribeUserProgress(
  uid: string,
  validIds: ReadonlySet<string>,
  onUpdate: (cloudData: CloudUserProgress | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  assertValidUid(uid);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  const docRef = doc(db, COLLECTION_NAME, uid);

  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      const raw = snapshot.data() as Record<string, unknown>;
      const normalized = normalizeCloudPayload(
        uid,
        {
          knownIds: Array.isArray(raw.knownIds) ? (raw.knownIds as string[]) : [],
          theme: raw.theme === 'dark' ? 'dark' : 'light',
          highlightRadical: typeof raw.highlightRadical === 'boolean' ? raw.highlightRadical : true,
          flashcardIndex:
            typeof raw.flashcardIndex === 'number' && Number.isFinite(raw.flashcardIndex)
              ? raw.flashcardIndex
              : 0,
        },
        validIds,
      );
      onUpdate(normalized);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export async function createUserProgress(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): Promise<void> {
  const payload = normalizeCloudPayload(uid, input, validIds);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  try {
    await setDoc(doc(db, COLLECTION_NAME, uid), {
      ownerId: payload.ownerId,
      knownIds: payload.knownIds,
      theme: payload.theme,
      highlightRadical: payload.highlightRadical,
      flashcardIndex: payload.flashcardIndex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateUserProgress(
  uid: string,
  input: SaveProgressInput,
  validIds: ReadonlySet<string>,
): Promise<void> {
  const payload = normalizeCloudPayload(uid, input, validIds);
  const docPath = `${COLLECTION_NAME}/${uid}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, uid), {
      knownIds: payload.knownIds,
      theme: payload.theme,
      highlightRadical: payload.highlightRadical,
      flashcardIndex: payload.flashcardIndex,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
