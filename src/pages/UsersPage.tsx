import React from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../firebase";
import { disableAuthUser, enableAuthUser, deleteAuthUser } from "../lib/adminAuthOps";
import { cascadeDeleteUserProfile } from "../lib/cascadeDelete";

type UserRow = {
  id: string; // uid
  displayName?: string;
  email?: string;
  photoURL?: string;
  createdAt?: any;

  // 👇 mirror of Firebase Auth disabled state (written by Cloud Function)
  authDisabled?: boolean;
};

function fmtDate(v: any) {
  try {
    if (!v) return "—";
    if (typeof v?.toDate === "function") return v.toDate().toLocaleString();
    return String(v);
  } catch {
    return "—";
  }
}

export function UsersPage() {
  const [rows, setRows] = React.useState<UserRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [qText, setQText] = React.useState("");
  const [busy, setBusy] = React.useState<{ uid: string; action: "toggle" | "full" } | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const qy = query(collection(db, "users"), orderBy("createdAt", "desc"), limit(200));
      const snap = await getDocs(qy);
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    } catch {
      const snap = await getDocs(query(collection(db, "users"), limit(200)));
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    load().catch(() => setLoading(false));
  }, []);

  async function onToggleDisable(u: UserRow) {
    const uid = u.id;

    if (u.authDisabled) {
      const ok = window.confirm(`ENABLE Auth account for "${uid}"?`);
      if (!ok) return;

      setErr(null);
      setBusy({ uid, action: "toggle" });
      try {
        await enableAuthUser(uid);
        await load(); // now it should show as enabled
      } catch (e: any) {
        setErr(e?.message ?? "Failed to enable user.");
      } finally {
        setBusy(null);
      }
    } else {
      const ok = window.confirm(
        `DISABLE Auth account for "${uid}"?\n\nThey won't be able to sign in.`
      );
      if (!ok) return;

      setErr(null);
      setBusy({ uid, action: "toggle" });
      try {
        await disableAuthUser(uid);
        await load(); // now it should show as disabled
      } catch (e: any) {
        setErr(e?.message ?? "Failed to disable user.");
      } finally {
        setBusy(null);
      }
    }
  }

  async function onFullDelete(uid: string) {
    const ok = window.confirm(
      `CASCADE DELETE (FULL) user "${uid}"?\n\nSteps:\n1) Disable Auth\n2) Delete Firestore profile + related data\n3) Delete Auth account\n\nCannot be undone.`
    );
    if (!ok) return;

    setErr(null);
    setBusy({ uid, action: "full" });

    try {
      await disableAuthUser(uid);
      await cascadeDeleteUserProfile(db, uid);
      await deleteAuthUser(uid);
      await load();
    } catch (e: any) {
      setErr(e?.message ?? "Failed to fully delete user.");
    } finally {
      setBusy(null);
    }
  }

  const filtered = rows.filter((u) => {
    const q = qText.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.displayName ?? "").toLowerCase().includes(q) ||
      (u.email ?? "").toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Users (Firestore profiles)</h2>

      {err && <div style={{ color: "crimson", marginBottom: 12 }}>{err}</div>}

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
        <input
          placeholder="Search by name, email, uid…"
          value={qText}
          onChange={(e) => setQText(e.target.value)}
          style={{ flex: 1 }}
        />
        <button onClick={() => load()}>Refresh</button>
      </div>

      {loading ? (
        <div>Loading…</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {filtered.map((u) => (
            <div
              key={u.id}
              style={{
                border: "1px solid #ddd",
                padding: 12,
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: 10,
                alignItems: "center",
              }}
            >
              <div>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <div style={{ fontWeight: 700 }}>{u.displayName ?? "(no displayName)"}</div>

                  {u.authDisabled && (
                    <span
                      style={{
                        fontSize: 12,
                        padding: "2px 8px",
                        border: "1px solid #f2b8b8",
                        borderRadius: 999,
                        color: "crimson",
                      }}
                    >
                      DISABLED
                    </span>
                  )}
                </div>

                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  uid: {u.id} • email: {u.email ?? "—"} • created: {fmtDate(u.createdAt)}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button disabled={busy?.uid === u.id} onClick={() => onToggleDisable(u)}>
                  {busy?.uid === u.id && busy.action === "toggle"
                    ? u.authDisabled
                      ? "Enabling…"
                      : "Disabling…"
                    : u.authDisabled
                    ? "Enable"
                    : "Disable"}
                </button>

                <button
                  disabled={busy?.uid === u.id}
                  onClick={() => onFullDelete(u.id)}
                  style={{ color: "crimson" }}
                >
                  {busy?.uid === u.id && busy.action === "full"
                    ? "Deleting…"
                    : "Delete (FULL)"}
                </button>
              </div>
            </div>
          ))}

          {filtered.length === 0 && <div>No users found.</div>}
        </div>
      )}
    </div>
  );
}
