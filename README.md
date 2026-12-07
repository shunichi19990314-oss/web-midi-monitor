# Web MIDI Monitor

A browser-based MIDI inspector — plug in a keyboard, controller, or synth and watch every message live. No install, no account, nothing leaves your machine.

**Live demo:** https://shunichi19990314-oss.github.io/web-midi-monitor/

## Features

- **Live event log** — Note On/Off, Control Change, Pitch Bend, Program Change, Aftertouch, SysEx, and system messages with timestamps, channel, and raw bytes
- **Piano keyboard (C3–B5)** — click or touch to play notes to the selected output; incoming notes light up in real time
- **Device picker** — choose any connected MIDI input / output
- **Send test messages** — fire a note or a CC value at any connected device
- **Filter** by message type and channel
- **Export** the log as JSON or CSV
- **Simulator** — no hardware? Start the built-in simulator and watch realistic pentatonic notes flow in

## Usage

1. Open the [live demo](https://shunichi19990314-oss.github.io/web-midi-monitor/) in Chrome, Edge, or Opera (desktop — Firefox and Safari do not expose the Web MIDI API yet).
2. Click **Connect MIDI** and allow access.
3. Pick your input device and play something.
4. Without hardware, click **Start simulator** to see the tool in action.

## Why this exists

Debugging a MIDI controller usually means installing a native app (MIDI-OX, MIDI Monitor, Pocket MIDI) or digging through a DAW. This is the zero-install alternative: open a URL, plug in, see the bytes. It pairs well with browser-based music tools and with hardware prototyping over Web Serial / Web Bluetooth.

## Development

The MIDI parser (`midi.js`) is dependency-free and covered by tests:

```sh
npm test        # node:test, no install needed
```

The app itself is a static page — serve the folder with any static server:

```sh
npx serve .
```

## License

MIT — see [LICENSE](LICENSE).
