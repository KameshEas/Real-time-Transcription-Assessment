"use client";

import { Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { Engine, TranscriptFilters } from "@/entities/transcript";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

const SEARCH_DEBOUNCE_MS = 300;

interface Props {
  value: TranscriptFilters;
  onChange(next: TranscriptFilters): void;
}

/** Full-text search (debounced), engine and date filters for History. */
export function TranscriptFiltersBar({ value, onChange }: Props) {
  const [q, setQ] = useState(value.q ?? "");

  useEffect(() => {
    const id = setTimeout(() => {
      if ((value.q ?? "") !== q.trim()) onChange({ ...value, q: q.trim() || undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [q, value, onChange]);

  const active = Boolean(value.q || value.engine || value.from || value.to);
  const selectClass = "h-8 rounded-lg border bg-background px-2 text-sm";

  return (
    <div className="flex flex-wrap items-end gap-3" role="search">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Search transcripts</span>
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search titles and text…"
          className="pl-8"
          maxLength={200}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Source
        <select
          className={selectClass}
          value={value.engine ?? ""}
          onChange={(e) => onChange({ ...value, engine: (e.target.value || undefined) as Engine | undefined })}
        >
          <option value="">All</option>
          <option value="sarvam">Live recordings</option>
          <option value="manual">Typed notes</option>
          <option value="fake">Demo</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        From
        <input
          type="date"
          className={selectClass}
          value={value.from ?? ""}
          max={value.to}
          onChange={(e) => onChange({ ...value, from: e.target.value || undefined })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        To
        <input
          type="date"
          className={selectClass}
          value={value.to ?? ""}
          min={value.from}
          onChange={(e) => onChange({ ...value, to: e.target.value || undefined })}
        />
      </label>
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            onChange({});
          }}
        >
          <X />
          Clear
        </Button>
      )}
    </div>
  );
}
