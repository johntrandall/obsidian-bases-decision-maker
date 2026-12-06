// Pure helpers, no Obsidian imports, so `node --test` can run them.

export type InputKind = "choice" | "multi" | "toggle" | "number" | "date" | "datetime" | "text";

/** "[[folder/note|Alias]]" -> "Alias"; "[[folder/note]]" -> "note"; anything else unchanged. */
export function plainText(text: string): string {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => {
    if (alias) return alias;
    const base = target.split("/").pop() ?? target;
    return base.replace(/\.md$/, "");
  });
}

/** "status: todo | doing | done" -> ["status", ["todo", "doing", "done"]] */
export function parseChoiceList(line: string): [string, string[]] | null {
  const at = line.indexOf(":");
  if (at < 1) return null;
  const key = line.slice(0, at).trim().replace(/^note\./, "");
  const choices = line
    .slice(at + 1)
    .split("|")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return key && choices.length ? [key, choices] : null;
}

/**
 * Which control a property gets. A choice list wins (buttons); otherwise Obsidian's own property type decides;
 * a property with no recorded type is a checkbox when any record holds true/false, and a text box otherwise.
 */
export function inputKind(widget: string | null, hasChoices: boolean, anyBoolean: boolean): InputKind {
  if (hasChoices) return widget === "multitext" || widget === "tags" || widget === "aliases" ? "multi" : "choice";
  switch (widget) {
    case "checkbox":
      return "toggle";
    case "number":
      return "number";
    case "date":
      return "date";
    case "datetime":
      return "datetime";
    case "text":
    case "multitext":
      return "text";
  }
  return anyBoolean ? "toggle" : "text";
}

/** A frontmatter value as the strings it holds: null -> [], "a" -> ["a"], ["a", 2] -> ["a", "2"]. */
export function asList(value: unknown): string[] {
  if (value == null) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => valueText(item)).filter((item) => item.length > 0);
}

/** Add the choice when absent, remove it when present; the result keeps the order of `choices`, unlisted values last. */
export function toggleInList(current: string[], choice: string, choices: string[]): string[] {
  const next = current.includes(choice) ? current.filter((item) => item !== choice) : [...current, choice];
  const rank = (item: string) => {
    const at = choices.indexOf(item);
    return at < 0 ? choices.length : at;
  };
  return [...next].sort((a, b) => rank(a) - rank(b));
}

/** The note without its frontmatter block. */
export function stripFrontmatter(text: string): string {
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  return match ? text.slice(match[0].length) : text;
}

/** The value a date or date-and-time box shows for a frontmatter value ("2026-12-05", "2026-12-05T09:30:00"). */
export function dateBoxValue(value: unknown, withTime: boolean): string {
  if (value == null) return "";
  const text = String(value).trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(text);
  if (!match) return "";
  if (!withTime) return match[1];
  return `${match[1]}T${match[2] ?? "00:00"}`;
}

/** Order two cell texts: blanks last, numbers by size, everything else by natural text order ("9" before "10"). */
export function compareText(a: string, b: string): number {
  if (a === "" || b === "") return a === b ? 0 : a === "" ? 1 : -1;
  const numeric = /^-?\d+(\.\d+)?$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Drop a first-line "# Heading" from a note's body: it repeats the title the record already shows. */
export function dropLeadingTitle(markdown: string): string {
  const match = /^\s*# [^\n]*(\n|$)/.exec(markdown);
  return match ? markdown.slice(match[0].length).replace(/^\s*\n/, "") : markdown;
}

/** "agent_hq" -> "Agent hq": a readable label for a property that has no display name. */
export function humanize(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** The link target inside "[[folder/note|Alias]]" or "[[folder/note]]", or null when the text is not one wikilink. */
export function wikilinkTarget(text: string): string | null {
  const match = /^\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]+)?\]\]\s*$/.exec(text);
  return match ? match[1].trim() : null;
}

/**
 * A test for property names against a list of names and patterns. "*" stands for any run of characters
 * ("*_seen", "agent_*"). An entry without a "note.", "formula." or "file." prefix means a note property.
 */
export function nameMatcher(patterns: string[]): (propertyId: string) => boolean {
  const tests = patterns
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.length > 0)
    .map((pattern) => (/^(note|formula|file)\./.test(pattern) ? pattern : `note.${pattern}`))
    .map((pattern) => new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`));
  return (propertyId) => tests.some((test) => test.test(propertyId));
}

/** One frontmatter value as readable text: a mapping reads "key: value, key: value", never "[object Object]". */
export function valueText(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(valueText).filter((item) => item.length > 0).join(", ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, valueText(item)])
      .filter(([, text]) => text.length > 0)
      .map(([key, text]) => `${key}: ${text}`)
      .join(", ");
  }
  return String(value).trim();
}
