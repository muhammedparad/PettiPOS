/** Highlights matching substrings cleanly (case-insensitive) without HTML injection. */
export function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const idx = lower.indexOf(needle);
  if (idx < 0) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);
  return (
    <>
      {before}
      <mark className="rounded bg-purple-100 px-0.5 text-[#6302D1] font-semibold">{match}</mark>
      {after}
    </>
  );
}

/** Records and reads short-lived recent search queries per screen (non-sensitive UI convenience). */
export function readRecentSearches(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(`pettipos-recent:${key}`);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

export function pushRecentSearch(key: string, term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return readRecentSearches(key);
  const next = [
    clean,
    ...readRecentSearches(key).filter((x) => x.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 5);
  try {
    sessionStorage.setItem(`pettipos-recent:${key}`, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}
