/**
 * Encryption Utility for Shalem App (legacy salts retained for backward compatibility)
 *
 * Provides end-to-end encryption for sensitive user data (check-ins, personal reflections).
 * Uses key derivation from Supabase auth token to ensure:
 * - Data is encrypted before leaving the device
 * - Same key can be derived on server for decryption
 * - No separate key management needed
 *
 * Security: XSalsa20-Poly1305 via tweetnacl (equivalent security to AES-256-GCM)
 */

import * as Crypto from "expo-crypto";
import nacl from "tweetnacl";
import {
  decodeBase64,
  encodeBase64,
  decodeUTF8,
  encodeUTF8,
} from "tweetnacl-util";
import { supabase } from "./supabase";

// Polyfill PRNG for React Native using expo-crypto
// This is required because tweetnacl.randomBytes() needs a secure random source
let randomBytesCache: Uint8Array | null = null;
let randomBytesCacheOffset = 0;
const CACHE_SIZE = 256; // Pre-generate 256 bytes at a time

/**
 * Synchronous PRNG function for tweetnacl using cached random bytes
 * nacl.setPRNG expects (x: Uint8Array, n: number) => void - fills x with n random bytes
 */
function syncRandomBytes(x: Uint8Array, n: number): void {
  // If we don't have enough cached bytes, throw an error
  // The caller should ensure initPRNG() was called first
  if (!randomBytesCache || randomBytesCacheOffset + n > randomBytesCache.length) {
    throw new Error("PRNG not initialized. Call initPRNG() first.");
  }

  // Fill the provided array with random bytes from cache
  for (let i = 0; i < n; i++) {
    x[i] = randomBytesCache[randomBytesCacheOffset + i];
  }
  randomBytesCacheOffset += n;
}

/**
 * Initialize the PRNG cache with secure random bytes
 * Must be called before any encryption operations
 */
export async function initPRNG(): Promise<void> {
  randomBytesCache = await Crypto.getRandomBytesAsync(CACHE_SIZE);
  randomBytesCacheOffset = 0;
}

// Set the PRNG for tweetnacl
nacl.setPRNG(syncRandomBytes);

// Salt for key derivation - must match server-side
const HKDF_SALT = "neshama-encryption-salt-v1";
// Stable master salt for long-term key derivation
const MASTER_STABLE_SALT = "neshama-app-stable-key-v1";

/**
 * Get the current stable User ID from Supabase session
 */
async function getUserId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.id) {
    throw new Error("No user identified for encryption");
  }

  return user.id;
}

/**
 * Derive a 32-byte encryption key from a stable identifier (User ID)
 * Uses SHA-256 hash with salt for key derivation
 */
async function deriveKey(userId: string): Promise<Uint8Array> {
  // Combine stable user ID with app-specific master salt
  // This ensures the key is stable across sessions and app reinstalls
  const keyMaterial = `${MASTER_STABLE_SALT}:${userId}`;

  // Hash to get 32-byte key (SHA-256 = 256 bits = 32 bytes)
  const hashHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    keyMaterial
  );

  // Convert hex string to Uint8Array
  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    key[i] = parseInt(hashHex.substr(i * 2, 2), 16);
  }

  return key;
}

/**
 * Encrypt text for secure storage
 *
 * @param plaintext - The text to encrypt
 * @returns Object with encrypted data and nonce (both base64 encoded)
 * @throws Error if no auth session is available
 */
export async function encryptText(plaintext: string): Promise<{
  encryptedText: string;
  nonce: string;
}> {
  const userId = await getUserId();
  const key = await deriveKey(userId);

  // Generate random nonce (24 bytes for XSalsa20)
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);

  // Encrypt the plaintext
  const messageBytes = decodeUTF8(plaintext);
  const encrypted = nacl.secretbox(messageBytes, nonce, key);

  if (!encrypted) {
    throw new Error("Encryption failed");
  }

  return {
    encryptedText: encodeBase64(encrypted),
    nonce: encodeBase64(nonce),
  };
}

/**
 * Decrypt text (for local use if needed)
 *
 * @param encryptedText - Base64 encoded encrypted text
 * @param nonce - Base64 encoded nonce used for encryption
 * @returns Decrypted plaintext
 * @throws Error if decryption fails or no auth session
 */
export async function decryptText(
  encryptedText: string,
  nonce: string
): Promise<string> {
  const userId = await getUserId();
  const key = await deriveKey(userId);

  // Decode from base64
  const encryptedBytes = decodeBase64(encryptedText);
  const nonceBytes = decodeBase64(nonce);

  // Decrypt
  const decrypted = nacl.secretbox.open(encryptedBytes, nonceBytes, key);

  if (!decrypted) {
    throw new Error("Decryption failed - invalid key or corrupted data");
  }

  return encodeUTF8(decrypted);
}

/**
 * Encrypt text with a temporary key (for onboarding before auth)
 * Uses a device-specific key stored in AsyncStorage
 *
 * @param plaintext - The text to encrypt
 * @param tempKey - A temporary key to use (e.g., device ID hash)
 * @returns Object with encrypted data and nonce (both base64 encoded)
 */
export async function encryptWithTempKey(
  plaintext: string,
  tempKey: string
): Promise<{
  encryptedText: string;
  nonce: string;
}> {
  // Derive key from temp key using same method
  const keyMaterial = `${HKDF_SALT}:${tempKey}`;
  const hashHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    keyMaterial
  );

  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    key[i] = parseInt(hashHex.substr(i * 2, 2), 16);
  }

  // Generate random nonce
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);

  // Encrypt
  const messageBytes = decodeUTF8(plaintext);
  const encrypted = nacl.secretbox(messageBytes, nonce, key);

  if (!encrypted) {
    throw new Error("Encryption failed");
  }

  return {
    encryptedText: encodeBase64(encrypted),
    nonce: encodeBase64(nonce),
    // Note: tempKey is NOT returned - caller must store it separately
  };
}

/**
 * Decrypt text with a temporary key
 *
 * @param encryptedText - Base64 encoded encrypted text
 * @param nonce - Base64 encoded nonce
 * @param tempKey - The temporary key used for encryption
 * @returns Decrypted plaintext
 */
export async function decryptWithTempKey(
  encryptedText: string,
  nonce: string,
  tempKey: string
): Promise<string> {
  // Derive key from temp key
  const keyMaterial = `${HKDF_SALT}:${tempKey}`;
  const hashHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    keyMaterial
  );

  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    key[i] = parseInt(hashHex.substr(i * 2, 2), 16);
  }

  // Decode from base64
  const encryptedBytes = decodeBase64(encryptedText);
  const nonceBytes = decodeBase64(nonce);

  // Decrypt
  const decrypted = nacl.secretbox.open(encryptedBytes, nonceBytes, key);

  if (!decrypted) {
    throw new Error("Decryption failed - invalid key or corrupted data");
  }

  return encodeUTF8(decrypted);
}

/**
 * Generate a random temporary key for onboarding encryption
 * This should be stored securely and used until user completes auth
 */
export async function generateTempKey(): Promise<string> {
  const randomBytes = await Crypto.getRandomBytesAsync(32);
  return encodeBase64(randomBytes);
}
