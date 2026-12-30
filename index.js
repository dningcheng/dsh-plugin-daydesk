import serverModule from "./listener.cjs";
import path from "node:path";
import os from "node:os";
import { vault } from "./vault.js";

import { media, limit } from "./http.js";
import { hostRequest } from "./http-host.js";
export const inject = ["connection"];

function reply(result, status = 200) {
  return Response.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function apply(ctx) {
  const server = serverModule.listener();
  const db = vault(
    path.join(process.env.DSH_PROFILE_DIR || os.homedir(), ".daydesk"),
    server,
  );
  ctx.effect(() => {
    // The shared API channel admits owner requests before dispatching exact
    // Fetch routes. No transport-specific peer or socket fields are needed.
    const dispose = ctx.connection.fetch.register({
      path: "/api/daydesk/v3",
      methods: ["POST"],
      requestBody: "streaming",
      async fetch(request) {
        try {
          const api = request.headers.get("content-type") === media;
          const max = api ? limit + 65540 : 17 * 1024 * 1024;
          const chunks = [];
          let size = 0;
          if (!request.body) return reply({ error: "invalid" }, 400);
          for await (const chunk of request.body) {
            size += chunk.byteLength;
            if (size > max)
              return reply({ error: api ? "httpLarge" : "large" }, 413);
            chunks.push(chunk);
          }
          if (api) {
            // Never wait for remote I/O inside the vault write queue.
            const result = await hostRequest(
              Buffer.concat(chunks),
              db,
              request.signal,
              request.headers.get("host"),
            );
            return reply(result, result.error ? 400 : 200);
          }
          const input = JSON.parse(Buffer.concat(chunks).toString());
          return reply(await db.run(input));
        } catch (e) {
          return reply(
            { error: e.reason || (e.code === "EEXIST" ? "exists" : "storage") },
            400,
          );
        }
      },
    });
    return async () => {
      try {
        await dispose();
      } finally {
        db.clear();
        server.dispose();
      }
    };
  });
}
