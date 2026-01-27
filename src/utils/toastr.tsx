/**
 * Toast Notification Utility with Sonner
 *
 * Provides a consistent interface for showing notifications using Sonner.
 * All errors are automatically logged to the backend error log.
 *
 * @example
 * ```ts
 * import { showToastr, showSuccess, showError, showInfo, showWarning } from "./toastr";
 *
 * showSuccess("Settings saved!");
 * showError("Failed to save", "Check your permissions");
 * showInfo("Update available", "v2.1.0");
 * ```
 */

import React from "react";
import { toast } from "sonner";

export type ToastrType = "success" | "error" | "info" | "warning";

export interface ToastrOptions {
  type: ToastrType;
  title: string;
  message?: string;
  /** Additional context for error logging (when type === "error") */
  context?: string;
  /** Duration in milliseconds */
  duration?: number;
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
 * Show a toast notification using Sonner.
 *
 * Automatically logs errors to the backend when type === "error".
 */
export async function showToastr({
  type,
  title,
  message,
  context,
  duration,
}: ToastrOptions): Promise<void> {
  // Log errors to backend
  if (type === "error") {
    const fullMessage = message ? `${title}: ${message}` : title;
    await logError(fullMessage, context);
  }

  // Show toast with Sonner
  switch (type) {
    case "success":
      if (message) {
        toast.success(title, { description: message, duration });
      } else {
        toast.success(title, { duration });
      }
      break;
    case "error":
      if (message) {
        toast.error(title, { description: message, duration });
      } else {
        toast.error(title, { duration });
      }
      break;
    case "warning":
      if (message) {
        toast.warning(title, { description: message, duration });
      } else {
        toast.warning(title, { duration });
      }
      break;
    case "info":
    default:
      if (message) {
        toast.info(title, { description: message, duration });
      } else {
        toast.info(title, { duration });
      }
      break;
  }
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
    showToastr,
    showSuccess,
    showError,
    showInfo,
    showWarning,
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
 *     onSuccess: () => showSuccess("Settings saved!"),
 *     onError: (error) => showError("Save failed", error.message),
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
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);
  const [data, setData] = React.useState<T | null>(null);

  const execute = React.useCallback(async () => {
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
