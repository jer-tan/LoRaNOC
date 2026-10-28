import type { Metadata } from "next";

import { ApiReference } from "@/components/api/ApiReference";
import { getServerEnv } from "@/lib/env";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "API documentation" };

export default async function ApiDocsPage() {
  await requireSession();

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Research data access</div>
          <h1 className="page-title">API documentation</h1>
          <p className="page-description">Request current and historical readings from field sensing devices.</p>
        </div>
      </div>
      <ApiReference baseUrl={new URL(getServerEnv().BETTER_AUTH_URL).origin} />
    </>
  );
}
