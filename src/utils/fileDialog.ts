/**
 * File dialog utilities for project save/load
 *
 * Wraps Tauri dialog plugin with project-specific filters
 */

import { save, open } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

export const PROJECT_FILTER = { name: "Video Editor Project", extensions: ["vep"] };

/**
 * Show save dialog and write project file
 *
 * Returns the saved file path or null if user cancelled
 */
export async function saveProjectDialog(
  defaultName: string,
  defaultPath?: string
): Promise<{ path: string; data: string } | null> {
  const filePath = await save({
    title: "Save Project",
    defaultPath: defaultPath ?? `${defaultName}.vep`,
    filters: [PROJECT_FILTER],
  });

  if (!filePath) {
    return null; // User cancelled
  }

  return { path: filePath, data: "" }; // Data will be filled by caller
}

/**
 * Write project data to file
 */
export async function writeProjectFile(filePath: string, data: string): Promise<void> {
  await writeTextFile(filePath, data);
}

/**
 * Show open dialog and read project file
 *
 * Returns file path and content or null if user cancelled
 */
export async function openProjectDialog(): Promise<{ path: string; content: string } | null> {
  const selected = await open({
    title: "Open Project",
    multiple: false,
    filters: [PROJECT_FILTER],
  });

  if (!selected || typeof selected !== "string") {
    return null; // User cancelled
  }

  const content = await readTextFile(selected);
  return { path: selected, content };
}
