import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/LoginForm";
import { FcriLockup } from "@/components/layout/FcriLockup";
import { isSignupAllowed } from "@/lib/env";
import { getSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/");

  return (
    <main className="login-page">
      <section className="login-context" aria-label="FCRI Urban Sensing Observatory">
        <div className="login-brand">
          <FcriLockup prominent />
        </div>
        <div className="login-message">
          <div className="login-kicker">Urban Heat Island observatory</div>
          <h1 className="login-headline">Observe the city.<br />Understand the future.</h1>
          <p className="login-lede">A research workspace for live environmental sensing, LoRaWAN field networks and city-scale evidence.</p>
        </div>
      </section>
      <section className="login-form-zone">
        <div className="login-card">
          <div className="login-form-kicker">FCRI research platform</div>
          <h2 className="login-title">Urban Heat Island Observatory</h2>
          <p className="login-subtitle">Sign in to access telemetry</p>
          <LoginForm allowSignup={isSignupAllowed()} />
        </div>
      </section>
    </main>
  );
}
