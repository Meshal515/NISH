# Motion

NISH's own motion tools: a small graph editor, a renderer, and films written as plain files. No account, no
cloud, no model of any one company. Anything that can edit a text file and run Node can direct with it.

```
npm install                                            # once; needs ffmpeg too
node tools/editor.mjs films/freedom                    # graph editor at http://127.0.0.1:4800
node tools/still.mjs  films/freedom out/a.png 12.48    # one finished frame
node tools/still.mjs  films/freedom out/b.png 4.5:5.2:16   # 16 moments on one sheet
node tools/render.mjs films/freedom out/film.mp4       # the film, with its recordings
node tools/render.mjs films/freedom out/p.mp4 --scale 0.5 --max 16 --from 20 --to 25   # quick look
node tools/listen.mjs voice.wav voice.json             # what a recording gives to motion
node tools/fit.mjs    studies/measured.json            # which curve a measured movement follows
node --test                                            # the rules below, checked
```

## The two cuts of FREEDOM

| Part | Long cut | 30 s cut | Made by |
| --- | --- | --- | --- |
| The ask: Opus thinks, answers, builds, tests, says Done, offers Reload | 0 to 11.4 | 0 to 3.3 | `nish/chat.html`, camera in `blender/chat.blend` |
| The call, the core, the studio, the proof | 11.4 to 34.4 | 3.3 to 30 | `films/freedom/film.js` |
| Six shapes of NISH, then the word | 34.4 to 58 | | `nish/*.html`, everything that moves in `blender/worlds.blend` |

NISH is the place, the model is the one who answers: replies carry the app's own line, "Opus 5.6, Claude".

```
python blender/chat.py                  # writes chat.blend and the baked camera (pip install bpy)
node tools/shoot-page.mjs chat          # photographs the chat; chat-30 is the short one
node tools/shoot-shapes.mjs plan variants study repo design code write desk
python blender/worlds.py                # writes worlds.blend and worlds-motion.json
node tools/shoot-thread.mjs && node tools/shoot-studio.mjs
node tools/shoot-worlds.mjs cache/worlds 60 34.4 58
node tools/render.mjs films/freedom cache/film.mp4 --from 3.3 --silent
node tools/cut.mjs long out/long.mp4 && node tools/cut.mjs 30 out/30.mp4
```

Order matters once: the film shows a few chat frames as thumbnails, and the shapes push off from the studio.

**In Blender.** Every panel, card, piece, the composer and the camera rig (`Target`, `Orbit`, `Camera`) has its own
F-curves with free handles: open the Graph Editor and drag. Custom properties do the rest: `word` (screen to
letter), `flat` (picture to ivory), `width`, `wide`, `tall`, `size`. To keep changes made by hand, bake from the
open file instead of building it again:

```
python blender/rebake.py                # reads chat.blend and worlds.blend as they are, writes the motion files
```

Pixels come from `kernel/lens.c`, not from Cycles: same camera, same places, real depth of field and motion blur,
under a second a frame instead of seventeen.

## Where things are

| File | Holds |
| --- | --- |
| `kernel/curve.js` | time to value: beziers, After Effects influence and speed, spring, strike, whip, settle |
| `kernel/shape.js` | strips that morph by skeleton, trim paths, mattes, parenting |
| `films/freedom/score.js` | every time and every curve. **Change the film here first** |
| `films/freedom/cast.js` | what each of the seven strips is in every scene |
| `films/freedom/film.js` | `draw(ctx, t)`: the picture at any moment, from `t` alone |
| `films/freedom/app-ui.js` | NISH's screen, measured from the running app |
| `nish/` | the chat and six shapes of NISH as real pages. Open one in a browser and it runs |
| `kernel/lens.*` | the camera: flat pictures in space, focus, shutter |
| `films/voice/` | the first half: voice is asked for, built and used, and goes on into the studio |
| `films/studio/`, `films/studio-silent/` | the studio, asked for aloud and in writing. Same scene, two scores |
| `films/higgsfield/` | the Higgsfield key and the page that goes with it, and the film it makes. `cut.js` picks the moments |
| `films/shapes/` | a canvas is asked for: a hand pulls one number, and there are three answers. `tools/shoot-shapes.mjs` photographs the pages |
| `films/finale/` | ten shapes, three of them waited for, a wall of everything shown, and the word it becomes. `node tools/shoot-ten.mjs && node tools/gather.mjs` first. `sh tools/make-all.sh` makes every scene and joins them |
| `kernel/camera.js` | a camera that lands, from a list of places |
| `tools/sketch.py` | a storyboard in white pencil, drawn from a video's own frames |
| `studies/` | four reference movements, measured, then performed with NISH's parts |

`draw` must depend on nothing but `t`. That is what lets the renderer split the film between processes, blur
each frame by its real speed, and return the same film every time.

### Footage

The videos themselves are not in the repository. The commands that unpack them into `cache/clips/` are at the top of
`films/studio/footage.js` and `films/higgsfield/cut.js`. Without them the studio opens a drawn harbour film instead, and the
Higgsfield card stays empty. Never show a whole take: choose the frames that hold up when paused, and keep the film inside its
card on the page, far enough back to see both figures.

## A key

```js
"btn.w": [{ t: 1.98, v: 44 }, { t: 2.3, v: 118, ease: { strike: [0.13, 0.86, 2.6, 0.4] } }]
```

`ease` shapes the way **into** its key.

| ease | numbers | use it when |
| --- | --- | --- |
| `{ strike: [ramp, to, f, z] }` | seconds driven, how far, ring per second, damping | something was hit |
| `{ spring: [f, z, v0] }` | cycles per second, damping, starting speed | something was released |
| `{ whip: [peak, k] }` | where the fastest moment is, how violent | the camera goes somewhere |
| `[x1, y1, x2, y2]` | bezier handles | anything else; drag it in the editor |
| `{ ae: [outInfluence, outSpeed, inInfluence, inSpeed] }` | After Effects' numbers | copying keys from there |
| `"land"` `"leave"` `"travel"` `"push"` `"snap"` `"drift"` `"hold"` | none | the usual cases |

There is no plain ease-in-out on purpose. If a movement seems to want one, it has not been decided yet.

## What the references taught, as rules

1. **A cause for every move.** A click, a word, a state. Nothing moves to fill time.
2. **One object, many roles.** Never fade one thing out and another in where one could become the other.
3. **Different curves for place, turn and size** of the same object. One shared curve looks like a machine.
4. **Hold, then go at once.** The peak is a few frames long; the landing is several times longer.
5. **Never fully still.** A hold drifts by a pixel or two.
6. **Shape first, words after**, one or two frames between letters.
7. **Blur comes from speed**, never from a filter.
8. **One movement at a time, and one kind of movement per scene.** The camera goes, or the thing goes. A move is never cut
   into by another. If two scenes in a row move the same way, one of them is wrong.
9. **Follow somebody.** In the best reference one small star causes everything. Here it is the voice: button, wave, screen,
   and the line that draws the studio.
10. **The rush** (`surge` in `kernel/curve.js`), measured frame by frame: a lean of 0.42 s nobody notices, forty per cent of the way
    in three frames, a slide of a second that never stops. Once per scene at the most.
11. **Close.** What is being talked about fills the frame. A small thing in the middle of a dark screen is not calm, it is far.
12. **Stillness has a reason**: the breath before something large, or the picture to remember. `tools/pace.mjs` finds the rest.

## Sound

Recordings are placed, never stretched, levelled or replaced. `SOUNDS` in the score lists the activation tone
and the clicks at their exact times. Put `activation-tone.wav` and `click.wav` in `films/freedom/audio/` and the
next render has them; until then the renderer says which moments are silent. Voices are not in this repository.
Their measurements (`*.json`) are, so the picture renders without them.
