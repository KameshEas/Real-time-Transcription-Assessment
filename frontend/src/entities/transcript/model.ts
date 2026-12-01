import type { Schemas } from "@/shared/api/client";

export type TranscriptSummary = Schemas["TranscriptSummaryOut"];
export type Transcript = Schemas["TranscriptOut"];
export type Segment = Schemas["SegmentOut"];
export type Engine = TranscriptSummary["engine"];

export interface TranscriptFilters {
  q?: string;
  engine?: Engine;
  /** yyyy-mm-dd, inclusive, in the viewer's local time */
  from?: string;
  /** yyyy-mm-dd, inclusive, in the viewer's local time */
  to?: string;
}

export const transcriptKeys = {
  all: ["transcripts"] as const,
  lists: () => [...transcriptKeys.all, "list"] as const,
  list: (f: TranscriptFilters) => [...transcriptKeys.lists(), f] as const,
  detail: (id: string) => [...transcriptKeys.all, "detail", id] as const,
};

/** ETag/If-Match value for optimistic concurrency. */
export const ifMatch = (version: number) => `"${version}"`;

/** Local calendar day → UTC ISO bounds for the API's `from` (inclusive) / `to` (exclusive). */
export function dayBounds(f: TranscriptFilters): { from?: string; to?: string } {
  const toIso = (d: string, addDays = 0) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day + addDays).toISOString();
  };
  return { from: f.from ? toIso(f.from) : undefined, to: f.to ? toIso(f.to, 1) : undefined };
}
