import { createHash, randomBytes } from "node:crypto";
import { createReadStream, statSync } from "node:fs";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos";
const THUMBNAIL_URL = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
const SCOPE = "https://www.googleapis.com/auth/youtube.upload";

export function validateYouTubeConfig(config = {}) {
  const errors = [];
  if (!config.clientId) errors.push("缺少 Google OAuth Client ID");
  if (!config.clientSecret) errors.push("缺少 Google OAuth Client Secret");
  return { ok: errors.length === 0, errors };
}

export function createPkcePair() {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function buildAuthUrl({ clientId, redirectUri, state, codeChallenge }) {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export function buildVideoMetadata(project) {
  return {
    snippet: {
      title: project.title,
      description: project.description || "",
      tags: Array.isArray(project.tags) ? project.tags : [],
      categoryId: "22"
    },
    status: {
      privacyStatus: project.youtubePrivacyStatus || "private",
      selfDeclaredMadeForKids: false
    }
  };
}

export async function exchangeCodeForTokens({
  code,
  clientId,
  clientSecret,
  redirectUri,
  codeVerifier
}) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: codeVerifier
  });
  return tokenRequest(body);
}

export async function refreshAccessToken({ refreshToken, clientId, clientSecret }) {
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token"
  });
  return tokenRequest(body);
}

export async function uploadVideo({ accessToken, project }) {
  const size = statSync(project.videoPath).size;
  const metadata = buildVideoMetadata(project);
  const initUrl = new URL(UPLOAD_URL);
  initUrl.searchParams.set("part", "snippet,status");
  initUrl.searchParams.set("uploadType", "resumable");

  const initResponse = await fetch(initUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(size),
      "X-Upload-Content-Type": "video/*"
    },
    body: JSON.stringify(metadata)
  });

  if (!initResponse.ok) {
    throw new Error(`YouTube 初始化上传失败：${await initResponse.text()}`);
  }

  const uploadLocation = initResponse.headers.get("location");
  if (!uploadLocation) {
    throw new Error("YouTube 未返回上传地址");
  }

  const uploadResponse = await fetch(uploadLocation, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Length": String(size),
      "Content-Type": "video/*"
    },
    body: createReadStream(project.videoPath),
    duplex: "half"
  });

  if (!uploadResponse.ok) {
    throw new Error(`YouTube 视频上传失败：${await uploadResponse.text()}`);
  }

  const uploaded = await uploadResponse.json();
  let thumbnailWarning = "";
  if (project.coverPath) {
    try {
      await uploadThumbnail({ accessToken, videoId: uploaded.id, coverPath: project.coverPath });
    } catch (error) {
      thumbnailWarning = error.message;
    }
  }

  return {
    videoId: uploaded.id,
    url: `https://www.youtube.com/watch?v=${uploaded.id}`,
    thumbnailWarning
  };
}

async function uploadThumbnail({ accessToken, videoId, coverPath }) {
  const url = new URL(THUMBNAIL_URL);
  url.searchParams.set("videoId", videoId);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "image/*"
    },
    body: createReadStream(coverPath),
    duplex: "half"
  });

  if (!response.ok) {
    throw new Error(`缩略图设置失败，可在 YouTube Studio 手动设置：${await response.text()}`);
  }
}

async function tokenRequest(body) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.error || "Google OAuth 请求失败");
  }
  return data;
}

function base64Url(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}
