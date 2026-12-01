import type { Metadata } from "next";

import { HistoryView } from "@/widgets/history-view";

export const metadata: Metadata = { title: "History · Hinglish Live Transcribe" };

export default function HistoryPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <HistoryView />
    </main>
  );
}
