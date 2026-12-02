// GET /api/playlists - return playlists owned by the authenticated channel.
import type { APIRoute } from "astro";
import { google } from "googleapis";
import { getAuthenticatedClient } from "../../lib/auth.ts";

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export async function listChannelPlaylists(youtube: any) {
  const playlists: Array<{ id: string; title: string }> = [];
  let pageToken: string | undefined;

  do {
    const response = await youtube.playlists.list({
      part: ["snippet"],
      mine: true,
      maxResults: 50,
      ...(pageToken ? { pageToken } : {}),
    });
    for (const playlist of response.data.items ?? []) {
      if (playlist.id) {
        playlists.push({
          id: playlist.id,
          title: playlist.snippet?.title ?? "Untitled playlist",
        });
      }
    }
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return playlists;
}

export const GET: APIRoute = async () => {
  try {
    const auth = await getAuthenticatedClient();
    const youtube = google.youtube({ version: "v3", auth });
    return json({ playlists: await listChannelPlaylists(youtube) });
  } catch (err: any) {
    console.error("[playlists API] Failed to fetch playlists:", err);
    return json({ error: err?.message ?? "Failed to fetch playlists." }, 500);
  }
};
