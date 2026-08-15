declare module "sentry-expo" {
  type User = { id?: string | null } | null;

  export function init(options: Record<string, unknown>): void;
  export function setUser(user: User): void;
  export function addBreadcrumb(breadcrumb: {
    category?: string;
    message?: string;
    level?: "debug" | "info" | "warning" | "error";
    data?: Record<string, unknown>;
  }): void;
  export function captureException(exception: unknown, hint?: unknown): string;
}
