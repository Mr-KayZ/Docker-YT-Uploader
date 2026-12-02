import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { before, beforeEach, after } from "node:test";

const root = await mkdtemp(path.join(os.tmpdir(), "docker-yt-uploader-tests-"));
const dataDir = path.join(root, "data");
const authDir = path.join(root, "auth");
const videosDir = path.join(root, "videos");
process.env.DATA_DIR = dataDir;
process.env.AUTH_DIR = authDir;
process.env.VIDEOS_DIR = videosDir;
await Promise.all([mkdir(dataDir, { recursive: true }), mkdir(authDir), mkdir(videosDir)]);

const queue = await import("../src/lib/queue.ts");
const queueView = await import("../src/lib/queueView.ts");
const queueApi = await import("../src/pages/api/queue.ts");

function entry(id, status = "queued", extra = {}) {
  return {
    id,
    filePath: path.join(videosDir, `${id}.mp4`),
    fileName: `${id}.mp4`,
    queuedAt: new Date().toISOString(),
    scheduledUploadAt: null,
    title: `Video ${id}`,
    description: "",
    tags: [],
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
    ...extra,
  };
}

async function resetData() {
  await rm(dataDir, { recursive: true, force: true });
  await mkdir(dataDir, { recursive: true });
  await queue.ensureDataDir();
}

async function post(body) {
  const request = new Request("http://localhost/api/queue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return queueApi.POST({ request });
}

before(async () => queue.ensureDataDir());
beforeEach(resetData);
after(async () => rm(root, { recursive: true, force: true }));

test("pause and resume only allow valid pending state transitions", async () => {
  await queue.addToQueue(entry("a"));
  await queue.setQueueEntryPaused("a", true);
  assert.equal((await queue.getQueue())[0].status, "paused");
  await assert.rejects(queue.setQueueEntryPaused("a", true), /cannot be paused/);
  await queue.setQueueEntryPaused("a", false);
  assert.equal((await queue.getQueue())[0].status, "queued");
  await assert.rejects(queue.setQueueEntryPaused("missing", true), /not found/);
});

test("reorder changes only pending positions and preserves each entry's data", async () => {
  const entries = [entry("a"), entry("uploading", "uploading"), entry("b", "paused"), entry("c")];
  entries[2].scheduledUploadAt = new Date(Date.now() + 90_000).toISOString();
  await Promise.all(entries.map((item) => queue.addToQueue(item)));
  await queue.reorderQueue(["c", "b", "a"]);
  const result = await queue.getQueue();
  assert.deepEqual(result.map((item) => item.id), ["c", "uploading", "b", "a"]);
  assert.equal(result.find((item) => item.id === "b").status, "paused");
  assert.equal(result.find((item) => item.id === "b").scheduledUploadAt, entries[2].scheduledUploadAt);
  await assert.rejects(queue.reorderQueue(["a", "b"]), /every pending/);
  await assert.rejects(queue.reorderQueue(["a", "b", "b"]), /every pending/);
  await assert.rejects(queue.reorderQueue(["a", "b", "unknown"]), /every pending/);
});

test("cancel removes a pending entry and records cancelled history", async () => {
  await queue.addToQueue(entry("a", "paused"));
  await queue.cancelQueueEntry("a");
  assert.deepEqual(await queue.getQueue(), []);
  const [cancelled] = await queue.getHistory();
  assert.equal(cancelled.id, "a");
  assert.equal(cancelled.status, "cancelled");
  assert.ok(cancelled.uploadFinishedAt);
  await assert.rejects(queue.cancelQueueEntry("a"), /not found/);
  await queue.addToQueue(entry("uploading", "uploading"));
  await assert.rejects(queue.cancelQueueEntry("uploading"), /Only pending/);
});

test("failed history write leaves the active queue entry available", async () => {
  await queue.addToQueue(entry("a"));
  await mkdir(path.join(dataDir, "history.json"));
  await assert.rejects(queue.cancelQueueEntry("a"));
  assert.equal((await queue.getQueue())[0].id, "a");
});

test("claim, pause, and cancel serialize so only the first pending transition wins", async () => {
  const videoPath = path.join(videosDir, "race.mp4");
  await writeFile(videoPath, "video");
  const candidate = entry("race", "queued", { filePath: videoPath });
  await queue.addToQueue(candidate);
  assert.equal(await queue.claimQueueEntry("race", 5), true);
  await assert.rejects(queue.setQueueEntryPaused("race", true), /cannot be paused/);
  await assert.rejects(queue.cancelQueueEntry("race"), /Only pending/);

  await queue.addToQueue(entry("cancel-first"));
  await queue.cancelQueueEntry("cancel-first");
  assert.equal(await queue.claimQueueEntry("cancel-first", 0), false);

  await queue.addToQueue(entry("pause-first"));
  await queue.setQueueEntryPaused("pause-first", true);
  assert.equal(await queue.claimQueueEntry("pause-first", 0), false);
});

test("concurrent queue writes retain every added entry", async () => {
  await Promise.all(["a", "b", "c", "d"].map((id) => queue.addToQueue(entry(id))));
  assert.deepEqual((await queue.getQueue()).map((item) => item.id).sort(), ["a", "b", "c", "d"]);
});

test("uploader does not start an entry paused before its atomic claim", async () => {
  const videoPath = path.join(videosDir, "paused.mp4");
  await writeFile(videoPath, "video");
  const paused = entry("paused", "paused", { filePath: videoPath });
  await queue.addToQueue(paused);
  const { uploadEntry } = await import("../src/lib/uploader.ts");
  await uploadEntry(paused);
  assert.equal((await queue.getQueue())[0].status, "paused");
});

test("uploader records validation failures after claiming the entry", async () => {
  const invalid = entry("missing-file", "queued");
  await queue.addToQueue(invalid);
  const { uploadEntry } = await import("../src/lib/uploader.ts");
  await uploadEntry(invalid);
  assert.deepEqual(await queue.getQueue(), []);
  const [failed] = await queue.getHistory();
  assert.equal(failed.status, "failed");
  assert.match(failed.errorMessage, /Video file not found/);
});

test("queue API returns current data and validates actions and transitions", async () => {
  await queue.addToQueue(entry("a"));
  const getResponse = await queueApi.GET();
  assert.equal(getResponse.headers.get("cache-control"), "no-store");
  assert.equal((await getResponse.json()).queue[0].id, "a");

  assert.equal((await post("{")).status, 400);
  assert.equal((await post({ action: "unknown" })).status, 400);
  assert.equal((await post({ action: "pause", id: 55 })).status, 400);
  assert.equal((await post({ action: "cancel", id: "missing" })).status, 404);
  assert.equal((await post({ action: "pause", id: "a" })).status, 200);
  assert.equal((await post({ action: "pause", id: "a" })).status, 409);
  const reorder = await post({ action: "reorder", ids: ["invalid"] });
  assert.equal(reorder.status, 409);
  assert.equal((await post({ action: "resume", id: "a" })).status, 200);
  assert.equal((await post({ action: "cancel", id: "a" })).status, 200);
});

test("scheduler skips paused/future entries and respects order and concurrency", async () => {
  const calls = [];
  let releaseDispatches;
  const dispatchGate = new Promise((resolve) => { releaseDispatches = resolve; });
  await queue.addToQueue(entry("paused", "paused"));
  await queue.addToQueue(entry("later", "queued", { scheduledUploadAt: new Date(Date.now() + 60_000).toISOString() }));
  await queue.addToQueue(entry("ready", "queued"));
  await queue.addToQueue(entry("ready-second", "queued"));
  await queue.addToQueue(entry("ready-third", "queued"));
  const { startScheduler, stopScheduler } = await import("../src/lib/scheduler.ts");
  try {
    await startScheduler(async (item) => { calls.push(item.id); await dispatchGate; });
    for (let attempt = 0; attempt < 20 && calls.length < 2; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  } finally {
    stopScheduler();
    releaseDispatches();
  }
  assert.deepEqual(calls, ["ready", "ready-second"]);
});

test("queue view includes active/pending items and gives queue state precedence over history", () => {
  const queueEntries = [entry("uploading", "uploading"), entry("paused", "paused"), entry("queued")];
  const history = [
    entry("same-newer", "done", { fileName: "same.mp4", youtubeVideoId: "new" }),
    entry("same-older", "failed", { fileName: "same.mp4", youtubeVideoId: "old" }),
    entry("queued-history", "failed", { fileName: "queued.mp4" }),
  ];
  const statusMap = queueView.getFileStatusMap(
    [entry("active", "queued", { fileName: "queued.mp4" })],
    history,
  );
  assert.equal(statusMap.get("queued.mp4").status, "queued");
  assert.equal(statusMap.get("same.mp4").status, "done");
  assert.equal(statusMap.get("same.mp4").videoId, "new");
  assert.deepEqual(queueView.getPendingQueueEntries(queueEntries).map((item) => item.id), ["paused", "queued"]);
  assert.deepEqual(queueView.getVisibleQueueEntries(queueEntries).map((item) => item.id), ["uploading", "paused", "queued"]);
});
