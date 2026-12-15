import { describe, it } from "vitest";
import { repoContract } from "./repo-contract";

// Runs only when the Firestore emulator is up (see `npm run test:emulator`).
if (process.env.FIRESTORE_EMULATOR_HOST) {
  const { FirestoreRepo, getFirebaseApp } = await import("../src/lib/db/firestore");
  const { getFirestore } = await import("firebase-admin/firestore");
  repoContract("Firestore emulator", async () => {
    const db = getFirestore(getFirebaseApp());
    // Start every test from an empty database.
    await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.FIREBASE_PROJECT_ID ?? "demo-barber-booking"}/databases/(default)/documents`, { method: "DELETE" });
    return new FirestoreRepo(db);
  });
} else {
  describe("Repo contract: Firestore emulator", () => it.skip("skipped: set FIRESTORE_EMULATOR_HOST (npm run test:emulator)", () => {}));
}
