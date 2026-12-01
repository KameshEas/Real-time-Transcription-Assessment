"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FilePlus2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { transcriptKeys } from "@/entities/transcript";
import { ApiError, api, unwrap } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

const MAX_TEXT = 100_000;

/** FR-3 Create (b): a transcript from pasted text (engine = manual). */
export function NewNoteButton() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  // One key per dialog opening: a double-click or network retry can't create two notes.
  const idempotencyKey = useRef<string | null>(null);
  const qc = useQueryClient();
  const router = useRouter();
  const ids = { title: useId(), text: useId(), error: useId() };

  const create = useMutation({
    mutationFn: async () => {
      const { data } = await unwrap(
        api.POST("/api/v1/transcripts", {
          params: { header: { "idempotency-key": idempotencyKey.current ?? undefined } },
          body: { text, title: title.trim() || null },
        }),
      );
      return data;
    },
    onSuccess: (t) => {
      qc.setQueryData(transcriptKeys.detail(t.id), t);
      void qc.invalidateQueries({ queryKey: transcriptKeys.lists() });
      toast.success("Note saved");
      reset(false);
      router.push(`/history/${t.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const field = err.problem.errors?.[0]?.field;
        setError({ field, message: err.problem.errors?.[0]?.message ?? err.message });
      } else setError({ message: "Couldn't save the note. Please try again." });
    },
  });

  function reset(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setTitle("");
      setText("");
      setError(null);
      idempotencyKey.current = null;
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError({ field: "text", message: "Paste or type some text first." });
    setError(null);
    create.mutate();
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          idempotencyKey.current = crypto.randomUUID(); // generated on open, never during render
          setOpen(true);
        }}
      >
        <FilePlus2 />
        New note
      </Button>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>New note</DialogTitle>
              <DialogDescription>Paste or type text. Each line becomes a segment you can edit later.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <label htmlFor={ids.title} className="text-sm font-medium">
                Title <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input
                id={ids.title}
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={error?.field === "title" || undefined}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={ids.text} className="text-sm font-medium">
                Text
              </label>
              <Textarea
                id={ids.text}
                value={text}
                rows={8}
                maxLength={MAX_TEXT}
                onChange={(e) => setText(e.target.value)}
                placeholder={"आज की meeting में हम budget discuss करेंगे\nKal client ko update bhejna hai"}
                aria-invalid={error?.field === "text" || undefined}
                aria-describedby={error ? ids.error : undefined}
              />
            </div>
            {error && (
              <p id={ids.error} role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => reset(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Saving…" : "Save note"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
