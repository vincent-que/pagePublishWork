import assert from "node:assert/strict";
import test from "node:test";

import {
  PLATFORM_IDS,
  createPublishTasks,
  validateProjectForPlatform
} from "../src/platforms.mjs";

test("creates one publish task for each selected platform", () => {
  const tasks = createPublishTasks(["youtube", "xiaohongshu", "bilibili"]);

  assert.deepEqual(
    tasks.map((task) => task.platformId),
    ["youtube", "xiaohongshu", "bilibili"]
  );
  assert.equal(tasks[0].status, "pending");
  assert.equal(tasks[1].mode, "manual");
});

test("rejects a YouTube task when required video fields are missing", () => {
  const result = validateProjectForPlatform(
    {
      title: "",
      videoPath: "",
      platforms: {}
    },
    "youtube"
  );

  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /视频文件/);
  assert.match(result.errors.join("\n"), /标题/);
});

test("builds manual platform copy from project-level defaults", () => {
  const result = validateProjectForPlatform(
    {
      title: "发布测试",
      description: "这是正文",
      tags: ["效率工具", "创作者"],
      videoPath: "D:\\media\\demo.mp4",
      platforms: {}
    },
    "xiaohongshu"
  );

  assert.equal(result.ok, true);
  assert.equal(result.payload.title, "发布测试");
  assert.equal(result.payload.tagsText, "#效率工具 #创作者");
});

test("exposes the first batch of supported platforms", () => {
  assert.deepEqual(PLATFORM_IDS, [
    "youtube",
    "xiaohongshu",
    "bilibili",
    "douyin",
    "tiktok"
  ]);
});
