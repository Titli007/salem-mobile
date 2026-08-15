#!/usr/bin/env node
/**
 * generate-apple-client-secret.js
 *
 * Generates the Sign in with Apple client secret (JWT)
 * used by Supabase OAuth.
 */

const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

/**
 * CONFIGURATION
 * Replace these values with your Apple credentials
 */
const config = {
  teamId: "Y978KAP6Y9",
  keyId: "B875NM37JW",
  clientId: "com.neshama.app.web.signin",
  keyPath: "./AuthKey_B875NM37JW.p8",
  ttlDays: 180, // Apple max 180
};

function generateClientSecret() {
  try {
    const absoluteKeyPath = path.resolve(process.cwd(), config.keyPath);
    const privateKey = fs.readFileSync(absoluteKeyPath, "utf8");

    const now = Math.floor(Date.now() / 1000);
    const ttlSeconds = Math.min(config.ttlDays, 180) * 24 * 60 * 60;

    const payload = {
      iss: config.teamId,
      iat: now,
      exp: now + ttlSeconds,
      aud: "https://appleid.apple.com",
      sub: config.clientId,
    };

    const token = jwt.sign(payload, privateKey, {
      algorithm: "ES256",
      header: {
        kid: config.keyId,
      },
    });

    return token;
  } catch (error) {
    console.error("Failed to generate Apple client secret:", error.message);
    process.exit(1);
  }
}

const secret = generateClientSecret();

console.log("\nApple Client Secret:\n");
console.log(secret);
console.log("\nExpires in", config.ttlDays, "days\n");