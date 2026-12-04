// Runs the game under Pyodide. The game is one long blocking call (Machine.run), so this
// worker never gets back to its event loop: keys and settings arrive through shared memory
// (see control.js), frames and sound leave as messages.
import { loadPyodide } from './pyodide/pyodide.mjs';
import { SLEEP, FAST, KEYS_WRITTEN, KEYS_READ, RING, RING_SIZE } from './control.js';

const SAVES = '/home/pyodide/saves';

let control;
let pyodide;

function status(text) {
	postMessage({ type: 'status', text });
}

const bridge = {
	keys() {
		const out = [];
		let read = Atomics.load(control, KEYS_READ);
		const written = Atomics.load(control, KEYS_WRITTEN);
		while (read !== written) {
			out.push(control[RING + (read & (RING_SIZE - 1))]);
			read = (read + 1) | 0;
		}
		Atomics.store(control, KEYS_READ, read);
		return out;
	},
	fast() {
		return Atomics.load(control, FAST) === 1;
	},
	wait(ms) {
		Atomics.wait(control, SLEEP, 0, ms);
	},
	now() {
		return performance.now();
	},
	present(rgb) {
		postMessage({ type: 'frame', rgb }, [rgb.buffer]);
	},
	play(samples) {
		postMessage({ type: 'sound', samples }, [samples.buffer]);
	},
	save_files() {
		pyodide.FS.syncfs(false, (err) => {
			if (err) console.warn('saving games to browser storage failed', err);
		});
	},
};

async function start(shared, sampleRate) {
	control = new Int32Array(shared);
	status('Loading Python…');
	pyodide = await loadPyodide({ indexURL: './pyodide/' });
	status('Loading the game…');
	const pkg = await fetch('nfl_challenge.zip');
	if (!pkg.ok) throw new Error('nfl_challenge.zip: ' + pkg.status + ' ' + pkg.statusText);
	pyodide.unpackArchive(await pkg.arrayBuffer(), 'zip', { extractDir: '/lib/game' });
	// The game's own files (leagues, seasons, statistics) live in the browser's IndexedDB.
	pyodide.FS.mkdirTree(SAVES);
	pyodide.FS.mount(pyodide.FS.filesystems.IDBFS, {}, SAVES);
	await new Promise((resolve) => pyodide.FS.syncfs(true, (err) => {
		if (err) console.warn('could not read saved games', err);
		resolve();
	}));
	pyodide.globals.set('bridge', bridge);
	pyodide.globals.set('SAMPLE_RATE', sampleRate);
	pyodide.globals.set('SAVES', SAVES);
	status('Starting…');
	postMessage({ type: 'running' });
	const result = pyodide.runPython(`
import sys
sys.path.insert(0, '/lib/game')
from pyodide.ffi import to_js
from nfl_challenge.system.machine import Machine
from nfl_challenge.frontends.browser import Browser

machine = Machine(None, save_dir=SAVES)
machine.speaker.sample_rate = int(SAMPLE_RATE)
machine.run(Browser(bridge, to_js))
'%s %s' % (machine.exit_code, machine.exit_reason or '')
`);
	bridge.save_files();
	postMessage({ type: 'exit', text: result });
}

onmessage = (event) => {
	if (event.data.type === 'start') {
		start(event.data.shared, event.data.sampleRate).catch((err) => {
			postMessage({ type: 'error', text: String(err && err.message || err) });
		});
	}
};
