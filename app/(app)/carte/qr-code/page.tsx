import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { QrDesigner } from "./qr-designer";

export const metadata = { title: "Carte — QR code" };

/** URL publique de l'application : NEXT_PUBLIC_APP_URL, sinon l'hôte de la requête. */
async function appUrl() {
  const env = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (env) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function QrCodePage() {
  const user = await requireUser("carte");
  if (user.role !== "gerant" && user.role !== "manager") redirect("/carte");
  const base = await appUrl();
  return <QrDesigner baseUrl={base} fromEnv={Boolean(process.env.NEXT_PUBLIC_APP_URL)} />;
}
