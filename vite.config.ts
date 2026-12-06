/// <reference types="vitest/config" />
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import mxHandler from "./api/mx.ts";
import sendHandler from "./api/send.ts";

type Handler = (req: never, res: never) => Promise<void> | void;
const ROUTES: Record<string, Handler> = { mx: mxHandler as Handler, send: sendHandler as Handler };

// Serves the Vercel functions in api/ from `vite` and `vite preview`, so local dev matches production.
function vercelApi(): Plugin {
  const mount = (middlewares: Connect.Server) =>
    middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const name = url.pathname.match(/^\/api\/([a-z]+)$/)?.[1] ?? "";
      const handler = Object.hasOwn(ROUTES, name) ? ROUTES[name] : undefined;
      if (!handler) return next();
      let raw = "";
      for await (const chunk of req) raw += chunk;
      let body: unknown;
      try {
        body = raw ? JSON.parse(raw) : undefined;
      } catch {
        body = undefined;
      }
      const reply = Object.assign(res, {
        status(code: number) {
          res.statusCode = code;
          return reply;
        },
        json(data: unknown) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(data));
          return reply;
        },
      });
      await handler(Object.assign(req, { query: Object.fromEntries(url.searchParams), body }) as never, reply as never);
    });
  return {
    name: "vercel-api",
    configureServer: (server) => void mount(server.middlewares),
    configurePreviewServer: (server) => void mount(server.middlewares),
  };
}

export default defineConfig(({ mode }) => {
  // Make .env (SMTP_*, OWNER_EMAIL, SAFE_MODE) visible to the API handlers, as Vercel does.
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ""))) process.env[k] ??= v;
  return {
    plugins: [react(), vercelApi()],
    worker: { format: "es" },
    test: {
      globals: true,
      environment: "node",
      include: ["src/**/*.test.{ts,tsx}", "api/**/*.test.ts", "scripts/**/*.test.ts"],
      setupFiles: ["./src/test/setup.ts"],
    },
  };
});
