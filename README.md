# Magic Mirror Games

`npm run dev` opens on a menu. Click a game, or press 1 to 4. In a game, move the mouse to
show the Menu button.

- **Space Suit** (`space.html`): described below.
- **Candy Monster** (`monster.html`): your face moves the monster; open your mouth over candy.
- **Brontosaurus** (`dino.html`): your arm is the neck; reach up to eat fruit.
- **T-Rex Munch** (`trex.html`): move your head to eat fruit and free balloons; the baby
  T. rex points the way.

## Space Mirror

A magic-mirror exhibit. A child stands in front of the webcam, a 3D space suit copies their
movements, and their live face appears inside the helmet. Touch floating objects with the gloves
and strike poses to travel between Mars, the Moon and orbit.

## Run

    npm install
    npm run dev

Open the printed `localhost` URL in Chrome and allow the camera. The first run downloads the
MediaPipe models; after that it works offline.

| Control | Action |
| --- | --- |
| `f` | Fullscreen |
| `n` | Next world |
| `m` | Mute |
| any click or key | Unlocks sound (a browser rule) |

On `space.html`, `?demo` runs without a camera. `?world=mars`, `moon` or `orbit` picks the first world.

## Setting up the space

- Put the child 1.5 to 3 m from the camera, with a footprint marker on the floor.
- Tilt the screen so the whole body is in view. If the legs are cut off, the suit stands naturally.
- Light the child from the front. Avoid a bright window behind them.
- One person is tracked at a time, so keep onlookers out of the camera view.

## Privacy

Video is processed in the browser. Frames are never saved or sent anywhere, and the face image is
cleared when the child steps away.

## Code

- `src/types.ts`: contracts between modules, including the coordinate and mirroring rules
- `src/tracking`: camera, body pose, face crop, demo player
- `src/suit`: suit model and motion retargeting
- `src/world`, `src/game`, `src/ui`: environments, game rules, on-screen graphics and sound

`npm test` runs the unit tests and `npm run build` makes a static site in `dist/`. Browsers only
allow camera access on `localhost` or HTTPS.
