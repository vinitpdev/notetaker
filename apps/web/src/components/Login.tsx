import { useState } from "react";
import { Button, Input } from "./ui";

export function Login({
  withEmail,
  onSubmit,
}: {
  withEmail: boolean;
  onSubmit: (v: { email: string; password: string; register: boolean }) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="grid h-full place-items-center overflow-y-auto p-6">
      <form
        className="w-full max-w-[360px]"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          onSubmit({ email, password, register })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Couldn’t sign in"))
            .finally(() => setBusy(false));
        }}
      >
        <img src="/icon.png" alt="" className="mb-5 size-14 rounded-2xl" />
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">My Notes</h1>
        <p className="mt-1 mb-6 text-[15px] text-soft">
          {register ? "Create an account to start your second brain." : "Welcome back to your second brain."}
        </p>
        <div className="space-y-2.5">
          {withEmail && (
            <Input type="email" required autoFocus autoComplete="email" aria-label="Email" placeholder="Email" className="h-11 bg-sheet" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
          <Input
            type="password"
            required
            autoFocus={!withEmail}
            minLength={withEmail && register ? 6 : undefined}
            autoComplete={register ? "new-password" : "current-password"}
            aria-label="Password"
            placeholder="Password"
            className="h-11 bg-sheet"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy} className="mt-4 h-11 w-full text-[14px]">
          {busy ? "One moment…" : register ? "Create account" : "Sign in"}
        </Button>
        {withEmail && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setRegister(!register)}>
            {register ? "I already have an account" : "Create an account"}
          </Button>
        )}
      </form>
    </main>
  );
}
