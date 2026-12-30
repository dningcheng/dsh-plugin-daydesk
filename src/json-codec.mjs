// Validate only; render and serialize the original tokens, never JS numbers.
export function parse(text) {
  if (!text.trim()) return {};
  try {
    JSON.parse(text);
    const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g);
    let i = 0;
    function read() {
      const raw = tokens[i++];
      if (raw !== "{" && raw !== "[") return { raw };
      const end = raw === "{" ? "}" : "]";
      const items = [];
      while (tokens[i] !== end) {
        let label = "";
        if (raw === "{") {
          label = tokens[i] + ": ";
          i += 2;
        }
        items.push({ label, node: read() });
        if (tokens[i] === ",") i++;
      }
      i++;
      return { raw, end, items };
    }
    return { root: read(), compact: tokens.join("") };
  } catch (e) {
    return { error: e.message };
  }
}

export function formatJson(text, compact = false) {
  const parsed = parse(text);
  if (!parsed.root) throw new SyntaxError(parsed.error || "Empty JSON");
  if (compact) return parsed.compact;
  const { root } = parsed;
  function format({ raw, items, end }, indent = "") {
    if (!items) return raw;
    if (!items.length) return raw + end;
    if (indent.length > 200) throw Error("Depth");
    const next = indent + "  ";
    return (
      raw +
      "\n" +
      items
        .map(({ label, node }) => next + label + format(node, next))
        .join(",\n") +
      "\n" +
      indent +
      end
    );
  }
  return format(root);
}
export function pretty(text) {
  try {
    return formatJson(text);
  } catch {
    return text;
  }
}

// Wrap the token stream directly to retain exact numbers and duplicate keys.
export function toJsonString(text) {
  return JSON.stringify(formatJson(text, true));
}
export function fromJsonString(text) {
  const inner = JSON.parse(text);
  if (typeof inner !== "string") throw new TypeError("Expected a JSON string");
  return formatJson(inner);
}
