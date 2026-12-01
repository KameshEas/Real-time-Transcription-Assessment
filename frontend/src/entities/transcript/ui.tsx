import { Badge } from "@/shared/ui/badge";

import type { Engine, TranscriptSummary } from "./model";

const ENGINE_LABEL: Record<Engine, string> = { sarvam: "Live · Sarvam", manual: "Typed note", fake: "Demo" };

export function EngineBadge({ engine }: { engine: Engine }) {
  return <Badge variant="outline">{ENGINE_LABEL[engine]}</Badge>;
}

export function StatusBadge({ status }: { status: TranscriptSummary["status"] }) {
  return status === "recording" ? <Badge variant="destructive">Recording</Badge> : null;
}

export function EditedBadge({ edited }: { edited: boolean }) {
  return edited ? <Badge variant="secondary">Edited</Badge> : null;
}

/** Share of Hindi words among Hindi+English words. */
export function HindiShare({ ratio }: { ratio: number | null }) {
  if (ratio === null) return null;
  const hi = Math.round(ratio * 100);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Hindi / English words">
      <span className="flex h-1.5 w-10 overflow-hidden rounded-full bg-sky-500/70" aria-hidden>
        <span className="h-full bg-orange-500" style={{ width: `${hi}%` }} />
      </span>
      {hi}% Hindi
    </span>
  );
}

export function formatDuration(ms: number | null): string | null {
  if (ms === null) return null;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function formatWhen(iso: string): string {
  return dateFmt.format(new Date(iso));
}
