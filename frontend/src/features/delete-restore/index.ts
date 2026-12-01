"use client";

import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { transcriptKeys, type TranscriptSummary } from "@/entities/transcript";
import { api, unwrap, type Schemas } from "@/shared/api/client";

type ListPage = Schemas["PageOut"];
type Lists = [readonly unknown[], InfiniteData<ListPage> | undefined][];

const UNDO_MS = 5_000;

function removeFromLists(qc: QueryClient, id: string): Lists {
  const snapshot = qc.getQueriesData<InfiniteData<ListPage>>({ queryKey: transcriptKeys.lists() });
  qc.setQueriesData<InfiniteData<ListPage>>({ queryKey: transcriptKeys.lists() }, (data) =>
    data && { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== id) })) },
  );
  return snapshot;
}

async function restore(qc: QueryClient, id: string, title: string) {
  try {
    await unwrap(api.POST("/api/v1/transcripts/{transcript_id}:restore", { params: { path: { transcript_id: id } } }));
    toast.success(`Restored “${title}”`);
  } catch {
    toast.error("Couldn't restore it. Please try again in a moment.");
  } finally {
    await qc.invalidateQueries({ queryKey: transcriptKeys.all });
  }
}

/**
 * Soft delete with optimistic removal and a 5-second Undo toast (FR-3 Delete).
 * The row disappears immediately; a failure puts it back.
 */
export function useDeleteTranscript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: Pick<TranscriptSummary, "id" | "title">) => {
      await unwrap(api.DELETE("/api/v1/transcripts/{transcript_id}", { params: { path: { transcript_id: t.id } } }));
      return t;
    },
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: transcriptKeys.lists() });
      return { snapshot: removeFromLists(qc, t.id) };
    },
    onError: (_err, _t, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      toast.error("Couldn't delete it. Please try again.");
    },
    onSuccess: (t) => {
      qc.removeQueries({ queryKey: transcriptKeys.detail(t.id) });
      toast(`Deleted “${t.title}”`, {
        duration: UNDO_MS,
        action: { label: "Undo", onClick: () => void restore(qc, t.id, t.title) },
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: transcriptKeys.lists() }),
  });
}

/** Permanent delete: no undo, so callers confirm first. */
export function useHardDeleteTranscript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: Pick<TranscriptSummary, "id" | "title">) => {
      await unwrap(
        api.DELETE("/api/v1/transcripts/{transcript_id}", {
          params: { path: { transcript_id: t.id }, query: { hard: true } },
        }),
      );
      return t;
    },
    onSuccess: (t) => {
      removeFromLists(qc, t.id);
      qc.removeQueries({ queryKey: transcriptKeys.detail(t.id) });
      toast(`Permanently deleted “${t.title}”`);
    },
    onError: () => toast.error("Couldn't delete it. Please try again."),
    onSettled: () => qc.invalidateQueries({ queryKey: transcriptKeys.lists() }),
  });
}
