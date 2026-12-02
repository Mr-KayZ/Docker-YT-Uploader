// app/src/pages/api/files.ts
// GET /api/files - list video files available in /uploads

import type { APIRoute } from "astro";
import { getWatchedFiles, isWatcherReady } from "../../lib/watcher.ts";
import { DEMO_FILES, DEMO_MODE } from "../../lib/demo.ts";

export const GET: APIRoute = () => {
  if (DEMO_MODE) {
    return new Response(JSON.stringify({ ready: true, files: DEMO_FILES }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return new Response(
    JSON.stringify({
      ready: isWatcherReady(),
      files: getWatchedFiles(),
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
};
