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

### Wave the wand

A wand follows your index finger (or your pointer while dragging) and casts
from pure motion, no hand pose needed:

| Motion | Spell | Effect |
| --- | --- | --- |
| ⚡ Fast flick | **Stupefy** | A scarlet bolt streaks in the flick direction, knocking feathers and flaring candles it hits |
| ⬆️ Sharp upward flick | **Wingardium Leviosa** | Swish and flick — the feathers leap |
| 🌀 Trace a circle | **Protego** | A shimmering shield dome blooms |

### Speak the incantation

Press the 🎙 button and say a spell aloud — Web Speech API recognition listens
for *Lumos, Nox, Expecto Patronum, Wingardium Leviosa, Expelliarmus, Incendio,
Protego, Stupefy*… and one curse best left unsaid (full-screen green flash).
Spoken spells fire from wherever your wand currently is.

### Sound

All sound effects are synthesized live with the Web Audio API (oscillators +
filtered noise) — no audio files. Wand swooshes scale with how fast you wave,
sparks tinkle as you draw, each spell has its own signature, sounds pan to
where they happen on screen, and a low night wind plays underneath. The 🔊
button mutes everything.

Without a camera, touch or drag with the mouse to wave the wand, tap candles
to make them flare, and drag feathers directly.

## How it works

- **`index.html` / `style.css`** — intro spellbook overlay, spell-name
  announcements, and a circular "scrying glass" camera preview.
- **`app.js`** — two stacked canvases: a scene layer (procedural castle
  skyline, moon, stars, floating candles) and a magic layer (additive-blended
  particle engine: sparks, flames, shockwave rings, orbiting Patronus wisps).
  MediaPipe's `GestureRecognizer` task runs in `VIDEO` mode on the webcam
  feed; recognized gestures must be held briefly before a spell casts, with a
  per-spell cooldown so effects don't spam.
