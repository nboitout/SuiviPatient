import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { homePath } from "@/lib/roles";
import WorkspaceShell from "@/components/WorkspaceShell";

export const metadata: Metadata = { title: "Données de recherche — Suivi Patient R.O.P." };

export default async function DataLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  if (user.role !== "DATA_MANAGER") redirect(homePath(user.role));
  return (
    <WorkspaceShell mode="data" fullName={user.fullName}>
      {children}
    </WorkspaceShell>
  );
}
