#!/usr/bin/env node
/**
 * set-release-notes.js
 *
 * Writes one release-note string into EVERY locale's `releaseNotes` field in
 * store.config.json — the "one note → all App Store languages" workflow.
 *
 * store.config.json is the single source of truth (it round-trips with
 * `eas metadata:pull` / `:push`; a .js config does not). This script only
 * touches `apple.info[locale].releaseNotes` — descriptions, keywords,
 * subtitles, URLs and screenshots are left exactly as pulled.
 *
 * Usage:
 *   node scripts/set-release-notes.js "We improved performance and fixed bugs."
 *   node scripts/set-release-notes.js --file ./notes/v1.0.82.txt
 *
 * Then review the diff and push:
 *   git diff store.config.json
 *   yarn eas:metadata:ios:push
 *
 * Per-locale exceptions: after running this, hand-edit individual locales in
 * store.config.json if a release needs localized copy. This script is a
 * starting point, not a lock.
 */

const fs = require("fs");
const path = require("path");

const CONFIG_PATH = path.resolve(__dirname, "..", "store.config.json");
// App Store "What's New" hard limit is 4000 characters per locale.
const MAX_LEN = 4000;

function readNoteFromArgs() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    return null;
  }
  if (argv[0] === "--file") {
    if (!argv[1]) return null;
    const filePath = path.resolve(process.cwd(), argv[1]);
    return fs.readFileSync(filePath, "utf8").trim();
  }
  // Treat the whole remaining args as the note (handles unquoted spaces too).
  return argv.join(" ").trim();
}

function main() {
  const note = readNoteFromArgs();

  if (!note) {
    console.error(
      'Usage: node scripts/set-release-notes.js "<release note>"\n' +
        "   or: node scripts/set-release-notes.js --file <path-to-note.txt>",
    );
    process.exit(1);
  }

  if (note.length > MAX_LEN) {
    console.error(
      `Release note is ${note.length} chars; App Store max is ${MAX_LEN}. Shorten it.`,
    );
    process.exit(1);
  }

  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(
      `store.config.json not found at ${CONFIG_PATH}.\n` +
        "Run `yarn eas:metadata:ios:pull` first to generate it from App Store Connect.",
    );
    process.exit(1);
  }

  const raw = fs.readFileSync(CONFIG_PATH, "utf8");
  let config;
  try {
    config = JSON.parse(raw);
  } catch (err) {
    console.error("store.config.json is not valid JSON:", err.message);
    process.exit(1);
  }

  const info = config && config.apple && config.apple.info;
  if (!info || typeof info !== "object") {
    console.error(
      "store.config.json has no apple.info section. Re-run the pull.",
    );
    process.exit(1);
  }

  const locales = Object.keys(info);
  if (locales.length === 0) {
    console.error("apple.info has no locales. Re-run the pull.");
    process.exit(1);
  }

  for (const locale of locales) {
    info[locale].releaseNotes = note;
  }

  // Preserve 2-space indentation + trailing newline so the git diff stays
  // minimal (only the releaseNotes lines change).
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n", "utf8");

  console.log(
    `Set releaseNotes on ${locales.length} locale(s): ${locales.join(", ")}`,
  );
  console.log(`Note (${note.length} chars): ${JSON.stringify(note)}`);
  console.log("\nNext: review `git diff store.config.json`, then `yarn eas:metadata:ios:push`.");
}

main();
