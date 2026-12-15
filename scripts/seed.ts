/**
 * Creates the default services in Firestore and, for local emulator use, an admin user.
 *   npm run seed                      → services only (uses your FIREBASE_* env)
 *   npm run seed -- --admin you@x.com --password secret123   → also creates that user (emulator only)
 */
import { getAuth } from "firebase-admin/auth";
import { DEFAULT_SERVICES } from "../src/lib/config";
import { getFirebaseApp } from "../src/lib/db/firestore";
import { getRepo } from "../src/lib/db";

async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

  const repo = getRepo();
  for (const s of DEFAULT_SERVICES) await repo.upsertService({ ...s, active: true });
  console.log(`Seeded ${DEFAULT_SERVICES.length} services.`);

  const email = arg("--admin");
  const password = arg("--password");
  if (email) {
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("--admin only works against the Auth emulator. Create real admins in the Firebase console.");
    if (!password || password.length < 6) throw new Error("--password must be at least 6 characters.");
    const auth = getAuth(getFirebaseApp());
    await auth.getUserByEmail(email).then((u) => auth.updateUser(u.uid, { password }), () => auth.createUser({ email, password, emailVerified: true }));
    console.log(`Admin user ready: ${email}`);
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
