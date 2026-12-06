import {
  BasesAllOptions,
  BasesEntry,
  BasesPropertyId,
  BasesView,
  Component,
  MarkdownRenderer,
  NullValue,
  Plugin,
  QueryController,
  Scope,
  TFile,
  Value,
  parsePropertyId,
  setIcon,
} from "obsidian";

import {
  InputKind,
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
} from "./text";

const VIEW_TYPE = "decision-maker";

interface InputSpec {
  id: BasesPropertyId;
  key: string;
  label: string;
  kind: InputKind;
  choices: string[];
  /** True when the property lives on the linked note ("linked.<name>" in the view's list), not on the record. */
  linked: boolean;
}

interface ListGroup {
  label: string | null;
  entries: BasesEntry[];
}

class DecisionView extends BasesView {
  type = VIEW_TYPE;

  private rootEl: HTMLElement;
  private listEl: HTMLElement;
  private detailEl: HTMLElement;

  private entries: BasesEntry[] = [];
  private groups: ListGroup[] = [];
  private selectedPath: string | null = null;
  private selectedIndex = 0;
  private renderPending = false;
  /** A record to select as soon as it is back in the results (after an undo). */
  private wantedPath: string | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private lastDone: { path: string; id: BasesPropertyId; previous: unknown } | null = null;
  private inputs: InputSpec[] = [];
  private keyScope: Scope;
  private scopePushed = false;
  private linkedTimer = 0;
  private sessionDone = 0;
  /** The list's own sort, chosen in its header; null keeps the view's order (the Sort menu's). Not saved. */
  private listSort: { id: BasesPropertyId; descending: boolean } | null = null;
  private keysOpen = false;
  /** Owns whatever the detail pane rendered (the note's Markdown); replaced on every draw. */
  private detailChild: Component | null = null;
  private detailToken = 0;
  /** One per text, number, or date box on screen: saves the box if it changed. Run on blur and before moving on. */
  private commits: (() => void)[] = [];

  constructor(controller: QueryController, containerEl: HTMLElement) {
    super(controller);
    this.rootEl = containerEl.createDiv({ cls: "decision-maker" });
    this.rootEl.tabIndex = 0;
    this.listEl = this.rootEl.createDiv({ cls: "decision-maker-list" });
    this.detailEl = this.rootEl.createDiv({ cls: "decision-maker-detail" });
    this.rootEl.addEventListener("keydown", (event) => this.onKeydown(event));
    // The keys also work before anything in the view has been clicked: while this view's tab is the active one
    // and the focus is nowhere in particular (or elsewhere in the same tab, such as the Bases toolbar), a key
    // pressed in the window is handled here. Typing anywhere, and any other tab or pane, is left alone.
    this.registerDomEvent(this.rootEl.ownerDocument, "keydown", (event: KeyboardEvent) => {
      if (event.defaultPrevented || !this.rootEl.isConnected || this.rootEl.offsetParent === null) return;
      const target = event.target as HTMLElement | null;
      if (!target || this.rootEl.contains(target)) return; // the view's own listener has it
      const leafEl = this.rootEl.closest(".workspace-leaf");
      if (!leafEl || !leafEl.classList.contains("mod-active") || leafEl.querySelectorAll(".decision-maker").length !== 1) return;
      const active = this.rootEl.ownerDocument.activeElement;
      if (active && active !== this.rootEl.ownerDocument.body && !leafEl.contains(active)) return;
      if (target !== this.rootEl.ownerDocument.body && !leafEl.contains(target)) return;
      if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName)) return;
      if (this.rootEl.ownerDocument.querySelector(".modal-container, .menu, .suggestion-container")) return;
      this.onKeydown(event);
    });
    // Mod+Enter belongs to an Obsidian hotkey, which takes the key before this view sees it. While the focus is
    // inside the view, a key scope of our own (Obsidian's documented way) gives it to "save and done" in a box.
    this.keyScope = new Scope(this.app.scope);
    this.keyScope.register(["Mod"], "Enter", () => {
      if (!this.isTyping()) return true;
      void this.markDone();
      return false;
    });
    this.rootEl.addEventListener("focusin", () => {
      if (!this.scopePushed) {
        this.app.keymap.pushScope(this.keyScope);
        this.scopePushed = true;
      }
    });
    // The query does not always re-run when a linked note changes, so the detail is redrawn on that note's change.
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        const entry = this.entries[this.selectedIndex];
        if (!entry || this.linkedFile(entry)?.path !== file.path) return;
        window.clearTimeout(this.linkedTimer);
        this.linkedTimer = window.setTimeout(() => {
          if (this.isTyping()) this.renderPending = true;
          else this.render();
        }, 150);
      }),
    );
    this.rootEl.addEventListener("focusout", () => {
      // A text field was being edited when new data arrived: draw it now.
      window.setTimeout(() => {
        if (this.scopePushed && !this.rootEl.contains(this.rootEl.ownerDocument.activeElement)) {
          this.app.keymap.popScope(this.keyScope);
          this.scopePushed = false;
        }
        if (this.renderPending && !this.isTyping()) this.render();
      }, 0);
    });
  }

  onunload(): void {
    if (this.scopePushed) this.app.keymap.popScope(this.keyScope);
    this.scopePushed = false;
    this.rootEl.remove();
  }

  onDataUpdated(): void {
    if (this.isTyping()) {
      this.renderPending = true;
      return;
    }
    this.render();
  }

  // ---------------------------------------------------------------- config

  private listOption(key: string): string[] {
    const value = this.config.get(key);
    if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter((v) => v.length > 0);
    if (typeof value === "string" && value.trim()) return [value.trim()];
    return [];
  }

  private toPropertyId(name: string): BasesPropertyId {
    if (/^(note|file|formula)\./.test(name)) return name as BasesPropertyId;
    return `note.${name}` as BasesPropertyId;
  }

  private propertyListOption(key: string): BasesPropertyId[] {
    return this.listOption(key).map((name) => this.toPropertyId(name));
  }

  private frontmatter(file: TFile): Record<string, unknown> {
    return (this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as Record<string, unknown>;
  }

  /** Choice lists: the view's own "Choices" option first, then the Custom Selectors plugin's lists. */
  private choiceMap(): Map<string, string[]> {
    const map = new Map<string, string[]>();
    // Undocumented: the Custom Selectors plugin's settings (settings.selectors: {name, options}[]),
    // read 2026-12-05 from custom-selectors' main.js. If the plugin or the shape is absent, nothing is read.
    const selectors = (this.app as unknown as { plugins?: { plugins?: Record<string, any> } }).plugins?.plugins?.[
      "custom-selectors"
    ]?.settings?.selectors;
    if (Array.isArray(selectors)) {
      for (const selector of selectors) {
        if (!selector || typeof selector.name !== "string" || !Array.isArray(selector.options)) continue;
        const name = selector.name.replace(/^selector\./, "");
        const options = selector.options.map((o: unknown) => String(o)).filter((o: string) => o.length > 0);
        if (name && options.length) map.set(name, options);
      }
    }
    for (const line of this.listOption("choiceLists")) {
      const parsed = parseChoiceList(line);
      if (parsed) map.set(parsed[0], parsed[1]);
    }
    return map;
  }

  /** Obsidian's own type for a property ("text", "number", "checkbox", "date", "datetime", "multitext"), or null. */
  private propertyWidget(key: string): string | null {
    // Undocumented: app.metadataTypeManager.getPropertyInfo(name) -> { name, widget }, read 2026-12-05 on
    // Obsidian 1.16.0. If it is absent or throws, the control is chosen from the records' values instead.
    try {
      const manager = (this.app as unknown as { metadataTypeManager?: { getPropertyInfo?: (name: string) => any } })
        .metadataTypeManager;
      const widget = manager?.getPropertyInfo?.(key)?.widget;
      return typeof widget === "string" ? widget : null;
    } catch {
      return null;
    }
  }

  /**
   * "Also mark the value of": for a choice property, another property (usually a formula reading a linked note)
   * whose value is outlined on the buttons, so the reviewer sees what already stands without a copy being written.
   */
  private referenceMap(): Map<string, BasesPropertyId> {
    const map = new Map<string, BasesPropertyId>();
    for (const line of this.listOption("referenceValues")) {
      const at = line.indexOf(":");
      if (at < 1) continue;
      const key = line.slice(0, at).trim().replace(/^note\./, "");
      const source = line.slice(at + 1).trim();
      if (key && source) map.set(key, this.toPropertyId(source));
    }
    return map;
  }

  private buildInputs(): InputSpec[] {
    const choices = this.choiceMap();
    // "Always one value": a choice property that must never be written as a list, whatever Obsidian's type for it.
    const isSingle = nameMatcher(this.listOption("singleChoiceProperties"));
    const specs: InputSpec[] = [];
    for (const name of this.listOption("inputProperties")) {
      const linked = /^linked\./.test(name);
      const id = this.toPropertyId(linked ? name.replace(/^linked\./, "") : name);
      const parsed = parsePropertyId(id);
      if (parsed.type !== "note") continue; // only a note's own properties can be written
      const key = parsed.name;
      if (linked) {
        // A property of the linked note: its choices and type are looked up by its own name.
        const list = choices.get(key) ?? [];
        const displayName = this.config.getDisplayName(id);
        specs.push({
          id,
          key,
          label: displayName && displayName !== key ? displayName : humanize(this.stripPrefix(key)),
          kind: ((kind) => (kind === "multi" && isSingle(id) ? "choice" : kind))(
            inputKind(this.propertyWidget(key), list.length > 0, false),
          ),
          choices: list,
          linked: true,
        });
        continue;
      }
      const list = choices.get(key) ?? [];
      const anyBoolean = this.entries.some((entry) => typeof this.frontmatter(entry.file)[key] === "boolean");
      let kind = inputKind(this.propertyWidget(key), list.length > 0, anyBoolean);
      if (kind === "multi" && isSingle(id)) kind = "choice";
      specs.push({ id, key, label: this.config.getDisplayName(id), kind, choices: list, linked: false });
    }
    return specs;
  }

  // ---------------------------------------------------------------- values

  private isEmpty(value: Value | null): boolean {
    if (value == null || value instanceof NullValue) return true;
    return value.toString().trim() === "";
  }

  private text(entry: BasesEntry, id: BasesPropertyId | null): string {
    if (!id) return "";
    const value = entry.getValue(id);
    if (this.isEmpty(value)) return "";
    return plainText((value as Value).toString());
  }

  private renderValue(el: HTMLElement, value: Value): void {
    try {
      value.renderTo(el, this.app.renderContext);
    } catch {
      el.setText(plainText(value.toString()));
    }
  }

  /** A fact's value. A list of several entries (a log) gets one line per entry; everything else renders as Bases does. */
  private renderFact(el: HTMLElement, entry: BasesEntry, id: BasesPropertyId, value: Value): void {
    const parsed = parsePropertyId(id);
    const raw = parsed.type === "note" ? this.frontmatter(entry.file)[parsed.name] : null;
    if (Array.isArray(raw) && raw.length > 1 && raw.every((item) => typeof item === "string" && !/\[\[/.test(item))) {
      const list = el.createEl("ul", { cls: "decision-maker-items" });
      for (const item of raw) list.createEl("li", { text: item as string });
      return;
    }
    this.renderValue(el, value);
  }

  /** A linked note's property name without a namespace prefix the view lists ("agent_hq" -> "hq"), for its label. */
  private stripPrefix(key: string): string {
    for (const prefix of this.listOption("linkedLabelPrefixes")) {
      if (key.startsWith(prefix) && key.length > prefix.length) return key.slice(prefix.length);
    }
    return key;
  }

  /** The note the record links to through the view's "Link to the other note" property, or null. */
  private linkedFile(entry: BasesEntry): TFile | null {
    const linkedId = this.config.getAsPropertyId("linkedProperty");
    if (!linkedId) return null;
    const parsed = parsePropertyId(linkedId);
    const raw = parsed.type === "note" ? this.frontmatter(entry.file)[parsed.name] : null;
    const target = typeof raw === "string" ? wikilinkTarget(raw) : null;
    return target ? this.app.metadataCache.getFirstLinkpathDest(target, entry.file.path) : null;
  }

  /** The linked note's own done mark ("Reviewed" for a company): its property name and the value that means done. */
  private linkedDone(): { key: string; id: BasesPropertyId; target: boolean; label: string } | null {
    const name = this.config.get("linkedDoneProperty");
    if (typeof name !== "string" || !name.trim() || !this.config.getAsPropertyId("linkedProperty")) return null;
    const key = name.trim().replace(/^(linked|note)\./, "");
    const label = this.config.get("linkedDoneLabel");
    return {
      key,
      id: `note.${key}` as BasesPropertyId,
      target: this.config.get("linkedDoneWhen") !== "unticked",
      label: typeof label === "string" && label.trim() ? label.trim() : "Reviewed",
    };
  }

  private toggleLinkedDone(): void {
    const entry = this.entries[this.selectedIndex];
    const done = this.linkedDone();
    const file = entry ? this.linkedFile(entry) : null;
    if (!done || !file) return;
    const isDone = this.frontmatter(file)[done.key] === done.target;
    void this.write(file, done.id, isDone ? !done.target : done.target);
  }

  /** The file an input reads and writes: the record's own note, or the linked note for a "linked." input. */
  private targetFile(entry: BasesEntry, input: InputSpec): TFile | null {
    return input.linked ? this.linkedFile(entry) : entry.file;
  }

  /**
   * The linked record's box: data that lives on another note (a quote's vendor, a task's project), drawn apart from
   * the record's own fields so its source is plain. First the view's properties named under "Shown first in the
   * linked box" (formulas that read the linked note), then every property of the linked note that holds a value,
   * except those under "Never show from the linked note".
   */
  private renderLinked(parent: HTMLElement, entry: BasesEntry, linkedId: BasesPropertyId, first: BasesPropertyId[]): void {
    const parsed = parsePropertyId(linkedId);
    const raw = parsed.type === "note" ? this.frontmatter(entry.file)[parsed.name] : null;
    const target = typeof raw === "string" ? wikilinkTarget(raw) : null;
    const file = target ? this.app.metadataCache.getFirstLinkpathDest(target, entry.file.path) : null;
    if (!target) return;

    const box = parent.createDiv({ cls: "decision-maker-linked" });
    const head = box.createDiv({ cls: "decision-maker-linked-head" });
    setIcon(head.createSpan({ cls: "decision-maker-linked-icon" }), "link");
    head.createSpan({ cls: "decision-maker-linked-kind", text: `${this.config.getDisplayName(linkedId)}:` });
    const anchor = head.createEl("a", { cls: "internal-link", text: file ? file.basename : plainText(String(raw)) });
    anchor.addEventListener("click", (event) => {
      event.preventDefault();
      void this.app.workspace.openLinkText(target, entry.file.path, "tab");
    });
    head.createSpan({
      cls: "decision-maker-linked-source",
      text: file ? `from ${file.path}` : "the linked note was not found",
    });

    const body = box.createDiv({ cls: "decision-maker-linked-body" });
    const shortEl = body.createDiv({ cls: "decision-maker-grid" });
    const longEl = body.createDiv({ cls: "decision-maker-long" });
    const add = (label: string, text: string, render: (el: HTMLElement) => void) => {
      const fact = (text.length > 48 ? longEl : shortEl).createDiv({ cls: "decision-maker-fact" });
      fact.createDiv({ cls: "decision-maker-label", text: label });
      render(fact.createDiv({ cls: "decision-maker-value" }));
    };
    for (const id of first) {
      const value = entry.getValue(id);
      if (this.isEmpty(value)) continue;
      add(this.config.getDisplayName(id), (value as Value).toString(), (el) => this.renderValue(el, value as Value));
    }
    if (file) {
      const isHidden = nameMatcher(this.listOption("linkedHidden"));
      // A linked property with a control in the panel is shown there, not twice.
      const hidden = new Set<string>(this.inputs.filter((input) => input.linked).map((input) => input.key));
      const doneMark = this.linkedDone();
      if (doneMark) hidden.add(doneMark.key);
      const linked = this.frontmatter(file);
      for (const key of Object.keys(linked)) {
        if (key === "position" || hidden.has(key) || isHidden(`note.${key}`)) continue;
        const value = linked[key];
        const items = Array.isArray(value) ? asList(value) : null;
        const text = items ? items.map(plainText).join(", ") : value == null ? "" : plainText(valueText(value)).trim();
        if (text === "" || value === false) continue;
        const displayName = this.config.getDisplayName(`note.${key}` as BasesPropertyId);
        const label = displayName && displayName !== key ? displayName : humanize(this.stripPrefix(key));
        add(label, text, (el) => {
          if (items && items.length > 1 && text.length > 48) {
            const list = el.createEl("ul", { cls: "decision-maker-items" });
            for (const item of items) list.createEl("li", { text: plainText(item) });
          } else if (/^https?:\/\/\S+$/.test(text)) {
            el.createEl("a", { cls: "external-link", text, href: text });
          } else {
            el.setText(value === true ? "yes" : text);
          }
        });
      }
    }
    if (!shortEl.childElementCount) shortEl.remove();
    if (!longEl.childElementCount) longEl.remove();
    if (!body.childElementCount) body.createDiv({ cls: "decision-maker-blank", text: "Nothing to show from this note." });
    if (file && this.config.get("linkedShowBody") === true) {
      const token = this.detailToken;
      const child = this.detailChild;
      void this.app.vault.cachedRead(file).then((text) => {
        if (token !== this.detailToken || !child) return;
        const markdown = dropLeadingTitle(stripFrontmatter(text)).trim();
        if (!markdown) return;
        const noteEl = box.createDiv({ cls: "decision-maker-linked-note" });
        noteEl.createDiv({ cls: "decision-maker-label", text: "Body" });
        const rendered = noteEl.createDiv({ cls: "decision-maker-note-text markdown-rendered" });
        void MarkdownRenderer.render(this.app, markdown, rendered, file.path, child);
      });
    }
  }

  private titleOf(entry: BasesEntry): string {
    return this.text(entry, this.config.getAsPropertyId("titleProperty")) || entry.file.basename;
  }

  // ---------------------------------------------------------------- render

  private isTyping(): boolean {
    const active = this.rootEl.ownerDocument.activeElement;
    if (!active || !this.rootEl.contains(active)) return false;
    return active.tagName === "TEXTAREA" || (active.tagName === "INPUT" && (active as HTMLInputElement).type !== "checkbox");
  }

  private render(): void {
    this.renderPending = false;
    const hadFocus = this.rootEl.contains(this.rootEl.ownerDocument.activeElement);
    const listScroll = this.listEl.querySelector(".decision-maker-rows")?.scrollTop ?? 0;
    const detailScroll = this.detailEl.scrollTop;
    const pathBefore = this.selectedPath;

    const grouped = this.data.groupedData;
    this.groups = grouped.map((group) => ({
      label: group.hasKey() && group.key ? plainText(group.key.toString()) : null,
      entries: group.entries,
    }));
    const sort = this.listSort;
    if (sort) {
      // Sorted inside each group, so the view's grouping still leads.
      const sign = sort.descending ? -1 : 1;
      for (const group of this.groups) {
        const keyed = group.entries.map((entry) => ({ entry, key: this.text(entry, sort.id) }));
        keyed.sort((a, b) => {
          if (a.key === "" || b.key === "") return compareText(a.key, b.key); // blanks last either way
          return sign * compareText(a.key, b.key);
        });
        group.entries = keyed.map((item) => item.entry);
      }
    }
    this.entries = this.groups.flatMap((group) => group.entries);
    this.inputs = this.buildInputs();

    if (this.wantedPath) {
      if (this.entries.some((entry) => entry.file.path === this.wantedPath)) {
        this.selectedPath = this.wantedPath;
        this.wantedPath = null;
      }
    }
    let index = this.selectedPath ? this.entries.findIndex((entry) => entry.file.path === this.selectedPath) : -1;
    if (index < 0) index = Math.min(this.selectedIndex, Math.max(this.entries.length - 1, 0));
    this.selectedIndex = index;
    this.selectedPath = this.entries[index]?.file.path ?? null;

    this.renderList();
    const rows = this.listEl.querySelector(".decision-maker-rows");
    if (rows) rows.scrollTop = listScroll;
    this.renderDetail(this.selectedPath === pathBefore ? detailScroll : 0);
    this.revealSelectedRow();
    if (hadFocus) this.rootEl.focus({ preventScroll: true });
  }

  private renderList(): void {
    this.listEl.empty();
    const subtitleId = this.config.getAsPropertyId("subtitleProperty");
    const metaIds = this.propertyListOption("listProperties");

    const header = this.listEl.createDiv({ cls: "decision-maker-list-header" });
    header.createDiv({ cls: "decision-maker-count", text: this.countText() });
    const sortEl = header.createDiv({ cls: "decision-maker-sort" });
    const picker = sortEl.createEl("select", { cls: "dropdown decision-maker-sort-by" });
    picker.createEl("option", { value: "", text: "Sort: the view's order" });
    const sortable = new Set<BasesPropertyId>([...this.config.getOrder(), ...metaIds]);
    for (const id of sortable) {
      picker.createEl("option", { value: id, text: `Sort: ${this.config.getDisplayName(id)}` });
    }
    picker.value = this.listSort?.id ?? "";
    picker.addEventListener("change", () => {
      this.listSort = picker.value ? { id: picker.value as BasesPropertyId, descending: false } : null;
      this.render();
      this.rootEl.focus({ preventScroll: true });
    });
    if (this.listSort) {
      const flip = sortEl.createEl("button", { cls: "clickable-icon decision-maker-sort-flip" });
      flip.setAttribute("aria-label", this.listSort.descending ? "Largest first" : "Smallest first");
      setIcon(flip, this.listSort.descending ? "arrow-down-wide-narrow" : "arrow-up-narrow-wide");
      flip.addEventListener("click", () => {
        if (this.listSort) this.listSort.descending = !this.listSort.descending;
        this.render();
      });
    }

    const rows = this.listEl.createDiv({ cls: "decision-maker-rows" });
    const showGroupLabels = this.groups.length > 1 || this.groups.some((group) => group.label !== null);
    let index = 0;
    for (const group of this.groups) {
      if (showGroupLabels) {
        rows.createDiv({ cls: "decision-maker-group", text: `${group.label ?? "None"} · ${group.entries.length}` });
      }
      for (const entry of group.entries) {
        const rowIndex = index++;
        const row = rows.createDiv({ cls: "decision-maker-row" });
        row.dataset.index = String(rowIndex);
        if (rowIndex === this.selectedIndex) row.addClass("is-selected");
        row.createDiv({ cls: "decision-maker-row-title", text: this.titleOf(entry) });
        const subtitle = this.text(entry, subtitleId);
        if (subtitle) row.createDiv({ cls: "decision-maker-row-subtitle", text: subtitle });
        const metas = metaIds.map((id) => this.text(entry, id)).filter((text) => text.length > 0);
        const filled = this.filledChips(entry);
        if (this.isDone(entry)) filled.unshift(`✓ ${this.doneLabel()}`);
        if (metas.length || filled.length) {
          const metaEl = row.createDiv({ cls: "decision-maker-row-meta" });
          for (const chip of filled) metaEl.createSpan({ cls: "decision-maker-chip is-filled", text: chip });
          for (const meta of metas) metaEl.createSpan({ cls: "decision-maker-chip", text: meta });
        }
        row.addEventListener("click", () => this.select(rowIndex));
      }
    }
  }

  private countText(): string {
    if (!this.entries.length) return this.sessionDone ? `0 left · ${this.sessionDone} done this session` : "0 records";
    const position = `${this.selectedIndex + 1} of ${this.entries.length}`;
    return this.sessionDone ? `${position} · ${this.sessionDone} done this session` : position;
  }

  /** What the reviewer has already filled in on a record, for its list row. */
  private filledChips(entry: BasesEntry): string[] {
    const chips: string[] = [];
    for (const input of this.inputs) {
      if (input.linked) continue; // a list row shows what was filled in on the record itself
      const value = this.frontmatter(entry.file)[input.key];
      if (value == null || value === "" || value === false) continue;
      if (input.kind === "toggle") chips.push(`✓ ${input.label.replace(/^[^\p{L}\p{N}]+/u, "")}`);
      else if (input.kind === "text") chips.push("✎");
      else chips.push(...asList(value));
    }
    return chips;
  }

  private revealSelectedRow(): void {
    const row = this.listEl.querySelector(".decision-maker-row.is-selected");
    if (row instanceof HTMLElement) row.scrollIntoView({ block: "nearest" });
  }

  private renderDetail(scrollTop = 0): void {
    this.detailEl.empty();
    if (this.detailChild) this.removeChild(this.detailChild);
    const child = (this.detailChild = this.addChild(new Component()));
    const token = ++this.detailToken;
    this.commits = [];
    const entry = this.entries[this.selectedIndex];
    if (!entry) {
      const empty = this.detailEl.createDiv({ cls: "decision-maker-empty" });
      empty.createDiv({ cls: "decision-maker-empty-title", text: "Nothing left in this queue" });
      if (this.sessionDone) empty.createDiv({ text: `${this.sessionDone} done this session` });
      if (this.lastDone) {
        const undo = empty.createEl("button", { text: "Undo the last one (U)" });
        undo.addEventListener("click", () => void this.undo());
      }
      return;
    }

    const titleId = this.config.getAsPropertyId("titleProperty");
    const subtitleId = this.config.getAsPropertyId("subtitleProperty");
    const linkId = this.config.getAsPropertyId("linkProperty");
    const doneId = this.config.getAsPropertyId("doneProperty");
    const inputIds = new Set<string>(this.inputs.filter((input) => !input.linked).map((input) => input.id));

    // Header: title, subtitle, and the two ways out (the link, the note itself).
    const header = this.detailEl.createDiv({ cls: "decision-maker-header" });
    const heading = header.createDiv({ cls: "decision-maker-heading" });
    const titleEl = heading.createDiv({ cls: "decision-maker-title", text: this.titleOf(entry) });
    if (this.isDone(entry)) titleEl.createSpan({ cls: "decision-maker-done-badge", text: `✓ ${this.doneLabel()}` });
    const subtitleValue = subtitleId ? entry.getValue(subtitleId) : null;
    if (subtitleValue && !this.isEmpty(subtitleValue)) {
      const subtitleEl = heading.createDiv({ cls: "decision-maker-subtitle" });
      const wikilink = /^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/.exec(subtitleValue.toString().trim());
      if (wikilink) {
        // A link to another note (a quote's vendor, say): show its name, open it in a new tab.
        const anchor = subtitleEl.createEl("a", { cls: "internal-link", text: plainText(subtitleValue.toString()) });
        anchor.addEventListener("click", (event) => {
          event.preventDefault();
          void this.app.workspace.openLinkText(wikilink[1], entry.file.path, "tab");
        });
      } else {
        this.renderValue(subtitleEl, subtitleValue);
      }
    }
    const linkedDone = this.linkedDone();
    const linkedForBadge = linkedDone ? this.linkedFile(entry) : null;
    if (linkedDone && linkedForBadge && this.frontmatter(linkedForBadge)[linkedDone.key] === linkedDone.target) {
      // Seen at once, at the top of every record of an already-reviewed linked note.
      const subtitleEl = heading.querySelector(".decision-maker-subtitle") ?? heading.createDiv({ cls: "decision-maker-subtitle" });
      subtitleEl.createSpan({ cls: "decision-maker-done-badge", text: `✓ ${linkedDone.label}` });
    }
    const actions = header.createDiv({ cls: "decision-maker-actions" });
    const link = this.text(entry, linkId);
    if (link) {
      const open = actions.createEl("button", { cls: "decision-maker-action" });
      setIcon(open.createSpan(), "external-link");
      open.createSpan({ text: `${this.config.getDisplayName(linkId as BasesPropertyId)} (O)` });
      open.addEventListener("click", () => this.openLink());
    }
    const note = actions.createEl("button", { cls: "decision-maker-action" });
    setIcon(note.createSpan(), "file-text");
    note.createSpan({ text: "Open note (Enter)" });
    note.addEventListener("click", () => this.openNote());

    const body = this.detailEl.createDiv({ cls: "decision-maker-body" });
    const facts = body.createDiv({ cls: "decision-maker-facts" });
    const panel = body.createDiv({ cls: "decision-maker-panel" });

    // Facts: short values in a grid to scan, long text below at full width, empty ones named in one line.
    const recordLabel = this.config.get("recordLabel");
    let own = facts;
    if (typeof recordLabel === "string" && recordLabel.trim()) {
      // The record's own fields in a named box, so they read apart from a linked note's box and the body.
      const recordBox = facts.createDiv({ cls: "decision-maker-record" });
      recordBox.createDiv({ cls: "decision-maker-record-head", text: recordLabel.trim() });
      own = recordBox.createDiv({ cls: "decision-maker-record-body" });
    }
    const shortEl = own.createDiv({ cls: "decision-maker-grid" });
    const longEl = own.createDiv({ cls: "decision-maker-long" });
    const emptyNames: string[] = [];
    const footerIds = new Set<string>(this.propertyListOption("footerProperties"));
    const linkedId = this.config.getAsPropertyId("linkedProperty");
    const linkedFirst = linkedId ? this.propertyListOption("linkedFirst") : [];
    const linkedFirstIds = new Set<string>(linkedFirst);
    for (const id of this.config.getOrder()) {
      if (id === titleId || id === subtitleId || id === linkId || id === doneId || inputIds.has(id)) continue;
      if (id === "file.name" || footerIds.has(id) || linkedFirstIds.has(id)) continue;
      const value = entry.getValue(id);
      const label = this.config.getDisplayName(id);
      if (this.isEmpty(value)) {
        emptyNames.push(label);
        continue;
      }
      const isLong = (value as Value).toString().length > 48;
      const fact = (isLong ? longEl : shortEl).createDiv({ cls: "decision-maker-fact" });
      fact.createDiv({ cls: "decision-maker-label", text: label });
      this.renderFact(fact.createDiv({ cls: "decision-maker-value" }), entry, id, value as Value);
    }
    // Fields the view does not list show up on their own (a field added to the records next week is not missed),
    // after the listed ones, unless the view hides them. Blank ones are left out without a mention.
    if (this.config.get("showUnlisted") !== false) {
      const listed = new Set<string>(this.config.getOrder());
      const isHidden = nameMatcher(this.listOption("hiddenProperties"));
      for (const id of this.allProperties) {
        if (listed.has(id) || isHidden(id) || footerIds.has(id) || inputIds.has(id) || linkedFirstIds.has(id)) continue;
        if (id === titleId || id === subtitleId || id === linkId || id === doneId) continue;
        if (parsePropertyId(id).type === "file") continue;
        const value = entry.getValue(id);
        if (this.isEmpty(value)) continue;
        const isLong = (value as Value).toString().length > 48;
        const fact = (isLong ? longEl : shortEl).createDiv({ cls: "decision-maker-fact is-unlisted" });
        fact.createDiv({ cls: "decision-maker-label", text: this.config.getDisplayName(id) });
        this.renderFact(fact.createDiv({ cls: "decision-maker-value" }), entry, id, value as Value);
      }
    }
    if (!shortEl.childElementCount) shortEl.remove();
    if (!longEl.childElementCount) longEl.remove();
    if (emptyNames.length) {
      own.createDiv({ cls: "decision-maker-blank", text: `Blank: ${emptyNames.join(" · ")}` });
    }

    // The linked note gets a row of its own: its box on the left and, level with the box's top, a panel of the
    // controls that save on it. Placed last by default, or right under the record's fields.
    const linkedLast = this.config.get("linkedPosition") !== "afterRecord";
    const linkedNote = this.linkedFile(entry);
    let tail = facts;
    let linkedPanel: HTMLElement | null = null;
    const addLinkedRow = () => {
      if (!linkedId) return;
      const row = this.detailEl.createDiv({ cls: "decision-maker-body is-linked-row" });
      this.renderLinked(row.createDiv({ cls: "decision-maker-facts" }), entry, linkedId, linkedFirst);
      linkedPanel = row.createDiv({ cls: "decision-maker-panel is-linked" });
      const head = linkedPanel.createDiv({ cls: "decision-maker-linked-panel-head" });
      head.setText(`${this.config.getDisplayName(linkedId)}: ${linkedNote ? linkedNote.basename : "none"}`);
    };
    if (!linkedLast) {
      addLinkedRow();
      if (linkedId) {
        // The body and the shown-last fields follow in a third row, under the linked note's.
        const row = this.detailEl.createDiv({ cls: "decision-maker-body" });
        tail = row.createDiv({ cls: "decision-maker-facts" });
        row.createDiv({ cls: "decision-maker-panel-spacer" });
      }
    }

    // Order at the foot of the facts: the note's text, then the "shown last" properties (a log, an audit trail).
    const noteSlot = tail.createDiv();
    if (footerIds.size) {
      const footerEl = tail.createDiv({ cls: "decision-maker-long decision-maker-footer-facts" });
      for (const id of footerIds) {
        const value = entry.getValue(id as BasesPropertyId);
        if (this.isEmpty(value)) continue;
        const fact = footerEl.createDiv({ cls: "decision-maker-fact" });
        fact.createDiv({ cls: "decision-maker-label", text: this.config.getDisplayName(id as BasesPropertyId) });
        this.renderFact(fact.createDiv({ cls: "decision-maker-value" }), entry, id as BasesPropertyId, value as Value);
      }
      if (!footerEl.childElementCount) footerEl.remove();
    }
    if (linkedLast) addLinkedRow();
    if (this.config.get("showBody") === true) {
      void this.app.vault.cachedRead(entry.file).then((text) => {
        if (token !== this.detailToken) return; // another record is on screen by now
        const markdown = dropLeadingTitle(stripFrontmatter(text)).trim();
        if (!markdown) return;
        const noteEl = noteSlot.createDiv({ cls: "decision-maker-note" });
        const bodyLabel = this.config.get("bodyLabel");
        noteEl.createDiv({
          cls: "decision-maker-label",
          text: typeof bodyLabel === "string" && bodyLabel.trim() ? bodyLabel.trim() : "Body",
        });
        const rendered = noteEl.createDiv({ cls: "decision-maker-note-text markdown-rendered" });
        void MarkdownRenderer.render(this.app, markdown, rendered, entry.file.path, child).then(() => {
          if (token === this.detailToken && scrollTop) this.detailEl.scrollTop = scrollTop;
        });
      });
    }

    // Panel: the properties the reviewer fills in, then the done button.
    let choiceCount = 0;
    let toggleCount = 0;
    let textCount = 0;
    // Keys are listed where they act: the record's under the record's controls, the linked note's under its own,
    // and the ones that act on neither (moving, opening, this list) under "Everywhere".
    const keys: [string, string][] = [];
    const linkedKeys: [string, string][] = [];
    const globalKeys: [string, string][] = [["J / K, ↓ / ↑", "Next / previous record"]];
    const references = this.referenceMap();
    if (!this.inputs.length && !doneId) {
      panel.createDiv({
        cls: "decision-maker-hint",
        text: "Nothing to fill in yet. In this view's settings, list the properties you decide on under “Properties you fill in”, and pick a done checkbox.",
      });
    }
    for (const input of this.inputs) {
      const field = ((input.linked && linkedPanel) || panel).createDiv({ cls: "decision-maker-field" });
      const file = input.linked ? linkedNote : entry.file;
      if (!file) {
        this.fieldLabel(field, input.label, "");
        field.createDiv({ cls: "decision-maker-reference", text: "No linked note on this record." });
        continue;
      }
      if (input.linked) {
        field.addClass("is-linked");
        field.createDiv({ cls: "decision-maker-linked-target", text: `Saved on ${file.basename}` });
      }
      const current = this.frontmatter(file)[input.key];
      if (input.kind === "choice" || input.kind === "multi") {
        const last = Math.min(input.choices.length, 9);
        const hint = choiceCount === 0 ? `1–${last}` : choiceCount === 1 ? `⇧ 1–${last}` : "";
        choiceCount++;
        if (hint) {
          (input.linked ? linkedKeys : keys).push([
            hint,
            input.kind === "multi" ? `${input.label} (several)` : `${input.label} (again clears)`,
          ]);
        }
        this.fieldLabel(field, input.label, hint);
        const buttons = field.createDiv({ cls: "decision-maker-choices" });
        const held = asList(current);
        const referenceId = references.get(input.key);
        const referenceValue = referenceId ? entry.getValue(referenceId) : null;
        const reference = referenceValue && !this.isEmpty(referenceValue) ? plainText(referenceValue.toString()).trim() : "";
        for (const choice of input.choices) {
          const button = buttons.createEl("button", { cls: "decision-maker-choice", text: choice });
          if (held.includes(choice)) button.addClass("is-active");
          if (choice === reference) button.addClass("is-reference");
          button.addEventListener("click", () => void this.choose(file, input, choice));
        }
        for (const other of held.filter((item) => !input.choices.includes(item))) {
          // A value the list does not offer: shown, and a click removes it.
          const button = buttons.createEl("button", { cls: "decision-maker-choice is-active is-unlisted", text: other });
          button.addEventListener("click", () => void this.choose(file, input, other));
        }
        if (referenceId) {
          field.createDiv({
            cls: "decision-maker-reference",
            text: reference
              ? `Outlined: ${this.config.getDisplayName(referenceId)}`
              : `${this.config.getDisplayName(referenceId)}: none yet`,
          });
        }
      } else if (input.kind === "toggle") {
        const hint = toggleCount === 0 ? "X" : "";
        if (hint) (input.linked ? linkedKeys : keys).push([hint, input.label]);
        toggleCount++;
        const label = field.createEl("label", { cls: "decision-maker-toggle" });
        const box = label.createEl("input", { type: "checkbox" });
        box.checked = current === true;
        label.createSpan({ text: input.label });
        if (hint) label.createSpan({ cls: "decision-maker-key", text: hint });
        box.addEventListener("change", () => {
          void this.write(file, input.id, box.checked);
          this.rootEl.focus({ preventScroll: true });
        });
      } else {
        const hint = textCount === 0 ? "N" : "";
        if (hint) (input.linked ? linkedKeys : keys).push([hint, `Type in ${input.label}`]);
        textCount++;
        this.fieldLabel(field, input.label, hint);
        const answerId = references.get(input.key);
        if (answerId) {
          // "Also mark the value of" on a box: the other property is shown under it (an answer to what was typed).
          window.setTimeout(() => {
            const value = entry.getValue(answerId);
            if (this.isEmpty(value) || !field.isConnected) return;
            const answer = field.createDiv({ cls: "decision-maker-answer" });
            answer.createDiv({ cls: "decision-maker-label", text: this.config.getDisplayName(answerId) });
            this.renderFact(answer.createDiv({ cls: "decision-maker-value" }), entry, answerId, value as Value);
          }, 0);
        }
        if (input.kind === "text") {
          const area = field.createEl("textarea", { cls: "decision-maker-text" });
          let saved = (current == null ? "" : asList(current).join("\n")).trim();
          area.value = saved;
          area.rows = Math.max(3, Math.min(10, saved.split("\n").length + 1));
          // Saved when the box loses focus (Esc, a click elsewhere) and before the done button acts.
          const commit = () => {
            const after = area.value.trim();
            if (after === saved) return;
            saved = after;
            void this.write(file, input.id, after === "" ? null : after);
          };
          this.commits.push(commit);
          area.addEventListener("blur", commit);
        } else {
          const box = field.createEl("input", { cls: "decision-maker-box" });
          box.type = input.kind === "number" ? "number" : input.kind === "date" ? "date" : "datetime-local";
          if (input.kind === "number") box.step = "any";
          let saved = input.kind === "number" ? (current == null ? "" : String(current)) : dateBoxValue(current, input.kind === "datetime");
          box.value = saved;
          const commit = () => {
            const after = box.value.trim();
            if (after === saved) return;
            let value: unknown = null;
            if (after !== "") {
              if (input.kind === "number") value = Number(after);
              else if (input.kind === "datetime") value = after.length === 16 ? `${after}:00` : after;
              else value = after;
            }
            if (typeof value === "number" && Number.isNaN(value)) return;
            saved = after;
            void this.write(file, input.id, value);
          };
          this.commits.push(commit);
          box.addEventListener("blur", commit);
        }
      }
    }
    if (textCount) {
      globalKeys.push(["Esc", "Leave a box (it saves)"]);
      keys.push(["⌘ Enter", `In a box: save and ${doneId ? this.doneLabel().toLowerCase() : "next"}`]);
    }
    keys.push(["R", doneId ? this.doneLabel() : "Next"], ["U", "Undo the last done"]);
    if (linkId) globalKeys.push(["O", `Open ${this.config.getDisplayName(linkId)}`]);
    globalKeys.push(["Enter", "Open the note in a new tab"], ["?", "Show or hide the key lists"]);

    const linkedPanelEl = linkedPanel as HTMLElement | null;
    if (linkedPanelEl && linkedDone && linkedNote) {
      const isDone = this.frontmatter(linkedNote)[linkedDone.key] === linkedDone.target;
      const field = linkedPanelEl.createDiv({ cls: "decision-maker-field decision-maker-linked-done" });
      const button = field.createEl("button", { cls: isDone ? "decision-maker-done is-done" : "mod-cta decision-maker-done" });
      button.setText(isDone ? `✓ ${linkedDone.label} (⇧R undoes)` : `${linkedDone.label} (⇧R)`);
      button.addEventListener("click", () => this.toggleLinkedDone());
      linkedKeys.push(["⇧ R", `${linkedDone.label} (again undoes)`]);
    }
    const filledLinkedPanel = linkedPanel as HTMLElement | null;
    if (filledLinkedPanel && !filledLinkedPanel.querySelector(".decision-maker-field")) {
      // No control saves on the linked note: an empty spacer keeps the box's width in line with the row above.
      filledLinkedPanel.empty();
      filledLinkedPanel.className = "decision-maker-panel-spacer";
    }
    const footer = panel.createDiv({ cls: "decision-maker-footer" });
    const alreadyDone = this.isDone(entry);
    const done = footer.createEl("button", { cls: alreadyDone ? "decision-maker-done is-done" : "mod-cta decision-maker-done" });
    done.setText(!doneId ? "Next (R)" : alreadyDone ? `✓ ${this.doneLabel()} (R undoes)` : `${this.doneLabel()} (R)`);
    done.addEventListener("click", () => void this.markDone());
    if (this.lastDone) {
      const undo = footer.createEl("button", { cls: "decision-maker-undo", text: "Undo (U)" });
      undo.addEventListener("click", () => void this.undo());
    }
    const keyList = (parent: HTMLElement, groups: [string, [string, string][]][]) => {
      const shown = groups.filter(([, rows]) => rows.length > 0);
      if (!shown.length) return;
      const keysEl = parent.createEl("details", { cls: "decision-maker-keys" });
      keysEl.open = this.keysOpen;
      keysEl.createEl("summary", { text: "Keys" });
      keysEl.addEventListener("toggle", () => {
        // One switch for every key list on the page.
        if (this.keysOpen === keysEl.open) return;
        this.keysOpen = keysEl.open;
        this.detailEl.querySelectorAll("details.decision-maker-keys").forEach((el) => {
          (el as HTMLDetailsElement).open = this.keysOpen;
        });
      });
      for (const [heading, rows] of shown) {
        if (heading) keysEl.createDiv({ cls: "decision-maker-keys-heading", text: heading });
        const table = keysEl.createDiv({ cls: "decision-maker-keys-table" });
        for (const [key, meaning] of rows) {
          table.createSpan({ cls: "decision-maker-key", text: key });
          table.createSpan({ text: meaning });
        }
      }
    };
    const recordName = typeof recordLabel === "string" && recordLabel.trim() ? recordLabel.trim() : "This record";
    const linkedName = linkedId ? this.config.getDisplayName(linkedId) : "Linked note";
    const linkedPanelNow = this.detailEl.querySelector<HTMLElement>(".decision-maker-panel.is-linked");
    if (linkedPanelNow) {
      keyList(panel, [[recordName, keys], ["Everywhere", globalKeys]]);
      keyList(linkedPanelNow, [["", linkedKeys]]);
    } else {
      keyList(panel, [[recordName, keys], [linkedName, linkedKeys], ["Everywhere", globalKeys]]);
    }
    if (scrollTop) this.detailEl.scrollTop = scrollTop;
  }

  /** A click or a digit on a choice: one value for a choice property (the same one again clears it), a set for a list. */
  private choose(file: TFile, input: InputSpec, choice: string): Promise<void> {
    const held = asList(this.frontmatter(file)[input.key]);
    if (input.kind === "multi") return this.write(file, input.id, toggleInList(held, choice, input.choices));
    return this.write(file, input.id, held.length === 1 && held[0] === choice ? null : choice);
  }

  private fieldLabel(field: HTMLElement, label: string, key: string): void {
    const el = field.createDiv({ cls: "decision-maker-field-label" });
    el.createSpan({ text: label });
    if (key) el.createSpan({ cls: "decision-maker-key", text: key });
  }

  private doneLabel(): string {
    const label = this.config.get("doneLabel");
    return typeof label === "string" && label.trim() ? label.trim() : "Done";
  }

  // ---------------------------------------------------------------- actions

  private select(index: number): void {
    if (index < 0 || index >= this.entries.length || index === this.selectedIndex) return;
    for (const commit of this.commits) commit();
    this.wantedPath = null;
    this.selectedIndex = index;
    this.selectedPath = this.entries[index].file.path;
    this.listEl.querySelectorAll(".decision-maker-row").forEach((row) => {
      row.toggleClass("is-selected", (row as HTMLElement).dataset.index === String(index));
    });
    const count = this.listEl.querySelector(".decision-maker-count");
    if (count) count.setText(this.countText());
    this.renderDetail();
    this.revealSelectedRow();
    this.detailEl.scrollTop = 0;
  }

  /** Every write goes through Obsidian's own frontmatter writer, one at a time, and only to a note's own property. */
  private write(file: TFile, id: BasesPropertyId, value: unknown): Promise<void> {
    const parsed = parsePropertyId(id);
    if (parsed.type !== "note") return Promise.resolve();
    this.writeChain = this.writeChain
      .then(() =>
        this.app.fileManager.processFrontMatter(file, (frontmatter) => {
          frontmatter[parsed.name] = value;
        }),
      )
      .catch((error) => console.error("Bases Decision Maker: could not write", file.path, parsed.name, error));
    return this.writeChain;
  }

  /** True when the record's own done checkbox already holds the done value. */
  private isDone(entry: BasesEntry): boolean {
    const doneId = this.config.getAsPropertyId("doneProperty");
    if (!doneId || parsePropertyId(doneId).type !== "note") return false;
    const target = this.config.get("doneWhen") !== "unticked";
    return this.frontmatter(entry.file)[parsePropertyId(doneId).name] === target;
  }

  private async markDone(): Promise<void> {
    const entry = this.entries[this.selectedIndex];
    if (!entry) return;
    // A box still holding an edit is saved before the record is marked.
    for (const commit of this.commits) commit();
    const active = this.rootEl.ownerDocument.activeElement;
    if (active instanceof HTMLElement && this.rootEl.contains(active) && active !== this.rootEl) active.blur();
    this.rootEl.focus({ preventScroll: true });

    const doneId = this.config.getAsPropertyId("doneProperty");
    if (doneId && this.isDone(entry)) {
      // Already done and still on screen (the view does not filter done records out): the button undoes it.
      const undoTarget = this.config.get("doneWhen") === "unticked";
      await this.write(entry.file, doneId, undoTarget);
      this.render();
      return;
    }
    const next = this.entries[this.selectedIndex + 1] ?? this.entries[this.selectedIndex - 1] ?? null;
    if (!doneId || parsePropertyId(doneId).type !== "note") {
      if (next) this.select(this.entries.indexOf(next));
      return;
    }
    const key = parsePropertyId(doneId).name;
    const target = this.config.get("doneWhen") !== "unticked";
    this.lastDone = { path: entry.file.path, id: doneId, previous: this.frontmatter(entry.file)[key] ?? null };
    // The next record is selected whether or not the view's filter drops this one.
    this.selectedPath = next?.file.path ?? null;
    this.sessionDone++;
    await this.write(entry.file, doneId, target);
    if (this.entries[this.selectedIndex] === entry) this.render();
  }

  private async undo(): Promise<void> {
    const last = this.lastDone;
    if (!last) return;
    const file = this.app.vault.getAbstractFileByPath(last.path);
    if (!(file instanceof TFile)) return;
    this.lastDone = null;
    this.sessionDone = Math.max(0, this.sessionDone - 1);
    this.wantedPath = last.path;
    await this.write(file, last.id, last.previous);
    this.render();
  }

  private openLink(): void {
    const entry = this.entries[this.selectedIndex];
    const link = entry ? this.text(entry, this.config.getAsPropertyId("linkProperty")) : "";
    if (/^https?:\/\//.test(link)) window.open(link);
  }

  private openNote(): void {
    const entry = this.entries[this.selectedIndex];
    if (entry) void this.app.workspace.getLeaf("tab").openFile(entry.file);
  }

  private onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const typing = target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && (target as HTMLInputElement).type !== "checkbox");
    if (typing) {
      const single = target.tagName === "INPUT";
      if (event.key === "Escape" || (single && event.key === "Enter")) {
        event.preventDefault();
        event.stopPropagation();
        target.blur();
        this.rootEl.focus({ preventScroll: true });
      }
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // A focused button, link, or menu keeps its own keys (Enter and Space press it; letters search a menu).
    const tag = target.tagName;
    if (tag === "SELECT") return;
    if ((tag === "BUTTON" || tag === "A" || tag === "SUMMARY") && (event.key === "Enter" || event.key === " ")) return;

    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) {
      const choiceInputs = this.inputs.filter((input) => input.kind === "choice" || input.kind === "multi");
      const input = choiceInputs[event.shiftKey ? 1 : 0];
      const choice = input?.choices[Number(digit[1]) - 1];
      const entry = this.entries[this.selectedIndex];
      if (input && choice && entry) {
        event.preventDefault();
        const file = this.targetFile(entry, input);
        if (file) void this.choose(file, input, choice);
      }
      return;
    }
    if (event.key === "?") {
      this.keysOpen = !this.keysOpen;
      this.detailEl.querySelectorAll("details.decision-maker-keys").forEach((el) => {
        (el as HTMLDetailsElement).open = this.keysOpen;
      });
      event.preventDefault();
      return;
    }
    if (event.shiftKey) {
      if (event.key === "R") {
        this.toggleLinkedDone();
        event.preventDefault();
      }
      return;
    }

    switch (event.key) {
      case "j":
      case "ArrowDown":
        this.select(this.selectedIndex + 1);
        break;
      case "k":
      case "ArrowUp":
        this.select(this.selectedIndex - 1);
        break;
      case "r":
        void this.markDone();
        break;
      case "u":
        void this.undo();
        break;
      case "o":
        this.openLink();
        break;
      case "Enter":
        this.openNote();
        break;
      case "x": {
        const input = this.inputs.find((candidate) => candidate.kind === "toggle");
        const entry = this.entries[this.selectedIndex];
        const file = input && entry ? this.targetFile(entry, input) : null;
        if (input && file) void this.write(file, input.id, this.frontmatter(file)[input.key] !== true);
        break;
      }
      case "n": {
        const box = this.detailEl.querySelector("textarea, input.decision-maker-box");
        if (box instanceof HTMLElement) box.focus();
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  }

  static options(): BasesAllOptions[] {
    return [
      {
        type: "group",
        displayName: "Record",
        items: [
          { type: "property", key: "titleProperty", displayName: "Title", placeholder: "File name" },
          { type: "property", key: "subtitleProperty", displayName: "Subtitle", placeholder: "None" },
          { type: "property", key: "linkProperty", displayName: "Link to open with O", placeholder: "None" },
          { type: "multitext", key: "listProperties", displayName: "Also shown in the list" },
          { type: "text", key: "recordLabel", displayName: "Box the record's fields under this heading", placeholder: "No box" },
          { type: "toggle", key: "showBody", displayName: "Show the note's text", default: false },
          { type: "toggle", key: "showUnlisted", displayName: "Also show fields this view does not list", default: true },
          { type: "multitext", key: "hiddenProperties", displayName: "Never show" },
          { type: "text", key: "bodyLabel", displayName: "Heading over the note's text", placeholder: "Body" },
          { type: "multitext", key: "footerProperties", displayName: "Shown last, under the note's text" },
        ],
      },
      {
        type: "group",
        displayName: "Linked record",
        items: [
          { type: "property", key: "linkedProperty", displayName: "Link to the other note", placeholder: "None" },
          {
            type: "dropdown",
            key: "linkedPosition",
            displayName: "Where the linked box goes",
            default: "last",
            options: { last: "Last, under the body and the shown-last fields", afterRecord: "Right under the record's fields" },
          },
          { type: "multitext", key: "linkedFirst", displayName: "Shown first in the linked box (this view's properties)" },
          { type: "multitext", key: "linkedHidden", displayName: "Never show from the linked note" },
          { type: "toggle", key: "linkedShowBody", displayName: "Show the linked note's text", default: false },
          { type: "text", key: "linkedDoneProperty", displayName: "Done checkbox on the linked note", placeholder: "None" },
          {
            type: "dropdown",
            key: "linkedDoneWhen",
            displayName: "The linked note is done when the checkbox is",
            default: "ticked",
            options: { ticked: "Ticked", unticked: "Unticked" },
          },
          { type: "text", key: "linkedDoneLabel", displayName: "Linked done button label", placeholder: "Reviewed" },
          { type: "multitext", key: "linkedLabelPrefixes", displayName: "Prefixes to drop from the linked note's property names" },
        ],
      },
      {
        type: "group",
        displayName: "Deciding",
        items: [
          { type: "multitext", key: "inputProperties", displayName: "Properties you fill in (linked.name saves on the linked note)" },
          { type: "multitext", key: "choiceLists", displayName: "Choices (property: a | b | c)" },
          { type: "multitext", key: "singleChoiceProperties", displayName: "Always one value, never a list" },
          { type: "multitext", key: "referenceValues", displayName: "Also mark the value of (property: other property)" },
          { type: "property", key: "doneProperty", displayName: "Done checkbox", placeholder: "None" },
          {
            type: "dropdown",
            key: "doneWhen",
            displayName: "A record is done when the checkbox is",
            default: "ticked",
            options: { ticked: "Ticked", unticked: "Unticked" },
          },
          { type: "text", key: "doneLabel", displayName: "Done button label", placeholder: "Done" },
        ],
      },
    ];
  }
}

export default class BasesDecisionMakerPlugin extends Plugin {
  onload(): void {
    this.registerBasesView(VIEW_TYPE, {
      name: "Decision maker",
      icon: "lucide-list-checks",
      factory: (controller, containerEl) => new DecisionView(controller, containerEl),
      options: () => DecisionView.options(),
    });
  }
}
