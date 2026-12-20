import { redirect } from "next/navigation";
import {
  DashboardShell,
  type DashboardViewTab,
} from "@/components/dashboard/DashboardShell";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getAvailableResearchModels } from "@/lib/radar/llm-models";
import { claimScanForUser, listRecentScansForUser } from "@/lib/radar/store";
import { listDossiersForUser } from "@/lib/research/store";

export const dynamic = "force-dynamic";

function resolveInitialView(rawView: string | undefined): DashboardViewTab {
  if (rawView === "research") return "research";
  if (rawView === "monitors") return "monitors";
  if (rawView === "pipeline") return "pipeline";
  if (rawView === "billing") return "billing";
  return "search";
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    scanId?: string;
    view?: string;
    upgraded?: string;
    session_id?: string;
  }>;
}) {
  const params = await searchParams;
  const ctx = await getCurrentUserContext();

  const scanId = params.scanId?.trim() || null;
  const initialView = resolveInitialView(params.view);
  const initialUpgraded = params.upgraded === "true";
  const initialSessionId = params.session_id?.trim() || null;

  if (!ctx.user) {
    const query = new URLSearchParams();
    if (scanId) query.set("scanId", scanId);
    if (params.view) query.set("view", params.view);
    if (initialUpgraded) query.set("upgraded", "true");
    if (initialSessionId) query.set("session_id", initialSessionId);
    const qs = query.toString();
    const nextPath = qs ? `/dashboard?${qs}` : "/dashboard";
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  if (scanId) {
    await claimScanForUser(scanId, ctx.user.id);
  }

  const [recentScans, recentDossiers] = await Promise.all([
    listRecentScansForUser(ctx.user.id, 15),
    listDossiersForUser(ctx.user.id, 25),
  ]);

  const xSearchConfigured = Boolean(
    process.env.SCRAPECREATORS_API_KEY?.trim() ||
      process.env.SERPER_API_KEY?.trim()
  );

  return (
    <DashboardShell
      xSearchConfigured={xSearchConfigured}
      initialUser={ctx.user}
      initialIsPro={ctx.isPro}
      initialAlertFrequency={ctx.alertFrequency}
      initialAlertPlatforms={ctx.alertPlatforms}
      initialAlertWebhookUrl={ctx.alertWebhookUrl}
      initialEmailDigestEnabled={ctx.emailDigestEnabled}
      initialBrandVoice={ctx.brandVoice}
      initialRecentScans={recentScans}
      initialRecentDossiers={recentDossiers}
      initialAvailableModels={getAvailableResearchModels()}
      initialView={initialView}
      initialScanId={scanId}
      initialUpgraded={initialUpgraded}
      initialSessionId={initialSessionId}
    />
  );
}
