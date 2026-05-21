import { createServer } from "node:http";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { hostname } from "node:os";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { libcurlPath } from "@mercuryworkshop/libcurl-transport";
import { baremuxPath } from "@mercuryworkshop/bare-mux/node";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Serve files from the repo root (parent of this server directory)
const rootPath = join(__dirname, "..");

logging.set_level(logging.NONE);
Object.assign(wisp.options, {
  allow_udp_streams: false,
  dns_servers: ["1.1.1.3", "1.0.0.3"],
});

const fastify = Fastify({
  serverFactory: (handler) => {
    return createServer()
      .on("request", (req, res) => {
        // COOP/COEP are required for SharedArrayBuffer (Scramjet WASM)
        // Only set on proxy pages to avoid breaking cross-origin game assets
        const isProxyPage = req.url && (
          req.url.includes("v183") ||
          req.url === "/" ||
          req.url === ""
        );
        if (isProxyPage) {
          res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
          res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        }
        res.setHeader("Access-Control-Allow-Origin", "*");
        handler(req, res);
      })
      .on("upgrade", (req, socket, head) => {
        if (req.url && req.url.endsWith("/wisp/")) {
          wisp.routeRequest(req, socket, head);
        } else {
          socket.end();
        }
      });
  },
});

// Serve site root files
fastify.register(fastifyStatic, {
  root: rootPath,
  decorateReply: true,
});

// Serve Scramjet dist at /scram/
fastify.register(fastifyStatic, {
  root: scramjetPath,
  prefix: "/scram/",
  decorateReply: false,
});

// Serve libcurl transport at /libcurl/
fastify.register(fastifyStatic, {
  root: libcurlPath,
  prefix: "/libcurl/",
  decorateReply: false,
});

// Serve bare-mux at /baremux/
fastify.register(fastifyStatic, {
  root: baremuxPath,
  prefix: "/baremux/",
  decorateReply: false,
});

fastify.setNotFoundHandler((_req, reply) => {
  reply.code(404).type("text/html").send("<h1>404 Not Found</h1>");
});

fastify.server.on("listening", () => {
  const addr = fastify.server.address();
  console.log("=== NGG Scramjet Server ===");
  console.log(`  Site:     http://localhost:${addr.port}`);
  console.log(`  WISP WS:  ws://localhost:${addr.port}/wisp/`);
  console.log(`  External: http://${hostname()}:${addr.port}`);
});

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

function shutdown() {
  console.log("Shutting down...");
  fastify.close();
  process.exit(0);
}

const port = parseInt(process.env.PORT || "8080");
fastify.listen({ port, host: "0.0.0.0" });
