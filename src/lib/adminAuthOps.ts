import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase";

export async function disableAuthUser(uid: string) {
  const fn = httpsCallable(functions, "adminDisableUser");
  await fn({ uid });
}

export async function enableAuthUser(uid: string) {
  const fn = httpsCallable(functions, "adminEnableUser");
  await fn({ uid });
}

export async function deleteAuthUser(uid: string) {
  const fn = httpsCallable(functions, "adminDeleteUser");
  await fn({ uid });
}
