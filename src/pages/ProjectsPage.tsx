import React from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../firebase";
import { cascadeDeleteProject } from "../lib/cascadeDelete";

type ProjectRow = {
  id: string;
  title?: string;
  name?: string;
  ownerId?: string;
  visibility?: string;
  groupId?: string | null;
};

export function ProjectsPage() {
  const [rows, setRows] = React.useState<ProjectRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [qText, setQText] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function load() {
    setLoading(true);
    const qy = query(collection(db, "projects"), orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(qy);

    const data: ProjectRow[] = snap.docs.map((d) => {
      const v = d.data() as any;
      return {
        id: d.id,
        title: v.title,
        name: v.name,
        ownerId: v.ownerId,
        visibility: v.visibility,
        groupId: v.groupId ?? null,
      };
    });

    setRows(data);
    setLoading(false);
  }

  React.useEffect(() => {
    load().catch(() => setLoading(false));
  }, []);

  async function onCascadeDelete(projectId: string) {
    const ok = window.confirm(
      `CASCADE DELETE project "${projectId}"?\n\nThis deletes:\n- project doc\n- columns\n- files\n- tasks + attachments\n- invites (best effort)\n- group projectLinks (best effort)\n\nThis cannot be undone.`
    );
    if (!ok) return;

    setBusyId(projectId);
    try {
      await cascadeDeleteProject(db, projectId);
      await load();
    } finally {
      setBusyId(null);
    }
  }

  const filtered = rows.filter((r) => {
    const t = (r.title ?? r.name ?? "").toLowerCase();
    return t.includes(qText.trim().toLowerCase());
  });

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Projects</h2>

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
        <input
          placeholder="Search by title…"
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
          {filtered.map((p) => (
            <div
              key={p.id}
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
                <div style={{ fontWeight: 700 }}>{p.title ?? p.name ?? "(no title)"}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  id: {p.id} • owner: {p.ownerId ?? "?"} • visibility: {p.visibility ?? "?"} •
                  groupId: {p.groupId ?? "—"}
                </div>
              </div>

              <button
                disabled={busyId === p.id}
                onClick={() => onCascadeDelete(p.id)}
                style={{ color: "crimson" }}
              >
                Delete (FULL)
              </button>
            </div>
          ))}

          {filtered.length === 0 && <div>No projects found.</div>}
        </div>
      )}
    </div>
  );
}
