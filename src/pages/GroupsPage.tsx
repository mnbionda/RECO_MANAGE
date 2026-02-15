import React from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../firebase";
import { cascadeDeleteGroup } from "../lib/cascadeDelete";

export function GroupsPage() {
  const [rows, setRows] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function load() {
    setLoading(true);
    const q = query(collection(db, "groups"), orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(q);
    setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    setLoading(false);
  }

  React.useEffect(() => {
    load().catch(() => setLoading(false));
  }, []);

  async function deleteGroupDocOnly(groupId: string) {
    const ok = window.confirm(`Delete ONLY the group doc "${groupId}"? (Subcollections remain)`);
    if (!ok) return;
    setBusyId(groupId);
    try {
      await deleteDoc(doc(db, "groups", groupId));
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteGroupCascade(groupId: string) {
    const ok = window.confirm(
      `CASCADE DELETE group "${groupId}"?\n\nThis deletes:\n- group doc\n- members\n- joinRequests\n- projectLinks\n- posts + likes\n- tasks + submissions + comments/files\n\nThis cannot be undone.`
    );
    if (!ok) return;

    setBusyId(groupId);
    try {
      await cascadeDeleteGroup(db, groupId);
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Groups</h2>

      {loading ? (
        <div>Loading…</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.map((g) => (
            <div
              key={g.id}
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
                <div style={{ fontWeight: 700 }}>{g.title ?? "(no title)"}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  id: {g.id} • visibility: {g.visibility ?? "?"} • owner: {g.ownerId ?? "?"}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  disabled={busyId === g.id}
                  onClick={() => deleteGroupDocOnly(g.id)}
                >
                  Delete doc
                </button>

                <button
                  disabled={busyId === g.id}
                  onClick={() => deleteGroupCascade(g.id)}
                  style={{ color: "crimson" }}
                >
                  Delete (FULL)
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
