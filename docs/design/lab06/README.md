# Lab 06 – two design options for the guest table menu

**Key screen:** guest table menu `/table/:n` (PRD §5 screen 2, US-02). Every guest sees it at the start of the main flow, mostly on a phone (PRD §6: 375 px, no horizontal scroll).

> **Who made these:** both options were produced by the coding agent (Claude Code) as static HTML prototypes with mock data (`mock-data.js`).
> They are **not** app-generator output. The v0 / Bolt / Lovable step needs a team member's own login and is left for the team (see `docs/notes/lab-06.md`).

Prompt used (the Lab 06 template, filled in):

```
Design the "Table menu" screen for ROMS, a web app for guests at a dine-in restaurant who order from their table by QR code.
Users need to: browse dishes by category, add dishes to a cart and change quantities, send the order to the kitchen.
Data shown: table number, categories (Món chính, Khai vị, Đồ uống), dish name, description, price in VND (55.000 ₫), sold-out state, cart lines and total.
Style: clean, friendly, mobile-first, lots of white space, one accent colour.
Use React + TypeScript + Tailwind. Components only, no backend, mock data in a separate file.
```

| | Option A – list + category chips + sticky cart bar | Option B – photo-card grid + tabs + floating cart |
|---|---|---|
| File | `option-a-list.html` | `option-b-grid.html` |
| 375 px | ![A 375](../../images/lab06/option-a-list-375.png) | ![B 375](../../images/lab06/option-b-grid-375.png) |
| 1280 px | ![A 1280](../../images/lab06/option-a-list-1280.png) | ![B 1280](../../images/lab06/option-b-grid-1280.png) |
| Fits PRD data | yes: name, description, price, category | needs dish photos, which the data model does not have (emoji placeholders) |
| Main flow (add → send) | one tap per dish, Send always visible at the bottom | one tap per dish, but the cart covers dishes on a phone |
| 375 px | single column, long names wrap | 2 narrow columns, names and prices get cramped |
| Category switch | chips jump to sections, all dishes stay on one page | tabs hide other categories |

**Agent recommendation:** Option A, judged on the PRD user (guest on a phone) and the main flow, not on looks. Idea borrowed from B: an "in cart" count on each dish.
**Decision (2026-12-04):** Option A, chosen by Dương Trong after reviewing both options. The integrated UI in `client/src/components/` follows Option A.
