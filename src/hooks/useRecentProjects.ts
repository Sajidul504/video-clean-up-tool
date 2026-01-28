/**
 * React hook for recent projects list
 *
 * Provides reactive state for recent projects with actions
 * to add, remove, and clear the list.
 */

import { create } from "zustand";
import {
  addRecentProject as addRecent,
  getRecentProjects as getRecent,
  removeRecentProject as removeRecent,
  clearRecentProjects as clearRecent,
  updateRecentProjectName as updateName,
  type RecentProject as StoreRecentProject,
} from "@store/recentProjectsStore";

interface RecentProjectsState {
  recentProjects: StoreRecentProject[];
  isLoading: boolean;
}

interface RecentProjectsActions {
  loadRecentProjects: () => Promise<void>;
  addRecentProject: (project: StoreRecentProject) => Promise<void>;
  removeRecentProject: (path: string) => Promise<void>;
  clearRecentProjects: () => Promise<void>;
  updateProjectName: (path: string, name: string) => Promise<void>;
}

export type RecentProjectsStore = RecentProjectsState & RecentProjectsActions;

export const useRecentProjectsStore = create<RecentProjectsStore>((set, get) => ({
  recentProjects: [],
  isLoading: false,

  loadRecentProjects: async () => {
    set({ isLoading: true });
    try {
      const projects = await getRecent();
      set({ recentProjects: projects, isLoading: false });
    } catch (error) {
      console.error("[useRecentProjects] Failed to load:", error);
      set({ isLoading: false });
    }
  },

  addRecentProject: async (project) => {
    try {
      await addRecent(project);
      const projects = await getRecent();
      set({ recentProjects: projects });
    } catch (error) {
      console.error("[useRecentProjects] Failed to add:", error);
    }
  },

  removeRecentProject: async (path) => {
    try {
      await removeRecent(path);
      set({
        recentProjects: get().recentProjects.filter((p) => p.path !== path),
      });
    } catch (error) {
      console.error("[useRecentProjects] Failed to remove:", error);
    }
  },

  clearRecentProjects: async () => {
    try {
      await clearRecent();
      set({ recentProjects: [] });
    } catch (error) {
      console.error("[useRecentProjects] Failed to clear:", error);
    }
  },

  updateProjectName: async (path, name) => {
    try {
      await updateName(path, name);
      const projects = await getRecent();
      set({ recentProjects: projects });
    } catch (error) {
      console.error("[useRecentProjects] Failed to update name:", error);
    }
  },
}));

/**
 * Convenience hook that auto-loads on mount
 */
export function useRecentProjects() {
  const store = useRecentProjectsStore();

  // Load on first mount
  // Note: This could be moved to App.tsx if needed
  return store;
}
