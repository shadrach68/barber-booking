import { FirestoreRepo } from "./firestore";
import { MemoryRepo } from "./memory";
import type { Repo } from "./types";

export const firebaseConfigured = () =>
  Boolean(process.env.FIRESTORE_EMULATOR_HOST || (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY));

const store = globalThis as unknown as { __repo?: Repo };

export function getRepo(): Repo {
  if (store.__repo) return store.__repo;
  if (firebaseConfigured()) {
    store.__repo = new FirestoreRepo();
  } else if (process.env.NODE_ENV === "production") {
    // In-memory data would silently vanish between requests on a serverless host.
    throw new Error("Firebase is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.");
  } else {
    console.warn("[booking] Firebase not configured: using in-memory data (resets on restart).");
    store.__repo = new MemoryRepo();
  }
  return store.__repo;
}
