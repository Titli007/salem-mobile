#!/usr/bin/env node
/**
 * trim-store-config.js
 *
 * Reduces a freshly-pulled store.config.json down to the minimal valid shape:
 * the schema-required fields (title, privacyPolicyUrl) plus the two fields we
 * actively curate per release (releaseNotes, promoText). Everything else —
 * description, keywords, subtitle, screenshots, marketing/support URLs, and
 * the top-level version/release/categories/advisory/review — is dropped so
 * `eas metadata:push` leaves it ENTIRELY dashboard-controlled.
 *
 * Why title + privacyPolicyUrl stay: the EAS Metadata schema
 * (eas-cli/schema/metadata-0.json → definitions/apple/AppleInfo) marks both
 * as `required`. A config without them fails validation and cannot be pushed.
 * They are stable fields; carrying the current LIVE values forward (via the
 * pull → trim order below) makes the push a no-op for them in practice.
 *
 * Workflow (always pull before trim so title/privacyPolicyUrl are current):
 *   yarn eas:metadata:ios:pull     # full file from App Store Connect
 *   yarn eas:metadata:ios:trim     # this script — reduce to minimal valid
 *   yarn release-notes "..."       # optional: set one note across all locales
 *   git diff store.config.json     # review
 *   yarn eas:metadata:ios:push
 *
 * Idempotent: safe to run on an already-trimmed file (it just re-asserts the
 * shape). Exits non-zero and changes nothing if any locale is missing a
 * schema-required field, so you never write an unpushable config.
 */

const fs = require("fs");
const path = require("path");

const CONFIG_PATH = path.resolve(__dirname, "..", "store.config.json");

// Per-locale fields to keep. Order: schema-required first, then curated.
const KEEP_FIELDS = ["title", "privacyPolicyUrl", "releaseNotes", "promoText"];
// Subset that the EAS Metadata schema refuses to push without.
const SCHEMA_REQUIRED = ["title", "privacyPolicyUrl"];

function fail(msg) {
  console.error(`trim-store-config: ${msg}`);
  process.exit(1);
}

function main() {
  if (!fs.existsSync(CONFIG_PATH)) {
    fail(
      "store.config.json not found. Run `yarn eas:metadata:ios:pull` first.",
    );
  }

  let config;
  try {
    config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch (err) {
    fail(`store.config.json is not valid JSON: ${err.message}`);
  }

  const info = config && config.apple && config.apple.info;
  if (!info || typeof info !== "object" || Object.keys(info).length === 0) {
    fail(
      "store.config.json has no apple.info locales. Re-run the pull — the " +
        "file looks empty or malformed.",
    );
  }

  const locales = Object.keys(info);
  const problems = [];
  const trimmedInfo = {};

  for (const locale of locales) {
    const src = info[locale] || {};
    const out = {};

    for (const field of KEEP_FIELDS) {
      const val = src[field];
      if (typeof val === "string" && val.length > 0) {
        out[field] = val;
      }
    }

    for (const required of SCHEMA_REQUIRED) {
      if (!(required in out)) {
        problems.push(`  ${locale}: missing "${required}"`);
      }
    }

    trimmedInfo[locale] = out;
  }

  if (problems.length > 0) {
    fail(
      "the pulled file is missing schema-required fields for some locales:\n" +
        problems.join("\n") +
        "\n\nThis usually means the pull was incomplete. Re-run " +
        "`yarn eas:metadata:ios:pull` and trim again. Nothing was written.",
    );
  }

  const trimmed = {
    configVersion: config.configVersion ?? 0,
    apple: { info: trimmedInfo },
  };

  fs.writeFileSync(
    CONFIG_PATH,
    JSON.stringify(trimmed, null, 2) + "\n",
    "utf8",
  );

  console.log(
    `Trimmed store.config.json → ${locales.length} locale(s), ` +
      `fields per locale: ${KEEP_FIELDS.join(", ")}`,
  );
  for (const locale of locales) {
    console.log(`  ${locale.padEnd(8)} → ${Object.keys(trimmedInfo[locale]).join(", ")}`);
  }
  console.log(
    "\nDropped (now 100% dashboard-controlled): description, keywords, " +
      "subtitle, screenshots, marketingUrl, supportUrl, and all top-level " +
      "apple.version/release/categories/advisory/review.",
  );
}

main();
