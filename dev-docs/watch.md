# Watch log: decision-maker

What this is: the running record of this system's founding, reliefs, and the human's words that shaped it. Newest entries at the bottom. "The human" is John. The system is the Obsidian plugin Bases Decision Maker (plugin id `decision-maker`), a deterministic system (software does the work; the lead designer is the only long-lived seat).

## 2026-12-05: founding

- **Origin.** Built the same day in a session of another project (session e3a1b7ba-85c3-4d09-9348-a2d3a8a83819) as a trial of a custom Bases view for a review queue, first as "Bases Review" 0.1.0, then renamed at 0.2.0. The commits from before publication were squashed into the first public commit, so SHAs cited in private notes from that day (ef14606, 57dc333, b8325a9, 3c2188e) no longer resolve.
- **The name.** John, 2026-12-05, in that session's chat (between the 11:42 and 12:12 EST tool calls; the exact minute was not recorded), verbatim: "ok. I like this. keep iterating and flesh it out. THis is our 'obsidian-bases-decicion-maker' plugin."
- **The founding instruction.** John, 2026-12-05, same chat, shortly before 12:12 EST (the first tool call after his message ran at 12:12:29), verbatim: "yes. this decision marker is it's own software. setup a dev folder, make it a watchbill system. drop a card in outreach. BUT FIRST - is there anything else out there like this. Do exhaustive research on the existing plugins that accomplish this. It would be good to use something else ratehr than maintaining this if practical. have a background agent research and you recomend. in the meantime, go ahead with the ~/dev/x folder and the promootions to watchbill architect and watchbill registration. and move yourself into a new herdr workspace for this new watchbill system."
- **What that authorised, as I read it (my reading, not his words):** the home `~/dev/obsidian-bases-decision-maker`; registration as a watchbill system; this session appointed its lead designer; a new Herdr space for it; one intake note to the outreach system; a background research crew on prior art, with my recommendation to follow. His "yes" also answered my question about publishing to GitHub for BRAT; I am holding that push until the prior-art research is in, because he said "BUT FIRST".
- **Open at founding:** whether to keep maintaining this plugin or adopt an existing one (research: `docs/research/2026-12-05-prior-art.md`, pending).
- Written 2026-12-05 12:13 EST.

## 2026-12-05: published

- **Prior art.** The research (`docs/research/2026-12-05-prior-art.md`) found no drop-in replacement; the lead designer recommended keeping this plugin.
- **John's go.** John, 2026-12-05, in the lead designer's chat, shortly before 13:07 EST (the first tool call after his message ran at 13:07:50), verbatim: "ok. do it. and make sure it's syncing to ipad where we are using it (our ipad sync setup should sync plugins automatically, right? Check that)".
- **Done.** Public repo github.com/johntrandall/obsidian-bases-decision-maker, release 0.2.0 built by GitHub Actions with main.js, manifest.json, and styles.css; installed through BRAT in the vault where it is used on the Mac.
- **Not done.** The on-prem remote: `ssh://forgejo-umbridge/dev/obsidian-bases-decision-maker.git` does not exist yet, so the push was refused. The iPad: its screen was off, so nothing there was read or installed.
- **Finding.** In that vault Obsidian Sync carries six settings categories on the Mac (app, appearance, appearance-data, hotkey, core-plugin, core-plugin-data) and neither community-plugin category, so a plugin installed on the Mac does not reach the iPad through Sync; each device installs it through BRAT.
- Written 2026-12-05 13:11 EST.

## 2026-12-05: 0.4.0 shipped

- **From 0.2.0 to 0.4.0 in one sitting,** each change from a line of John's in the lead designer's chat while he reviewed real records; his words are in the commit messages. The view gained: a named box for the record's fields, the linked note's box and its own panel, controls and a done button that save on the linked note, done states with badges, the note's body, shown-last and never-show lists with patterns, automatic display of unlisted fields, always-one-value choices, replies under boxes, and keys that work without a click.
- **John's go for this release.** John, 2026-12-05, in the lead designer's chat, before 14:06 EST (the first tool call after his message ran at 14:06:22), verbatim: "yes. nice. fixup the key presses and ship this."
- **Shipped means:** tag 0.4.0, the GitHub release built with its three assets, all 15 CI runs and all release runs green, and the vault where it is used reinstalled from that release through BRAT (running 0.4.0, the release's own main.js).
- **A consumer system's proof.** The system that uses the view asked for a proof that one view can write to a record and to its linked note separately; it passed, and the result lives in that system's repository.
- **Not tested:** the O key (it opens the system browser), a real key press on a physical keyboard (the keys were driven with synthetic events), and any real iPad.
- **Still open:** the iPad install, the on-prem remote, the superseded folder and test-vault windows; this session is past the handoff cost band and has offered John a handoff.
- Written 2026-12-05 14:09 EST.
