import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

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

export function encodeBytea(buffer: Buffer): string {
  return "\\x" + buffer.toString("hex");
}

export function decodeBytea(
  value: Buffer | Uint8Array | string | number[] | { type: "Buffer"; data: number[] }
): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value)) return Buffer.from(value);
  if (typeof value === "object" && value !== null && "type" in value && (value as { type: string }).type === "Buffer") {
    return Buffer.from((value as { data: number[] }).data);
  }
  if (typeof value === "string") {
    if (value.startsWith("\\x")) {
      return Buffer.from(value.slice(2), "hex");
    }
    return Buffer.from(value, "hex");
  }
  throw new Error("Unsupported bytea value format");
}

export function encryptSecret(plaintext: string): {
  encryptedValue: string;
  iv: string;
  authTag: string;
} {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedValue: encodeBytea(encrypted),
    iv: encodeBytea(iv),
    authTag: encodeBytea(authTag),
  };
}

export function decryptSecret(
  encryptedValue: Buffer | Uint8Array | string | number[] | { type: "Buffer"; data: number[] },
  iv: Buffer | Uint8Array | string | number[] | { type: "Buffer"; data: number[] },
  authTag: Buffer | Uint8Array | string | number[] | { type: "Buffer"; data: number[] }
): string {
  const encBuf = decodeBytea(encryptedValue);
  const ivBuf = decodeBytea(iv);
  const tagBuf = decodeBytea(authTag);

  if (encBuf.length === 0) {
    throw new Error("Corrupted key: empty encrypted value");
  }
  if (ivBuf.length !== IV_LENGTH) {
    throw new Error(
      `Corrupted key: IV must be ${IV_LENGTH} bytes, got ${ivBuf.length}`
    );
  }
  if (tagBuf.length !== AUTH_TAG_LENGTH) {
    throw new Error(
      `Corrupted key: auth tag must be ${AUTH_TAG_LENGTH} bytes, got ${tagBuf.length}`
    );
  }

  const key = getKey();
  const decipher = createDecipheriv(ALGORITHM, key, ivBuf);
  decipher.setAuthTag(tagBuf);

  const decrypted = Buffer.concat([
    decipher.update(encBuf),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
