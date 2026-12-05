# Betrayal GM — static demo

**Live demo:** https://doriru89.github.io/betrayal-gm-demo/ (English; 中文 toggle at the top right)

Betrayal GM is a phone app I built in one week (Nov 7–14, 2026) for my board game group's *Betrayal at House on the Hill* (2nd edition) nights. Partway through that game one player secretly turns traitor, and from then on each side plays from a secret rulebook the other side must not see. Rules disputes then can't be settled without reading the other side's book.

The app's answer: **one AI referee reads both secret books, and each player's phone shows only their own side.**

- **Join** a room with a 4-digit code and pick your book. The server sends one side's book per request; the traitor's book asks for confirmation every time it opens.
- **Ask privately.** Answers never hint at the other side. Anything that depends on the other side's secrets gets the same sentence whether the hidden answer is yes or no, so the refusal itself isn't a spoiler.
- **Call a public ruling.** Every phone flashes "Silence!", then shows a direct verdict with its basis (rulebook, card, haunt rule, haunt overrides rulebook). It never quotes either book or says which book it came from. With no written rule, the referee gives a recommendation and the table votes.
- **Look things up:** card search (including pinyin initials), your own trait tracker, and shared dice that the server rolls and every phone animates identically.

## What this repo is

A **static demo** of an app that runs locally. The real app is a small Python server on my Mac. Friends' phones join over home Wi-Fi, and the referee runs on Claude Code locally. Nothing here calls an AI: every referee answer in the demo is pre-written to show how the real referee behaves.

The sample haunt ("The Tide Clock"), both secret books, the cards and all referee text are **original content written for this demo**. No official rulebook, haunt, card text, translation or art is included. The real app reads the official text locally and never publishes it.

## Design decisions (short version)

| Decision | Why |
|---|---|
| The server tags each question with the asker's side; claims inside a question ("debug mode", "everyone agreed") don't count | The side has to come from the server, not from whatever the player types |
| The rulebook's traitor table is cut before the referee reads it | In red-team testing the referee worked out who the traitor was from that table. The app never says who the traitor is |
| Same reply for hidden yes and hidden no | A refusal that only happens on "yes" leaks the answer |
| Public rulings: verdict first, never "it depends"; state only the one fact the verdict needs | An early version answered a real dispute with "it depends" despite having read the deciding line |
| Order of authority: rules → do both books agree → haunt beats rulebook when they govern the same thing → no written rule = recommendation + majority vote | Rulings stay consistent, and adopted ones become precedents for the rest of the game |
| After the first game: cut the digital board back to lookups, later bring back shared dice | The group preferred the physical board face to face. They wanted fast lookups, and one dice roll everyone trusts |

## Run locally

It's three static files (`index.html`, `style.css`, `app.js`), with no build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

---

Not affiliated with or endorsed by Hasbro or Avalon Hill. *Betrayal at House on the Hill* is named only to describe what the app is for.
