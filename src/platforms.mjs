export const PLATFORMS = {
  youtube: {
    id: "youtube",
    name: "YouTube Shorts",
    mode: "api",
    publishUrl: "https://studio.youtube.com/",
    requiredFields: ["videoPath", "title"]
  },
  xiaohongshu: {
    id: "xiaohongshu",
    name: "小红书",
    mode: "manual",
    publishUrl: "https://creator.xiaohongshu.com/publish/publish",
    requiredFields: ["videoPath", "title"]
  },
  bilibili: {
    id: "bilibili",
    name: "B站",
    mode: "manual",
    publishUrl: "https://member.bilibili.com/platform/upload/video/frame",
    requiredFields: ["videoPath", "title"]
  },
  douyin: {
    id: "douyin",
    name: "抖音",
    mode: "manual",
    publishUrl: "https://creator.douyin.com/creator-micro/content/upload",
    requiredFields: ["videoPath", "title"]
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    mode: "manual",
    publishUrl: "https://www.tiktok.com/upload",
    requiredFields: ["videoPath", "title"]
  }
};

export const PLATFORM_IDS = Object.keys(PLATFORMS);

export const TASK_STATUSES = {
  unconfigured: "未配置",
  pending: "待发布",
  publishing: "发布中",
  manual_ready: "待人工确认",
  manual_done: "发布成功",
  success: "发布成功",
  failed: "发布失败"
};

export function createPublishTasks(platformIds) {
  return platformIds
    .filter((id) => PLATFORMS[id])
    .map((platformId) => ({
      platformId,
      platformName: PLATFORMS[platformId].name,
      mode: PLATFORMS[platformId].mode,
      status: "pending",
      publishedUrl: "",
      error: "",
      note: "",
      updatedAt: new Date().toISOString()
    }));
}

export function tasksByPlatform(platformIds) {
  return Object.fromEntries(
    createPublishTasks(platformIds).map((task) => [task.platformId, task])
  );
}

export function validateProjectForPlatform(project, platformId) {
  const platform = PLATFORMS[platformId];
  if (!platform) {
    return { ok: false, errors: ["未知平台"], payload: null };
  }

  const platformFields = project.platforms?.[platformId] ?? {};
  const merged = {
    title: platformFields.title || project.title || "",
    description: platformFields.description || project.description || "",
    tags: normalizeTags(platformFields.tags ?? project.tags),
    videoPath: platformFields.videoPath || project.videoPath || "",
    coverPath: platformFields.coverPath || project.coverPath || "",
    privacyStatus:
      platformFields.privacyStatus || project.youtubePrivacyStatus || "private"
  };

  const errors = [];
  if (platform.requiredFields.includes("videoPath") && !merged.videoPath.trim()) {
    errors.push(`${platform.name} 需要视频文件路径`);
  }
  if (platform.requiredFields.includes("title") && !merged.title.trim()) {
    errors.push(`${platform.name} 需要标题`);
  }
  if (platformId === "youtube" && merged.title.length > 100) {
    errors.push("YouTube 标题不能超过 100 个字符");
  }

  return {
    ok: errors.length === 0,
    errors,
    payload: {
      ...merged,
      tagsText: tagsToText(merged.tags),
      publishUrl: platform.publishUrl,
      platformName: platform.name,
      mode: platform.mode
    }
  };
}

export function buildManualGuide(project, platformId) {
  const validation = validateProjectForPlatform(project, platformId);
  const platform = PLATFORMS[platformId];
  const payload = validation.payload;

  return {
    ok: validation.ok,
    errors: validation.errors,
    platformId,
    platformName: platform?.name ?? platformId,
    publishUrl: platform?.publishUrl ?? "",
    title: payload?.title ?? "",
    description: payload?.description ?? "",
    tagsText: payload?.tagsText ?? "",
    videoPath: payload?.videoPath ?? "",
    coverPath: payload?.coverPath ?? "",
    copyText: [
      payload?.title,
      payload?.description,
      payload?.tagsText
    ]
      .filter(Boolean)
      .join("\n\n")
  };
}

export function normalizeTags(value) {
  if (Array.isArray(value)) {
    return value.map((tag) => String(tag).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,，#\n]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  return [];
}

export function tagsToText(tags) {
  return normalizeTags(tags)
    .map((tag) => `#${tag}`)
    .join(" ");
}
