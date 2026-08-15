import type { Metadata } from "next";
import { AccountManagement } from "@/components/admin/AccountManagement";
import { requireAdmin } from "@/lib/require-session";

export const metadata: Metadata = { title: "Platform Users · FCRI Urban Sensing Observatory" };

export default async function AccountsPage() {
  const session = await requireAdmin();

  return (
    <>
      <div className="page-heading account-page-heading">
        <div>
          <div className="eyebrow">Platform administration</div>
          <h1 className="page-title">Platform users</h1>
          <p className="page-description">Manage who can access FCRI telemetry and platform administration.</p>
        </div>
      </div>

      <AccountManagement currentUserId={session.user.id} />
    </>
  );
}
