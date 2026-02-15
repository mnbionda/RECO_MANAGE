import React from "react";
import { Navigate } from "react-router-dom";
import { signOut } from "firebase/auth";
import { useAuth } from "./AuthProvider";
import { auth } from "../firebase";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, isAdmin } = useAuth();

  if (loading) return <div style={{ padding: 24 }}>Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;

  if (!isAdmin) {
    // kick them out so they can't just stay logged in
    signOut(auth);
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
