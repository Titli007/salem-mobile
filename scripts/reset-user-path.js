/**
 * reset-user-path.js
 *
 * Test utility: resets a user's Path state back to "never started" so you can
 * re-run the create-path / Day-1 flow on an existing account without signing
 * up a fresh email.
 *
 * What it does (and ONLY this — the rest of the account is untouched):
 *   1. Resolves the user id from their email (auth.users).
 *   2. Deletes the user's PATH reflections (reflections WHERE user_id = U AND
 *      path_id IS NOT NULL). This CASCADES to reflection_audio,
 *      practice_progress and practice_group_reminders for those reflections
 *      (all FK ON DELETE CASCADE off reflections).
 *   3. Deletes all of the user's `paths` rows.
 *
 * Why this order: reflections.path_id is FK ON DELETE SET NULL, so deleting
 * paths first would orphan (not remove) the path reflections. We remove the
 * reflections first, then the paths.
 *
 * Net effect: lifetime path count → 0 (create-path's `trial_path_used` gate
 * clears, so the free Days 1–2 preview is available again) and no
 * active/preparing path (home shows the "Begin a Path" empty state).
 *
 * Non-path reflections (share / journey / daily — path_id IS NULL) are NOT
 * touched, so the rest of the test account's history is preserved.
 *
 * Usage:
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/reset-user-path.js <email>            # dry run (default)
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/reset-user-path.js <email> --apply    # actually delete
 *   ... --apply --yes                                                                # skip confirmation
 *
 * The Supabase URL is read from mobile/.env (EXPO_PUBLIC_SUPABASE_URL) or the
 * SUPABASE_URL env var. The service-role key is NEVER read from .env — pass it
 * via the SUPABASE_SERVICE_ROLE_KEY environment variable for the one command.
 *
 * After running, fully relaunch the app (the persisted client path store /
 * pendingPathId is device-side; the app re-fetches getActivePath on launch).
 * Note: if the account has onboardingData.pathIntention AND an active
 * subscription, the home screen's onboarding-path recovery may auto-create a
 * new Path on focus — start the Path manually to test the cold flow.
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { createClient } = require("@supabase/supabase-js");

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
    if (users.length < perPage) break; // last page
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
      "Usage: SUPABASE_SERVICE_ROLE_KEY=... node scripts/reset-user-path.js <email> [--apply] [--yes]",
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

  console.log(`\n[reset-user-path] Project: ${url}`);
  console.log(`[reset-user-path] Email:   ${email}`);
  console.log(
    `[reset-user-path] Mode:    ${apply ? "APPLY (will delete)" : "DRY RUN (no changes)"}\n`,
  );

  const user = await findUserByEmail(supabase, email);
  if (!user) {
    console.error(`[reset-user-path] No auth user found for "${email}".`);
    process.exit(1);
  }
  const userId = user.id;
  console.log(`[reset-user-path] Resolved user id: ${userId}`);

  // Count what would be removed.
  const { count: pathCount, error: pathCountErr } = await supabase
    .from("paths")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (pathCountErr) throw new Error(`count paths failed: ${pathCountErr.message}`);

  const { count: pathReflCount, error: reflCountErr } = await supabase
    .from("reflections")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .not("path_id", "is", null);
  if (reflCountErr)
    throw new Error(`count path reflections failed: ${reflCountErr.message}`);

  console.log(
    `[reset-user-path] Found: ${pathCount ?? 0} path row(s), ${pathReflCount ?? 0} path reflection(s) ` +
      `(+ their cascaded reflection_audio / practice_progress / practice_group_reminders).`,
  );

  if ((pathCount ?? 0) === 0 && (pathReflCount ?? 0) === 0) {
    console.log(
      "[reset-user-path] Nothing to reset — user is already in a never-started state. ✅",
    );
    return;
  }

  if (!apply) {
    console.log(
      "\n[reset-user-path] DRY RUN — no changes made. Re-run with --apply to delete.\n",
    );
    return;
  }

  if (!yes) {
    const ok = await confirm(
      `\nType "yes" to permanently delete the above for ${email}: `,
    );
    if (!ok) {
      console.log("[reset-user-path] Aborted.");
      return;
    }
  }

  // 1. Delete PATH reflections first (cascades to audio/progress/reminders).
  const { data: delRefl, error: delReflErr } = await supabase
    .from("reflections")
    .delete()
    .eq("user_id", userId)
    .not("path_id", "is", null)
    .select("id");
  if (delReflErr)
    throw new Error(`delete path reflections failed: ${delReflErr.message}`);
  console.log(
    `[reset-user-path] Deleted ${delRefl?.length ?? 0} path reflection(s) (+ cascaded children).`,
  );

  // 2. Delete the paths rows.
  const { data: delPaths, error: delPathsErr } = await supabase
    .from("paths")
    .delete()
    .eq("user_id", userId)
    .select("id");
  if (delPathsErr)
    throw new Error(`delete paths failed: ${delPathsErr.message}`);
  console.log(`[reset-user-path] Deleted ${delPaths?.length ?? 0} path row(s).`);

  console.log(
    `\n[reset-user-path] ✅ Done. ${email} is reset to a never-started Path state. ` +
      `Relaunch the app to clear device-side path state.\n`,
  );
}

main().catch((err) => {
  console.error("[reset-user-path] FAILED:", err.message ?? err);
  process.exit(1);
});
