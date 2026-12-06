# Betrayal GM: demo

**Live:** https://doriru89.github.io/betrayal-gm-demo/

Betrayal GM is a phone app I built for my board game group's *Betrayal at House on the Hill* (2nd edition) nights. Partway through that game one player secretly turns traitor, and from then on each side plays from a secret book the other side must not see. So a rules dispute can't be settled without reading the other side's book.

The app's answer: **one AI referee reads both secret books, and each player's phone shows only its own side.** Players read their own book, ask the referee privately, call a table ruling that appears on every phone, roll shared dice, and see everyone's traits and cards.

The page has a 44-second recording of three phones at one table (the GM, a hero, the traitor) with each step explained; the live demo puts the same three phones in your browser.

## What's in this repo

| Path | What it is |
|---|---|
| `index.html` | The page: what the app is, the 44-second recording with a step-by-step explanation |
| `play.html` | The live demo: three phones in one room |
| `app/` | The real app's front end (`index.html`, `static/`), with its interface translated to English. Apart from that, relative paths and four marked demo lines (load the fake server, `?as=` phones, suggested questions, 1-second polling), it is the code my friends use |
| `app/demo/mock-server.js` | Stands in for the Python server: it catches the front end's `fetch('/api/...')` calls and answers with the same JSON. The room is kept in `localStorage`, so the three phone frames share it |
| `app/demo/content.js` | The sample haunt, characters, cards and pre-written referee answers |
| `app/demo/referee.js` | The demo referee: pre-written answers, or your own Anthropic API key (see below) |
| `video/` | How the recording was made: Playwright plays the scripted game and captures each phone; Remotion lays out the three phones and captions |
| `media/` | The rendered video and its poster |

## The referee in the demo

The real referee runs on my Mac (Claude, through Claude Code), with the official rulebook, the cards and both haunt books in its prompt. A static page can't do that, so:

- **Without a key**, the referee answers the suggested questions above the text box with pre-written answers. They show how the real referee behaves: it cites the rule, it keeps the other side's secrets, and it gives the same sentence whether the hidden answer is yes or no.
- **With your own Anthropic API key** (the box under the phones), it answers anything about the sample haunt, using Claude Opus 5.5. The key is saved only in your browser's `localStorage`, and the browser sends it only to `api.anthropic.com`. You pay for what you use.

## What's original and what isn't

The haunt (*The Tide Clock*), its cards and every referee answer were written for this demo. The repo contains none of the official rulebook, haunt books or card text, and none of my Chinese translations of them; the real app reads those locally and never publishes them. The twelve characters (names, trait tracks), their portraits and the card backs are from the published game. *Betrayal at House on the Hill* is a trademark of its owners; this is an unofficial, non-commercial fan project. The home screen photo is from Unsplash (Unsplash License, @janjakubnanista).

## Run it locally

No build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. To re-record the video: `cd video && npm install`, serve the site on port 8790, run `node record.mjs gm`, `node record.mjs hero` and `node record.mjs traitor`, copy `rec/*.mp4` into `video/public/` and `rec/marks-hero.json` to `video/src/marks.json`, then run `npm run render`.
