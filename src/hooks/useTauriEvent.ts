/**
 * Tauri Event-Driven Hook
 *
 * Ultra-low-latency pattern: Listen for Rust events instead of polling.
 * This is the MANDATORY pattern for real-time updates.
 *
 * @example
 * ```tsx
 * // ❌ WRONG - Polling (blocks UI, high IPC frequency)
 * useEffect(() => {
 *   const interval = setInterval(async () => {
 *     const status = await invoke("get_status");
 *     setStatus(status);
 *   }, 100);
 *   return () => clearInterval(interval);
 * }, []);
 *
 * // ✅ CORRECT - Event-driven (no blocking, minimal IPC)
 * const { data: status } = useTauriEvent<Status>("status-changed", {
 *   defaultValue: initialStatus,
 * });
 * ```
 */

import { useEffect, useState, useCallback, useRef } from "react";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

export interface UseEventOptions<T> {
  /** Initial value before first event arrives */
  defaultValue?: T;
  /** Callback when event is received */
  onEvent?: (payload: T) => void;
  /** Whether to start listening immediately (default: true) */
  enabled?: boolean;
}

export interface EventState<T> {
  /** The latest event payload */
  data: T | null;
  /** Whether the listener is active */
  isListening: boolean;
  /** Manually start/stop listening */
  toggle: (enabled: boolean) => void;
}

/**
 * Listen to Tauri events from Rust backend.
 * This is the REQUIRED pattern for real-time updates.
 */
export function useTauriEvent<T = unknown>(
  eventName: string,
  options: UseEventOptions<T> = {}
): EventState<T> {
  const { defaultValue, onEvent, enabled = true } = options;
  const [data, setData] = useState<T | null>(defaultValue ?? null);
  const [isListening, setIsListening] = useState(false);

  // Use ref for onEvent to avoid re-subscribing when callback changes
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;

    let unlisten: UnlistenFn | null = null;
    let isCancelled = false;

    const listenPromise = listen<T>(eventName, (event) => {
      if (isCancelled) return;
      setData(event.payload);
      onEventRef.current?.(event.payload);
    });

    listenPromise
      .then((fn) => {
        if (isCancelled) {
          fn(); // Already unmounted, clean up immediately
          return;
        }
        unlisten = fn;
        setIsListening(true);
      })
      .catch((err) => {
        if (!isCancelled) {
          console.error(`Failed to listen to ${eventName}:`, err);
        }
      });

    return () => {
      isCancelled = true;
      if (unlisten) {
        void unlisten();
      } else {
        // If promise hasn't resolved yet, clean up when it does
        listenPromise.then((fn) => fn()).catch(() => {
          // Already cleaned up or failed
        });
      }
      setIsListening(false);
    };
  }, [eventName, enabled]);

  const toggle = useCallback((newEnabled: boolean) => {
    setIsListening(newEnabled);
  }, []);

  return { data, isListening, toggle };
}

/**
 * Listen to multiple events with a single hook.
 *
 * @example
 * ```tsx
 * const events = useTauriEvents({
 *   "transcription-progress": setProgress,
 *   "transcription-complete": setResult,
 *   "transcription-error": setError,
 * });
 * ```
 */
export interface EventHandlers<T> {
  [eventName: string]: (payload: T) => void;
}

export function useTauriEvents<T = unknown>(
  handlers: EventHandlers<T>,
  enabled = true
): boolean {
  const [isListening, setIsListening] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    const unlisteners: Promise<UnlistenFn>[] = [];

    Object.entries(handlers).forEach(([eventName, handler]) => {
      const promise = listen<T>(eventName, (event) => {
        handler(event.payload);
      });
      unlisteners.push(promise);
    });

    Promise.all(unlisteners).then(() => {
      setIsListening(true);
    });

    return () => {
      Promise.all(unlisteners).then((fns) => {
        fns.forEach((fn) => fn());
      });
      setIsListening(false);
    };
  }, [handlers, enabled]);

  return isListening;
}

/**
 * Pattern: Command + Event for long-running operations.
 *
 * Rust emits progress events while command returns immediately.
 *
 * @example
 * ```rust
 * // Rust side
 * #[tauri::command]
 * pub async fn start_transcription(app: AppHandle) -> Result<(), String> {
 *     tokio::spawn(async move {
 *         app.emit("transcription-progress", 0).ok();
 *         // ... work ...
 *         app.emit("transcription-progress", 50).ok();
 *         // ... more work ...
 *         app.emit("transcription-complete", result).ok();
 *     });
 *     Ok(())  // Returns immediately!
 * }
 * ```
 *
 * @example
 * ```tsx
 * // Frontend side
 * const { execute: startTranscription } = useTauriCommand({
 *   command: "start_transcription",
 * });
 *
 * const { data: progress } = useTauriEvent<number>("transcription-progress");
 * const { data: result } = useTauriEvent<Result>("transcription-complete");
 *
 * await startTranscription();  // Returns immediately
 * // Progress updates via events, no blocking!
 * ```
 */
export interface CommandWithEventOptions<TData, TProgress> {
  command: string;
  progressEvent: string;
  completeEvent?: string;
  errorEvent?: string;
  onProgress?: (progress: TProgress) => void;
  onComplete?: (data: TData) => void;
  onError?: (error: string) => void;
}

export function useCommandWithEvents<TData = unknown, TProgress = number>(
  options: CommandWithEventOptions<TData, TProgress>
) {
  const {
    command,
    progressEvent,
    completeEvent,
    errorEvent,
    onProgress,
    onComplete,
    onError,
  } = options;

  const [isRunning, setIsRunning] = useState(false);

  // Listen to progress events
  useTauriEvent<TProgress>(progressEvent, {
    onEvent: (progress) => {
      onProgress?.(progress);
    },
  });

  // Listen to complete events
  useTauriEvent<TData>(completeEvent || "", {
    onEvent: (data) => {
      setIsRunning(false);
      onComplete?.(data);
    },
  });

  // Listen to error events
  useTauriEvent<string>(errorEvent || "", {
    onEvent: (error) => {
      setIsRunning(false);
      onError?.(error);
    },
  });

  const execute = useCallback(
    async (args?: Record<string, unknown>) => {
      setIsRunning(true);
      try {
        await invoke(command, args);
      } catch (err) {
        setIsRunning(false);
        throw err;
      }
    },
    [command]
  );

  return { execute, isRunning };
}
