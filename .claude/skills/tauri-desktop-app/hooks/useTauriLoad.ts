/**
 * Tauri Auto-Load Hook
 *
 * Ultra-low-latency pattern for loading data on mount.
 * Combines command invocation with event-driven auto-refresh.
 *
 * CRITICAL: Use useTauriAutoRefresh for data that changes in Rust.
 * This avoids polling and keeps UI in sync via events.
 *
 * @example
 * ```ts
 * const { data: settings, isLoading, error, reload } = useTauriLoad<Settings>({
 *   command: "get_settings",
 *   defaultValue: defaultSettings,
 *   loadOnMount: true,
 * });
 * ```
 */

import { useEffect, useState, useCallback } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTauriCommand, CommandState } from "./useTauriCommand";

export interface UseLoadOptions<T> {
  /** The Tauri command to invoke */
  command: string;
  /** Arguments to pass to the command */
  args?: Record<string, unknown>;
  /** Default value to use while loading or if load fails */
  defaultValue?: T;
  /** Whether to automatically load on mount (default: true) */
  loadOnMount?: boolean;
  /** Callback called on successful load */
  onSuccess?: (data: T) => void;
  /** Callback called on error */
  onError?: (error: string) => void;
}

export interface LoadState<T> extends Omit<CommandState<T>, "execute" | "reset"> {
  /** The data (merged with defaultValue if provided) */
  data: T;
  /** Reload the data by re-executing the command */
  reload: () => Promise<void>;
  /** Whether the initial load has completed */
  isInitialLoadDone: boolean;
}

export function useTauriLoad<T = unknown>(
  options: UseLoadOptions<T>
): LoadState<T> {
  const {
    loadOnMount = true,
    defaultValue,
    onSuccess,
    onError,
    ...commandOptions
  } = options;

  const { data, isLoading, error, execute } = useTauriCommand<T>({
    ...commandOptions,
    onSuccess,
    onError,
  });

  const [isInitialLoadDone, setIsInitialLoadDone] = useState(!loadOnMount);

  useEffect(() => {
    if (loadOnMount && !isInitialLoadDone) {
      execute()
        .then(() => setIsInitialLoadDone(true))
        .catch(() => setIsInitialLoadDone(true));
    }
  }, [loadOnMount, execute, isInitialLoadDone]);

  const reload = useCallback(async () => {
    await execute();
  }, [execute]);

  return {
    data: (data ?? defaultValue) as T,
    isLoading,
    error,
    reload,
    isInitialLoadDone,
  };
}

/**
 * Event-driven auto-refresh hook.
 *
 * MANDATORY PATTERN: Use this instead of polling for data that changes in Rust.
 * When Rust mutates state, it emits an event and UI automatically reloads.
 *
 * @example
 * ```ts
 * // Rust side emits: app.emit("settings-changed", new_settings)
 * const { data } = useTauriAutoRefresh<Settings>({
 *   command: "get_settings",
 *   eventName: "settings-changed",  // Auto-reload on this event
 * });
 * ```
 */
export interface UseAutoRefreshOptions<T> extends UseLoadOptions<T> {
  /** The Tauri event to listen for auto-refresh */
  eventName?: string;
}

export function useTauriAutoRefresh<T = unknown>(
  options: UseAutoRefreshOptions<T>
): LoadState<T> {
  const { eventName, ...loadOptions } = options;
  const { data, isLoading, error, reload, isInitialLoadDone } =
    useTauriLoad<T>(loadOptions);

  useEffect(() => {
    if (!eventName) return;

    const unlisten = listen(eventName, () => {
      reload();
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [eventName, reload]);

  return {
    data: (data ?? loadOptions.defaultValue) as T,
    isLoading,
    error,
    reload,
    isInitialLoadDone,
  };
}
