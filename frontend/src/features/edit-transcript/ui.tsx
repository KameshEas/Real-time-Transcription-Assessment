"use client";

import { Check, Pencil, X } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

interface InlineEditProps {
  value: string;
  label: string;
  multiline?: boolean;
  maxLength: number;
  /** Resolves on success; rejects with a message to show inline. */
  onSave(next: string): Promise<void>;
  /** What to render when not editing. */
  children: ReactNode;
  className?: string;
}

/**
 * Click the pencil (or press Enter on it) to edit in place. Enter saves (Ctrl/Cmd+Enter when multiline),
 * Escape cancels. Validation and conflict errors appear under the field and keep the draft.
 */
export function InlineEdit({ value, label, multiline, maxLength, onSave, children, className }: InlineEditProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errorId = useId();

  const cancel = () => {
    setDraft(null);
    setError(null);
  };

  const save = async () => {
    if (draft === null) return;
    const next = draft.trim();
    if (!next) {
      setError(`${label} can't be empty.`);
      return;
    }
    if (next === value) return cancel();
    setSaving(true);
    try {
      await onSave(next);
      cancel();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancel();
    if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save();
    }
  };

  if (draft === null) {
    return (
      <div className={cn("group flex items-start gap-2", className)}>
        <div className="min-w-0 flex-1">{children}</div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setDraft(value)}
          aria-label={`Edit ${label.toLowerCase()}`}
        >
          <Pencil />
        </Button>
      </div>
    );
  }

  const field = {
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown,
    maxLength,
    autoFocus: true,
    disabled: saving,
    "aria-label": label,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-start gap-2">
        {multiline ? <Textarea {...field} rows={3} className="flex-1" /> : <Input {...field} className="flex-1" />}
        <Button size="icon-sm" onClick={() => void save()} disabled={saving} aria-label="Save">
          <Check />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={cancel} disabled={saving} aria-label="Cancel">
          <X />
        </Button>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {multiline ? "Ctrl+Enter to save" : "Enter to save"} · Esc to cancel
        </p>
      )}
    </div>
  );
}
