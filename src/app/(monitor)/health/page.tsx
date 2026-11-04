import type { Metadata } from "next";

import { IngestionHealth } from "@/components/operations/IngestionHealth";
import { getIngestionHealth } from "@/lib/data/ingestion-health";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Ingestion health" };

export default async function HealthPage() {
  await requireSession();
  const initial = await getIngestionHealth();
  return <IngestionHealth initial={initial} />;
}
