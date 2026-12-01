"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { ApiError, api, unwrap } from "@/shared/api/client";

import { dayBounds, transcriptKeys, type TranscriptFilters } from "./model";

export const PAGE_SIZE = 20;

export function useTranscriptList(filters: TranscriptFilters) {
  return useInfiniteQuery({
    queryKey: transcriptKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { from, to } = dayBounds(filters);
      const { data } = await unwrap(
        api.GET("/api/v1/transcripts", {
          params: {
            query: {
              q: filters.q || undefined,
              engine: filters.engine,
              from,
              to,
              cursor: pageParam,
              limit: PAGE_SIZE,
            },
          },
          signal,
        }),
      );
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}

export function useTranscript(id: string) {
  return useQuery({
    queryKey: transcriptKeys.detail(id),
    queryFn: async ({ signal }) => {
      const { data } = await unwrap(
        api.GET("/api/v1/transcripts/{transcript_id}", { params: { path: { transcript_id: id } }, signal }),
      );
      return data;
    },
    retry: (count, err) => count < 2 && !(err instanceof ApiError && err.status === 404),
    // A transcript still being recorded grows: poll until it completes.
    refetchInterval: (q) => (q.state.data?.status === "recording" ? 3_000 : false),
  });
}
