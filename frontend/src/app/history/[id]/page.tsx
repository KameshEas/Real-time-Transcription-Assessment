import type { Metadata } from "next";
import { Suspense } from "react";

import { TranscriptViewer } from "@/widgets/transcript-viewer";

export const metadata: Metadata = { title: "Transcript · Hinglish Live Transcribe" };

// Ids are runtime data (Cache Components): read them inside Suspense so the page shell still prerenders.
export default function TranscriptPage({ params }: PageProps<"/history/[id]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        {params.then(({ id }) => (
          <TranscriptViewer id={id} />
        ))}
      </Suspense>
    </main>
  );
}
