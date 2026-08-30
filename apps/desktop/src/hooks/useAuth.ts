import { useEffect, useState } from "react";
import {
  signIn,
  signUp,
  signOut,
  subscribeToAuth,
  type User,
} from "@notetaker/firebase";
import { ensureFirebase } from "@/lib/firebase";

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ready = ensureFirebase();
    setFirebaseReady(ready);
    if (!ready) {
      setLoading(false);
      return;
    }
    // Keep loading=true until the first auth callback so we don't flash the
    // login screen while IndexedDB restores a durable session.
    const unsub = subscribeToAuth((u) => {
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  const login = async (email: string, password: string) => {
    setError(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in failed");
      throw e;
    }
  };

  const register = async (email: string, password: string) => {
    setError(null);
    try {
      await signUp(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign up failed");
      throw e;
    }
  };

  const logout = async () => {
    await signOut();
  };

  return { user, loading, firebaseReady, error, login, register, logout, setError };
}
