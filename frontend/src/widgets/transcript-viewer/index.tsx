"use client";

import { ArrowLeft, Download, Languages, RotateCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { segmentLang } from "@/entities/segment";
import {
  EditedBadge,
  EngineBadge,
  formatDuration,
  formatWhen,
  HindiShare,
  StatusBadge,
  useTranscript,
  type Segment,
  type Transcript,
} from "@/entities/transcript";
import { useDeleteTranscript, useHardDeleteTranscript } from "@/features/delete-restore";
import { InlineEdit, saveErrorMessage, useEditSegment, useRenameTranscript } from "@/features/edit-transcript";
import { ApiError } from "@/shared/api/client";
import { API_URL } from "@/shared/config/env";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

export function TranscriptViewer({ id }: { id: string }) {
  const query = useTranscript(id);

  if (query.isPending) return <ViewerSkeleton />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div role="alert" className="space-y-3 rounded-xl border p-8 text-center">
        <p className="font-medium">{notFound ? "This transcript doesn't exist or was deleted." : "Couldn't load it."}</p>
        {!notFound && <p className="text-sm text-muted-foreground">{query.error.message}</p>}
        <div className="flex justify-center gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href="/history" />}>
            <ArrowLeft />
            Back to History
          </Button>
          {!notFound && (
            <Button variant="outline" onClick={() => void query.refetch()}>
              <RotateCw />
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }
  return <Loaded t={query.data} />;
}

function Loaded({ t }: { t: Transcript }) {
  const router = useRouter();
  const rename = useRenameTranscript();
  const editSegment = useEditSegment();
  const softDelete = useDeleteTranscript();
  const hardDelete = useHardDeleteTranscript();
  const [showLangs, setShowLangs] = useState(false);
  const [confirmHard, setConfirmHard] = useState(false);
  const duration = formatDuration(t.duration_ms);

  const save = async (run: () => Promise<unknown>, field: "title" | "text") => {
    try {
      await run();
    } catch (err) {
      throw new Error(saveErrorMessage(err, field));
    }
  };

  return (
    <article className="space-y-8">
      <Link href="/history" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" />
        History
      </Link>

      <header className="space-y-3">
        <InlineEdit
          value={t.title}
          label="Title"
          maxLength={200}
          onSave={(title) => save(() => rename.mutateAsync({ id: t.id, title, version: t.version }), "title")}
        >
          <h1 className="text-2xl font-semibold tracking-tight break-words">{t.title}</h1>
        </InlineEdit>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <time dateTime={t.created_at}>{formatWhen(t.created_at)}</time>
          <EngineBadge engine={t.engine} />
          <StatusBadge status={t.status} />
          <EditedBadge edited={t.edited} />
          {duration && <span>{duration}</span>}
          <HindiShare ratio={t.hindi_ratio} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={`${API_URL}/api/v1/transcripts/${t.id}/export?format=txt`} download />}
          >
            <Download />
            Export .txt
          </Button>
          <Button variant="outline" size="sm" aria-pressed={showLangs} onClick={() => setShowLangs((v) => !v)}>
            <Languages />
            {showLangs ? "Hide word languages" : "Show word languages"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => softDelete.mutate(t, { onSuccess: () => router.push("/history") })}
            disabled={softDelete.isPending}
          >
            <Trash2 />
            Delete
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setConfirmHard(true)}>
            Delete permanently
          </Button>
        </div>
        {showLangs && (
          <p className="flex gap-4 text-xs text-muted-foreground">
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-orange-500" aria-hidden />
              Hindi
            </span>
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-sky-500" aria-hidden />
              English
            </span>
          </p>
        )}
      </header>

      {t.segments.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {t.status === "recording" ? "Recording in progress. Sentences appear here as they're saved." : "No speech was captured."}
        </p>
      ) : (
        <ol className="space-y-4">
          {t.segments.map((s) => (
            <li key={s.seq} className="flex gap-3">
              <span className="mt-1 w-6 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
                {s.seq}
              </span>
              <InlineEdit
                className="flex-1"
                value={s.text}
                label="Segment text"
                multiline
                maxLength={5000}
                onSave={(text) =>
                  save(() => editSegment.mutateAsync({ id: t.id, seq: s.seq, text, version: t.version }), "text")
                }
              >
                <div className="space-y-1">
                  <p lang={segmentLang(s.text, s.language)} className="text-lg leading-relaxed">
                    {showLangs ? <TaggedText segment={s} /> : s.text}
                  </p>
                  <SegmentLanguageBadge segment={s} />
                </div>
              </InlineEdit>
            </li>
          ))}
        </ol>
      )}

      <Dialog open={confirmHard} onOpenChange={setConfirmHard}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete permanently?</DialogTitle>
            <DialogDescription>
              “{t.title}” and all its segments will be removed for good. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmHard(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={hardDelete.isPending}
              onClick={() => hardDelete.mutate(t, { onSuccess: () => router.push("/history") })}
            >
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}

const EDGE_PUNCT = /^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu;

/** Original text, with each word coloured by its stored language tag (punctuation and spacing kept). */
function TaggedText({ segment }: { segment: Segment }) {
  const tags = segment.words;
  let i = 0;
  return (
    <>
      {segment.text.split(/(\s+)/).map((tok, k) => {
        const word = tok.replace(EDGE_PUNCT, "");
        const tag = word && tags[i]?.w === word ? tags[i++] : undefined;
        if (!tag || tag.lang === "other") return <span key={k}>{tok}</span>;
        return (
          <span
            key={k}
            className={cn(
              "underline decoration-2 underline-offset-4",
              tag.lang === "hi" ? "decoration-orange-500" : "decoration-sky-500",
            )}
          >
            {tok}
          </span>
        );
      })}
    </>
  );
}

function SegmentLanguageBadge({ segment }: { segment: Segment }) {
  const hi = segment.words.filter((w) => w.lang === "hi").length;
  const en = segment.words.filter((w) => w.lang === "en").length;
  if (hi + en === 0) return null;
  const label = en === 0 ? "Hindi" : hi === 0 ? "English" : `Mixed · ${Math.round((hi / (hi + en)) * 100)}% Hindi`;
  return (
    <Badge variant="secondary" className="font-normal">
      {label}
    </Badge>
  );
}

function ViewerSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading transcript">
      <div className="h-7 w-1/2 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="h-5 w-full animate-pulse rounded bg-muted" />
      ))}
    </div>
  );
}
