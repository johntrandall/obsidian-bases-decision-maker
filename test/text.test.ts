import { test } from "node:test";
import assert from "node:assert/strict";
import {
  asList,
  compareText,
  dateBoxValue,
  dropLeadingTitle,
  humanize,
  inputKind,
  nameMatcher,
  parseChoiceList,
  plainText,
  stripFrontmatter,
  toggleInList,
  valueText,
  wikilinkTarget,
} from "../src/text.ts";

test("plainText turns wikilinks into names", () => {
  assert.equal(plainText("[[companies/globex]]"), "globex");
  assert.equal(plainText("[[companies/globex|Globex Inc]]"), "Globex Inc");
  assert.equal(plainText("see [[a/b.md]] and [[c]]"), "see b and c");
  assert.equal(plainText("no links"), "no links");
});

test("parseChoiceList reads 'property: a | b | c'", () => {
  assert.deepEqual(parseChoiceList("status: todo | doing | done"), ["status", ["todo", "doing", "done"]]);
  assert.deepEqual(parseChoiceList("note.rating: 1 — Top | 2 — High"), ["rating", ["1 — Top", "2 — High"]]);
  assert.equal(parseChoiceList("no colon"), null);
  assert.equal(parseChoiceList("empty:"), null);
  assert.equal(parseChoiceList(": a | b"), null);
});

test("inputKind: a choice list wins, then Obsidian's property type, then what the records hold", () => {
  assert.equal(inputKind("text", true, false), "choice");
  assert.equal(inputKind(null, true, false), "choice");
  assert.equal(inputKind("multitext", true, false), "multi");
  assert.equal(inputKind("checkbox", false, false), "toggle");
  assert.equal(inputKind("number", false, false), "number");
  assert.equal(inputKind("date", false, false), "date");
  assert.equal(inputKind("datetime", false, false), "datetime");
  assert.equal(inputKind("text", false, true), "text");
  assert.equal(inputKind(null, false, true), "toggle");
  assert.equal(inputKind(null, false, false), "text");
  assert.equal(inputKind("some-plugin-type", false, false), "text");
});

test("asList and toggleInList", () => {
  assert.deepEqual(asList(null), []);
  assert.deepEqual(asList("a"), ["a"]);
  assert.deepEqual(asList(["a", 2, " "]), ["a", "2"]);
  const choices = ["red", "green", "blue"];
  assert.deepEqual(toggleInList(["blue"], "red", choices), ["red", "blue"]);
  assert.deepEqual(toggleInList(["red", "blue"], "red", choices), ["blue"]);
  assert.deepEqual(toggleInList(["other"], "green", choices), ["green", "other"]);
});

test("stripFrontmatter removes only a leading block", () => {
  assert.equal(stripFrontmatter("---\na: 1\n---\n# Title\n"), "# Title\n");
  assert.equal(stripFrontmatter("---\na: 1\n---"), "");
  assert.equal(stripFrontmatter("# Title\n\n---\nnot frontmatter\n---\n"), "# Title\n\n---\nnot frontmatter\n---\n");
});

test("dateBoxValue", () => {
  assert.equal(dateBoxValue("2026-12-05", false), "2026-12-05");
  assert.equal(dateBoxValue("2026-12-05T09:30:00", false), "2026-12-05");
  assert.equal(dateBoxValue("2026-12-05T09:30:00", true), "2026-12-05T09:30");
  assert.equal(dateBoxValue("2026-12-05", true), "2026-12-05T00:00");
  assert.equal(dateBoxValue(null, false), "");
  assert.equal(dateBoxValue("soon", false), "");
});

test("compareText: blanks last, numbers by size, natural text order", () => {
  assert.ok(compareText("", "a") > 0);
  assert.ok(compareText("a", "") < 0);
  assert.equal(compareText("", ""), 0);
  assert.ok(compareText("9", "10") < 0);
  assert.ok(compareText("$90,000", "$180,000") < 0);
  assert.ok(compareText("1 — Top", "2 — High") < 0);
  assert.ok(compareText("2026-12-01", "2026-11-30") > 0);
});

test("dropLeadingTitle removes only a first-line level-1 heading", () => {
  assert.equal(dropLeadingTitle("# Title\n\nBody text\n"), "Body text\n");
  assert.equal(dropLeadingTitle("\n# Title\nBody"), "Body");
  assert.equal(dropLeadingTitle("## Section\nBody"), "## Section\nBody");
  assert.equal(dropLeadingTitle("Body\n# Later heading\n"), "Body\n# Later heading\n");
});

test("humanize and wikilinkTarget", () => {
  assert.equal(humanize("agent_hq"), "Agent hq");
  assert.equal(humanize("stack-detail"), "Stack detail");
  assert.equal(wikilinkTarget("[[companies/globex]]"), "companies/globex");
  assert.equal(wikilinkTarget("[[companies/globex|Globex]]"), "companies/globex");
  assert.equal(wikilinkTarget("[[note#Heading]]"), "note");
  assert.equal(wikilinkTarget("see [[a]] and [[b]]"), null);
  assert.equal(wikilinkTarget("plain"), null);
});

test("nameMatcher: exact names and * patterns, note properties by default", () => {
  const hidden = nameMatcher(["type", "*_seen", "formula.helper_*", "file.mtime"]);
  assert.equal(hidden("note.type"), true);
  assert.equal(hidden("note.types"), false);
  assert.equal(hidden("note.agent_revise_request_seen"), true);
  assert.equal(hidden("note.seen"), false);
  assert.equal(hidden("formula.helper_rank"), true);
  assert.equal(hidden("formula.type"), false);
  assert.equal(hidden("file.mtime"), true);
  assert.equal(nameMatcher([])("note.anything"), false);
  assert.equal(nameMatcher(["a.b"])("note.aXb"), false);
});

test("valueText and asList never print [object Object]", () => {
  assert.equal(valueText({ name: "Dana", id: 7 }), "name: Dana, id: 7");
  assert.equal(valueText([{ name: "Dana" }, { name: "Pat", note: null }]), "name: Dana, name: Pat");
  assert.equal(valueText(["a", 2]), "a, 2");
  assert.equal(valueText(null), "");
  assert.deepEqual(asList([{ name: "Dana", role: "lead" }, "x"]), ["name: Dana, role: lead", "x"]);
});
