import test from "node:test";
import assert from "node:assert/strict";
import {
  formatJson,
  pretty,
  toJsonString,
  fromJsonString,
} from "./json-codec.mjs";

test("format and compact keep numbers, duplicate keys, escapes and spaces inside strings", () => {
  const input = String.raw`{"id":99999999999999999999,"id":1e+55,"a":[true," spaced \" ",null,{},[]]}`;
  const prettyText = formatJson(input);
  assert.match(prettyText, /\n  "id": 99999999999999999999/);
  assert.equal(formatJson(prettyText, true), input);
});
test("JSON actions reject malformed bodies, plain responses remain readable", () => {
  for (const text of ["", "{foo}", "[1,]", "not JSON"]) {
    assert.throws(() => formatJson(text), SyntaxError);
    assert.throws(() => formatJson(text, true), SyntaxError);
    assert.equal(pretty(text), text);
  }
});
test("quoted JSON round trip preserves escapes, duplicate keys and long numbers", () => {
  const src = String.raw`{"name":"中文","id":9876543210123456789,"id":2,"items":["a\nb","C:\\temp","\"",null]}`;
  const quoted = toJsonString(formatJson(src));
  assert.equal(quoted, JSON.stringify(src));
  assert.equal(fromJsonString(quoted), formatJson(src));
  assert.equal(fromJsonString(toJsonString(quoted)), quoted);
  assert.equal(fromJsonString(String.raw`"{\"a\":1}"`), '{\n  "a": 1\n}');
});
test("reject non-string input, invalid inner JSON and malformed escaping", () => {
  for (const input of ["{}", "null", '"hello"', '"[1,]"', String.raw`"\x"`])
    assert.throws(() => fromJsonString(input));
  assert.throws(() => toJsonString("{broken}"));
});
