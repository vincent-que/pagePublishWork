const state = {
  projects: [],
  selectedProject: null,
  settings: null
};

const statusLabels = {
  unconfigured: "未配置",
  pending: "待发布",
  publishing: "发布中",
  manual_ready: "待人工确认",
  manual_done: "发布成功",
  success: "发布成功",
  failed: "发布失败"
};

const platformNames = {
  youtube: "YouTube Shorts",
  xiaohongshu: "小红书",
  bilibili: "B站",
  douyin: "抖音",
  tiktok: "TikTok"
};

const form = document.querySelector("#projectForm");
const projectsEl = document.querySelector("#projects");
const tasksEl = document.querySelector("#tasks");
const detailPanel = document.querySelector("#detailPanel");
const detailTitle = document.querySelector("#detailTitle");
const detailMeta = document.querySelector("#detailMeta");
const youtubeStatus = document.querySelector("#youtubeStatus");

document.querySelector("#refreshBtn").addEventListener("click", loadAll);
document.querySelector("#saveSettingsBtn").addEventListener("click", saveYouTubeSettings);
document.querySelector("#authYoutubeBtn").addEventListener("click", connectYouTube);
form.addEventListener("submit", createProject);

await loadAll();

async function loadAll() {
  const [projects, settings] = await Promise.all([
    api("/api/projects"),
    api("/api/settings")
  ]);
  state.projects = projects.projects;
  state.settings = settings;
  renderSettings();
  renderProjects();
  if (state.selectedProject) {
    state.selectedProject = state.projects.find((project) => project.id === state.selectedProject.id) ?? null;
    renderDetail();
  }
}

async function createProject(event) {
  event.preventDefault();
  const data = new FormData(form);
  const selectedPlatforms = data.getAll("platform");
  const payload = {
    title: data.get("title"),
    description: data.get("description"),
    tags: data.get("tags"),
    videoPath: data.get("videoPath"),
    coverPath: data.get("coverPath"),
    youtubePrivacyStatus: data.get("youtubePrivacyStatus"),
    selectedPlatforms
  };
  const result = await api("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.projects.unshift(result.project);
  state.selectedProject = result.project;
  form.reset();
  form.querySelectorAll('input[name="platform"]').forEach((input) => {
    input.checked = true;
  });
  renderProjects();
  renderDetail();
}

async function saveYouTubeSettings() {
  const clientId = document.querySelector("#clientId").value.trim();
  const clientSecret = document.querySelector("#clientSecret").value.trim();
  const result = await api("/api/settings/youtube", {
    method: "PUT",
    body: JSON.stringify({ clientId, clientSecret })
  });
  state.settings.youtube = result.youtube;
  renderSettings();
  alert("YouTube 配置已保存");
}

async function connectYouTube() {
  const result = await api("/api/youtube/auth");
  window.open(result.authUrl, "_blank", "noopener,noreferrer");
}

function renderSettings() {
  const youtube = state.settings?.youtube ?? {};
  document.querySelector("#clientId").value = youtube.clientId || "";
  youtubeStatus.textContent = youtube.connected ? "已连接" : "未连接";
  youtubeStatus.dataset.status = youtube.connected ? "success" : "pending";
}

function renderProjects() {
  projectsEl.innerHTML = "";
  if (state.projects.length === 0) {
    projectsEl.innerHTML = '<p class="empty">还没有项目。先在左上角创建一个发布项目。</p>';
    return;
  }

  const template = document.querySelector("#projectCardTemplate");
  state.projects.forEach((project) => {
    const node = template.content.cloneNode(true);
    node.querySelector("h3").textContent = project.title || "未命名项目";
    node.querySelector("p").textContent = `${project.selectedPlatforms.length} 个平台 · ${new Date(project.createdAt).toLocaleString()}`;
    node.querySelector("button").addEventListener("click", () => {
      state.selectedProject = project;
      renderDetail();
    });
    projectsEl.append(node);
  });
}

function renderDetail() {
  if (!state.selectedProject) {
    detailPanel.classList.add("hidden");
    return;
  }
  detailPanel.classList.remove("hidden");
  detailTitle.textContent = state.selectedProject.title || "未命名项目";
  detailMeta.textContent = state.selectedProject.videoPath || "未填写视频路径";
  tasksEl.innerHTML = "";

  const template = document.querySelector("#taskTemplate");
  state.selectedProject.selectedPlatforms.forEach((platformId) => {
    const task = state.selectedProject.tasks[platformId] ?? {
      platformId,
      status: "unconfigured",
      mode: platformId === "youtube" ? "api" : "manual"
    };
    const node = template.content.cloneNode(true);
    node.querySelector("h3").textContent = platformNames[platformId] ?? platformId;
    const badge = node.querySelector(".badge");
    badge.textContent = statusLabels[task.status] ?? task.status;
    badge.dataset.status = task.status;

    const actions = node.querySelector(".actions");
    const body = node.querySelector(".taskBody");
    if (platformId === "youtube") {
      actions.append(button("发布到 YouTube", () => publishYouTube(state.selectedProject.id)));
      body.append(infoLine("发布链接", task.publishedUrl));
      body.append(infoLine("提示", task.note));
      body.append(infoLine("错误", task.error));
    } else {
      actions.append(button("查看发布清单", () => showManualGuide(state.selectedProject.id, platformId, body)));
      actions.append(button("标记已发布", () => markManualDone(state.selectedProject.id, platformId)));
      body.append(infoLine("发布链接", task.publishedUrl));
      body.append(manualResultForm(platformId, task));
    }

    body.append(metricsForm(platformId, state.selectedProject.metrics?.[platformId]));
    tasksEl.append(node);
  });
}

async function publishYouTube(projectId) {
  if (!confirm("确认通过 YouTube Data API 上传该视频？")) return;
  await api(`/api/projects/${projectId}/youtube/publish`, { method: "POST" });
  await loadAll();
}

async function showManualGuide(projectId, platformId, body) {
  const result = await api(`/api/projects/${projectId}/manual/${platformId}`);
  const guide = result.guide;
  const box = document.createElement("div");
  box.className = "manualBox";
  box.innerHTML = `
    <p><strong>标题：</strong>${escapeHtml(guide.title)}</p>
    <p><strong>正文：</strong>${escapeHtml(guide.description)}</p>
    <p><strong>标签：</strong>${escapeHtml(guide.tagsText)}</p>
    <p><strong>视频：</strong>${escapeHtml(guide.videoPath)}</p>
    <p><strong>封面：</strong>${escapeHtml(guide.coverPath || "未设置")}</p>
    ${guide.errors.length ? `<p class="error">${escapeHtml(guide.errors.join("；"))}</p>` : ""}
  `;
  const copyBtn = button("复制文案", () => navigator.clipboard.writeText(guide.copyText));
  const openBtn = button("打开发布入口", () => window.open(guide.publishUrl, "_blank", "noopener,noreferrer"));
  box.append(copyBtn, openBtn);
  body.querySelector(".manualBox")?.remove();
  body.prepend(box);
  await api(`/api/projects/${projectId}/tasks/${platformId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "manual_ready", error: guide.errors.join("；") })
  });
}

async function markManualDone(projectId, platformId) {
  const url = prompt("填写已发布链接，可留空后续再补：", "");
  await api(`/api/projects/${projectId}/tasks/${platformId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "manual_done", publishedUrl: url || "" })
  });
  await loadAll();
}

function manualResultForm(platformId, task) {
  const wrapper = document.createElement("form");
  wrapper.className = "inlineForm";
  wrapper.innerHTML = `
    <input name="publishedUrl" placeholder="发布链接" value="${escapeHtml(task.publishedUrl || "")}">
    <input name="note" placeholder="备注" value="${escapeHtml(task.note || "")}">
    <button>保存发布记录</button>
  `;
  wrapper.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(wrapper);
    await api(`/api/projects/${state.selectedProject.id}/tasks/${platformId}`, {
      method: "PATCH",
      body: JSON.stringify({
        publishedUrl: data.get("publishedUrl"),
        note: data.get("note")
      })
    });
    await loadAll();
  });
  return wrapper;
}

function metricsForm(platformId, metrics = {}) {
  const wrapper = document.createElement("form");
  wrapper.className = "metrics";
  wrapper.innerHTML = `
    <input name="views" type="number" min="0" placeholder="播放" value="${metrics.views ?? ""}">
    <input name="likes" type="number" min="0" placeholder="点赞" value="${metrics.likes ?? ""}">
    <input name="comments" type="number" min="0" placeholder="评论" value="${metrics.comments ?? ""}">
    <input name="favorites" type="number" min="0" placeholder="收藏" value="${metrics.favorites ?? ""}">
    <input name="revenue" type="number" min="0" step="0.01" placeholder="收益" value="${metrics.revenue ?? ""}">
    <button>保存数据</button>
  `;
  wrapper.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(wrapper));
    await api(`/api/projects/${state.selectedProject.id}/metrics/${platformId}`, {
      method: "PATCH",
      body: JSON.stringify(data)
    });
    await loadAll();
  });
  return wrapper;
}

function infoLine(label, value) {
  const line = document.createElement("p");
  line.className = value ? "" : "muted";
  line.textContent = `${label}：${value || "暂无"}`;
  return line;
}

function button(label, onClick) {
  const item = document.createElement("button");
  item.type = "button";
  item.textContent = label;
  item.addEventListener("click", onClick);
  return item;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "请求失败");
  }
  return data;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
