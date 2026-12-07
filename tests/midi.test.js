import test from 'node:test';
import assert from 'node:assert/strict';
import {
  noteName, noteNumber, parseMidiMessage,
  noteOnBytes, noteOffBytes, controlChangeBytes,
} from '../midi.js';

test('noteName maps middle C and extremes', () => {
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(0), 'C-1');
  assert.equal(noteName(127), 'G9');
  assert.equal(noteName(69), 'A4');
  assert.equal(noteName(61), 'C#4');
  assert.equal(noteName(-1), null);
  assert.equal(noteName(128), null);
});

test('noteNumber round-trips with noteName', () => {
  for (const n of [0, 21, 36, 60, 69, 108, 127]) {
    assert.equal(noteNumber(noteName(n)), n);
  }
  assert.equal(noteNumber('C4'), 60);
  assert.equal(noteNumber('A#3'), 58);
  assert.equal(noteNumber('H4'), null);
  assert.equal(noteNumber('G#9'), null); // 128, out of range
  assert.equal(noteNumber(''), null);
});

test('parse Note On / Note Off', () => {
  const on = parseMidiMessage([0x90, 60, 100]);
  assert.equal(on.type, 'Note On');
  assert.equal(on.channel, 0);
  assert.equal(on.note, 60);
  assert.equal(on.noteName, 'C4');
  assert.equal(on.velocity, 100);

  const off = parseMidiMessage([0x80, 64, 0]);
  assert.equal(off.type, 'Note Off');
  assert.equal(off.noteName, 'E4');

  // Note On with velocity 0 is Note Off by convention
  const vel0 = parseMidiMessage([0x9f, 60, 0]);
  assert.equal(vel0.type, 'Note Off');
  assert.equal(vel0.channel, 15);
});

test('parse Control Change, Program Change, Pitch Bend', () => {
  const cc = parseMidiMessage([0xb1, 7, 90]);
  assert.equal(cc.type, 'Control Change');
  assert.equal(cc.channel, 1);
  assert.equal(cc.controller, 7);
  assert.equal(cc.value, 90);

  const pc = parseMidiMessage([0xc2, 42]);
  assert.equal(pc.type, 'Program Change');
  assert.equal(pc.program, 42);

  const bend = parseMidiMessage([0xe0, 0, 64]); // center
  assert.equal(bend.type, 'Pitch Bend');
  assert.equal(bend.bend, 0);

  const bendUp = parseMidiMessage([0xe0, 127, 127]);
  assert.equal(bendUp.bend, 8191);
});

test('parse Poly/Channel Aftertouch', () => {
  const poly = parseMidiMessage([0xa0, 62, 55]);
  assert.equal(poly.type, 'Poly Aftertouch');
  assert.equal(poly.noteName, 'D4');
  assert.equal(poly.pressure, 55);

  const chan = parseMidiMessage([0xd3, 80]);
  assert.equal(chan.type, 'Channel Aftertouch');
  assert.equal(chan.pressure, 80);
});

test('parse system messages', () => {
  const clock = parseMidiMessage([0xf8]);
  assert.equal(clock.type, 'Timing Clock');
  assert.equal(clock.channel, null);

  const sysex = parseMidiMessage([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]);
  assert.equal(sysex.type, 'SysEx');
});

test('parse rejects malformed input', () => {
  assert.equal(parseMidiMessage([]), null);
  assert.equal(parseMidiMessage(null), null);
  assert.equal(parseMidiMessage([0x70, 60, 100]), null); // invalid status nibble
});

test('message builders produce parseable bytes', () => {
  const on = parseMidiMessage(noteOnBytes(2, 72, 90));
  assert.equal(on.type, 'Note On');
  assert.equal(on.channel, 2);
  assert.equal(on.noteName, 'C5');

  const off = parseMidiMessage(noteOffBytes(2, 72));
  assert.equal(off.type, 'Note Off');

  const cc = parseMidiMessage(controlChangeBytes(0, 1, 64));
  assert.equal(cc.type, 'Control Change');
  assert.equal(cc.controller, 1);
  assert.equal(cc.value, 64);
});
