export function filterNames(items, query, untitled) {
  const normalize = (s) => s.normalize("NFKC").toLowerCase();
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter(({ name }) => {
    const text = normalize(name.trim() || untitled);
    return terms.every((term) => text.includes(term));
  });
}
