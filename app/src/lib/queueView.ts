import type { QueueEntry } from "./queue.ts";

export function getPendingQueueEntries(entries: QueueEntry[]): QueueEntry[] {
  return entries.filter((entry) => entry.status === "queued" || entry.status === "paused");
}

export function getVisibleQueueEntries(entries: QueueEntry[]): QueueEntry[] {
  return [
    ...entries.filter((entry) => entry.status === "uploading"),
    ...getPendingQueueEntries(entries),
  ];
}

export function getFileStatusMap(
  queue: QueueEntry[],
  history: QueueEntry[],
): Map<string, { status: string; videoId: string | null }> {
  const result = new Map<string, { status: string; videoId: string | null }>();
  // History is newest-first. Apply it oldest-first so the newest history wins.
  for (const entry of [...history].reverse()) {
    result.set(entry.fileName, {
      status: entry.status,
      videoId: entry.youtubeVideoId ?? null,
    });
  }
  // An active queue entry always supersedes history for the same file.
  for (const entry of queue) {
    result.set(entry.fileName, {
      status: entry.status,
      videoId: entry.youtubeVideoId ?? null,
    });
  }
  return result;
}
