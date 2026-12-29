import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";

const { Bun } = globalThis;
const HOST = "127.0.0.1";
const PORT = 48721;
const ROOT_DIR = process.cwd();
const DIST_DIR = resolve(ROOT_DIR, "dist");
const ASSETS_DIR = resolve(ROOT_DIR, "assets");
const LOCALES_DIR = resolve(ROOT_DIR, "locales");
const LOCALES_PREFIX = "/locales/";
const BASE_URL = `http://${HOST}:${PORT}`;

const resolveSafe = (baseDir, relPath) => {
  const fullPath = resolve(baseDir, `.${relPath}`);
  if (fullPath !== baseDir && !fullPath.startsWith(baseDir + sep)) {
    return null;
  }
  return fullPath;
};

const findAssetFile = async pathname => {
  const normalized = pathname === "/" ? "/index.html" : pathname;
  const candidates = [resolveSafe(DIST_DIR, normalized)];

  if (normalized.startsWith(LOCALES_PREFIX)) {
    candidates.push(resolveSafe(LOCALES_DIR, normalized.slice(LOCALES_PREFIX.length - 1)));
  } else {
    candidates.push(resolveSafe(ASSETS_DIR, normalized));
  }

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const info = await stat(candidate).catch(() => null);
    if (info?.isFile()) {
      return Bun.file(candidate);
    }
  }
  return null;
};

const openBrowser = () => {
  spawn("rundll32", ["url.dll,FileProtocolHandler", BASE_URL], {
    detached: true,
    stdio: "ignore",
  }).unref();
};

try {
  Bun.serve({
    hostname: HOST,
    port: PORT,
    async fetch(req) {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url).pathname);
      } catch {
        return new Response("Bad Request", { status: 400 });
      }

      const file = await findAssetFile(pathname);
      if (!file) {
        return new Response("Not Found", { status: 404 });
      }

      const headers = { "Cache-Control": "no-cache" };
      if (file.type) {
        headers["Content-Type"] = file.type;
      }
      return new Response(file, { headers });
    },
  });

  console.log(`PokeRogue running at ${BASE_URL}`);
  openBrowser();
} catch (err) {
  if (err?.code === "EADDRINUSE") {
    openBrowser();
    process.exit(0);
  }
  throw err;
}
