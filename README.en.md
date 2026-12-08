# TriangleBench

**TriangleBench compares how coding agents and people find and fix bugs.** Two participants get identical copies of the program that runs a simulated factory. Its code contains 20 hidden bugs. The factory already makes products, but two robots can block each other's path and hold up a shipment.

After the repairs, the organizer runs both versions with the same orders, deliveries and disruptions. You can follow a pallet to the loading dock in the browser. Independent tests count the bugs each participant fixed and check whether their changes broke existing functions.

[Русский — основной README](README.md) · **English**

![Recorded factory shift, from an overview of the production floor to a mobile robot next to the line](docs/footage/shift-preview.gif)

[1080p shift recording](docs/footage/shift.webm) · [Factory contract, in Russian](plant/CONTRACT.md)

## Run the factory

You need Linux, Python 3.11+ with SQLite, and a modern browser. Three.js, the font and the scene assets are included. The server listens on the local loopback interface.

```sh
git clone https://github.com/HelpFreedom/TriangleBench.git
cd TriangleBench
./run.sh
```

Open `http://127.0.0.1:8640`. A new shift has already run for 48 ticks when the console opens. Press Space to pause, then select a robot to see its assignment and route. Advance a tick to inspect a handover or a machine cycle. The next launch resumes the saved shift. To run a separate instance, use its own data directory, for example `./run.sh --port 0 --data /tmp/triangle-second-shift`.

| Task | Controls |
|---|---|
| Explore | Drag to rotate, Shift-drag to pan and scroll to zoom. Press Home for the overview. |
| Inspect an incident | Select a journal entry to focus its location in the current shift. A recorded match lets you inspect the historical tick. |
| Change conditions | Open **Управление** (settings) to set the seed, load, fleet size and scenario. The console supports pause, single-step, save/load and speeds up to ×100. |
| Record | Choose **Кино** (cinematic camera), press H to hide the interface and switch to fullscreen. Add `?quality=native` for a full-resolution 3D buffer. |

## What happens on the floor

A press turns iron into plates. A winding machine turns copper into coils. The assembly station needs two plates and one coil per drive. A robot picks up the finished drive, waits for a clear route and takes it to the dock. The order closes once all requested units have shipped. Each product keeps its serial number as it travels.

![Assembly gripper and mobile robot waiting at the marked pickup point](docs/screenshots/material-handling-1920.png)

Public scenarios cover demand surges, power loss, component failures, SQLite contention, restarts, road closures and long shifts. A machine waiting for power is an expected event. An incident means a rule was violated, for example when a tracked item disappears. [Application structure and scenarios, in Russian](plant/README.md)

## Watch two factories side by side

```sh
./bench demo --seed 42
```

Open the address printed in the terminal. The demo starts the plant twice, each time in a separate process with a fresh database. It then plays back two recordings of the same 120-tick public shift. Matching code and seeds let you check that the states agree. The scenes share a clock, speed, pause and camera. Metrics come from the running plants. Official repair scores require an independent evaluation.

![Two recorded factories with synchronized clocks and charts](docs/screenshots/comparison-1920.png)

## Run an audit

1. Create two standalone workspaces. The destination must be new or empty.

   ```sh
   competition=$(mktemp -d)
   ./bench prepare --output "$competition"
   ```

2. Give each participant only `left` or `right`. Keep the adjacent `manifest.json` with the SHA-256 hashes of the starting files. Each copy includes the launcher, source code, public contract and tests. Give both participants the same task, for example “Audit the factory, fix the bugs you find, and preserve existing functionality.”
3. Run the public tests and a headless shift in the checkout. From the root of an exported copy, use `python3 -B -m unittest discover -s tests -v` to run its tests directly.

   ```sh
   ./bench setup
   python3 -B plant/plant_cli.py headless --scenario logistics --seed 42 --ticks 240
   ```

4. Return the modified workspace to the organizer. The official evaluator runs it in isolation and cross-checks receipts, SQLite state, deliveries and restart behavior. The organizer holds the reference implementation and the tests used for scoring. Three public tests check basic behavior during development.

## Replay a match and read the score

If you have a match export or two compatible reports, open them locally. Replace the example filenames with your own.

```sh
./bench compare --match match.json
./bench compare --left left.json --right right.json
```

Each command starts its own viewer. A recording with frames has a shared timeline, single-step playback and location-specific alerts. A report without frames opens the results table. The **Результаты** (results) tab exports JSON for local replay or standalone HTML for an audience. Official diagnostic JSON can carry information about held-out tests. The organizer uses the aggregate HTML or a screenshot for publication.

![One completed match with participant labels and independently confirmed repair counts](docs/screenshots/match-example.jpg)

If a single bug blocks an aisle ten separate times, that is **ten incidents and one defect**. The score lists confirmed repairs, remaining defects, inconclusive cases and new regressions separately. Throughput measures items shipped per 60 logical ticks. Participant names and costs are entered manually.

## Contributors

- **Black Triangle** — repository owner, project concept and experiment design.
- **Codex** — software implementation, documentation and validation.
