import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedReportClient } from "@/components/radar/SharedReportClient";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { buildScanResponse } from "@/lib/radar/response";
import { loadCompletedScan } from "@/lib/radar/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ scanId: string }>;
}): Promise<Metadata> {
  const { scanId } = await params;
  const record = await loadCompletedScan(scanId);

  if (!record) {
    return {
      title: "Report Not Found — FindLeads.dev",
      description:
        "Surface live buyer threads across 8 founder and tech communities.",
    };
  }

  const totalFound = record.scoredLeads.length;
  const productName = record.profile.productName || record.profile.host;
  const title = `${totalFound} live buyers found for ${productName} — FindLeads.dev`;
  const description = `Real buying-intent threads across 8 communities for ${record.profile.host}${record.profile.oneLiner ? `: ${record.profile.oneLiner}` : "."}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
      siteName: "FindLeads.dev",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function SharedScanReportPage({
  params,
}: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await params;
  const [record, userCtx] = await Promise.all([
    loadCompletedScan(scanId),
    getCurrentUserContext(),
  ]);

  if (!record) {
    notFound();
  }

  const initialScan = buildScanResponse(record, userCtx.isPro);

  return (
    <SharedReportClient
      initialScan={initialScan}
      initialUser={userCtx.user}
      initialIsPro={userCtx.isPro}
    />
  );
}
