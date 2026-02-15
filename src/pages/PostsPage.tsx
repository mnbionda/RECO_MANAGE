import React from "react";
import {
  collection,
  collectionGroup,
  getDocs,
  limit,
  orderBy,
  query,
  type QueryDocumentSnapshot,
  documentId,
} from "firebase/firestore";
import { db } from "../firebase";
import { cascadeDeleteGlobalPost, cascadeDeleteGroupPost } from "../lib/cascadeDelete";

type PostRow = {
  id: string;
  text?: string;
  authorId?: string;
  createdAt?: any;
  // for group posts
  groupId?: string;
  path: string; // full ref path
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

function parseGroupIdFromPath(path: string) {
  // expected: groups/{groupId}/posts/{postId}
  const parts = path.split("/");
  const gi = parts.indexOf("groups");
  if (gi >= 0 && parts.length > gi + 1) return parts[gi + 1];
  return undefined;
}

export function PostsPage() {
  const [tab, setTab] = React.useState<"global" | "group">("global");
  const [rows, setRows] = React.useState<PostRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [qText, setQText] = React.useState("");
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  async function loadGlobal() {
    setLoading(true);
    try {
      // prefer createdAt if it exists
      const qy = query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(100));
      const snap = await getDocs(qy);

      setRows(
        snap.docs.map((d) => {
          const v = d.data() as any;
          return {
            id: d.id,
            text: v.text,
            authorId: v.authorId,
            createdAt: v.createdAt,
            path: d.ref.path,
          };
        })
      );
    } catch (e) {
      // fallback if createdAt isn't present / index issues
      const qy = query(collection(db, "posts"), orderBy(documentId()), limit(100));
      const snap = await getDocs(qy);
      setRows(
        snap.docs.map((d) => {
          const v = d.data() as any;
          return { id: d.id, text: v.text, authorId: v.authorId, createdAt: v.createdAt, path: d.ref.path };
        })
      );
    } finally {
      setLoading(false);
    }
  }

  async function loadGroup() {
    setLoading(true);
    try {
      // collectionGroup("posts") returns subcollections named "posts" (e.g. groups/*/posts/*), not top-level /posts
      const qy = query(collectionGroup(db, "posts"), orderBy("createdAt", "desc"), limit(100));
      const snap = await getDocs(qy);

      setRows(
        snap.docs.map((d: QueryDocumentSnapshot) => {
          const v = d.data() as any;
          const path = d.ref.path; // groups/{gid}/posts/{pid}
          return {
            id: d.id,
            text: v.text,
            authorId: v.authorId,
            createdAt: v.createdAt,
            groupId: parseGroupIdFromPath(path),
            path,
          };
        })
      );
    } catch (e) {
      const qy = query(collectionGroup(db, "posts"), orderBy(documentId()), limit(100));
      const snap = await getDocs(qy);

      setRows(
        snap.docs.map((d: QueryDocumentSnapshot) => {
          const v = d.data() as any;
          const path = d.ref.path;
          return {
            id: d.id,
            text: v.text,
            authorId: v.authorId,
            createdAt: v.createdAt,
            groupId: parseGroupIdFromPath(path),
            path,
          };
        })
      );
    } finally {
      setLoading(false);
    }
  }

  async function refresh() {
    if (tab === "global") return loadGlobal();
    return loadGroup();
  }

  React.useEffect(() => {
    refresh().catch(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const filtered = rows.filter((r) => {
    const q = qText.trim().toLowerCase();
    if (!q) return true;
    return (r.text ?? "").toLowerCase().includes(q) || (r.authorId ?? "").toLowerCase().includes(q);
  });

  async function onDelete(row: PostRow) {
    const key = `${row.path}`;
    const ok = window.confirm(
      `HARD DELETE this post?\n\npath: ${row.path}\n\nThis deletes the post + likes (and tries to clear user like mirrors).`
    );
    if (!ok) return;

    setBusyKey(key);
    try {
      if (tab === "global") {
        await cascadeDeleteGlobalPost(db, row.id);
      } else {
        const gid = row.groupId;
        if (!gid) throw new Error(`Could not parse groupId from path: ${row.path}`);
        await cascadeDeleteGroupPost(db, gid, row.id);
      }
      await refresh();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Posts</h2>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setTab("global")} disabled={tab === "global"}>
          Global (posts)
        </button>
        <button onClick={() => setTab("group")} disabled={tab === "group"}>
          Group (groups posts)
        </button>
        <div style={{ flex: 1 }} />
        <button onClick={() => refresh()}>Refresh</button>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
        <input
          placeholder="Search text or authorId…"
          value={qText}
          onChange={(e) => setQText(e.target.value)}
          style={{ flex: 1 }}
        />
      </div>

      {loading ? (
        <div>Loading…</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {filtered.map((p) => (
            <div
              key={p.path}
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
                <div style={{ fontWeight: 700 }}>
                  {p.text ? p.text.slice(0, 80) + (p.text.length > 80 ? "…" : "") : "(no text)"}
                </div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  {tab === "group" ? `group: ${p.groupId ?? "?"} • ` : ""}
                  id: {p.id} • author: {p.authorId ?? "?"} • created: {fmtDate(p.createdAt)}
                </div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>path: {p.path}</div>
              </div>

              <button
                disabled={busyKey === p.path}
                onClick={() => onDelete(p)}
                style={{ color: "crimson" }}
              >
                Delete
              </button>
            </div>
          ))}

          {filtered.length === 0 && <div>No posts found.</div>}
        </div>
      )}
    </div>
  );
}
