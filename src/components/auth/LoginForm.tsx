"use client";

import { LoaderCircle, LogIn } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { authClient } from "@/lib/auth-client";

export function LoginForm({ allowSignup }: { allowSignup: boolean }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();

    if (mode === "signup" && password.length < 12) {
      setError("Password must be at least 12 characters");
      return;
    }

    setBusy(true);

    try {
      const result = mode === "signup"
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password, rememberMe: true });

      if (result.error) {
        setError(mode === "signin" ? "Invalid email or password" : "Unable to create account");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Unable to reach the authentication service");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {mode === "signup" ? (
        <div className="form-field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" autoComplete="name" required maxLength={100} />
        </div>
      ) : null}
      <div className="form-field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} />
      </div>
      <div className="form-field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} required minLength={12} maxLength={128} />
        {mode === "signup" ? <span className="form-hint">Use at least 12 characters.</span> : null}
      </div>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <button className="button primary login-submit" type="submit" disabled={busy}>
        {busy ? <LoaderCircle size={16} className="animate-spin" /> : <LogIn size={16} />}
        {mode === "signin" ? "Sign In" : "Create Account"}
      </button>
      {allowSignup ? (
        <div className="form-switch">
          {mode === "signin" ? "Need the initial account? " : "Already registered? "}
          <button type="button" onClick={() => { setMode((value) => value === "signin" ? "signup" : "signin"); setError(""); }}>
            {mode === "signin" ? "Create Account" : "Sign In"}
          </button>
        </div>
      ) : null}
    </form>
  );
}
