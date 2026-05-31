import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { tasksByPlatform } from "./platforms.mjs";

const DEFAULT_DATA = {
  settings: {
    youtube: {
      clientId: "",
      clientSecret: "",
      tokens: null
    }
  },
  projects: []
};

export class JsonStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async read() {
    try {
      return JSON.parse(await readFile(this.filePath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.write(DEFAULT_DATA);
      return structuredClone(DEFAULT_DATA);
    }
  }

  async write(data) {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  }

  async listProjects() {
    const data = await this.read();
    return data.projects;
  }

  async getProject(id) {
    const data = await this.read();
    return data.projects.find((project) => project.id === id) ?? null;
  }

  async createProject(input) {
    const data = await this.read();
    const now = new Date().toISOString();
    const selectedPlatforms = input.selectedPlatforms ?? ["youtube"];
    const project = {
      id: crypto.randomUUID(),
      title: input.title ?? "",
      description: input.description ?? "",
      tags: normalizeInputTags(input.tags),
      videoPath: input.videoPath ?? "",
      coverPath: input.coverPath ?? "",
      youtubePrivacyStatus: input.youtubePrivacyStatus ?? "private",
      selectedPlatforms,
      platforms: input.platforms ?? {},
      tasks: tasksByPlatform(selectedPlatforms),
      metrics: {},
      createdAt: now,
      updatedAt: now
    };
    data.projects.unshift(project);
    await this.write(data);
    return project;
  }

  async updateProject(id, patch) {
    const data = await this.read();
    const project = data.projects.find((item) => item.id === id);
    if (!project) return null;

    Object.assign(project, {
      ...patch,
      tags: patch.tags === undefined ? project.tags : normalizeInputTags(patch.tags),
      updatedAt: new Date().toISOString()
    });
    if (patch.selectedPlatforms) {
      project.tasks = {
        ...project.tasks,
        ...tasksByPlatform(patch.selectedPlatforms)
      };
      project.selectedPlatforms = patch.selectedPlatforms;
    }
    await this.write(data);
    return project;
  }

  async updateTask(projectId, platformId, patch) {
    const data = await this.read();
    const project = data.projects.find((item) => item.id === projectId);
    if (!project) return null;
    project.tasks[platformId] = {
      ...project.tasks[platformId],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    project.updatedAt = new Date().toISOString();
    await this.write(data);
    return project.tasks[platformId];
  }

  async updateMetrics(projectId, platformId, metrics) {
    const data = await this.read();
    const project = data.projects.find((item) => item.id === projectId);
    if (!project) return null;
    project.metrics[platformId] = {
      views: Number(metrics.views || 0),
      likes: Number(metrics.likes || 0),
      comments: Number(metrics.comments || 0),
      favorites: Number(metrics.favorites || 0),
      revenue: Number(metrics.revenue || 0),
      updatedAt: new Date().toISOString()
    };
    project.updatedAt = new Date().toISOString();
    await this.write(data);
    return project.metrics[platformId];
  }

  async getSettings() {
    const data = await this.read();
    return data.settings;
  }

  async updateYouTubeSettings(patch) {
    const data = await this.read();
    data.settings.youtube = {
      ...data.settings.youtube,
      ...patch
    };
    await this.write(data);
    return data.settings.youtube;
  }
}

function normalizeInputTags(value) {
  if (Array.isArray(value)) return value.map(String).map((tag) => tag.trim()).filter(Boolean);
  if (typeof value === "string") {
    return value.split(/[,，#\n]/).map((tag) => tag.trim()).filter(Boolean);
  }
  return [];
}
