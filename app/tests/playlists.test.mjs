import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const root = await mkdtemp(path.join(os.tmpdir(), "docker-yt-playlist-tests-"));
const dataDir = path.join(root, "data");
const authDir = path.join(root, "auth");
const videosDir = path.join(root, "videos");
process.env.DATA_DIR = dataDir;
process.env.AUTH_DIR = authDir;
process.env.VIDEOS_DIR = videosDir;
await Promise.all([
  mkdir(dataDir, { recursive: true }),
  mkdir(authDir),
  mkdir(videosDir),
]);

const queue = await import("../src/lib/queue.ts");
const enqueueApi = await import("../src/pages/api/enqueue.ts");
const playlistsApi = await import("../src/pages/api/playlists.ts");
const { assignVideoToPlaylist } = await import("../src/lib/uploader.ts");

before(async () => queue.ensureDataDir());
after(async () => rm(root, { recursive: true, force: true }));

test("enqueue stores the selected playlist with the queued video", async () => {
  const videoPath = path.join(videosDir, "playlist-video.mp4");
  await writeFile(videoPath, "video");
  const form = new FormData();
  form.set("fileName", "playlist-video.mp4");
  form.set("title", "Playlist video");
  form.set("playlistId", "PL_channel_playlist");

  const response = await enqueueApi.POST({
    request: new Request("http://localhost/api/enqueue", {
      method: "POST",
      body: form,
    }),
  });

  assert.equal(response.status, 202);
  assert.equal((await queue.getQueue())[0].playlistId, "PL_channel_playlist");
});

test("playlist retrieval requests every page and maps playlist IDs and titles", async () => {
  const requests = [];
  const pages = [
    {
      data: {
        items: [
          { id: "PL_one", snippet: { title: "First" } },
          { snippet: {} },
        ],
        nextPageToken: "next",
      },
    },
    { data: { items: [{ id: "PL_two", snippet: {} }] } },
  ];
  const playlists = await playlistsApi.listChannelPlaylists({
    playlists: {
      list: async (params) => {
        requests.push(params);
        return pages.shift();
      },
    },
  });

  assert.deepEqual(playlists, [
    { id: "PL_one", title: "First" },
    { id: "PL_two", title: "Untitled playlist" },
  ]);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].mine, true);
  assert.equal(requests[1].pageToken, "next");
});

test("playlist assignment inserts the uploaded video into the selected playlist", async () => {
  let request;
  await assignVideoToPlaylist(
    {
      playlistItems: {
        insert: async (params) => {
          request = params;
        },
      },
    },
    "youtube-video-id",
    "PL_selected",
  );

  assert.deepEqual(request, {
    part: ["snippet"],
    requestBody: {
      snippet: {
        playlistId: "PL_selected",
        resourceId: { kind: "youtube#video", videoId: "youtube-video-id" },
      },
    },
  });
});
