import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getKey(): Buffer {
  const keyBase64 = process.env.OPENROUTER_ENCRYPTION_KEY;
  if (!keyBase64) {
    throw new Error("Missing OPENROUTER_ENCRYPTION_KEY environment variable");
  }
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new Error(
      `Invalid OPENROUTER_ENCRYPTION_KEY length: expected 32 bytes, got ${key.length}. Regenerate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
    );
  }
  return key;
}

export function encryptSecret(plaintext: string): {
  encryptedValue: Buffer;
  iv: Buffer;
  authTag: Buffer;
} {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return { encryptedValue: encrypted, iv, authTag };
}

export function decryptSecret(
  encryptedValue: Buffer,
  iv: Buffer,
  authTag: Buffer
): string {
  const key = getKey();
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encryptedValue),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
