import { RadioTower } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/LoginForm";
import { isSignupAllowed } from "@/lib/env";
import { getSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/");

  return (
    <main className="login-page">
      <section className="login-context" aria-label="LoRaWAN Monitor">
        <div className="login-brand">
          <span className="brand-mark"><RadioTower size={17} /></span>
          <span className="brand-title">LoRaWAN Monitor</span>
        </div>
        <div className="login-message">
          <div className="login-kicker">Network operations console</div>
          <h1 className="login-headline">Packets in.<br />Answers out.</h1>
          <p className="login-lede">Inspect TTN uplinks, decoded sensor values, gateway receptions, and radio performance from one protected workspace.</p>
        </div>
        <div className="packet-path" aria-hidden="true">
          <span>Sensor</span><span className="path-line" /><span>LoRa RF</span><span className="path-line" /><span>TTN</span><span className="path-line" /><span>Neon</span>
        </div>
      </section>
      <section className="login-form-zone">
        <div className="login-card">
          <h2 className="login-title">LoRaWAN Monitor</h2>
          <p className="login-subtitle">Sign in to access network telemetry</p>
          <LoginForm allowSignup={isSignupAllowed()} />
        </div>
      </section>
    </main>
  );
}
