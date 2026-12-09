# Task: take over as lead designer of the decision-maker system

Written 2026-12-09 13:30 EST by the origin, decision-maker-architect (session e3a1b7ba-85c3-4d09-9348-a2d3a8a83819), at the silent-hour handoff line. This repository is **public**; anything naming the human's devices, vaults, or other projects is in a private note on this machine, `dev-docs/briefs/lead-designer-ho2-private.md` (not in git). Read both.

## Take over from the origin (first, before any work)

- Read before your first act: `README.md`, `CHANGELOG.md`, `dev-docs/watch.md`, `docs/research/2026-12-05-prior-art.md`, `src/main.ts`, `src/text.ts`, and the private note. There is no design set yet (no `dev-docs/design/`), no ADR, and no card on the board; the design is the README's option table and the code. Last commit I read and wrote: c17e335 (release 0.4.2).
- Cards claimed: none. Tasks in my list: none. Anchor: this repository's folder.
- Member tab I started: `decision-maker-member-ipad`. It has reported and its work is done; close it if it is still open.

## Historians in this chain

- decision-maker-architect: e3a1b7ba-85c3-4d09-9348-a2d3a8a83819 (the founding session; it began in another project and its tab name there was job-hunt-09)

## Why, what was rejected, what the human cares about

- The plugin exists because a Bases table of a review queue grows sideways. The human reviews real records in it and gives one-line asks while using it; each was built, released, and its words quoted in the commit message. He wants changes live quickly and told plainly what was and was not tested.
- Prior art: no drop-in replacement (the research file). Kept our own; the risk named is Obsidian shipping a native detail view.
- Chosen over raw HTML because writes go through Obsidian's own frontmatter writer and the Base's query is inherited.
- His direction for consumers: data that belongs to a linked note is read from it and written on it (`linked.<field>`, the linked box, the linked done button), never copied onto the record.
- Rejected or held: syncing community plugins through the vault's sync service (his decision, not taken); a "linked record" control strip pinned in the main panel (offered, not asked for).

## The work

- State: 0.4.2 released, CI and every release build green. Unit tests cover `src/text.ts` only; the view is tested by driving the test vault through the Obsidian CLI (`tools/load.sh decision-maker-test-vault --rebuild`, then `obsidian vault=… eval`). Keys were driven with synthetic events, never a physical keyboard; the O key was never pressed; no gesture has been made on a real tablet.
- Known gaps: number and date boxes have no key; comp-like text sorts as text; the linked box labels fields by their raw names unless the Base gives a display name; a view is remembered by an open tab by name, so a rename strands the tab.
- Gotchas: an open Base tab keeps old view code until `leaf.rebuildView()`; Bases does not always re-query when a linked note changes (the view listens to `metadataCache` "changed"); a property typed List with a choice list writes a list unless named in `singleChoiceProperties`; the commit-msg hook refuses a time typed by hand beside quoted words (use `watchbill note --quote`) and refuses `Watchbill-Event: none`.
- **Open question for the human, not yet carded:** this system's records (watch log, board, briefs) live in a public repository. `dev-docs/watch.md` already holds his quoted instructions. I asked him in chat whether to remove it from the repository and its history; he has not answered. I wrote no card because a card here would itself be published. Decide with him where this system's private records live (a private sibling repository is my suggestion), then card the rest of the open offers listed in the private note.
- No on-prem remote exists for this repository yet.

## Completion

1. Verify with an independent verifier sub-agent; record what was verified.
2. Run your closeout; it covers the whole chain.
3. Before self-shutdown: `herdr-lifecycle closed`, then message each historian it prints.
4. If you hand off again, release what only you hold and copy the historian list with yourself added.
