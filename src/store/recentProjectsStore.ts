/**
 * Recent projects persistence using Tauri store plugin
 *
 * Maintains a list of up to 10 recently opened projects with auto-save.
 */

import { load } from "@tauri-apps/plugin-store";

const RECENT_PROJECTS_KEY = "recent_projects";
const STORE_FILE = "app-data.json";
const MAX_RECENT = 10;

export interface RecentProject {
  /** Full file path to the .vep project file */
  path: string;
  /** Project name from metadata */
  name: string;
  /** ISO timestamp of last access */
  lastOpened: string;
  /** Optional base64 thumbnail (first frame of video) */
  thumbnail?: string;
}

/**
 * Add project to recent projects list
 * Maintains max 10 entries, most recent first
 * If project already exists, it's moved to the top
 */
export async function addRecentProject(project: RecentProject): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });

  const recent = await store.get<RecentProject[]>(RECENT_PROJECTS_KEY) || [];

  // Remove if already exists (will be re-added to top)
  const filtered = recent.filter((p) => p.path !== project.path);

  // Add to front, limit to MAX_RECENT
  const updated: RecentProject[] = [{ ...project, lastOpened: new Date().toISOString() }, ...filtered]
    .slice(0, MAX_RECENT);

  await store.set(RECENT_PROJECTS_KEY, updated);
  await store.save();
}

/**
 * Get recent projects list sorted by last opened (descending)
 */
export async function getRecentProjects(): Promise<RecentProject[]> {
  const store = await load(STORE_FILE, { defaults: {} });
  const recent = await store.get<RecentProject[]>(RECENT_PROJECTS_KEY);

  if (!recent) {
    return [];
  }

  // Sort by lastOpened descending (most recent first)
  return recent.sort((a, b) =>
    new Date(b.lastOpened).getTime() - new Date(a.lastOpened).getTime()
  );
}

/**
 * Remove project from recent list
 */
export async function removeRecentProject(path: string): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  const recent = await store.get<RecentProject[]>(RECENT_PROJECTS_KEY) || [];

  const filtered = recent.filter((p) => p.path !== path);
  await store.set(RECENT_PROJECTS_KEY, filtered);
  await store.save();
}

/**
 * Clear all recent projects
 */
export async function clearRecentProjects(): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  await store.delete(RECENT_PROJECTS_KEY);
  await store.save();
}

/**
 * Update project name if it changed
 */
export async function updateRecentProjectName(path: string, name: string): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  const recent = await store.get<RecentProject[]>(RECENT_PROJECTS_KEY) || [];

  const updated = recent.map((p) =>
    p.path === path ? { ...p, name, lastOpened: new Date().toISOString() } : p
  );

  await store.set(RECENT_PROJECTS_KEY, updated);
  await store.save();
}

/**
 * Get the last opened project (first in list, most recent)
 */
export async function getLastOpenedProject(): Promise<RecentProject | null> {
  const recent = await getRecentProjects();
  return recent.length > 0 ? recent[0] : null;
}
