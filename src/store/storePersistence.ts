/**
 * Project persistence utilities
 *
 * Stores only the last opened project path.
 * The project file (.vep) contains all project data (transcript, clips, history, etc.)
 */

import { load } from "@tauri-apps/plugin-store";

const STORE_FILE = "app-data.json";
const LAST_PROJECT_KEY = "last_project_path";

/**
 * Get the last opened project path
 */
export async function getLastProjectPath(): Promise<string | null> {
  const store = await load(STORE_FILE, { defaults: {} });
  return (await store.get<string>(LAST_PROJECT_KEY)) || null;
}

/**
 * Set the last opened project path
 */
export async function setLastProjectPath(path: string): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  await store.set(LAST_PROJECT_KEY, path);
  await store.save();
}

/**
 * Clear the last project path
 */
export async function clearLastProjectPath(): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  await store.delete(LAST_PROJECT_KEY);
  await store.save();
}
