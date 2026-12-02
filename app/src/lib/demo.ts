/** Demo mode is opt-in and intentionally fails closed around YouTube actions. */
import type { QueueEntry } from "./queue.ts";

export const DEMO_MODE = process.env.DEMO_MODE === "true";

export const DEMO_FILES = [
  {
    name: "sample-coastline.mp4",
    path: "/demo/sample-coastline.mp4",
    addedAt: "2026-01-15T10:30:00.000Z",
    hasMeta: true,
  },
  {
    name: "sample-wildlife.mp4",
    path: "/demo/sample-wildlife.mp4",
    addedAt: "2026-01-14T08:00:00.000Z",
    hasMeta: false,
  },
];

function sampleQueueEntry(
  id: string,
  fileName: string,
  title: string,
  status: "queued" | "paused",
  queuedAt: string,
): QueueEntry {
  return {
    id,
    filePath: `/demo/${fileName}`,
    fileName,
    queuedAt,
    scheduledUploadAt: null,
    title,
    description: "Sample queue item for testing the interface.",
    tags: ["demo", "sample"],
    categoryId: "22",
    privacyStatus: "private",
    publishAt: null,
    audience: "general",
    selfDeclaredMadeForKids: false,
    ageRestricted: false,
    language: "en",
    thumbnailPath: null,
    captionPath: null,
    captionLanguage: null,
    status,
    youtubeVideoId: null,
    errorMessage: null,
    uploadStartedAt: null,
    uploadFinishedAt: null,
    bytesUploaded: null,
    totalBytes: null,
  };
}

const demoQueue: QueueEntry[] = [
  sampleQueueEntry(
    "demo-coastline",
    "sample-coastline.mp4",
    "A Quiet Coastline",
    "queued",
    "2026-01-15T10:35:00.000Z",
  ),
  sampleQueueEntry(
    "demo-wildlife",
    "sample-wildlife.mp4",
    "Wildlife in the Meadow",
    "paused",
    "2026-01-15T10:40:00.000Z",
  ),
];

const demoHistory: QueueEntry[] = [];

export function getDemoQueue(): QueueEntry[] {
  return demoQueue.map((entry) => ({ ...entry }));
}

export function getDemoHistory(): QueueEntry[] {
  return demoHistory.map((entry) => ({ ...entry }));
}

export function mutateDemoQueue(
  action: string,
  id?: string,
  ids?: string[],
): void {
  if (action === "reorder") {
    if (!ids) throw new Error("ids must be an array of queue entry IDs.");
    const pending = demoQueue.filter((entry) => entry.status === "queued" || entry.status === "paused");
    const expected = new Set(pending.map((entry) => entry.id));
    if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((entryId) => !expected.has(entryId))) {
      throw new Error("Order must include every pending queue entry exactly once");
    }
    const byId = new Map(pending.map((entry) => [entry.id, entry]));
    let index = 0;
    demoQueue.splice(0, demoQueue.length, ...demoQueue.map((entry) =>
      entry.status === "queued" || entry.status === "paused" ? byId.get(ids[index++])! : entry,
    ));
    return;
  }

  const entryIndex = demoQueue.findIndex((entry) => entry.id === id);
  if (entryIndex < 0) throw new Error(`Queue entry ${id} not found`);
  const entry = demoQueue[entryIndex];

  if (action === "pause" || action === "resume") {
    const expectedStatus = action === "pause" ? "queued" : "paused";
    if (entry.status !== expectedStatus) {
      throw new Error(`Queue entry ${id} cannot be ${action === "pause" ? "paused" : "resumed"}`);
    }
    entry.status = action === "pause" ? "paused" : "queued";
    return;
  }

  if (action === "cancel") {
    if (entry.status !== "queued" && entry.status !== "paused") {
      throw new Error("Only pending uploads can be cancelled");
    }
    demoQueue.splice(entryIndex, 1);
    demoHistory.unshift({
      ...entry,
      status: "cancelled",
      errorMessage: null,
      uploadFinishedAt: new Date().toISOString(),
    });
    return;
  }

  throw new Error("Unsupported queue action.");
}
