// Runs the game under Pyodide. The game is one long blocking call (Machine.run), so this
// worker never gets back to its event loop: keys and settings arrive through shared memory
// (see control.js), frames and sound leave as messages.
// No static imports: if one failed to load, the browser would only report "error" with no
// reason. Everything is loaded inside start(), where failures can be described.

let SLEEP, FAST, KEYS_WRITTEN, KEYS_READ, CLASSIC, RING, RING_SIZE;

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
	classic() {
		return Atomics.load(control, CLASSIC) === 1;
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
	draw(commands, rgb) {
		const message = { type: 'modern', commands: commands ?? null, rgb: rgb ?? null };
		postMessage(message, rgb ? [rgb.buffer] : []);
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

async function load(what, url) {
	try {
		return await import(url);
	} catch (err) {
		throw new Error('could not load ' + what + ': ' + await whyNot(url, err));
	}
}

// The browser's reason for a failed import is vague: look at the file the server sends.
async function whyNot(url, err) {
	try {
		const response = await fetch(url, { cache: 'no-store' });
		if (!response.ok) {
			return url + ' is missing on the server (' + response.status + '); upload the whole folder.';
		}
		const type = response.headers.get('content-type') || 'no type';
		if (!/javascript/.test(type)) {
			return 'the server sends ' + url + ' as "' + type + '"; .mjs and .js files must be ' +
				'served as text/javascript.';
		}
	} catch (fetchErr) {
		return url + ' could not be fetched: ' + describe(fetchErr);
	}
	return describe(err) + ' (browser: ' + navigator.userAgent + ')';
}

function describe(err) {
	return String(err && (err.message || err.name) || err);
}

async function start(shared, sampleRate) {
	({ SLEEP, FAST, KEYS_WRITTEN, KEYS_READ, CLASSIC, RING, RING_SIZE } = await load('control.js', './control.js'));
	control = new Int32Array(shared);
	status('Loading Python…');
	const { loadPyodide } = await load('Pyodide', './pyodide/pyodide.mjs');
	try {
		pyodide = await loadPyodide({ indexURL: new URL('./pyodide/', self.location.href).href });
	} catch (err) {
		throw new Error('Python (Pyodide) did not start in this browser: ' + describe(err));
	}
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
machine.run(Browser(bridge, to_js, machine))
'%s %s' % (machine.exit_code, machine.exit_reason or '')
`);
	bridge.save_files();
	postMessage({ type: 'exit', text: result });
}

self.addEventListener('error', (event) => {
	postMessage({ type: 'error', text: event.message || 'an error in the game\'s worker' });
});
self.addEventListener('unhandledrejection', (event) => {
	postMessage({ type: 'error', text: describe(event.reason) });
});

onmessage = (event) => {
	if (event.data.type === 'start') {
		start(event.data.shared, event.data.sampleRate).catch((err) => {
			postMessage({ type: 'error', text: describe(err) });
		});
	}
};
postMessage({ type: 'loaded' });
