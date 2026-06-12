# ⚡ The Wandless Wizard

A Harry Potter themed interactive magic site. Your hand is the wand: MediaPipe
gesture recognition tracks your fingers through the webcam, and hand gestures
cast spells over a night scene of Hogwarts — floating Great Hall candles,
twinkling stars, and drifting feathers included.

No build step, no dependencies to install — plain HTML/CSS/JS with MediaPipe
loaded from a CDN.

## Running it

Camera access requires a secure context, so serve the folder over HTTP rather
than opening `index.html` directly:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Any static server works (`npx serve`, GitHub Pages, etc.).

## The spellbook

| Gesture | Spell | Effect |
| --- | --- | --- |
| 🖐 Open palm | **Lumos** | Light floods the scene |
| ✊ Closed fist | **Nox** | Darkness falls — stars, moon and candles go out |
| ✌️ Victory sign | **Expecto Patronum** | A silver burst with orbiting wisps |
| ☝️ Point up | **Wingardium Leviosa** | The feathers rise toward your hand |
| 👍 Thumbs up | **Expelliarmus** | A scarlet shockwave |
| 🤟 "I love you" sign | **Incendio** | Fire jets from your fingertip |
| 🤏 Pinch | Grab | Pinch near a feather to carry it around |

Your index fingertip always trails golden wand sparks (silver while a Patronus
is active). Without a camera, touch or drag with the mouse to draw spark
trails, tap for bursts, and drag feathers directly.

## How it works

- **`index.html` / `style.css`** — intro spellbook overlay, spell-name
  announcements, and a circular "scrying glass" camera preview.
- **`app.js`** — two stacked canvases: a scene layer (procedural castle
  skyline, moon, stars, floating candles) and a magic layer (additive-blended
  particle engine: sparks, flames, shockwave rings, orbiting Patronus wisps).
  MediaPipe's `GestureRecognizer` task runs in `VIDEO` mode on the webcam
  feed; recognized gestures must be held briefly before a spell casts, with a
  per-spell cooldown so effects don't spam.
