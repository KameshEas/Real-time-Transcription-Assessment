import type { Metadata } from "next";

import { RecorderPanel } from "@/widgets/recorder-panel";

export const metadata: Metadata = { title: "Record · Hinglish Live Transcribe" };

export default function RecordPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Live transcription</h1>
        <p className="text-sm text-muted-foreground">
          Press <kbd className="rounded border px-1 font-mono text-xs">Space</kbd> to start or stop.
        </p>
      </header>
      <RecorderPanel />
    </main>
  );
}
