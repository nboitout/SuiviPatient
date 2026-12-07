import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import ChangePasswordForm from "@/components/ChangePasswordForm";

export default async function DataAccountPage() {
  const user = await currentUser();
  if (!user || user.role !== "DATA_MANAGER") redirect("/admin/login");
  return (
    <>
      <h1>Mon compte</h1>
      <div className="card" style={{ maxWidth: 480 }}>
        <p className="muted">
          Connecté(e) en tant que <strong>{user.fullName}</strong> ({user.email})
        </p>
        <h2>Changer mon mot de passe</h2>
        <ChangePasswordForm />
      </div>
    </>
  );
}
