// app/src/middleware.ts
// This middleware checks if the user is authenticated (i.e., has valid tokens) before allowing access to protected routes. If not authenticated, it redirects the user to the setup page. It also allows certain public routes to be accessed without authentication.

import { defineMiddleware } from "astro:middleware";
import { hasTokens, hasClientSecret } from "./lib/auth.js";
import { DEMO_MODE } from "./lib/demo.ts";

// Routes that are always accessible regardless of auth state
const PUBLIC_PATHS = [
  "/setup",
  "/api/setup/credentials",
  "/api/auth/start",
  "/api/auth/callback",
  "/api/mount-config",
  "/api/config/public-url",
];

// Define the middleware function to check authentication
export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname;

  // Demo mode skips OAuth and refuses routes that could connect to YouTube.
  if (DEMO_MODE) {
    if (["/api/auth/start", "/api/auth/callback", "/api/setup/credentials", "/api/youtube-meta"].includes(pathname)) {
      return new Response(JSON.stringify({ error: "Unavailable in demo mode." }), {
        status: 403,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    return next();
  }

  // Always allow public paths through
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return next();
  }

  // Redirect to setup if not authenticated
  if (!hasClientSecret() || !hasTokens()) {
    return new Response(null, { status: 302, headers: { Location: "/setup" } });
  }

  return next();
});
