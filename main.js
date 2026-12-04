// The page: starts the game's worker, sends it keys, shows its frames and plays its sound.
import { CLASSIC, FAST, KEYS_WRITTEN, RING, RING_SIZE, SLOTS } from './control.js';
import { ModernCanvas } from './modern.js';

const WIDTH = 640;
const HEIGHT = 200;

// KeyboardEvent.code -> IBM XT scan code (what the game reads from the BIOS).
const SCAN = {
	Escape: 0x01, Minus: 0x0C, Equal: 0x0D, Backspace: 0x0E, Tab: 0x0F,
	BracketLeft: 0x1A, BracketRight: 0x1B, Enter: 0x1C, ControlLeft: 0x1D, ControlRight: 0x1D,
	Semicolon: 0x27, Quote: 0x28, Backquote: 0x29, ShiftLeft: 0x2A, Backslash: 0x2B,
	Comma: 0x33, Period: 0x34, Slash: 0x35, ShiftRight: 0x36, NumpadMultiply: 0x37,
	AltLeft: 0x38, AltRight: 0x38, Space: 0x39, CapsLock: 0x3A, NumLock: 0x45, ScrollLock: 0x46,
	Home: 0x47, ArrowUp: 0x48, PageUp: 0x49, NumpadSubtract: 0x4A, ArrowLeft: 0x4B,
	ArrowRight: 0x4D, NumpadAdd: 0x4E, End: 0x4F, ArrowDown: 0x50, PageDown: 0x51,
	Insert: 0x52, Delete: 0x53, NumpadEnter: 0x1C, NumpadDivide: 0x35,
	Numpad7: 0x47, Numpad8: 0x48, Numpad9: 0x49, Numpad4: 0x4B, Numpad5: 0x4C, Numpad6: 0x4D,
	Numpad1: 0x4F, Numpad2: 0x50, Numpad3: 0x51, Numpad0: 0x52, NumpadDecimal: 0x53,
};
'1234567890'.split('').forEach((d, i) => { SCAN['Digit' + d] = 0x02 + i; });
[['QWERTYUIOP', 0x10], ['ASDFGHJKL', 0x1E], ['ZXCVBNM', 0x2C]].forEach(([row, start]) => {
	row.split('').forEach((ch, i) => { SCAN['Key' + ch] = start + i; });
});
for (let n = 1; n <= 10; n++) SCAN['F' + n] = 0x3A + n;

const canvas = document.getElementById('screen');
const classicCanvas = document.getElementById('classic');
const context = classicCanvas.getContext('2d');
const image = context.createImageData(WIDTH, HEIGHT);
const modern = new ModernCanvas(canvas);
const frameBox = document.getElementById('frame');
const lookButton = document.getElementById('look');
const overlay = document.getElementById('overlay');
const message = document.getElementById('message');
const startButton = document.getElementById('start');
const fastButton = document.getElementById('fast');
const muteButton = document.getElementById('mute');
const fullButton = document.getElementById('fullscreen');

let control = null;
let framesShown = 0;
// Frames drawn so far, for checking the frame rate (in the console: nflFramesShown()).
window.nflFramesShown = () => framesShown;
let audio = null;
let gain = null;
let nextSoundTime = 0;
let muted = false;

function show(text, error = false) {
	message.textContent = text;
	message.classList.toggle('error', error);
	overlay.hidden = false;
}

async function isolate() {
	// Shared memory needs a cross-origin isolated page. Hosts that cannot send the
	// headers get them from a service worker, which needs one reload to take over.
	if (window.crossOriginIsolated) return true;
	if (!('serviceWorker' in navigator)) return false;
	try {
		await navigator.serviceWorker.register('coi-sw.js');
	} catch (err) {
		return false;
	}
	if (sessionStorage.getItem('coi-reloaded')) return false;
	sessionStorage.setItem('coi-reloaded', '1');
	await navigator.serviceWorker.ready;
	location.reload();
	return new Promise(() => {});
}

function sendKey(scan, down) {
	if (!control) return;
	const written = Atomics.load(control, KEYS_WRITTEN);
	control[RING + (written & (RING_SIZE - 1))] = scan | (down ? 0x100 : 0);
	Atomics.store(control, KEYS_WRITTEN, (written + 1) | 0);
}

function setClassic(on) {
	frameBox.classList.toggle('classic', on);
	lookButton.setAttribute('aria-pressed', String(on));
	if (control) Atomics.store(control, CLASSIC, on ? 1 : 0);
	try { localStorage.setItem('nfl-look', on ? 'classic' : 'modern'); } catch (err) { /* private mode */ }
}

function onKey(event) {
	if (event.code === 'KeyL' && event.ctrlKey) {
		// Ctrl+L switches the look (the game's own keys stay free).
		event.preventDefault();
		if (event.type === 'keydown' && !event.repeat) setClassic(!frameBox.classList.contains('classic'));
		return;
	}
	const scan = SCAN[event.code];
	if (scan === undefined || !control) return;
	event.preventDefault();
	sendKey(scan, event.type === 'keydown');
}

function draw(rgb) {
	const out = image.data;
	for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
		out[j] = rgb[i];
		out[j + 1] = rgb[i + 1];
		out[j + 2] = rgb[i + 2];
		out[j + 3] = 255;
	}
	context.putImageData(image, 0, 0);
}

function play(bytes) {
	if (!audio || muted) return;
	const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
	const buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768;
	const source = audio.createBufferSource();
	source.buffer = buffer;
	source.connect(gain);
	const now = audio.currentTime;
	// Keep a little sound queued; start over if the queue ran dry or ran far ahead.
	if (nextSoundTime < now + 0.02 || nextSoundTime > now + 0.5) nextSoundTime = now + 0.05;
	source.start(nextSoundTime);
	nextSoundTime += buffer.duration;
}

async function start() {
	startButton.disabled = true;
	if (!window.crossOriginIsolated) {
		show('This browser could not enable the shared memory the game needs. Serve the page ' +
			'over HTTPS (or from localhost) with the headers in _headers, or use a current ' +
			'Chrome, Edge, Firefox or Safari.', true);
		return;
	}
	audio = new AudioContext();
	gain = audio.createGain();
	gain.gain.value = 0.5;
	gain.connect(audio.destination);
	const shared = new SharedArrayBuffer(SLOTS * 4);
	control = new Int32Array(shared);
	setClassic(frameBox.classList.contains('classic'));
	await ModernCanvas.loadFonts();
	const worker = new Worker('worker.js', { type: 'module' });
	worker.onmessage = (event) => {
		const msg = event.data;
		if (msg.type === 'status') show(msg.text);
		else if (msg.type === 'running') { overlay.hidden = true; canvas.focus(); }
		else if (msg.type === 'frame') { draw(msg.rgb); framesShown++; }
		else if (msg.type === 'modern') { modern.draw(msg.commands, msg.rgb); framesShown++; }
		else if (msg.type === 'sound') play(msg.samples);
		else if (msg.type === 'exit') show('The game has ended. Reload the page to play again.');
		else if (msg.type === 'error') show('The game stopped: ' + msg.text, true);
	};
	let loaded = false;
	worker.addEventListener('message', (event) => { if (event.data.type === 'loaded') loaded = true; });
	worker.onerror = (event) => {
		event.preventDefault();
		if (event.message) show('The game stopped: ' + event.message, true);
		else if (!loaded) diagnose().then((why) => show('The game could not start: ' + why, true));
	};
	worker.postMessage({ type: 'start', shared, sampleRate: audio.sampleRate });
}

// Why the worker script did not load: browsers give no reason, so check the files.
async function diagnose() {
	const files = [
		['worker.js', 'javascript'], ['control.js', 'javascript'],
		['pyodide/pyodide.mjs', 'javascript'], ['pyodide/pyodide.asm.mjs', 'javascript'],
		['pyodide/pyodide.asm.wasm', 'wasm'], ['pyodide/python_stdlib.zip', ''],
		['nfl_challenge.zip', ''],
	];
	for (const [file, type] of files) {
		let response;
		try {
			response = await fetch(file, { method: 'HEAD', cache: 'no-store' });
		} catch (err) {
			return file + ' could not be fetched (' + err.message + ').';
		}
		if (!response.ok) {
			return file + ' is missing on the server (' + response.status + '). Upload the whole ' +
				'folder, including the pyodide/ folder.';
		}
		const got = response.headers.get('content-type') || '';
		if (type && !got.includes(type)) {
			return 'the server sends ' + file + ' as "' + (got || 'no type') + '". It must be ' +
				(type === 'wasm' ? 'application/wasm' : 'text/javascript') + ' (set the type for .' +
				file.split('.').pop() + ' files on the server).';
		}
	}
	if (!('Worker' in window)) return 'this browser has no Web Workers.';
	return 'this browser cannot run module workers (needs Chrome 80, Firefox 114, Safari 15 or ' +
		'newer). Browser: ' + navigator.userAgent;
}

startButton.addEventListener('click', start);
window.addEventListener('keydown', onKey);
window.addEventListener('keyup', onKey);
fastButton.addEventListener('click', () => {
	if (!control) return;
	const on = Atomics.load(control, FAST) !== 1;
	Atomics.store(control, FAST, on ? 1 : 0);
	fastButton.setAttribute('aria-pressed', String(on));
	canvas.focus();
});
lookButton.addEventListener('click', () => {
	setClassic(!frameBox.classList.contains('classic'));
	canvas.focus();
});
try { if (localStorage.getItem('nfl-look') === 'classic') setClassic(true); } catch (err) { /* private mode */ }
muteButton.addEventListener('click', () => {
	muted = !muted;
	muteButton.setAttribute('aria-pressed', String(muted));
	canvas.focus();
});
fullButton.addEventListener('click', () => {
	const frame = document.getElementById('frame');
	if (document.fullscreenElement) document.exitFullscreen();
	else if (frame.requestFullscreen) frame.requestFullscreen();
	canvas.focus();
});
isolate().then((ok) => {
	if (ok) sessionStorage.removeItem('coi-reloaded');
	startButton.disabled = !ok;
	if (!ok) start();             // shows why the game cannot run here
});
