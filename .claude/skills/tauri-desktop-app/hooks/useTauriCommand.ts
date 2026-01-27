/**
 * Generic Tauri Command Hook
 *
 * Ultra-low-latency patterns for invoking Tauri backend commands.
 *
 * CRITICAL: Commands MUST return immediately. Use this hook for:
 * - Quick queries (< 5ms expected)
 * - Simple state mutations
 * - Configuration reads/writes
 *
 * For long-running operations, use useCommandWithEvents instead.
 *
 * @example
 * ```ts
 * const { data, isLoading, error, execute } = useTauriCommand<UserData>({
 *   command: "get_user_data",
 *   args: { userId: "123" },
 *   onSuccess: (data) => console.log("Got user:", data),
 *   onError: (error) => console.error("Failed:", error),
 * });
 * ```
 */

import { invoke } from "@tauri-apps/api/core";
import { useState, useCallback } from "react";

export interface UseCommandOptions<T> {
  /** The Tauri command name (must be registered in Rust) */
  command: string;
  /** Default arguments to pass to the command */
  args?: Record<string, unknown>;
  /** Callback called on successful execution */
  onSuccess?: (data: T) => void;
  /** Callback called on error */
  onError?: (error: string) => void;
}

export interface CommandState<T> {
  /** The returned data from the last successful command execution */
  data: T | null;
  /** Whether a command execution is in progress */
  isLoading: boolean;
  /** The error message from the last failed execution */
  error: string | null;
  /** Execute the command with optional override arguments */
  execute: (args?: Record<string, unknown>) => Promise<T>;
  /** Reset the state (data, loading, error) */
  reset: () => void;
}

/**
 * Hook for invoking Tauri commands.
 *
 * WARNING: Only use for fast operations (< 5ms). For long-running work,
 * the Rust command MUST spawn a thread/tokio task and emit events.
 * Use useTauriEvent or useCommandWithEvents for those cases.
 */
export function useTauriCommand<T = unknown>(
  options: UseCommandOptions<T>
): CommandState<T> {
  const { command, args: defaultArgs, onSuccess, onError } = options;
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const execute = useCallback(
    async (args?: Record<string, unknown>) => {
      setIsLoading(true);
      setError(null);

      try {
        const result = await invoke<T>(command, args || defaultArgs);
        setData(result);
        onSuccess?.(result);
        return result;
      } catch (err) {
        const errorMsg = String(err);
        setError(errorMsg);
        onError?.(errorMsg);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [command, defaultArgs, onSuccess, onError]
  );

  const reset = useCallback(() => {
    setData(null);
    setIsLoading(false);
    setError(null);
  }, []);

  return { data, isLoading, error, execute, reset };
}

/**
 * Hook for commands that mutate data (save, delete, update).
 *
 * For mutations that might take time, ensure the Rust side
 * spawns a background thread and emits an event when done.
 *
 * @example
 * ```ts
 * const { execute: saveSettings, isMutating } = useTauriMutation<void>({
 *   command: "save_settings",
 *   onSuccess: () => showToast("Settings saved!"),
 * });
 * ```
 */
export interface UseMutationOptions<T> {
  command: string;
  onSuccess?: (data: T) => void;
  onError?: (error: string) => void;
}

export interface MutationState<T> {
  execute: (args: Record<string, unknown>) => Promise<T>;
  isMutating: boolean;
  error: string | null;
}

export function useTauriMutation<T = unknown>(
  options: UseMutationOptions<T>
): MutationState<T> {
  const { command, onSuccess, onError } = options;
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const execute = useCallback(
    async (args: Record<string, unknown>) => {
      setIsMutating(true);
      setError(null);

      try {
        const result = await invoke<T>(command, args);
        onSuccess?.(result);
        return result;
      } catch (err) {
        const errorMsg = String(err);
        setError(errorMsg);
        onError?.(errorMsg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [command, onSuccess, onError]
  );

  return { execute, isMutating, error };
}

/**
 * Batch multiple IPC calls into a single request.
 *
 * CRITICAL: Avoid per-item IPC in loops. This hook batches operations.
 *
 * @example
 * ```ts
 * // ❌ WRONG - Per-item IPC
 * for (const item of items) {
 *   await invoke("save_item", { item });  // N IPC calls!
 * }
 *
 * // ✅ CORRECT - Batched
 * const { execute: saveAll } = useTauriBatch({
 *   command: "save_items_batch",
 * });
 * await saveAll({ items });  // 1 IPC call
 * ```
 */
export interface BatchOptions<T> {
  command: string;
  onSuccess?: () => void;
  onError?: (error: string) => void;
}

export interface BatchState {
  execute: (items: T[]) => Promise<void>;
  isBatching: boolean;
  error: string | null;
}

export function useTauriBatch<T = unknown>(
  options: BatchOptions<T>
): BatchState {
  const { command, onSuccess, onError } = options;
  const [isBatching, setIsBatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const execute = useCallback(
    async (items: T[]) => {
      setIsBatching(true);
      setError(null);

      try {
        await invoke(command, { items });
        onSuccess?.();
      } catch (err) {
        const errorMsg = String(err);
        setError(errorMsg);
        onError?.(errorMsg);
        throw err;
      } finally {
        setIsBatching(false);
      }
    },
    [command, onSuccess, onError]
  );

  return { execute, isBatching, error };
}
