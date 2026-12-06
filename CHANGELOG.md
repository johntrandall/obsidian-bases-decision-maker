# Changelog

## 0.4.2

- A property of the linked note that holds a mapping, or a list of mappings, is shown as "key: value" text, one entry per line, not as "[object Object]". (A use report from a consumer system.)

## 0.4.1

- The key list is split by what the keys act on: the record's keys under the record's controls, the linked note's keys in the linked note's panel, and the rest under "Everywhere". `?` shows or hides them all.

## 0.4.0

- The keys work as soon as the view's tab is in front, without clicking into the view first. They stay out of the way while you type, while a menu or dialog is open, and in every other tab and pane.
- A focused button or link keeps Enter and Space for itself (Enter no longer also opens the note), and the sort menu keeps its own letter keys.

## 0.3.5

- A record that is already done and still on screen (a view that does not filter done records out) says so: a badge beside its title, a mark on its list row, and a done button that reads as done and undoes on a second press.

## 0.3.4

- The linked note can have its own done button ("Done checkbox on the linked note", `linkedDoneProperty`): a button in the linked note's panel, Shift+R on the keyboard, and a badge beside the subtitle on every record whose linked note is already done.

## 0.3.3

- "Always one value, never a list" (`singleChoiceProperties`): a choice property named here gets single-choice buttons and is written as one value even when Obsidian types it as a List.
- "Never show" and "Never show from the linked note" take patterns: `*` stands for any run of characters (`*_seen`).
- "Also mark the value of" works for boxes too: the other property's value is shown under the box (an answer to what was typed).

## 0.3.2

- Controls that save on the linked note have a panel of their own, beside the linked note's box and level with its top; the main panel keeps the record's own controls and the done button.

## 0.3.1

- The linked record's box goes last, under the body and the "shown last" fields; "Where the linked box goes" (`linkedPosition: afterRecord`) puts it back under the record's fields.

## 0.3.0

- A property you fill in can live on the linked note: list it as `linked.<name>` under "Properties you fill in" and its control saves on that note, with a line saying where it saves. One value, kept in one place, with no copy on the record.
- "Show the linked note's text" renders the linked note's body inside its box.
- "Box the record's fields under this heading" (`recordLabel`) puts the record's own fields in a named box.
- A linked record's box: name the property that links to another note ("Link to the other note") and the detail shows that note's properties in their own box, marked with the note's name and path, so data from another source reads as such. "Shown first in the linked box" moves this view's own properties (formulas that read the linked note) into the box; "Never show from the linked note" leaves properties out.

## 0.2.6

- Field labels are in sentence case, not capitals, and fields have more room between them.

## 0.2.5

- Fields the view does not list now show up on their own, after the listed ones, when they hold a value; file properties are left out. "Never show" (`hiddenProperties`) excludes a field, and "Also show fields this view does not list" (`showUnlisted`) switches the behaviour off.

## 0.2.4

- The body sits in its own box, headed by its label, so the note's text reads as a document apart from the record's fields.

## 0.2.3

- Headings inside the body are drawn at text size, so a section heading no longer outweighs the record's title and field labels.

## 0.2.2

- The note's text is headed "Body" (was "Note"); the view option "Heading over the note's text" changes it.
- A first-line `# Heading` in the body is not shown: it repeats the record's title.
- A list property with several entries (a log) shows one entry per line.

## 0.2.1

- New view option "Shown last, under the note's text" (`footerProperties`): properties that belong at the very bottom of a record, such as a log.

## 0.2.0

First public release. A "Decision maker" layout for Bases: a list of the view's records beside one record's full detail, and a panel of the properties you fill in.

- Controls chosen from each property: choice buttons (lists from the view's Choices option or the Custom Selectors plugin), multi-select buttons for List properties, checkbox, number, date, date and time, and a text box.
- A done button that sets a checkbox so the record leaves a filtered queue, with undo.
- Keys: J / K, digits for choices, X, N, R, U, O, Enter, and Mod+Enter to save and finish from a text box.
- The list follows the view's Sort and Group by; a picker in its header re-sorts by one property for the sitting.
- "Also mark the value of": outline, on the buttons, a value that already stands elsewhere (for example a formula reading a linked note).
- Optional: the note's own Markdown under the facts.

Checked on desktop and in mobile emulation at tablet size.
