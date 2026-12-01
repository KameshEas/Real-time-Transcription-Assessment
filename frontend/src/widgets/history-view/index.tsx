"use client";

import { Loader2, Mic, RotateCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";

import {
  EditedBadge,
  EngineBadge,
  formatDuration,
  formatWhen,
  HindiShare,
  StatusBadge,
  useTranscriptList,
  type TranscriptFilters,
  type TranscriptSummary,
} from "@/entities/transcript";
import { NewNoteButton } from "@/features/create-note";
import { useDeleteTranscript } from "@/features/delete-restore";
import { TranscriptFiltersBar } from "@/features/search-filter";
import { Button } from "@/shared/ui/button";

export function HistoryView() {
  const [filters, setFilters] = useState<TranscriptFilters>({});
  const onFilters = useCallback((f: TranscriptFilters) => setFilters(f), []);
  const list = useTranscriptList(filters);
  const remove = useDeleteTranscript();

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(filters.q || filters.engine || filters.from || filters.to);

  return (
    <section className="space-y-6" aria-labelledby="history-heading">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="history-heading" className="text-2xl font-semibold tracking-tight">
          History
        </h1>
        <div className="flex gap-2">
          <NewNoteButton />
          <Button nativeButton={false} render={<Link href="/record" />}>
            <Mic />
            Record
          </Button>
        </div>
      </header>

      <TranscriptFiltersBar value={filters} onChange={onFilters} />

      {list.isPending ? (
        <ListSkeleton />
      ) : list.isError ? (
        <div role="alert" className="rounded-xl border border-destructive/30 p-6 text-sm">
          <p className="font-medium">Couldn&apos;t load your transcripts.</p>
          <p className="mt-1 text-muted-foreground">{list.error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void list.refetch()}>
            <RotateCw />
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState filtered={filtered} onClear={() => setFilters({})} />
      ) : (
        <>
          <ul className="divide-y rounded-xl border" aria-busy={list.isFetching}>
            {items.map((t) => (
              <TranscriptRow key={t.id} t={t} onDelete={() => remove.mutate(t)} />
            ))}
          </ul>
          {list.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
              >
                {list.isFetchingNextPage && <Loader2 className="animate-spin" />}
                Load more
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function TranscriptRow({ t, onDelete }: { t: TranscriptSummary; onDelete(): void }) {
  const duration = formatDuration(t.duration_ms);
  return (
    <li className="group relative flex gap-4 p-4 hover:bg-muted/40">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/history/${t.id}`}
            className="truncate font-medium after:absolute after:inset-0 focus-visible:underline"
          >
            {t.title}
          </Link>
          <StatusBadge status={t.status} />
          <EditedBadge edited={t.edited} />
        </div>
        {t.preview && <p className="line-clamp-2 text-sm text-muted-foreground">{t.preview}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <time dateTime={t.created_at}>{formatWhen(t.created_at)}</time>
          <EngineBadge engine={t.engine} />
          {duration && <span>{duration}</span>}
          <span>
            {t.segment_count} {t.segment_count === 1 ? "segment" : "segments"}
          </span>
          <HindiShare ratio={t.hindi_ratio} />
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="relative z-10 self-center text-muted-foreground hover:text-destructive"
        onClick={onDelete}
        aria-label={`Delete “${t.title}”`}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function ListSkeleton() {
  return (
    <ul className="divide-y rounded-xl border" aria-busy="true" aria-label="Loading transcripts">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="space-y-2 p-4">
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/4 animate-pulse rounded bg-muted" />
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ filtered, onClear }: { filtered: boolean; onClear(): void }) {
  if (filtered) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">No transcripts match these filters.</p>
        <Button variant="link" onClick={onClear}>
          Clear filters
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      <p className="font-medium">No transcripts yet</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Record a conversation in Hindi, English or both, or paste text as a note.
      </p>
      <Button className="mt-4" nativeButton={false} render={<Link href="/record" />}>
        <Mic />
        Start recording
      </Button>
    </div>
  );
}
