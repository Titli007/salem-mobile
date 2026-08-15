/**
 * unlock-user-realtime.js
 *
 * Test utility: temporarily unlocks a user from the share lock-in so they
 * can submit a realtime share regardless of how recently they shared.
 *
 * How the lock works:
 *   - `can_user_share` RPC reads the user's MOST RECENT reflection
 *     (last_any_reflection.created_at) and returns can_share=true only when
 *     `last_any_reflection.created_at + interval '3 days' <= now()`.
 *   - `get-lock-boost-status` edge fn additionally checks isLockInPeriod
 *     based on the same created_at + LOCK_HOURS_DEFAULT (72h) or
 *     LOCK_HOURS_BOOST (24h) for boost users.
 *   - The mobile `text.tsx` share flow uses lockBoostStatus.isLocked to
 *     decide realtime vs queued.
 *
 * What this script does:
 *   1. Resolves the user id from email.
 *   2. Finds all reflections for that user with `created_at` within the
 *      last 4 days (the inclusive lock window — past both 72h default and
 *      24h boost).
 *   3. Shifts each of those rows' created_at back by 5 days (BACKDATE_DAYS),
 *      so the user's "most recent reflection" is comfortably past every
 *      lock window. Relative ordering is preserved (every row shifts by
 *      the same delta).
 *
 * What this DOES NOT change:
 *   - Subscription state, boost state, queued sharings, reflection content,
 *     practice progress, view state — anything other than `created_at` on
 *     the touched reflection rows.
 *
 * Reversibility: original created_at values are printed before the update
 * and a per-row restore SQL is emitted so you can roll back if needed.
 *
 * Usage:
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/unlock-user-realtime.js <email>            # dry run
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/unlock-user-realtime.js <email> --apply    # actually update
 *   ... --apply --yes                                                                     # skip confirmation
 *
 * The Supabase URL is read from mobile/.env (EXPO_PUBLIC_SUPABASE_URL) or
 * the SUPABASE_URL env var. The service-role key is NEVER read from .env —
 * pass it via SUPABASE_SERVICE_ROLE_KEY for the one command.
 *
 * After running, the user's client may still have a cached lock-status
 * response. Cold-launch the app (or pull-to-refresh the share screen)
 * to pick up the unlocked state before testing realtime.
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { createClient } = require("@supabase/supabase-js");

// Lock window the script targets (must cover both LOCK_HOURS_DEFAULT=72h
// and LOCK_HOURS_BOOST=24h). 4 days is the lock window; we shift by 5 days
// so all rows land comfortably past it.
const LOCK_WINDOW_DAYS = 4;
const BACKDATE_DAYS = 5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function loadEnvUrl() {
  if (process.env.SUPABASE_URL) return process.env.SUPABASE_URL;
  if (process.env.EXPO_PUBLIC_SUPABASE_URL)
    return process.env.EXPO_PUBLIC_SUPABASE_URL;
  try {
    const envPath = path.resolve(__dirname, "../.env");
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*EXPO_PUBLIC_SUPABASE_URL\s*=\s*(.+?)\s*$/);
      if (m) return m[1].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* .env optional */
  }
  return undefined;
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const email = args.find((a) => !a.startsWith("--"));
  return {
    email,
    apply: flags.has("--apply"),
    yes: flags.has("--yes"),
  };
}

async function findUserByEmail(supabase, email) {
  const target = email.trim().toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const users = data?.users ?? [];
    const found = users.find((u) => (u.email ?? "").toLowerCase() === target);
    if (found) return found;
    if (users.length < perPage) break;
  }
  return null;
}

function confirm(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === "yes");
    });
  });
}

async function main() {
  const { email, apply, yes } = parseArgs(process.argv);

  if (!email) {
    console.error(
      "Usage: SUPABASE_SERVICE_ROLE_KEY=... node scripts/unlock-user-realtime.js <email> [--apply] [--yes]",
    );
    process.exit(1);
  }

  const url = loadEnvUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) {
    console.error(
      "Missing Supabase URL. Set SUPABASE_URL or EXPO_PUBLIC_SUPABASE_URL (or have it in mobile/.env).",
    );
    process.exit(1);
  }
  if (!serviceKey) {
    console.error(
      "Missing SUPABASE_SERVICE_ROLE_KEY env var (required — not read from .env for safety).",
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`\n[unlock-user-realtime] Project: ${url}`);
  console.log(`[unlock-user-realtime] Email:   ${email}`);
  console.log(
    `[unlock-user-realtime] Mode:    ${apply ? "APPLY (will update)" : "DRY RUN (no changes)"}\n`,
  );

  const user = await findUserByEmail(supabase, email);
  if (!user) {
    console.error(`[unlock-user-realtime] No auth user found for "${email}".`);
    process.exit(1);
  }
  const userId = user.id;
  console.log(`[unlock-user-realtime] Resolved user id: ${userId}`);

  const windowStart = new Date(Date.now() - LOCK_WINDOW_DAYS * MS_PER_DAY);
  const { data: rows, error: fetchErr } = await supabase
    .from("reflections")
    .select("id, status, created_at")
    .eq("user_id", userId)
    .gte("created_at", windowStart.toISOString())
    .order("created_at", { ascending: false });
  if (fetchErr)
    throw new Error(`fetch recent reflections failed: ${fetchErr.message}`);

  if (!rows || rows.length === 0) {
    console.log(
      `\n[unlock-user-realtime] No reflections in the last ${LOCK_WINDOW_DAYS} days. ` +
        `User is already past the share lock. ✅ Nothing to do.`,
    );
    return;
  }

  console.log(
    `\n[unlock-user-realtime] Found ${rows.length} reflection(s) within the last ${LOCK_WINDOW_DAYS} days:`,
  );
  for (const r of rows) {
    const ageHours = (Date.now() - new Date(r.created_at).getTime()) / 3600000;
    console.log(
      `  - ${r.id}  status=${r.status}  created_at=${r.created_at}  (age: ${ageHours.toFixed(1)}h)`,
    );
  }
  console.log(
    `\n[unlock-user-realtime] Each will be shifted back by ${BACKDATE_DAYS} days.`,
  );

  if (!apply) {
    console.log(
      "\n[unlock-user-realtime] DRY RUN — no changes made. Re-run with --apply to update.\n",
    );
    return;
  }

  if (!yes) {
    const ok = await confirm(
      `\nType "yes" to backdate the ${rows.length} reflection(s) listed above: `,
    );
    if (!ok) {
      console.log("[unlock-user-realtime] Aborted.");
      return;
    }
  }

  // Update each row individually so we can preserve relative ordering AND
  // emit a per-row restore SQL line for rollback.
  const restoreStatements = [];
  let updated = 0;
  for (const r of rows) {
    const originalIso = r.created_at;
    const newIso = new Date(
      new Date(originalIso).getTime() - BACKDATE_DAYS * MS_PER_DAY,
    ).toISOString();

    const { error: updateErr } = await supabase
      .from("reflections")
      .update({ created_at: newIso })
      .eq("id", r.id);
    if (updateErr) {
      console.error(
        `[unlock-user-realtime] update ${r.id} failed:`,
        updateErr.message,
      );
      continue;
    }
    updated += 1;
    restoreStatements.push(
      `UPDATE reflections SET created_at = '${originalIso}' WHERE id = '${r.id}';`,
    );
    console.log(`  ✓ ${r.id}  ${originalIso}  →  ${newIso}`);
  }

  console.log(
    `\n[unlock-user-realtime] ✅ Updated ${updated}/${rows.length} reflection(s). ` +
      `${email} can now share realtime.`,
  );

  if (restoreStatements.length > 0) {
    console.log(`\n[unlock-user-realtime] Restore SQL (run in Supabase SQL editor to revert):\n`);
    for (const stmt of restoreStatements) console.log(`  ${stmt}`);
    console.log();
  }

  console.log(
    `[unlock-user-realtime] Note: cold-launch the app on the test device so the ` +
      `lock-status cache picks up the change before testing realtime share.\n`,
  );
}

main().catch((err) => {
  console.error("[unlock-user-realtime] FAILED:", err.message ?? err);
  process.exit(1);
});
