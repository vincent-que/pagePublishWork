import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAuthUrl,
  buildVideoMetadata,
  validateYouTubeConfig
} from "../src/youtube.mjs";

test("builds a Google OAuth URL with YouTube upload scope", () => {
  const url = new URL(
    buildAuthUrl({
      clientId: "client-id",
      redirectUri: "http://127.0.0.1:4317/api/youtube/callback",
      state: "abc",
      codeChallenge: "challenge"
    })
  );

  assert.equal(url.hostname, "accounts.google.com");
  assert.equal(url.searchParams.get("client_id"), "client-id");
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/youtube.upload");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
});

test("validates missing YouTube OAuth client settings", () => {
  const result = validateYouTubeConfig({});

  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /Client ID/);
  assert.match(result.errors.join("\n"), /Client Secret/);
});

test("builds YouTube upload metadata from a project", () => {
  const metadata = buildVideoMetadata({
    title: "Shorts demo",
    description: "demo body",
    tags: ["shorts", "demo"],
    youtubePrivacyStatus: "unlisted"
  });

  assert.equal(metadata.snippet.title, "Shorts demo");
  assert.deepEqual(metadata.snippet.tags, ["shorts", "demo"]);
  assert.equal(metadata.status.privacyStatus, "unlisted");
});
