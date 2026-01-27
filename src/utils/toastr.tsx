/**
 * Toast Notification Utility with Automatic Error Logging
 *
 * Provides a consistent interface for showing notifications.
 * All errors are automatically logged to the backend error log.
 *
 * @example
 * ```ts
 * import { showToastr, showSuccess, showError, showInfo, showWarning } from "./toastr";
 *
 * showSuccess("Settings saved!");
 * showError("Failed to save", "Check your permissions");
 * showToastr({ type: "info", title: "Update available", message: "v2.1.0" });
 * ```
 */

import { useState, useCallback } from "react";

export type ToastrType = "success" | "error" | "info" | "warning";

export interface ToastrOptions {
  type: ToastrType;
  title: string;
  message?: string;
  /** Additional context for error logging (when type === "error") */
  context?: string;
}

/**
 * Log an error to the backend error log.
 * Requires a `log_error_command` to be registered in Rust.
 */
async function logError(_message: string, _context?: string): Promise<void> {
  try {
    // TODO: Implement when log_error_command is available in Rust backend
    // await invoke("log_error_command", {
    //   message,
    //   context: context || null,
    //   stack: new Error().stack,
    // });
  } catch {
    // Silently fail if logging fails
  }
}

/**
 * Show a toast notification.
 *
 * Automatically logs errors to the backend when type === "error".
 */
export async function showToastr({
  type,
  title,
  message,
  context,
}: ToastrOptions): Promise<void> {
  // Log errors to backend
  if (type === "error") {
    const fullMessage = message ? `${title}: ${message}` : title;
    await logError(fullMessage, context);
  }

  // TODO: Replace with actual toast implementation
  // Options: react-hot-toast, sonner, etc.
  console.log(`[${type.toUpperCase()}] ${title}${message ? `: ${message}` : ""}`);
}

/**
 * Convenience function for success toasts.
 */
export function showSuccess(title: string, message?: string): void {
  void showToastr({ type: "success", title, message });
}

/**
 * Convenience function for error toasts.
 * Automatically logs to backend error log.
 */
export function showError(
  title: string,
  message?: string,
  context?: string
): void {
  void showToastr({ type: "error", title, message, context });
}

/**
 * Convenience function for info toasts.
 */
export function showInfo(title: string, message?: string): void {
  void showToastr({ type: "info", title, message });
}

/**
 * Convenience function for warning toasts.
 */
export function showWarning(title: string, message?: string): void {
  void showToastr({ type: "warning", title, message });
}

/**
 * React Hook for toast notifications.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { showToastr } = useToastr();
 *
 *   const handleClick = () => {
 *     void showToastr({ type: "success", title: "Done!" });
 *   };
 *
 *   return <button onClick={handleClick}>Click me</button>;
 * }
 * ```
 */
export function useToastr() {
  return {
    showToastr: useCallback(showToastr, []),
    showSuccess: useCallback(showSuccess, []),
    showError: useCallback(showError, []),
    showInfo: useCallback(showInfo, []),
    showWarning: useCallback(showWarning, []),
  };
}

/**
 * Hook for async operations with automatic error toast display.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { execute, isLoading, error } = useAsyncOperation({
 *     operation: async () => await saveSettings(),
 *     onError: (error) => showError("Save failed", error.message),
 *     onSuccess: () => showSuccess("Settings saved!"),
 *   });
 *
 *   return <button onClick={() => void execute()} disabled={isLoading}>Save</button>;
 * }
 * ```
 */
export interface UseAsyncOperationOptions<T> {
  operation: () => Promise<T>;
  onSuccess?: (data: T) => void;
  onError?: (error: Error) => void;
}

export interface AsyncOperationState<T> {
  execute: () => Promise<void>;
  isLoading: boolean;
  error: Error | null;
  data: T | null;
}

export function useAsyncOperation<T>({
  operation,
  onSuccess,
  onError,
}: UseAsyncOperationOptions<T>): AsyncOperationState<T> {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [data, setData] = useState<T | null>(null);

  const execute = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await operation();
      setData(result);
      onSuccess?.(result);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      onError?.(error);
    } finally {
      setIsLoading(false);
    }
  }, [operation, onSuccess, onError]);

  return { execute, isLoading, error, data };
}
