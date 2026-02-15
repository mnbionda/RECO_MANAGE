import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";

initializeApp();
const db = getFirestore();

// ✅ simplest “admin gate” (good enough for your school project)
const ADMIN_EMAILS = new Set([
  "matiasnbionda@gmail.com",
  // add more if needed
]);

function assertAdmin(request: any) {
  const email = request.auth?.token?.email;
  if (!request.auth) throw new HttpsError("unauthenticated", "Login required.");
  if (!email || !ADMIN_EMAILS.has(email)) throw new HttpsError("permission-denied", "Not an admin.");
}

export const adminDisableUser = onCall({ region: "us-central1" }, async (request) => {
  assertAdmin(request);
  const uid = String(request.data?.uid ?? "");
  if (!uid) throw new HttpsError("invalid-argument", "Missing uid.");

  await getAuth().updateUser(uid, { disabled: true });

  // mirror to Firestore so the admin UI can display the state
  await db.doc(`users/${uid}`).set(
    { authDisabled: true, authDisabledAt: Date.now() },
    { merge: true }
  );

  return { ok: true };
});

export const adminEnableUser = onCall({ region: "us-central1" }, async (request) => {
  assertAdmin(request);
  const uid = String(request.data?.uid ?? "");
  if (!uid) throw new HttpsError("invalid-argument", "Missing uid.");

  await getAuth().updateUser(uid, { disabled: false });

  await db.doc(`users/${uid}`).set(
    { authDisabled: false, authEnabledAt: Date.now() },
    { merge: true }
  );

  return { ok: true };
});

export const adminDeleteUser = onCall({ region: "us-central1" }, async (request) => {
  assertAdmin(request);
  const uid = String(request.data?.uid ?? "");
  if (!uid) throw new HttpsError("invalid-argument", "Missing uid.");

  await getAuth().deleteUser(uid);
  return { ok: true };
});
