import { parseMidiMessage, noteName, noteNumber, noteOnBytes, noteOffBytes, controlChangeBytes } from './midi.js';

const $ = (id) => document.getElementById(id);
const els = {
  status: $('status'), connectBtn: $('connectBtn'), simBtn: $('simBtn'),
  inputSelect: $('inputSelect'), outputSelect: $('outputSelect'),
  log: $('log'), clearBtn: $('clearBtn'), exportJsonBtn: $('exportJsonBtn'),
  exportCsvBtn: $('exportCsvBtn'), filterType: $('filterType'),
  filterChannel: $('filterChannel'), keyboard: $('keyboard'),
  stats: $('stats'), sendNote: $('sendNote'), sendVel: $('sendVel'),
  sendCc: $('sendCc'), sendCcVal: $('sendCcVal'), sendBtn: $('sendBtn'),
  sendCcBtn: $('sendCcBtn'), simNote: $('simNote'),
};

const state = {
  access: null,
  input: null,
  output: null,
  events: [],          // parsed events, newest first (capped)
  activeNotes: new Map(), // note number -> count (polyphony-safe)
  counts: {},          // type -> count
  simulating: false,
  simTimer: null,
  filterType: 'all',
  filterChannel: 'all',
};
const MAX_LOG = 500;
const KEY_FIRST = 48; // C3
const KEY_LAST = 83;  // B5

// ---------- keyboard ----------
function buildKeyboard() {
  els.keyboard.innerHTML = '';
  const whiteNotes = [];
  for (let n = KEY_FIRST; n <= KEY_LAST; n++) {
    const name = noteName(n);
    if (!name.includes('#')) whiteNotes.push(n);
  }
  const keyWidth = 100 / whiteNotes.length;
  let whiteIdx = 0;
  for (let n = KEY_FIRST; n <= KEY_LAST; n++) {
    const name = noteName(n);
    const isBlack = name.includes('#');
    const key = document.createElement('div');
    key.className = 'key ' + (isBlack ? 'black' : 'white');
    key.dataset.note = n;
    key.title = name;
    if (isBlack) {
      key.style.left = `calc(${whiteIdx * keyWidth}% - ${keyWidth * 0.32}%)`;
      key.style.width = `${keyWidth * 0.64}%`;
    } else {
      key.style.left = `${whiteIdx * keyWidth}%`;
      key.style.width = `${keyWidth}%`;
      whiteIdx++;
    }
    key.addEventListener('pointerdown', (e) => { e.preventDefault(); noteDown(n); });
    key.addEventListener('pointerup', () => noteUp(n));
    key.addEventListener('pointerleave', () => noteUp(n));
    els.keyboard.appendChild(key);
  }
}

function paintNote(n, on) {
  const key = els.keyboard.querySelector(`[data-note="${n}"]`);
  if (key) key.classList.toggle('active', on);
}

function noteDown(n) {
  const count = (state.activeNotes.get(n) || 0) + 1;
  state.activeNotes.set(n, count);
  paintNote(n, true);
  sendToOutput(noteOnBytes(0, n, parseInt(els.sendVel.value, 10) || 100));
  recordEvent(parseMidiMessage(noteOnBytes(0, n, parseInt(els.sendVel.value, 10) || 100)), 'local');
}

function noteUp(n) {
  if (!state.activeNotes.has(n)) return;
  state.activeNotes.delete(n);
  paintNote(n, false);
  sendToOutput(noteOffBytes(0, n));
  recordEvent(parseMidiMessage(noteOffBytes(0, n)), 'local');
}

// ---------- event log ----------
function recordEvent(ev, source) {
  if (!ev) return;
  ev.source = source || 'midi';
  state.events.unshift(ev);
  if (state.events.length > MAX_LOG) state.events.pop();
  state.counts[ev.type] = (state.counts[ev.type] || 0) + 1;

  if (ev.type === 'Note On') {
    state.activeNotes.set(ev.note, (state.activeNotes.get(ev.note) || 0) + 1);
    paintNote(ev.note, true);
  } else if (ev.type === 'Note Off') {
    state.activeNotes.delete(ev.note);
    paintNote(ev.note, false);
  }
  renderStats();
  renderLogRow(ev);
}

function renderStats() {
  const total = state.events.length;
  const parts = Object.entries(state.counts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, c]) => `${t}: ${c}`);
  els.stats.textContent = total ? `${total} events — ${parts.join(' · ')}` : 'No events yet.';
}

function renderLogRow(ev) {
  if (state.filterType !== 'all' && ev.type !== state.filterType) return;
  if (state.filterChannel !== 'all' && String(ev.channel) !== state.filterChannel) return;
  const row = document.createElement('div');
  row.className = 'log-row';
  const time = new Date(ev.receivedAt).toLocaleTimeString('en-GB', { hour12: false })
    + '.' + String(ev.receivedAt % 1000).padStart(3, '0');
  row.innerHTML = `<span class="t">${time}</span>`
    + `<span class="src">${ev.source}</span>`
    + `<span class="type">${ev.type}</span>`
    + `<span class="ch">${ev.channel === null ? '—' : 'ch ' + (ev.channel + 1)}</span>`
    + `<span class="desc">${escapeHtml(ev.description)}</span>`
    + `<span class="raw">${ev.raw.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</span>`;
  els.log.prepend(row);
  while (els.log.children.length > MAX_LOG) els.log.lastChild.remove();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function refreshLog() {
  els.log.innerHTML = '';
  [...state.events].reverse().forEach(renderLogRow);
}

// ---------- MIDI access ----------
async function connect() {
  if (!navigator.requestMIDIAccess) {
    setStatus('Web MIDI API is not available in this browser. Try Chrome, Edge, or Opera.', 'error');
    return;
  }
  try {
    state.access = await navigator.requestMIDIAccess({ sysex: false });
    state.access.onstatechange = refreshDevices;
    refreshDevices();
    setStatus('MIDI access granted. Select an input device to start monitoring.', 'ok');
    els.connectBtn.disabled = true;
  } catch (err) {
    setStatus('MIDI access denied or unavailable: ' + err.message, 'error');
  }
}

function refreshDevices() {
  const inputs = [...state.access.inputs.values()];
  const outputs = [...state.access.outputs.values()];
  fillSelect(els.inputSelect, inputs, 'No MIDI input found');
  fillSelect(els.outputSelect, outputs, 'No MIDI output found');
  if (inputs.length) {
    selectInput(inputs[0]);
    els.inputSelect.value = inputs[0].id;
  }
  if (outputs.length) {
    state.output = outputs[0];
    els.outputSelect.value = outputs[0].id;
  }
}

function fillSelect(sel, devices, emptyLabel) {
  sel.innerHTML = '';
  if (!devices.length) {
    const o = document.createElement('option');
    o.textContent = emptyLabel;
    o.value = '';
    sel.appendChild(o);
    return;
  }
  for (const d of devices) {
    const o = document.createElement('option');
    o.value = d.id;
    o.textContent = `${d.name || 'Unknown device'}${d.manufacturer ? ' — ' + d.manufacturer : ''}`;
    sel.appendChild(o);
  }
}

function selectInput(device) {
  if (state.input) state.input.onmidimessage = null;
  state.input = device;
  if (device) {
    device.onmidimessage = (msg) => recordEvent(parseMidiMessage([...msg.data]), device.name || 'input');
    setStatus(`Listening on “${device.name || 'input'}”. Play something!`, 'ok');
  }
}

function sendToOutput(bytes) {
  if (state.output) {
    try { state.output.send(bytes); } catch { /* output may have disconnected */ }
  }
}

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.className = 'status ' + (kind || '');
}

// ---------- simulator ----------
const SIM_SCALE = [0, 2, 4, 7, 9]; // major pentatonic
function simTick() {
  if (!state.simulating) return;
  const root = 60 + (Math.random() < 0.2 ? -12 : 0);
  const note = root + SIM_SCALE[Math.floor(Math.random() * SIM_SCALE.length)]
    + 12 * Math.floor(Math.random() * 2);
  const vel = 60 + Math.floor(Math.random() * 60);
  const on = parseMidiMessage(noteOnBytes(0, note, vel));
  recordEvent(on, 'simulator');
  setTimeout(() => recordEvent(parseMidiMessage(noteOffBytes(0, note)), 'simulator'),
    250 + Math.random() * 700);
  state.simTimer = setTimeout(simTick, 350 + Math.random() * 900);
}

function toggleSimulator() {
  state.simulating = !state.simulating;
  els.simBtn.textContent = state.simulating ? '■ Stop simulator' : '▶ Start simulator (no hardware)';
  els.simBtn.classList.toggle('active', state.simulating);
  if (state.simulating) {
    setStatus('Simulator running — fake notes are flowing in. Connect a real device to monitor it instead.', 'ok');
    simTick();
  } else {
    clearTimeout(state.simTimer);
    setStatus('Simulator stopped.', '');
  }
}

// ---------- export ----------
function download(filename, text, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportJson() {
  download('midi-log.json', JSON.stringify(state.events, null, 2), 'application/json');
}

function exportCsv() {
  const header = 'time,source,type,channel,note,velocity,controller,value,raw\n';
  const rows = state.events.map((ev) => [
    new Date(ev.receivedAt).toISOString(), ev.source, ev.type,
    ev.channel === null ? '' : ev.channel + 1,
    ev.note ?? '', ev.velocity ?? '', ev.controller ?? '', ev.value ?? '',
    ev.raw.map((b) => b.toString(16).padStart(2, '0')).join(' '),
  ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  download('midi-log.csv', header + rows, 'text/csv');
}

// ---------- wire up ----------
els.connectBtn.addEventListener('click', connect);
els.simBtn.addEventListener('click', toggleSimulator);
els.inputSelect.addEventListener('change', () => {
  const dev = [...state.access.inputs.values()].find((d) => d.id === els.inputSelect.value);
  if (dev) selectInput(dev);
});
els.outputSelect.addEventListener('change', () => {
  state.output = [...state.access.outputs.values()].find((d) => d.id === els.outputSelect.value) || null;
});
els.clearBtn.addEventListener('click', () => {
  state.events = []; state.counts = {}; state.activeNotes.clear();
  document.querySelectorAll('.key.active').forEach((k) => k.classList.remove('active'));
  els.log.innerHTML = ''; renderStats();
});
els.exportJsonBtn.addEventListener('click', exportJson);
els.exportCsvBtn.addEventListener('click', exportCsv);
els.filterType.addEventListener('change', () => { state.filterType = els.filterType.value; refreshLog(); });
els.filterChannel.addEventListener('change', () => { state.filterChannel = els.filterChannel.value; refreshLog(); });
els.sendBtn.addEventListener('click', () => {
  const note = noteNumber(els.sendNote.value);
  if (note === null) { setStatus('Invalid note name — try e.g. C4, F#3.', 'error'); return; }
  const vel = Math.min(127, Math.max(1, parseInt(els.sendVel.value, 10) || 100));
  sendToOutput(noteOnBytes(0, note, vel));
  recordEvent(parseMidiMessage(noteOnBytes(0, note, vel)), 'local');
  setTimeout(() => {
    sendToOutput(noteOffBytes(0, note));
    recordEvent(parseMidiMessage(noteOffBytes(0, note)), 'local');
  }, 500);
});
els.sendCc.addEventListener('change', () => { els.sendCcVal.value = els.sendCc.value; });
els.sendCcBtn.addEventListener('click', () => {
  const cc = Math.min(127, Math.max(0, parseInt(els.sendCc.value, 10) || 0));
  const val = Math.min(127, Math.max(0, parseInt(els.sendCcVal.value, 10) || 0));
  sendToOutput(controlChangeBytes(0, cc, val));
  recordEvent(parseMidiMessage(controlChangeBytes(0, cc, val)), 'local');
});

buildKeyboard();
renderStats();
if (!navigator.requestMIDIAccess) {
  setStatus('Web MIDI API is not available in this browser. Try Chrome, Edge, or Opera — or use the simulator.', 'error');
}
