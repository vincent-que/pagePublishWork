import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildManualGuide, PLATFORMS, validateProjectForPlatform } from "./platforms.mjs";
import { JsonStore } from "./store.mjs";
import {
  buildAuthUrl,
  createPkcePair,
  exchangeCodeForTokens,
  refreshAccessToken,
  uploadVideo,
  validateYouTubeConfig
} from "./youtube.mjs";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const rootDir = resolve(__dirname, "..");
const publicDir = join(rootDir, "public");
const store = new JsonStore(join(rootDir, "data", "db.json"));
const port = Number(process.env.PORT || 4317);
const oauthSessions = new Map();

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }

    await serveStatic(res, url.pathname === "/" ? "/index.html" : url.pathname);
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

server.listen(port, () => {
  console.log(`本地发布工具已启动：http://127.0.0.1:${port}`);
});

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/platforms") {
    sendJson(res, 200, { platforms: PLATFORMS });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/projects") {
    sendJson(res, 200, { projects: await store.listProjects() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/projects") {
    const input = await readJson(req);
    sendJson(res, 201, { project: await store.createProject(input) });
    return;
  }

  const projectMatch = url.pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (req.method === "PUT" && projectMatch) {
    const input = await readJson(req);
    const project = await store.updateProject(projectMatch[1], input);
    sendJson(res, project ? 200 : 404, project ? { project } : { error: "项目不存在" });
    return;
  }

  const manualMatch = url.pathname.match(/^\/api\/projects\/([^/]+)\/manual\/([^/]+)$/);
  if (req.method === "GET" && manualMatch) {
    const project = await store.getProject(manualMatch[1]);
    if (!project) {
      sendJson(res, 404, { error: "项目不存在" });
      return;
    }
    sendJson(res, 200, { guide: buildManualGuide(project, manualMatch[2]) });
    return;
  }

  const taskMatch = url.pathname.match(/^\/api\/projects\/([^/]+)\/tasks\/([^/]+)$/);
  if (req.method === "PATCH" && taskMatch) {
    const input = await readJson(req);
    const task = await store.updateTask(taskMatch[1], taskMatch[2], input);
    sendJson(res, task ? 200 : 404, task ? { task } : { error: "任务不存在" });
    return;
  }

  const metricsMatch = url.pathname.match(/^\/api\/projects\/([^/]+)\/metrics\/([^/]+)$/);
  if (req.method === "PATCH" && metricsMatch) {
    const input = await readJson(req);
    const metrics = await store.updateMetrics(metricsMatch[1], metricsMatch[2], input);
    sendJson(res, metrics ? 200 : 404, metrics ? { metrics } : { error: "项目不存在" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/settings") {
    const settings = await store.getSettings();
    sendJson(res, 200, {
      youtube: {
        clientId: settings.youtube.clientId,
        connected: Boolean(settings.youtube.tokens?.refresh_token || settings.youtube.tokens?.access_token)
      }
    });
    return;
  }

  if (req.method === "PUT" && url.pathname === "/api/settings/youtube") {
    const input = await readJson(req);
    const settings = await store.updateYouTubeSettings({
      clientId: input.clientId || "",
      clientSecret: input.clientSecret || ""
    });
    sendJson(res, 200, {
      youtube: {
        clientId: settings.clientId,
        connected: Boolean(settings.tokens)
      }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/youtube/auth") {
    const settings = await store.getSettings();
    const validation = validateYouTubeConfig(settings.youtube);
    if (!validation.ok) {
      sendJson(res, 400, { error: validation.errors.join("；") });
      return;
    }

    const { verifier, challenge } = createPkcePair();
    const state = crypto.randomUUID();
    const redirectUri = `http://127.0.0.1:${port}/api/youtube/callback`;
    oauthSessions.set(state, { verifier, redirectUri, createdAt: Date.now() });
    sendJson(res, 200, {
      authUrl: buildAuthUrl({
        clientId: settings.youtube.clientId,
        redirectUri,
        state,
        codeChallenge: challenge
      })
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/youtube/callback") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const session = oauthSessions.get(state);
    if (!code || !session) {
      sendHtml(res, 400, "<h1>授权失败</h1><p>缺少 code 或 state。</p>");
      return;
    }
    const settings = await store.getSettings();
    const tokens = await exchangeCodeForTokens({
      code,
      clientId: settings.youtube.clientId,
      clientSecret: settings.youtube.clientSecret,
      redirectUri: session.redirectUri,
      codeVerifier: session.verifier
    });
    await store.updateYouTubeSettings({ tokens });
    oauthSessions.delete(state);
    sendHtml(res, 200, "<h1>YouTube 授权完成</h1><p>可以关闭此页面，回到本地发布工具。</p>");
    return;
  }

  const youtubePublishMatch = url.pathname.match(/^\/api\/projects\/([^/]+)\/youtube\/publish$/);
  if (req.method === "POST" && youtubePublishMatch) {
    const project = await store.getProject(youtubePublishMatch[1]);
    if (!project) {
      sendJson(res, 404, { error: "项目不存在" });
      return;
    }

    const validation = validateProjectForPlatform(project, "youtube");
    if (!validation.ok) {
      sendJson(res, 400, { error: validation.errors.join("；") });
      return;
    }

    await store.updateTask(project.id, "youtube", { status: "publishing", error: "" });
    try {
      const accessToken = await getYouTubeAccessToken();
      const result = await uploadVideo({ accessToken, project });
      const task = await store.updateTask(project.id, "youtube", {
        status: "success",
        publishedUrl: result.url,
        note: result.thumbnailWarning || ""
      });
      sendJson(res, 200, { task, result });
    } catch (error) {
      const task = await store.updateTask(project.id, "youtube", {
        status: "failed",
        error: error.message
      });
      sendJson(res, 500, { error: error.message, task });
    }
    return;
  }

  sendJson(res, 404, { error: "接口不存在" });
}

async function getYouTubeAccessToken() {
  const settings = await store.getSettings();
  if (!settings.youtube.tokens) {
    throw new Error("YouTube 尚未授权");
  }
  if (settings.youtube.tokens.refresh_token) {
    const refreshed = await refreshAccessToken({
      refreshToken: settings.youtube.tokens.refresh_token,
      clientId: settings.youtube.clientId,
      clientSecret: settings.youtube.clientSecret
    });
    await store.updateYouTubeSettings({
      tokens: {
        ...settings.youtube.tokens,
        ...refreshed
      }
    });
    return refreshed.access_token;
  }
  return settings.youtube.tokens.access_token;
}

async function serveStatic(res, requestPath) {
  const safePath = requestPath.replace(/^\/+/, "");
  const filePath = resolve(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) {
    sendJson(res, 403, { error: "禁止访问" });
    return;
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(body);
  } catch (error) {
    if (error.code === "ENOENT") {
      sendJson(res, 404, { error: "页面不存在" });
      return;
    }
    throw error;
  }
}

function readJson(req) {
  return new Promise((resolveJson, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        resolveJson(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, status, body) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body>${body}</body></html>`);
}

function contentType(filePath) {
  const ext = extname(filePath);
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".html") return "text/html; charset=utf-8";
  return "application/octet-stream";
}
