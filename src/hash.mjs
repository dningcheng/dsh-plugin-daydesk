import { md5 } from "@noble/hashes/legacy";
import { sha256, sha512 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

export function digest(text) {
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.length,
    values: [md5, sha256, sha512].map((fn) => bytesToHex(fn(bytes))),
  };
}

export const groups = [
  "0123456789",
  "abcdefghijklmnopqrstuvwxyz",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "!@#$%^&*()-_=+[]{}:,.?",
];
export function alphabet(mode, selected, custom, exclude) {
  const chars =
    mode === "hex"
      ? "0123456789abcdef"
      : mode === "custom"
        ? custom
        : groups.filter((_, i) => selected[i]).join("");
  return [...new Set(chars)].filter((c) => !exclude || !"01lIOo".includes(c));
}
export function generate(chars, length, count) {
  if (!Number.isInteger(count) || count < 1 || count > 100)
    throw new RangeError("count");
  if (chars === null)
    return Array.from({ length: count }, () => crypto.randomUUID()).join("\n");
  if (
    !Number.isInteger(length) ||
    length < 1 ||
    length > 4096 ||
    !chars.length ||
    chars.length > 4096
  )
    throw new RangeError("length or alphabet");
  // Reject the incomplete final interval to avoid modulo bias.
  const limit = 65536 - (65536 % chars.length);
  const pool = new Uint16Array(Math.min(2048, length * count));
  let index = pool.length;
  return Array.from({ length: count }, () => {
    let s = "";
    for (let n = 0; n < length;) {
      if (index === pool.length) {
        crypto.getRandomValues(pool);
        index = 0;
      }
      const v = pool[index++];
      if (v < limit) {
        s += chars[v % chars.length];
        n++;
      }
    }
    return s;
  }).join("\n");
}
