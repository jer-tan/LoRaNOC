"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  ["/", "Uplinks"], ["/devices", "Devices"], ["/alerts", "Alerts"], ["/gateways", "Gateways"],
  ["/research", "Research"], ["/health", "Ingestion health"], ["/api-docs", "API docs"],
];

export function PrimaryNavigation({ canManage }: { canManage: boolean }) {
  const pathname = usePathname();
  return <nav className="console-nav" aria-label="Primary navigation">{[...destinations, ...(canManage ? [["/accounts", "Accounts"]] : [])].map(([href, label]) =>
    <Link key={href} href={href} aria-current={pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "page" : undefined}>{label}</Link>,
  )}</nav>;
}
