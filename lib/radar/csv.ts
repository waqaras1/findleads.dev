import { PLATFORM_DISPLAY_NAMES, type SavedLead } from "./types.ts";

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }

  let text = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`;
  }

  if (/[,"\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

const PIPELINE_CSV_HEADERS = [
  "Status",
  "Platform",
  "Community",
  "Score",
  "Intent",
  "Title",
  "URL",
  "Notes",
  "Last Reply Draft",
  "Saved At",
] as const;

export function buildPipelineCsv(leads: SavedLead[]): string {
  const lines: string[] = [PIPELINE_CSV_HEADERS.join(",")];

  for (const lead of leads) {
    const row = [
      lead.status,
      PLATFORM_DISPLAY_NAMES[lead.platform] ?? lead.platform,
      lead.community,
      lead.score.toFixed(1),
      lead.intentType,
      lead.title,
      lead.url,
      lead.notes ?? "",
      lead.lastReplyDraft ?? "",
      lead.createdAt,
    ].map(escapeCsvCell);

    lines.push(row.join(","));
  }

  return lines.join("\n");
}
