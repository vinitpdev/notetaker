import { useState } from "react";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Feather } from "lucide-react";

interface Props {
  firebaseReady: boolean;
  error: string | null;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
  onContinueLocal: () => void;
}

export function AuthScreen({
  firebaseReady,
  error,
  onLogin,
  onRegister,
  onContinueLocal,
}: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") await onLogin(email, password);
      else await onRegister(email, password);
    } catch {
      // error surfaced via prop
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full items-center justify-center px-6">
      <div className="titlebar-drag absolute inset-x-0 top-0 h-11" />
      <div className="floating-sheet w-full max-w-md rounded-[20px] p-8">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[16px] bg-accent-soft text-accent">
            <Feather className="h-7 w-7" />
          </div>
          <h1 className="font-display text-[2rem] font-semibold tracking-[-0.02em] text-ink-bright">
            My Notes
          </h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            Beautiful notes. Speak, and they organize themselves.
          </p>
        </div>

        {!firebaseReady ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ink-muted">
              Firebase is not configured yet. You can still write notes locally — add your
              Firebase keys to <code className="text-xs text-accent">.env</code> for cloud
              sync.
            </p>
            <Button className="w-full" onClick={onContinueLocal}>
              Continue locally
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
            <Input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
            {error && <p className="text-sm text-[#e85d5d]">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
            </Button>
            <button
              type="button"
              className="w-full text-sm text-ink-muted hover:text-accent"
              onClick={() => setMode(mode === "login" ? "register" : "login")}
            >
              {mode === "login"
                ? "Need an account? Sign up"
                : "Already have an account? Sign in"}
            </button>
            <button
              type="button"
              className="w-full text-xs text-ink-muted/80 hover:text-accent"
              onClick={onContinueLocal}
            >
              Continue without account
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
