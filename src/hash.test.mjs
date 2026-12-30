import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { digest, generate, alphabet } from "./hash.mjs";
test("UTF-8 digests keep spaces, empty input and newlines", () => {
  for (const text of ["", "abc", " 中文🌞\n "]) {
    const result = digest(text);
    assert.equal(result.size, Buffer.byteLength(text));
    assert.deepEqual(
      result.values,
      ["md5", "sha256", "sha512"].map((name) =>
        createHash(name).update(text).digest("hex"),
      ),
    );
  }
});
test("character selection, custom Unicode, exclusions and batch sizes", () => {
  const digits = alphabet("random", [true, false, false, false], "", true);
  assert.equal(digits.join(""), "23456789");
  assert.match(generate(digits, 8, 3), /^[2-9]{8}(\n[2-9]{8}){2}$/);
  assert.deepEqual(alphabet("custom", [], "🎯🎯a", false), ["🎯", "a"]);
  assert.equal(generate(["🎯"], 3, 1), "🎯🎯🎯");
  assert.match(generate(alphabet("hex"), 4096, 1), /^[a-f0-9]{4096}$/);
  assert.match(
    generate(null, 36, 1),
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
});
test("reject invalid size or empty alphabet", () => {
  for (const args of [
    [[], 1, 1],
    [["a"], 4097, 1],
    [["a"], 1.5, 1],
    [null, 36, 101],
    [["a"], 1, 0],
  ])
    assert.throws(() => generate(...args), RangeError);
});
