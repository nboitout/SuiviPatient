import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { homePath } from "@/lib/roles";
import { prisma } from "@/lib/db";
import WorkspaceShell from "@/components/WorkspaceShell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  if (user.role !== "ADMIN") redirect(homePath(user.role));
  // Événements indésirables graves en attente de prise en compte.
  const pendingSerious = await prisma.adverseEvent.count({
    where: { serious: true, vigilanceAcknowledgedAt: null },
  });
  return (
    <WorkspaceShell mode="admin" fullName={user.fullName}>
      {pendingSerious > 0 ? (
        <div className="notice notice-danger" role="alert">
          <strong>
            {pendingSerious} événement(s) indésirable(s) grave(s) à prendre en compte.
          </strong>{" "}
          <Link href="/admin/etudes/vigilance">Ouvrir la vigilance</Link>
        </div>
      ) : null}
      {children}
    </WorkspaceShell>
  );
}
