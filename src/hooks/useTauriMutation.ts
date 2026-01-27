/**
 * Tauri Mutation Hook
 *
 * A specialized hook for commands that modify data (create, update, delete).
 * Optimized for mutation operations with optimistic updates support.
 *
 * @example
 * ```ts
 * const { execute: saveItem, isMutating, error } = useTauriMutation<Item>({
 *   command: "save_item",
 *   onSuccess: (savedItem) => {
 *     // Update local cache
 *     setItems(prev => [...prev, savedItem]);
 *   },
 * });
 * ```
 */

import { invoke } from "@tauri-apps/api/core";
import { useState, useCallback } from "react";

export interface UseMutationOptions<TData, TVariables = void> {
  /** The Tauri command to invoke */
  command: string;
  /** Callback called on successful mutation */
  onSuccess?: (data: TData, variables: TVariables) => void;
  /** Callback called on error */
  onError?: (error: string, variables: TVariables) => void;
  /** Callback called regardless of success or error */
  onSettled?: (data: TData | undefined, error: string | null, variables: TVariables) => void;
}

export interface MutationState<TData, TVariables = void> {
  /** Execute the mutation with the given variables */
  execute: (variables: TVariables) => Promise<TData>;
  /** Whether a mutation is in progress */
  isMutating: boolean;
  /** The error from the last failed mutation */
  error: string | null;
  /** The data returned from the last successful mutation */
  data: TData | null;
  /** Reset the mutation state */
  reset: () => void;
}

export function useTauriMutation<TData = unknown, TVariables = void>(
  options: UseMutationOptions<TData, TVariables>
): MutationState<TData, TVariables> {
  const { command, onSuccess, onError, onSettled } = options;
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TData | null>(null);

  const execute = useCallback(
    async (variables: TVariables): Promise<TData> => {
      setIsMutating(true);
      setError(null);

      try {
        const result = await invoke<TData>(command, variables as Record<string, unknown>);
        setData(result);
        onSuccess?.(result, variables);
        onSettled?.(result, null, variables);
        return result;
      } catch (err) {
        const errorMsg = String(err);
        setError(errorMsg);
        onError?.(errorMsg, variables);
        onSettled?.(undefined, errorMsg, variables);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [command, onSuccess, onError, onSettled]
  );

  const reset = useCallback(() => {
    setIsMutating(false);
    setError(null);
    setData(null);
  }, []);

  return { execute, isMutating, error, data, reset };
}

/**
 * Hook for batch mutations (multiple operations at once).
 *
 * @example
 * ```ts
 * const { execute: saveAll, isMutating, progress } = useTauriBatchMutation<Item>({
 *   command: "save_item",
 *   onSuccess: () => showToast("All items saved!"),
 * });
 *
 * await saveAll([item1, item2, item3]);
 * ```
 */
export interface UseBatchMutationOptions<TData> {
  command: string;
  /** Callback called after each item completes */
  onProgress?: (completed: number, total: number) => void;
  onSuccess?: (results: TData[]) => void;
  onError?: (error: string) => void;
}

export interface BatchMutationState<TData, TItem> {
  execute: (items: TItem[]) => Promise<TData[]>;
  isMutating: boolean;
  error: string | null;
  progress: { completed: number; total: number };
}

export function useTauriBatchMutation<TData = unknown, TItem = unknown>(
  options: UseBatchMutationOptions<TData>
): BatchMutationState<TData, TItem> {
  const { command, onProgress, onSuccess, onError } = options;
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });

  const execute = useCallback(
    async (items: TItem[]): Promise<TData[]> => {
      setIsMutating(true);
      setError(null);
      setProgress({ completed: 0, total: items.length });

      try {
        const results: TData[] = [];

        for (const item of items) {
          const result = await invoke<TData>(command, { item });
          results.push(result);
          setProgress((prev) => ({ ...prev, completed: prev.completed + 1 }));
          onProgress?.(results.length, items.length);
        }

        onSuccess?.(results);
        return results;
      } catch (err) {
        const errorMsg = String(err);
        setError(errorMsg);
        onError?.(errorMsg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [command, onProgress, onSuccess, onError]
  );

  return { execute, isMutating, error, progress };
}
