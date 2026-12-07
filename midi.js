// MIDI message parser — pure functions, no DOM dependency.
// Shared by the browser app (app.js) and the node:test suite.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI note number (0-127) -> name like "C4" (middle C = C4 = 60). */
export function noteName(number) {
  if (!Number.isInteger(number) || number < 0 || number > 127) return null;
  return NOTE_NAMES[number % 12] + (Math.floor(number / 12) - 1);
}

/** MIDI note name like "C#4" -> number, or null when invalid. */
export function noteNumber(name) {
  const m = /^([A-G])(#?)(-?\d+)$/.exec(String(name).trim().toUpperCase());
  if (!m) return null;
  const idx = NOTE_NAMES.indexOf(m[1] + m[2]);
  if (idx === -1) return null;
  const n = (parseInt(m[3], 10) + 1) * 12 + idx;
  return n >= 0 && n <= 127 ? n : null;
}

const CHANNEL_TYPES = {
  0x8: 'Note Off',
  0x9: 'Note On',
  0xa: 'Poly Aftertouch',
  0xb: 'Control Change',
  0xc: 'Program Change',
  0xd: 'Channel Aftertouch',
  0xe: 'Pitch Bend',
};

/**
 * Parse one raw MIDI message (array of bytes) into a structured event.
 * Returns null for empty / malformed input.
 * Shape: { type, channel, note?, velocity?, controller?, value?,
 *           program?, pressure?, bend?, raw, description }
 */
export function parseMidiMessage(bytes, receivedAt = Date.now()) {
  if (!bytes || bytes.length === 0) return null;
  const status = bytes[0];
  const typeNibble = status >> 4;
  const channel = status & 0x0f;

  // System messages (0xF0-0xFF) have no channel.
  if (status >= 0xf0) {
    const sysNames = {
      0xf0: 'SysEx', 0xf1: 'MTC Quarter Frame', 0xf2: 'Song Position',
      0xf3: 'Song Select', 0xf6: 'Tune Request', 0xf8: 'Timing Clock',
      0xfa: 'Start', 0xfb: 'Continue', 0xfc: 'Stop',
      0xfe: 'Active Sensing', 0xff: 'System Reset',
    };
    const type = sysNames[status] || 'System';
    return { type, channel: null, raw: [...bytes], receivedAt, description: type };
  }

  const type = CHANNEL_TYPES[typeNibble];
  if (!type) return null;

  const d1 = bytes[1];
  const d2 = bytes[2];
  const base = { type, channel, raw: [...bytes], receivedAt };

  switch (typeNibble) {
    case 0x8: // Note Off
      return { ...base, note: d1, noteName: noteName(d1), velocity: d2,
        description: `Note Off ${noteName(d1)} vel ${d2}` };
    case 0x9: // Note On (velocity 0 == Note Off by convention)
      if (d2 === 0) {
        return { ...base, type: 'Note Off', note: d1, noteName: noteName(d1), velocity: 0,
          description: `Note Off ${noteName(d1)} vel 0` };
      }
      return { ...base, note: d1, noteName: noteName(d1), velocity: d2,
        description: `Note On ${noteName(d1)} vel ${d2}` };
    case 0xa:
      return { ...base, note: d1, noteName: noteName(d1), pressure: d2,
        description: `Aftertouch ${noteName(d1)} ${d2}` };
    case 0xb:
      return { ...base, controller: d1, value: d2,
        description: `CC ${d1} = ${d2}` };
    case 0xc:
      return { ...base, program: d1, description: `Program ${d1}` };
    case 0xd:
      return { ...base, pressure: d1, description: `Channel Pressure ${d1}` };
    case 0xe: {
      const bend = ((d2 << 7) | d1) - 8192; // -8192..8191, 0 = center
      return { ...base, bend, description: `Pitch Bend ${bend}` };
    }
    default:
      return null;
  }
}

/** Build raw bytes for a Note On message. */
export function noteOnBytes(channel, note, velocity = 100) {
  return [0x90 | (channel & 0x0f), note & 0x7f, velocity & 0x7f];
}

/** Build raw bytes for a Note Off message. */
export function noteOffBytes(channel, note, velocity = 0) {
  return [0x80 | (channel & 0x0f), note & 0x7f, velocity & 0x7f];
}

/** Build raw bytes for a Control Change message. */
export function controlChangeBytes(channel, controller, value) {
  return [0xb0 | (channel & 0x0f), controller & 0x7f, value & 0x7f];
}
