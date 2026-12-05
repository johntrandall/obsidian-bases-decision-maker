# Bases Decision Maker

An Obsidian plugin that adds a **Decision maker** layout to Bases, for working through a queue of records one at a time: a list of the records on the left, the selected record's full detail on the right, and a panel of the few properties you fill in (rating buttons, checkboxes, a note) with keyboard shortcuts.

It exists because a table view of a review queue grows sideways: twenty-odd columns, one row per record, and a horizontal scroll for every decision. The Decision maker layout shows the same properties stacked, with long text wrapped, so one record fits on one screen.

Status: early (0.4.0, 2026-12-05). Checked on desktop and in Obsidian's mobile emulation at tablet size; not yet on a real iPad.

Shape: deterministic (a watchbill system whose work is done by software; the lead designer is the only long-lived seat).

## Roster

| Seat | Address | Model | Effort | Start | Brief | Cwd |
|---|---|---|---|---|---|---|
| Lead designer | `decision-maker-architect`, the highest `-ho` in its chain | Fable | default | resume | this README, then `dev-docs/watch.md` | `~/dev/obsidian-bases-decision-maker` |

No steward (requests arrive as intake notes in `dev-docs/intake/`, doorbell: the lead designer). Crew come per feature and go. Scheduled fallback: none; nothing restarts the seat if it dies until John or `watchbill restore` does. Decisions for John are cards on `dev-docs/design-board/`; architecture decisions are ADRs in `dev-docs/decisions/`. The record of founding and reliefs is `dev-docs/watch.md`.

## What it shows

- **List:** each record's title, subtitle, and a few properties as chips; what you have already filled in on a record shows as coloured chips. When the view has a "Group by", the list carries group headings. The list follows the view's Sort menu; the picker in the list header re-sorts by any one shown property inside each group, for this sitting only.
- **Detail:** every property in the view's Properties list. Short values sit in a grid, long text below at reading width, and blank properties are named in one line at the bottom.
- **Note text:** optionally, the note's own Markdown under the facts (for records whose body is the thing to read, such as decision cards).
- **Panel:** the properties you fill in, then the done button. The control follows the property:

| The property | Control |
|---|---|
| has a choice list | one button per choice; the same one again clears it |
| has a choice list and is a List property | the buttons toggle, several can be on |
| Checkbox | a checkbox |
| Number, Date, Date & time | a number or date box |
| anything else | a text box |

## View options

Set in the view's settings menu, stored on the view in the `.base` file.

| Option | Key | Meaning |
|---|---|---|
| Title | `titleProperty` | The record's heading (default: the file name) |
| Subtitle | `subtitleProperty` | Shown under the title; a link to another note opens it in a new tab |
| Link to open with O | `linkProperty` | A URL property |
| Also shown in the list | `listProperties` | Property names shown as chips on each list row |
| Show the note's text | `showBody` | Render the note's body (everything after the frontmatter) as Markdown under the facts; a first-line `# Heading` is left out because it repeats the title |
| Heading over the note's text | `bodyLabel` | Default "Body" |
| Also show fields this view does not list | `showUnlisted` | On by default: any other note or formula property that holds a value appears after the listed ones, so a field added to the records later is not missed |
| Never show | `hiddenProperties` | Property names left out of the detail; `*` stands for any run of characters (`*_seen`) |
| Shown last | `footerProperties` | Property names shown at the very bottom of the detail, under the note's text (a log, an audit trail) |
| Properties you fill in | `inputProperties` | Property names that get a control in the panel; note properties only. `linked.<name>` is a property of the linked note: its control reads and saves there, so a value that belongs to the other note (a vendor's rating) is kept once, on that note |
| Choices | `choiceLists` | Lines of `property: a \| b \| c`. Lists defined in the Custom Selectors plugin are picked up without this |
| Always one value | `singleChoiceProperties` | Choice properties (names or `*` patterns) that are written as one value even when Obsidian types them as a List |
| Also mark the value of | `referenceValues` | Lines of `property: other property`. The other property's value (usually a formula reading a linked note) is outlined on the buttons, so you see the value that already stands without a copy being written to the record. For a text, number, or date box, the other property's value is shown under the box |
| Link to the other note | `linkedProperty` | A property holding a link to another note (a quote's vendor). The detail then shows that note's properties in a box of their own, headed by the note's name and path |
| Where the linked box goes | `linkedPosition` | `last` (default): under the body and the shown-last fields. `afterRecord`: right under the record's fields |
| Shown first in the linked box | `linkedFirst` | This view's properties (usually formulas that read the linked note) to draw inside that box, not among the record's own fields |
| Never show from the linked note | `linkedHidden` | Property names of the linked note to leave out |
| Show the linked note's text | `linkedShowBody` | Render the linked note's body inside its box |
| Done checkbox on the linked note | `linkedDoneProperty`, `linkedDoneWhen`, `linkedDoneLabel` | A checkbox property of the linked note that gets a done button of its own in the linked note's panel (Shift+R). A record whose linked note is already done shows a badge beside its subtitle |
| Prefixes to drop | `linkedLabelPrefixes` | A linked note's property is labelled by its display name in this Base when it has one, otherwise by its own name made readable; a prefix listed here is dropped first (`agent_hq` reads "Hq") |
| Box the record's fields under this heading | `recordLabel` | Puts the record's own fields in a named box (for example "Quote") |
| Done checkbox | `doneProperty` | The checkbox the done button sets |
| A record is done when the checkbox is | `doneWhen` | `ticked` (default) or `unticked` |
| Done button label | `doneLabel` | Default "Done" |

Give the view a filter on the done checkbox and a finished record leaves the list; the next one is selected.

## Keys

The keys work while the view's tab is the active one and you are not typing in a box; no click into the view is needed first.

| Key | Does |
|---|---|
| J / K, or ↓ / ↑ | Next / previous record |
| 1–9 | Set the first choice property (press the same number again to clear it) |
| Shift 1–9 | Set the second choice property |
| X | Toggle the first checkbox |
| N | Type in the first box; Esc leaves it and saves |
| ⌘ Enter | In a box: save and done |
| ? | Show or hide the key list in the panel |
| R | Done, and move to the next record |
| Shift R | Mark the linked note done (again undoes) |
| U | Undo the last done |
| O | Open the link |
| Enter | Open the record's note in a new tab |

## How it writes

Every change goes through Obsidian's own `fileManager.processFrontMatter`, one write at a time, and only to the properties listed under "Properties you fill in" and the done checkbox. It is the same writer a Base table cell uses, so it reformats frontmatter the same way (for example, it drops quotes YAML does not need).

## Undocumented API

| Member | Used for | If it disappears |
|---|---|---|
| `app.plugins.plugins["custom-selectors"].settings.selectors` | reading the Custom Selectors plugin's choice lists (read 2026-12-05 from its `main.js`) | no buttons for those properties unless the view's Choices option lists them |
| `app.metadataTypeManager.getPropertyInfo(name).widget` | a property's type, to pick its control (read 2026-12-05, Obsidian 1.16.0) | the control is chosen from the records' values: a checkbox when any holds true or false, otherwise a text box |

## Develop

```bash
npm install
npm test                          # node --test on src/text.ts (the pure helpers)
npm run build                     # typecheck, then esbuild to main.js
tools/load.sh decision-maker-test-vault --rebuild   # copy the build into the test vault through Obsidian's own adapter and reload
```

`decision-maker-test-vault/` holds made-up records (no real data): `quotes/` with a review queue of vendor quotes (it exercises a formula that reads a linked note) and `cards/` with decision cards that exercise every control and the note text. Create the vault once with `obsidian-vault-setup new decision-maker-test-vault --profile core-only`. An open Base tab keeps the old view code after a reload until the tab is rebuilt, which `--rebuild` does.

`⌘ Enter` is registered through an Obsidian key scope pushed while the focus is inside the view, because an Obsidian hotkey otherwise takes that key first.

## License

MIT
