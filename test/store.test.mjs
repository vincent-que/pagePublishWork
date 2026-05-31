import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { JsonStore } from "../src/store.mjs";

test("persists projects and tasks to a JSON file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "page-publish-"));
  const store = new JsonStore(join(dir, "db.json"));

  const project = await store.createProject({
    title: "测试项目",
    selectedPlatforms: ["youtube", "tiktok"]
  });
  await store.updateTask(project.id, "tiktok", {
    status: "manual_done",
    publishedUrl: "https://example.com/post"
  });

  const saved = JSON.parse(await readFile(join(dir, "db.json"), "utf8"));

  assert.equal(saved.projects.length, 1);
  assert.equal(saved.projects[0].tasks.tiktok.status, "manual_done");
  assert.equal(saved.projects[0].tasks.tiktok.publishedUrl, "https://example.com/post");
});
