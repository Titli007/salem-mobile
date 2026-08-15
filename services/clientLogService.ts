import { Platform } from "react-native";
import * as Application from "expo-application";
import * as Device from "expo-device";
import { supabase } from "@/lib/supabase";

type ClientLogLevel = "debug" | "info" | "warn" | "error";

type ClientLogPayload = {
  level?: ClientLogLevel;
  event: string;
  message?: string | null;
  screen?: string | null;
  tag?: string | null;
  context?: Record<string, unknown>;
};

const rateLimitByKey: Record<string, number> = {};
const RATE_LIMIT_MS = 30_000;
const isLocalDev =
  __DEV__ || process.env.EXPO_PUBLIC_ENV === "development";

const toSafeMessage = (value: unknown) => {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const shouldSend = (key: string) => {
  const now = Date.now();
  const last = rateLimitByKey[key] ?? 0;
  if (now - last < RATE_LIMIT_MS) return false;
  rateLimitByKey[key] = now;
  return true;
};

export const clientLogService = {
  async log(payload: ClientLogPayload): Promise<void> {
    try {
      // Dev / local builds must NEVER reach the production observability
      // pipeline. Previously only the immediate report-error email was gated,
      // but the client_logs row was still inserted — and the hourly
      // system-health-monitor cron reads client_logs and emails any
      // level='error' row. So a manual dev crash still paged. Skip entirely
      // in dev: no DB row, no email.
      if (isLocalDev) return;

      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id;
      if (!userId) return;

      const key = `${payload.event}:${payload.tag ?? ""}:${payload.level ?? "error"}`;
      if (!shouldSend(key)) return;

      const appVersion = Application.nativeApplicationVersion ?? null;
      const buildVersion =
        (Application.nativeBuildVersion
          ? String(Application.nativeBuildVersion)
          : null) ?? null;

      const deviceModel = Device.modelName ?? null;

      const row = {
        user_id: userId,
        level: payload.level ?? "error",
        event: payload.event,
        message: payload.message ?? null,
        screen: payload.screen ?? null,
        tag: payload.tag ?? null,
        platform: Platform.OS,
        platform_version: String(Platform.Version),
        app_version: appVersion,
        build_version: buildVersion,
        device_model: deviceModel,
        context: payload.context ?? {},
      };

      const { error } = await (supabase as any).from("client_logs").insert(row);
      if (error) {
        console.warn("[clientLogService] Failed to insert client log:", error);
      }

      // If it's a critical error (like a crash), send immediate email alert.
      // `app_error_boundary` is a render-time crash caught by RootErrorBoundary
      // (the user saw the friendly fallback screen) — it carries the full
      // component stack in context, so the email is verbose by design.
      const CRITICAL_EMAIL_EVENTS = new Set([
        "global_js_error",
        "global_unhandled_rejection",
        "app_error_boundary",
      ]);
      if (!isLocalDev && CRITICAL_EMAIL_EVENTS.has(payload.event)) {
        const source =
          payload.event === "app_error_boundary"
            ? "Mobile App Crash (Error Boundary)"
            : "Mobile App Crash";
        await supabase.functions.invoke("report-error", {
          body: {
            source,
            error: payload.message || "Unknown error",
            user_id: userId,
            context: payload.context,
          }
        }).catch(err => console.warn("Failed to invoke report-error:", err));
      }
    } catch (error) {
      console.warn("[clientLogService] Failed to log client event:", error);
    }
  },

  async logError(params: {
    event: string;
    error: unknown;
    screen?: string;
    tag?: string;
    context?: Record<string, unknown>;
  }): Promise<void> {
    return this.log({
      level: "error",
      event: params.event,
      message: toSafeMessage(params.error),
      screen: params.screen ?? null,
      tag: params.tag ?? null,
      context: params.context ?? {},
    });
  },
};
