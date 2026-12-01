"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ifMatch, transcriptKeys, type Transcript } from "@/entities/transcript";
import { ApiError, api, unwrap } from "@/shared/api/client";

/** A save that lost a race: the server already has a newer version. */
export const isConflict = (err: unknown) => err instanceof ApiError && err.status === 412;

function useSaved() {
  const qc = useQueryClient();
  return {
    onSuccess: (t: Transcript) => {
      qc.setQueryData(transcriptKeys.detail(t.id), t);
      void qc.invalidateQueries({ queryKey: transcriptKeys.lists() });
    },
    onError: (err: unknown, vars: { id: string }) => {
      // Someone else changed it: load their version so the next edit starts from current data.
      if (isConflict(err)) void qc.invalidateQueries({ queryKey: transcriptKeys.detail(vars.id) });
    },
  };
}

export function useRenameTranscript() {
  const handlers = useSaved();
  return useMutation({
    mutationFn: async (v: { id: string; title: string; version: number }) => {
      const { data } = await unwrap(
        api.PATCH("/api/v1/transcripts/{transcript_id}", {
          params: { path: { transcript_id: v.id }, header: { "if-match": ifMatch(v.version) } },
          body: { title: v.title },
        }),
      );
      return data;
    },
    ...handlers,
  });
}

export function useEditSegment() {
  const handlers = useSaved();
  return useMutation({
    mutationFn: async (v: { id: string; seq: number; text: string; version: number }) => {
      const { data } = await unwrap(
        api.PATCH("/api/v1/transcripts/{transcript_id}/segments/{seq}", {
          params: { path: { transcript_id: v.id, seq: v.seq }, header: { "if-match": ifMatch(v.version) } },
          body: { text: v.text },
        }),
      );
      return data;
    },
    ...handlers,
  });
}

/** One user-facing sentence for a failed save. */
export function saveErrorMessage(err: unknown, field: "title" | "text"): string {
  if (isConflict(err)) return "This transcript changed elsewhere. We loaded the latest version; please redo your edit.";
  if (err instanceof ApiError) return err.fieldError(field) ?? err.message;
  return "Couldn't save. Please try again.";
}
