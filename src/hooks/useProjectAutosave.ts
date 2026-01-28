/**
 * Project autosave hook with change detection
 *
 * Automatically saves project at intervals or after major actions.
 * Only saves when changes detected to minimize disk writes.
 */

import { useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ProjectFile } from "../types/project-file";

const AUTOSAVE_INTERVAL = 60_000; // 1 minute in milliseconds

export interface AutosaveOptions {
  /** Current project data to save */
  projectData: () => ProjectFile | null;
  /** Whether autosave is enabled */
  enabled?: boolean;
  /** Callback after successful autosave */
  onSave?: (path: string) => void;
  /** Callback on autosave error */
  onError?: (error: unknown) => void;
}

export function useProjectAutosave({
  projectData,
  enabled = true,
  onSave,
  onError,
}: AutosaveOptions) {
  const lastSavedHash = useRef<string>("");
  const lastManualSaveTime = useRef<number>(Date.now());
  const hasPendingChanges = useRef(false);

  // Compute hash of project data for change detection
  const computeHash = useCallback((): string => {
    const data = projectData();
    if (!data) return "";
    return JSON.stringify(data);
  }, [projectData]);

  // Manual save call (updates timestamp to prevent immediate autosave)
  const markManualSave = useCallback(() => {
    lastManualSaveTime.current = Date.now();
    lastSavedHash.current = computeHash();
    hasPendingChanges.current = false;
  }, [computeHash]);

  // Autosave function
  const autosave = useCallback(async () => {
    const data = projectData();
    if (!data) return;

    // Check if changes since last save
    const currentHash = JSON.stringify(data);
    if (currentHash === lastSavedHash.current) {
      return; // No changes, skip autosave
    }

    // Don't autosave if recently manually saved (within 10 seconds)
    const timeSinceManualSave = Date.now() - lastManualSaveTime.current;
    if (timeSinceManualSave < 10_000) {
      return;
    }

    try {
      const path = await invoke<string>("autosave_project", { projectData: data });
      lastSavedHash.current = currentHash;
      hasPendingChanges.current = false;
      onSave?.(path);
      console.log("[useProjectAutosave] Autosaved to:", path);
    } catch (error) {
      console.error("[useProjectAutosave] Failed to autosave:", error);
      onError?.(error);
    }
  }, [projectData, onSave, onError]);

  // Trigger autosave after major actions
  const triggerAutosave = useCallback(() => {
    hasPendingChanges.current = true;
    // Small delay to allow state to settle
    setTimeout(() => {
      autosave();
    }, 500);
  }, [autosave]);

  // Periodic autosave interval
  useEffect(() => {
    if (!enabled) return;

    // Check for changes on interval
    const interval = setInterval(() => {
      const currentHash = computeHash();
      if (currentHash !== lastSavedHash.current) {
        hasPendingChanges.current = true;
      }

      if (hasPendingChanges.current) {
        autosave();
      }
    }, AUTOSAVE_INTERVAL);

    return () => clearInterval(interval);
  }, [enabled, computeHash, autosave]);

  // Autosave on unmount if there are pending changes
  useEffect(() => {
    return () => {
      if (hasPendingChanges.current) {
        autosave();
      }
    };
  }, [autosave]);

  return {
    triggerAutosave,
    markManualSave,
  };
}
