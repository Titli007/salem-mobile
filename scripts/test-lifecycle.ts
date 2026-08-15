// @ts-nocheck — Deno script (uses the Deno global); not part of the React Native
// tsconfig. Run with Deno, not the app bundler. Talks to the Supabase REST API
// via fetch (NO supabase-js) so it has zero npm/node_modules dependency.
//
// Lifecycle-notifications full-flow tester.
//
// Drives ONE user (by email) through every lifecycle case: it sets the user's
// lifecycle fields to a scenario's preconditions, invokes the deployed
// lifecycle-notifications function in test mode ({ targetUserId, bypassTiming })
// — which skips the 20:30 slot / interval / already-notified guards but keeps
// the real stage logic, suppression, and Shabbat gate — then prints what the
// function decided and the notification_log row it wrote.
//
// Config is read from env (auto-loads mobile/.env and mobile/.env.local):
//   EXPO_PUBLIC_SUPABASE_URL   (or SUPABASE_URL)        — from mobile/.env
//   SUPABASE_SERVICE_ROLE_KEY  — secret, NOT in .env; put it in mobile/.env.local
//                                (gitignored) or export it before running
//   TEST_EMAIL                 — account to drive
//   TEST_SCENARIO              — a scenario name, or "all" (default: all)
//
// USAGE (run from the mobile/ folder):
//   deno run --allow-net --allow-env --allow-read scripts/test-lifecycle.ts
//
// NOTE: each "send" delivers a REAL push to that account's device — use a test
// account. The Shabbat gate uses live Hebcal data, so during an actual Shabbat
// in the user's timezone sends will defer/suppress (that's correct behavior).

// Minimal .env loader (KEY=VALUE lines); does not override already-set env vars.
async function loadEnvFile(path: string) {
  let text: string;
  try { text = await Deno.readTextFile(path); } catch { return; }
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && Deno.env.get(key) === undefined) Deno.env.set(key, val);
  }
}
const scriptDir = new URL(".", import.meta.url).pathname; // mobile/scripts/
await loadEnvFile(scriptDir + "../.env");
await loadEnvFile(scriptDir + "../.env.local");

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? Deno.env.get("EXPO_PUBLIC_SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EMAIL = Deno.env.get("TEST_EMAIL") ?? Deno.args[0] ?? "";
const SCENARIO = Deno.env.get("TEST_SCENARIO") ?? Deno.args[1] ?? "all";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing config. Need EXPO_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
  console.error("The service-role key is secret and NOT in .env — put SUPABASE_SERVICE_ROLE_KEY in");
  console.error("mobile/.env.local (gitignored) or export it before running.");
  Deno.exit(1);
}

// ---- Supabase REST helpers (service role => bypasses RLS) -------------------
const REST = `${SUPABASE_URL}/rest/v1`;
const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };

async function restGet(query: string): Promise<any[]> {
  const res = await fetch(`${REST}/${query}`, { headers: H });
  if (!res.ok) throw new Error(`GET ${query} -> ${res.status} ${await res.text()}`);
  return await res.json();
}
async function restPatch(query: string, body: unknown): Promise<void> {
  const res = await fetch(`${REST}/${query}`, {
    method: "PATCH",
    headers: { ...H, Prefer: "return=minimal" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH ${query} -> ${res.status} ${await res.text()}`);
}

const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString();
const days = (n: number) => n * 86_400_000;

// activation scenario fields: stage, day N, started (N-1) days ago, inactive 2d.
function f(stage: string, day: number, startedDaysAgo: number): Record<string, unknown> {
  return {
    lifecycle_stage: stage,
    activation_day: day,
    activation_started_at: iso(-days(startedDaysAgo)),
    last_active_at: iso(-days(2)), // not today => not suppressed
    last_notification_sent: null,
    winback_series_count: 0,
    push_enabled: true,
  };
}
// retention scenario fields: prior series count, 4 days inactive, last notif 4d ago.
function r(seriesCount: number): Record<string, unknown> {
  return {
    lifecycle_stage: "retention",
    winback_series_count: seriesCount,
    last_active_at: iso(-days(4)),
    last_notification_sent: iso(-days(4)),
    push_enabled: true,
  };
}

type Scenario = { fields: Record<string, unknown>; expect: string };
const SCENARIOS: Record<string, Scenario> = {
  reset: {
    fields: { lifecycle_stage: "activation", activation_started_at: iso(0), activation_day: 1, winback_series_count: 0, last_active_at: iso(0), last_notification_sent: null, push_enabled: true },
    expect: "clean slate (active today => activation day 1 would be SUPPRESSED)",
  },
  "act-1": { fields: f("activation", 1, 0), expect: "send activation #1, activation_day -> 2" },
  "act-2": { fields: f("activation", 2, 1), expect: "send activation #2, activation_day -> 3" },
  "act-3": { fields: f("activation", 3, 2), expect: "send activation #3, activation_day -> 4" },
  "act-4": { fields: f("activation", 4, 3), expect: "send activation #4, activation_day -> 5" },
  "act-5": { fields: f("activation", 5, 4), expect: "send activation #5, activation_day -> 6" },
  "act-6": { fields: f("activation", 6, 5), expect: "send activation #6, activation_day -> 7" },
  "act-7": { fields: f("activation", 7, 6), expect: "send activation #7, then GRADUATE to retention" },
  "act-suppressed": {
    fields: { lifecycle_stage: "activation", activation_day: 3, activation_started_at: iso(-days(2)), last_active_at: iso(0), last_notification_sent: null, winback_series_count: 0, push_enabled: true },
    expect: "engaged today => update_only (advance day, no push)",
  },
  "act-graduate": {
    fields: { lifecycle_stage: "activation", activation_day: 7, activation_started_at: iso(-days(8)), last_active_at: iso(-days(2)), last_notification_sent: null, winback_series_count: 0, push_enabled: true },
    expect: "activation window elapsed => update_only graduate to retention (no push)",
  },
  "ret-1": { fields: r(0), expect: "send win-back #1, winback_series_count -> 1" },
  "ret-2": { fields: r(1), expect: "send win-back #2, winback_series_count -> 2" },
  "ret-3": { fields: r(2), expect: "send win-back #3, winback_series_count -> 3" },
  "ret-exhausted": { fields: r(3), expect: "series exhausted => skip (quiet)" },
  "ret-active": {
    fields: { lifecycle_stage: "retention", winback_series_count: 2, last_active_at: iso(-days(1)), last_notification_sent: iso(-days(4)), push_enabled: true },
    expect: "re-engaged (<3d) => update_only reset winback_series_count to 0",
  },
};

const SEQUENCE = [
  "act-1", "act-2", "act-3", "act-4", "act-5", "act-6", "act-7",
  "act-suppressed", "act-graduate",
  "ret-1", "ret-2", "ret-3", "ret-exhausted", "ret-active",
];

async function getUser(email: string) {
  const rows = await restGet(`users?select=id,email,timezone,push_token&email=eq.${encodeURIComponent(email)}`);
  const u = rows[0];
  if (!u) throw new Error(`No user with email ${email}`);
  if (!u.push_token) console.warn("⚠️  user has no push_token — sends will be skipped");
  return u as { id: string; email: string; timezone: string | null; push_token: string | null };
}

async function runScenario(userId: string, name: string) {
  const sc = SCENARIOS[name];
  if (!sc) { console.error(`Unknown scenario: ${name}`); return; }

  console.log(`\n=== ${name} ===`);
  console.log(`   expect: ${sc.expect}`);

  try {
    await restPatch(`users?id=eq.${userId}`, sc.fields);
  } catch (e) {
    console.error("   setup failed:", String(e));
    return;
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/lifecycle-notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
    body: JSON.stringify({ targetUserId: userId, bypassTiming: true }),
  });
  const json = await res.json().catch(() => ({}));
  const r0 = (json.results ?? [])[0];
  console.log(`   result: ${JSON.stringify(r0 ?? json)}`);

  const u = (await restGet(`users?select=lifecycle_stage,activation_day,winback_series_count,last_notification_sent&id=eq.${userId}`))[0];
  console.log(`   user now: ${JSON.stringify(u)}`);

  const log = (await restGet(`notification_log?select=type,status,error_code,opened_at,created_at,title&user_id=eq.${userId}&order=created_at.desc&limit=1`))[0];
  if (log) console.log(`   last log: ${JSON.stringify(log)}`);
}

// ---- main ----
if (!EMAIL) {
  console.error("Set TEST_EMAIL in env (mobile/.env.local or exported). Optional: TEST_SCENARIO (default: all).");
  console.error("Run from mobile/:  deno run --allow-net --allow-env --allow-read scripts/test-lifecycle.ts");
  console.error("Scenarios:", Object.keys(SCENARIOS).join(", "), "| all");
  Deno.exit(1);
}

const user = await getUser(EMAIL);
console.log(`User: ${user.email} (${user.id}) tz=${user.timezone ?? "—"}`);
console.log(`Scenario: ${SCENARIO}`);

const toRun = SCENARIO === "all" ? SEQUENCE : [SCENARIO];
for (const name of toRun) {
  await runScenario(user.id, name);
}
console.log("\nDone. (Set TEST_SCENARIO=reset to return the account to a clean activation state.)");
