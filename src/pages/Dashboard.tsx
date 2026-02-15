import { signOut } from "firebase/auth";
import { auth } from "../firebase";

export function Dashboard() {
  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Dashboard</h2>
      <div style={{ marginBottom: 12 }}>You are logged in.</div>
      <button onClick={() => signOut(auth)}>Sign out</button>
    </div>
  );
}
