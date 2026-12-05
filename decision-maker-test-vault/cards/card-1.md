---
type: card
title: Move the weekly sweep to Mondays
area: process
summary: Whether the weekly sweep should run on Monday morning in place of Friday afternoon.
verdict: yes
labels:
  - quick
  - needs data
revisit_on: 2027-01-15
effort_hours: 2.5
comment: Monday it is.
decided: true
---

## Start here

The sweep reads every source once a week. It runs on **Friday at 16:00** today.

## Options

1. Keep Friday. Nothing changes.
2. Move to Monday 08:00. Results are fresh at the start of the week.

## Recommendation

Option 2, because Friday's results are stale by the time they are read.

| | Friday | Monday |
|---|---|---|
| Fresh when read | no | yes |
| Cost | same | same |
