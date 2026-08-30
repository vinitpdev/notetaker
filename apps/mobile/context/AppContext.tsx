import { createContext, useContext, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNotes } from "@/hooks/useNotes";
import { useHabits } from "@/hooks/useHabits";

type AuthApi = ReturnType<typeof useAuth>;
type NotesApi = ReturnType<typeof useNotes>;
type HabitsApi = ReturnType<typeof useHabits>;

type AppContextValue = {
  auth: AuthApi;
  notes: NotesApi;
  habits: HabitsApi;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const notes = useNotes(auth.user?.uid ?? null);
  const habits = useHabits(auth.user?.uid ?? null);
  return (
    <AppContext.Provider value={{ auth, notes, habits }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
