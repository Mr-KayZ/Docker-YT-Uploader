import type { APIRoute } from "astro";
import {
  cancelQueueEntry,
  getQueue,
  reorderQueue,
  setQueueEntryPaused,
} from "../../lib/queue.ts";
import { DEMO_MODE, getDemoQueue, mutateDemoQueue } from "../../lib/demo.ts";

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export const GET: APIRoute = async () =>
  json({ queue: DEMO_MODE ? getDemoQueue() : await getQueue() });

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object") return json({ error: "Invalid request body." }, 400);

    if (DEMO_MODE) {
      if (body.action === "reorder") {
        if (!Array.isArray(body.ids) || !body.ids.every((id: unknown) => typeof id === "string")) {
          return json({ error: "ids must be an array of queue entry IDs." }, 400);
        }
        mutateDemoQueue(body.action, undefined, body.ids);
      } else if (["pause", "resume", "cancel"].includes(body.action) && typeof body.id === "string") {
        mutateDemoQueue(body.action, body.id);
      } else {
        return json({ error: "Unsupported queue action." }, 400);
      }
      return json({ queue: getDemoQueue() });
    }

    if (body.action === "reorder") {
      if (!Array.isArray(body.ids) || !body.ids.every((id: unknown) => typeof id === "string")) {
        return json({ error: "ids must be an array of queue entry IDs." }, 400);
      }
      await reorderQueue(body.ids);
    } else if (["pause", "resume", "cancel"].includes(body.action) && typeof body.id === "string") {
      if (body.action === "cancel") await cancelQueueEntry(body.id);
      else await setQueueEntryPaused(body.id, body.action === "pause");
    } else {
      return json({ error: "Unsupported queue action." }, 400);
    }

    return json({ queue: await getQueue() });
  } catch (err: any) {
    const message = err?.message ?? "Queue operation failed.";
    const status = err instanceof SyntaxError ? 400 : message.includes("not found") ? 404 : 409;
    return json({ error: message }, status);
  }
};
