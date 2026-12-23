# SUPER OUTRIDE

A pseudo-3D driving game for the browser, drawn as an arcade board of the late 1980s might have drawn it. Cars and
motorcycles drive on one physics, on courses raised from arcade originals and on courses made by hand.

[Play the game](https://sayaborg.github.io/superoutride/).

## Run

Use Node.js 24:

```sh
npm ci
npm run build
python3 -m http.server 8000
```

Open `http://localhost:8000/`. `npm test` runs every check and the build.

## Play

| Keys                  | On the road        | In the menus   |
| --------------------- | ------------------ | -------------- |
| LEFT / RIGHT          | Steer              | Choose         |
| UP or Z / DOWN or X   | Accelerate / brake | Change         |
| Z or ENTER / X or ESC |                    | Confirm / back |
| SPACE                 | Handbrake          |                |
| ESC                   | Pause              |                |

Touch and gamepads drive it too ([Browser](docs/specifications/browser.md)).

## Make

| Work                    | Begin at                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Making and looking      | [Making courses, vehicles and series](docs/guide/authoring.md), and the [course viewer](docs/guide/development.md#course-viewer), `http://localhost:8000/course-viewer.html` |
| Building and publishing | [Build outputs](docs/guide/development.md#build-outputs) and the [release procedure](AGENTS.md#work-and-release)                                                             |
| Keeping the originals   | [Raising the originals again](docs/originals/README.md#raising-the-originals-again) from their ROMs                                                                          |
| Research                | [Raising an original from its ROMs](docs/originals/raising-an-original.md)                                                                                                   |

[Commands](docs/guide/development.md#commands) lists every command by these four.

The [specifications](docs/README.md) say how the game works, one document to a concept; [NEXT](docs/NEXT.md) holds the
open work, and [AGENTS](AGENTS.md) how it is done.
