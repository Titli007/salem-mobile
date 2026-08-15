/**
 * Path Service
 *
 * Front-end abstraction over the (forthcoming) Path v0.1 edge functions:
 *   - `create-path`        → createPath
 *   - `get-home-state`     → getHomeState
 *   - `get-path-status`    → getPathStatus  (post-create polling)
 *   - `paths` table read   → getActivePath  (bootstrap on app open)
 *
 * Phase 3 (this file) ships a mock-backed implementation so every consumer
 * (hooks, screens, view models) can be wired against the real shapes today.
 * When backend lands, swap each method's body for a `supabase.functions.invoke`
 * call — no caller changes required.
 *
 * The mock simulates realistic latency and the post-create "preparing → active"
 * lifecycle so the confirmation screen polling looks identical to production.
 */

import { supabase } from "@/lib/supabase";
import {
  MOCK_ACTIVE_PATH,
  MOCK_HOME_STATE_NO_PATH,
  MOCK_PATH_PRACTICE_DAYS,
} from "@/lib/mocks/path";
import {
  derivePathPracticeDays,
  type PathPracticeReflectionRow,
  type PracticeProgressRow,
} from "@/utils/pathPracticeTiming";
import type {
  CreatePathErrorCode,
  CreatePathRequest,
  CreatePathResponse,
  GetHomeStateResponse,
  Path,
  PathArcRole,
  PathDay,
  PathDayStatus,
  PathPracticeDay,
  PathStatus,
  PathStatusResponse,
  NotificationCycle,
} from "@/types/path";

/** When true, the service returns canned mock data instead of hitting Supabase. */
export const PATH_SERVICE_USE_MOCKS = false;

/** Tunables for the mock create-path lifecycle. */
const MOCK_CREATE_LATENCY_MS = 600;
const MOCK_DAY_1_READY_DELAY_MS = 1200;
const MOCK_GENERIC_LATENCY_MS = 180;

interface MockPathRecord {
  path: Path;
  createdAt: number;
  day1ReadyAt: number;
}

/**
 * In-memory store for mock paths. The mock service treats this as the
 * "server" — `createPath` writes here, `getPathStatus` reads from it. Keeps
 * the polling lifecycle observable without touching real network code.
 */
const mockStore = {
  current: null as MockPathRecord | null,
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildMockPath(intention: string): Path {
  const startedAt = new Date().toISOString();
  return {
    ...MOCK_ACTIVE_PATH,
    id: `mock-${Date.now()}`,
    intention,
    status: "active",
    currentDay: 0,
    startedAt,
    createdAt: startedAt,
    completedAt: null,
    days: MOCK_ACTIVE_PATH.days.map((d) => ({
      ...d,
      status: "pending",
      reflectionId: undefined,
    })),
  };
}

export interface GetPathPracticesOptions {
  /** When true, applies the 6h/12h boost timing. Defaults to false. */
  isBoostActive?: boolean;
  /** Now-override for deterministic tests. Defaults to `Date.now()`. */
  now?: number;
}

export interface PathServiceClient {
  createPath(req: CreatePathRequest): Promise<CreatePathResponse>;
  getActivePath(): Promise<Path | null>;
  /**
   * Returns the user's most recently completed-or-expired Path, if it
   * ended within the "walk another" recency window. Used to surface
   * the walk_another center card after a path concludes (whether by
   * normal completion or a background-arc failure that flipped the row
   * to status='expired').
   */
  getRecentTerminalPath(): Promise<Path | null>;
  getPathStatus(pathId: string): Promise<PathStatusResponse>;
  getHomeState(): Promise<GetHomeStateResponse>;
  getPathPractices(
    pathId: string,
    options?: GetPathPracticesOptions,
  ): Promise<PathPracticeDay[]>;
  /** Test-only: clears the in-memory mock store. */
  __resetMocks?(): void;
}

const mockClient: PathServiceClient = {
  async createPath(req) {
    await delay(MOCK_CREATE_LATENCY_MS);

    const intention = req.intention.trim();
    if (intention.length === 0) {
      return { ok: false, code: "unknown_error", message: "Empty intention." };
    }

    // Simulate the spec §5 access-control checks. Real backend has the
    // authoritative versions; these are just here so the UI can be exercised
    // against every error-routing branch.
    if (mockStore.current && mockStore.current.path.status === "active") {
      return { ok: false, code: "active_path_exists" };
    }

    const path = buildMockPath(intention);
    const createdAt = Date.now();
    mockStore.current = {
      path,
      createdAt,
      day1ReadyAt: createdAt + MOCK_DAY_1_READY_DELAY_MS,
    };

    return { ok: true, pathId: path.id, status: "preparing" };
  },

  async getActivePath() {
    await delay(MOCK_GENERIC_LATENCY_MS);
    return mockStore.current?.path ?? null;
  },

  async getRecentTerminalPath() {
    await delay(MOCK_GENERIC_LATENCY_MS);
    return null;
  },

  async getPathStatus(pathId) {
    await delay(MOCK_GENERIC_LATENCY_MS);

    const record = mockStore.current;
    if (!record || record.path.id !== pathId) {
      return { pathId, status: "failed", day1Ready: false };
    }

    const now = Date.now();
    const day1Ready = now >= record.day1ReadyAt;

    if (day1Ready && record.path.currentDay === 0) {
      // First time we observe day-1 readiness, mutate the mock path so
      // subsequent reads through `getActivePath` reflect it.
      record.path = {
        ...record.path,
        currentDay: 1,
        days: record.path.days.map((d, i) =>
          i === 0
            ? {
                ...d,
                status: "delivered",
                reflectionId: `mock-refl-${record.path.id}-day-1`,
              }
            : d,
        ),
      };
    }

    return {
      pathId,
      status: day1Ready ? "active" : "preparing",
      day1Ready,
      reflectionId: day1Ready
        ? record.path.days[0]?.reflectionId
        : undefined,
    };
  },

  async getHomeState() {
    await delay(MOCK_GENERIC_LATENCY_MS);
    const record = mockStore.current;
    if (!record) return MOCK_HOME_STATE_NO_PATH;

    const day1Ready = Date.now() >= record.day1ReadyAt;
    return {
      path: {
        active: true,
        pathId: record.path.id,
        intention: record.path.intention,
        currentDay: day1Ready ? Math.max(record.path.currentDay, 1) : 0,
        nextPendingDay: day1Ready ? 2 : 1,
        status: "active",
      },
      share: {},
    };
  },

  async getPathPractices(pathId) {
    await delay(MOCK_GENERIC_LATENCY_MS);
    if (!mockStore.current || mockStore.current.path.id !== pathId) return [];
    return MOCK_PATH_PRACTICE_DAYS;
  },

  __resetMocks() {
    mockStore.current = null;
  },
};

// ─── Row → typed shape mappers ─────────────────────────────────────────

interface PathRowLike {
  id: string;
  user_id: string;
  intention: string;
  status: PathStatus;
  current_day: number;
  notification_cycle: NotificationCycle;
  delivery_hour: number;
  delivery_timezone: string;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  arc_plan: {
    diagnostic_pair_logic?: string;
    days: Record<string, {
      uid: string;
      title: string;
      canonical_ref: string;
      arc_role: PathArcRole;
      one_line: string;
      rationale?: string;
      confidence?: "high" | "medium" | "low";
      status: PathDayStatus;
      scheduled_at: string;
      hebrew_terms: string[];
      reflection_id?: string;
    }>;
  };
}

function mapPathRow(row: PathRowLike): Path {
  const days: PathDay[] = Object.entries(row.arc_plan?.days ?? {})
    .map(([k, v]) => ({
      day: parseInt(k, 10),
      uid: v.uid,
      title: v.title,
      canonicalRef: v.canonical_ref,
      arcRole: v.arc_role,
      oneLine: v.one_line,
      rationale: v.rationale,
      confidence: v.confidence,
      status: v.status,
      scheduledAt: v.scheduled_at,
      hebrewTerms: v.hebrew_terms ?? [],
      reflectionId: v.reflection_id,
    }))
    .sort((a, b) => a.day - b.day);

  return {
    id: row.id,
    userId: row.user_id,
    intention: row.intention,
    status: row.status,
    currentDay: row.current_day,
    notificationCycle: row.notification_cycle,
    deliveryHour: row.delivery_hour,
    deliveryTimezone: row.delivery_timezone,
    startedAt: row.started_at,
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at,
    diagnosticPairLogic: row.arc_plan?.diagnostic_pair_logic,
    days,
  };
}

async function hydratePathReflectionIds(path: Path): Promise<Path> {
  if (!path.days.some((d) => d.status === "delivered")) return path;

  const { data: refls } = await supabase
    .from("reflections")
    .select("id, journey_day")
    .eq("path_id", path.id);

  const byDay = new Map<number, string>();
  (refls ?? []).forEach((r) => {
    if (r.journey_day) byDay.set(r.journey_day, r.id);
  });

  for (const d of path.days) {
    const refId = byDay.get(d.day);
    if (refId) d.reflectionId = refId;
  }

  return path;
}

interface CreatePathBackendOk {
  ok: true;
  path_id: string;
  status: "preparing";
}
interface CreatePathBackendErr {
  ok: false;
  code: CreatePathErrorCode;
  message?: string;
}
type CreatePathBackend = CreatePathBackendOk | CreatePathBackendErr;

interface GetPathStatusBackend {
  path_id: string;
  status: "preparing" | "active" | "failed";
  day_1_ready: boolean;
  reflection_id?: string;
}

interface GetHomeStateBackend {
  path: {
    active: boolean;
    path_id?: string;
    intention?: string;
    current_day?: number;
    next_pending_day?: number;
    completed_at?: string;
    dismissed_at?: string;
    status: "none" | "active" | "completed_recently" | "dismissed_recently";
  };
  share: {
    pending_reflection?: {
      reflection_id: string;
      status: "generating" | "ready_unread";
      created_at: string;
    };
  };
}

const realClient: PathServiceClient = {
  async createPath(req) {
    try {
      const { data, error } = await supabase.functions.invoke<CreatePathBackend>(
        "create-path",
        {
          body: {
            intention: req.intention,
            intention_kind: req.intentionKind,
          },
        },
      );

      let payload: CreatePathBackend | null = data ?? null;
      if (error && !payload) {
        // FunctionsHttpError carries the response in `context` on newer SDKs.
        const ctx = (error as { context?: { json?: () => Promise<unknown> } })
          .context;
        if (ctx?.json) {
          try {
            payload = (await ctx.json()) as CreatePathBackend;
          } catch {
            /* fall through */
          }
        }
      }

      if (!payload) {
        console.warn("[pathService] createPath error", error);
        return {
          ok: false,
          code: "unknown_error",
          message: error?.message ?? "empty response",
        };
      }

      if (!payload.ok) return payload;
      return { ok: true, pathId: payload.path_id, status: payload.status };
    } catch (err) {
      console.warn("[pathService] createPath threw", err);
      return {
        ok: false,
        code: "unknown_error",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async getActivePath() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    // A path is considered "active" for the user-facing screens for an
    // extra 24 hours after Day 7 lands. The SQL RPC flips status to
    // 'completed' the moment Day 7 delivers, but UX-wise the path should
    // still own the home/reflection/practice bundles through Day 7's
    // "today" — only on Day 8 do we hand off to walk_another.
    const graceCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("paths")
      .select(
        "id, user_id, intention, status, current_day, notification_cycle, delivery_hour, delivery_timezone, started_at, completed_at, created_at, arc_plan",
      )
      .eq("user_id", user.id)
      .or(
        `status.eq.active,and(status.eq.completed,completed_at.gte.${graceCutoff})`,
      )
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.warn("[pathService] getActivePath error", error);
      return null;
    }
    if (!data) return null;

    const path = mapPathRow(data as unknown as PathRowLike);
    return hydratePathReflectionIds(path);
  },

  async getRecentTerminalPath() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    // 7-day window mirrors PATH_COMPLETED_RECENT_WINDOW_MS on the client.
    const cutoff = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000,
    ).toISOString();
    // Skip paths still inside the 24h "Day 8" grace — those are surfaced
    // via getActivePath instead. Without this, a path completed less
    // than 24h ago would render as BOTH active and recent-terminal.
    const graceCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("paths")
      .select(
        "id, user_id, intention, status, current_day, notification_cycle, delivery_hour, delivery_timezone, started_at, completed_at, created_at, arc_plan",
      )
      .eq("user_id", user.id)
      .or(
        `status.eq.expired,and(status.eq.completed,completed_at.lt.${graceCutoff})`,
      )
      .gte("completed_at", cutoff)
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.warn("[pathService] getRecentTerminalPath error", error);
      return null;
    }
    if (!data) return null;
    return hydratePathReflectionIds(mapPathRow(data as unknown as PathRowLike));
  },

  async getPathStatus(pathId) {
    const { data, error } = await supabase.functions.invoke<GetPathStatusBackend>(
      "get-path-status",
      { body: { path_id: pathId } },
    );
    if (error || !data) {
      console.warn("[pathService] getPathStatus error", error);
      return { pathId, status: "failed", day1Ready: false };
    }
    return {
      pathId: data.path_id,
      status: data.status,
      day1Ready: data.day_1_ready,
      reflectionId: data.reflection_id,
    };
  },

  async getHomeState() {
    const { data, error } = await supabase.functions.invoke<GetHomeStateBackend>(
      "get-home-state",
      { body: {} },
    );
    if (error || !data) {
      console.warn("[pathService] getHomeState error", error);
      return MOCK_HOME_STATE_NO_PATH;
    }
    return {
      path: {
        active: data.path.active,
        pathId: data.path.path_id,
        intention: data.path.intention,
        currentDay: data.path.current_day,
        nextPendingDay: data.path.next_pending_day,
        completedAt: data.path.completed_at,
        dismissedAt: data.path.dismissed_at,
        status: data.path.status,
      },
      share: {
        pendingReflection: data.share.pending_reflection
          ? {
              reflectionId: data.share.pending_reflection.reflection_id,
              status: data.share.pending_reflection.status,
              createdAt: data.share.pending_reflection.created_at,
            }
          : undefined,
      },
    };
  },

  async getPathPractices(pathId, options) {
    const isBoostActive = options?.isBoostActive ?? false;
    const now = options?.now ?? Date.now();

    // Fetch the day reflections.
    const { data: reflections, error: reflErr } = await supabase
      .from("reflections")
      .select(
        "id, journey_day, practice_day_0, practice_day_1, practice_day_2, practices_theme, status, created_at",
      )
      .eq("path_id", pathId)
      .order("journey_day", { ascending: true });
    if (reflErr) {
      console.warn("[pathService] getPathPractices reflections error", reflErr);
      return [];
    }
    if (!reflections || reflections.length === 0) return [];

    // Fetch matching progress rows so completed practices are reflected.
    const reflectionIds = reflections.map((r) => r.id);
    const { data: progress, error: progErr } = await supabase
      .from("practice_progress")
      .select("reflection_id, practice_index, first_completed_at, completion_count")
      .in("reflection_id", reflectionIds);
    if (progErr) {
      console.warn("[pathService] getPathPractices progress error", progErr);
    }

    return derivePathPracticeDays(
      reflections as PathPracticeReflectionRow[],
      (progress ?? []) as PracticeProgressRow[],
      isBoostActive,
      now,
    );
  },
};

export const pathService: PathServiceClient = PATH_SERVICE_USE_MOCKS
  ? mockClient
  : realClient;
