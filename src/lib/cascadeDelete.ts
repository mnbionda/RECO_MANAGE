import {
  collection,
  collectionGroup,
  where,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  writeBatch,
  type Firestore,
} from "firebase/firestore";

/**
 * Deletes all documents in a collection path, paginated.
 * NOTE: This does NOT automatically delete nested subcollections;
 * you must delete those explicitly before deleting parent docs.
 */
async function deleteCollectionPath(db: Firestore, path: string, pageSize = 250) {
  let last: any = null;

  while (true) {
    const q = last
      ? query(
          collection(db, path),
          orderBy(documentId()),
          startAfter(last),
          limit(pageSize)
        )
      : query(collection(db, path), orderBy(documentId()), limit(pageSize));

    const snap = await getDocs(q);
    if (snap.empty) break;

    const batch = writeBatch(db);
    for (const d of snap.docs) batch.delete(d.ref);
    await batch.commit();

    last = snap.docs[snap.docs.length - 1];
  }
}

/** Deletes a group's posts and their likes. */
async function deleteGroupPosts(db: Firestore, groupId: string) {
  const postsPath = `groups/${groupId}/posts`;
  let last: any = null;

  while (true) {
    const q = last
      ? query(collection(db, postsPath), orderBy(documentId()), startAfter(last), limit(100))
      : query(collection(db, postsPath), orderBy(documentId()), limit(100));

    const snap = await getDocs(q);
    if (snap.empty) break;

    for (const post of snap.docs) {
      // delete likes under the post
      await deleteCollectionPath(db, `${postsPath}/${post.id}/likes`, 300);
      // delete post doc
      await deleteDoc(doc(db, postsPath, post.id));
    }

    last = snap.docs[snap.docs.length - 1];
  }
}

/** Deletes a group's tasks, submissions, and submission nested content. */
async function deleteGroupTasks(db: Firestore, groupId: string) {
  const tasksPath = `groups/${groupId}/task`; // note: singular "task" in your DB
  let lastTask: any = null;

  while (true) {
    const tq = lastTask
      ? query(collection(db, tasksPath), orderBy(documentId()), startAfter(lastTask), limit(50))
      : query(collection(db, tasksPath), orderBy(documentId()), limit(50));

    const taskSnap = await getDocs(tq);
    if (taskSnap.empty) break;

    for (const taskDoc of taskSnap.docs) {
      const submissionsPath = `${tasksPath}/${taskDoc.id}/submissions`;

      // submissions are docs keyed by uid (from your exports)
      let lastSub: any = null;
      while (true) {
        const sq = lastSub
          ? query(collection(db, submissionsPath), orderBy(documentId()), startAfter(lastSub), limit(100))
          : query(collection(db, submissionsPath), orderBy(documentId()), limit(100));

        const subSnap = await getDocs(sq);
        if (subSnap.empty) break;

        for (const subDoc of subSnap.docs) {
          // nested collections under a submission
          await deleteCollectionPath(db, `${submissionsPath}/${subDoc.id}/comments`, 300);
          await deleteCollectionPath(db, `${submissionsPath}/${subDoc.id}/files`, 300);

          // delete submission doc
          await deleteDoc(doc(db, submissionsPath, subDoc.id));
        }

        lastSub = subSnap.docs[subSnap.docs.length - 1];
      }

      // delete task doc
      await deleteDoc(doc(db, tasksPath, taskDoc.id));
    }

    lastTask = taskSnap.docs[taskSnap.docs.length - 1];
  }
}

/**
 * Full cascade delete for a group based on the collections we know you have.
 * - members
 * - joinRequests
 * - projectLinks
 * - posts (+likes)
 * - task (+submissions/comments/files)
 * - finally group doc itself
 */
export async function cascadeDeleteGroup(db: Firestore, groupId: string) {
  // 1) child collections that don't have deeper nesting
  await deleteCollectionPath(db, `groups/${groupId}/members`, 400);
  await deleteCollectionPath(db, `groups/${groupId}/joinRequests`, 400);
  await deleteCollectionPath(db, `groups/${groupId}/projectLinks`, 400);

  // 2) posts and their likes
  await deleteGroupPosts(db, groupId);

  // 3) tasks and nested submission data
  await deleteGroupTasks(db, groupId);

  // 4) finally delete the group doc
  await deleteDoc(doc(db, "groups", groupId));
}

/** Deletes a project's tasks and their attachments. */
async function deleteProjectTasks(db: Firestore, projectId: string) {
  const tasksPath = `projects/${projectId}/tasks`;
  let lastTask: any = null;

  while (true) {
    const tq = lastTask
      ? query(collection(db, tasksPath), orderBy(documentId()), startAfter(lastTask), limit(50))
      : query(collection(db, tasksPath), orderBy(documentId()), limit(50));

    const taskSnap = await getDocs(tq);
    if (taskSnap.empty) break;

    for (const taskDoc of taskSnap.docs) {
      // delete attachments under the task
      await deleteCollectionPath(db, `${tasksPath}/${taskDoc.id}/attachments`, 300);

      // if you later add other nested subcollections (comments, history, etc) add them here:
      // await deleteCollectionPath(db, `${tasksPath}/${taskDoc.id}/comments`, 300);

      // delete task doc
      await deleteDoc(doc(db, tasksPath, taskDoc.id));
    }

    lastTask = taskSnap.docs[taskSnap.docs.length - 1];
  }
}

/** Best-effort: delete invites that reference a projectId (top-level invites collection). */
async function deleteInvitesByProjectId(db: Firestore, projectId: string) {
  // Might require an index depending on your console settings; we keep it best-effort.
  try {
    let last: any = null;

    while (true) {
      const qy = last
        ? query(
            collection(db, "invites"),
            where("projectId", "==", projectId),
            orderBy(documentId()),
            startAfter(last),
            limit(200)
          )
        : query(
            collection(db, "invites"),
            where("projectId", "==", projectId),
            orderBy(documentId()),
            limit(200)
          );

      const snap = await getDocs(qy);
      if (snap.empty) break;

      const batch = writeBatch(db);
      for (const d of snap.docs) batch.delete(d.ref);
      await batch.commit();

      last = snap.docs[snap.docs.length - 1];
    }
  } catch (e) {
    // Ignore; admin can still delete the project even if invite cleanup fails.
    console.warn("deleteInvitesByProjectId skipped:", e);
  }
}

/** Best-effort: remove any group projectLinks referencing this projectId (across all groups). */
async function deleteGroupProjectLinksByProjectId(db: Firestore, projectId: string) {
  try {
    // collectionGroup search across all groups/*/projectLinks/*
    const qy = query(collectionGroup(db, "projectLinks"), where("projectId", "==", projectId));
    const snap = await getDocs(qy);

    // Delete in chunks of 400-ish
    let batch = writeBatch(db);
    let i = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      i++;
      if (i % 400 === 0) {
        await batch.commit();
        batch = writeBatch(db);
      }
    }
    if (i % 400 !== 0) await batch.commit();
  } catch (e) {
    console.warn("deleteGroupProjectLinksByProjectId skipped:", e);
  }
}

/**
 * Full cascade delete for a project based on the collections we know you have.
 * - columns
 * - files
 * - tasks (+attachments)
 * - optional: invites referencing projectId
 * - optional: group projectLinks referencing projectId
 * - finally project doc itself
 */
export async function cascadeDeleteProject(db: Firestore, projectId: string) {
  // (optional) clean references first
  await deleteInvitesByProjectId(db, projectId);
  await deleteGroupProjectLinksByProjectId(db, projectId);

  // delete straightforward subcollections
  await deleteCollectionPath(db, `projects/${projectId}/columns`, 400);
  await deleteCollectionPath(db, `projects/${projectId}/files`, 400);

  // delete tasks + attachments
  await deleteProjectTasks(db, projectId);

  // delete project doc last
  await deleteDoc(doc(db, "projects", projectId));
}



/** Best-effort: delete /users//likes docs for a given postId (and any other likes subcollections matching postId). */
async function deleteLikesByPostIdCollectionGroup(db: Firestore, postId: string) {
  try {
    const qy = query(collectionGroup(db, "likes"), where("postId", "==", postId));
    const snap = await getDocs(qy);

    let batch = writeBatch(db);
    let i = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      i++;
      if (i % 400 === 0) {
        await batch.commit();
        batch = writeBatch(db);
      }
    }
    if (i % 400 !== 0) await batch.commit();
  } catch (e) {
    // If Firestore asks for an index, or query fails, skip it (hard delete still works).
    console.warn("deleteLikesByPostIdCollectionGroup skipped:", e);
  }
}

/** Cascade delete for a GLOBAL post: /posts/{postId} (+ likes). */
export async function cascadeDeleteGlobalPost(db: Firestore, postId: string) {
  // delete likes directly under the post
  await deleteCollectionPath(db, `posts/${postId}/likes`, 400);

  // best-effort: also delete mirrored likes under /users/*/likes and any other likes that carry postId
  await deleteLikesByPostIdCollectionGroup(db, postId);

  // delete post doc
  await deleteDoc(doc(db, "posts", postId));
}

/** Cascade delete for a GROUP post: /groups/{groupId}/posts/{postId} (+ likes). */
export async function cascadeDeleteGroupPost(db: Firestore, groupId: string, postId: string) {
  await deleteCollectionPath(db, `groups/${groupId}/posts/${postId}/likes`, 400);
  await deleteLikesByPostIdCollectionGroup(db, postId);
  await deleteDoc(doc(db, `groups/${groupId}/posts`, postId));
}


async function deleteDocsInBatches(db: Firestore, refs: Array<{ ref: any }>, chunk = 400) {
  let batch = writeBatch(db);
  let i = 0;

  for (const d of refs) {
    batch.delete(d.ref);
    i++;
    if (i % chunk === 0) {
      await batch.commit();
      batch = writeBatch(db);
    }
  }
  if (i % chunk !== 0) await batch.commit();
}

/** Best-effort: remove user from any groups/ /members where members docs store uid field */
async function deleteGroupMembershipsForUser(db: Firestore, uid: string) {
  try {
    const qy = query(collectionGroup(db, "members"), where("uid", "==", uid));
    const snap = await getDocs(qy);
    await deleteDocsInBatches(db, snap.docs);
  } catch (e) {
    console.warn("deleteGroupMembershipsForUser skipped:", e);
  }
}

/** Best-effort: delete any groups/ /joinRequests docs belonging to uid (joinRequests docs store uid field in your exports) */
async function deleteJoinRequestsForUser(db: Firestore, uid: string) {
  try {
    const qy = query(collectionGroup(db, "joinRequests"), where("uid", "==", uid));
    const snap = await getDocs(qy);
    await deleteDocsInBatches(db, snap.docs);
  } catch (e) {
    console.warn("deleteJoinRequestsForUser skipped:", e);
  }
}

/**
 * Deletes group task submissions for uid across all groups/tasks.
 * Submissions are docs keyed by uid, so we query by documentId.
 * Also deletes nested:
 * - .../comments/*
 * - .../files/*
 */
async function deleteGroupSubmissionsForUser(db: Firestore, uid: string) {
  try {
    const qy = query(collectionGroup(db, "submissions"), where(documentId(), "==", uid));
    const snap = await getDocs(qy);

    for (const sub of snap.docs) {
      // sub.ref.path is like:
      // groups/{gid}/task/{tid}/submissions/{uid}
      await deleteCollectionPath(db, `${sub.ref.path}/comments`, 300);
      await deleteCollectionPath(db, `${sub.ref.path}/files`, 300);
      await deleteDoc(sub.ref);
    }
  } catch (e) {
    console.warn("deleteGroupSubmissionsForUser skipped:", e);
  }
}

/**
 * Cascade delete user profile data (Firestore only).
 * - deletes /users/{uid} doc
 * - deletes /users/{uid}/following/*
 * - deletes /users/{uid}/likes/*
 * - best-effort cleanup:
 *   - remove from groups/ /members
 *   - delete groups/ /joinRequests created by this uid
 *   - delete groups/ /task/ /submissions/{uid} (+ comments/files)
 *
 * IMPORTANT: This does NOT delete/disable Firebase Auth account.
 */
export async function cascadeDeleteUserProfile(db: Firestore, uid: string) {
  // user subcollections
  await deleteCollectionPath(db, `users/${uid}/following`, 400);
  await deleteCollectionPath(db, `users/${uid}/likes`, 400);

  // references elsewhere (best effort)
  await deleteGroupMembershipsForUser(db, uid);
  await deleteJoinRequestsForUser(db, uid);
  await deleteGroupSubmissionsForUser(db, uid);

  // finally delete the user profile doc
  await deleteDoc(doc(db, "users", uid));
}
