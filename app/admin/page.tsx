import { notFound } from "next/navigation";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { requireAdminContext } from "@/lib/admin/auth";
import { getAdminOverview } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const auth = await requireAdminContext();
  if (!auth.ok) {
    notFound();
  }

  const initialOverview = await getAdminOverview({ range: "7d" });

  return (
    <AdminConsole
      initialOverview={initialOverview}
      adminEmail={auth.user.email}
    />
  );
}
