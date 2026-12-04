// Draws the modern look: the drawing commands from remaster/compose.py on a 2D canvas.
// The commands describe a 1280x720 picture; the canvas can be any size (it keeps 16:9).

export const WIDTH = 1280;
export const HEIGHT = 720;
const FAMILY = 'Inter, system-ui, sans-serif';
const COMMANDS = new Set(['bg', 'rect', 'frame', 'line', 'disc', 'text', 'rich', 'classic']);

function rgba(c) {
	return c ? `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})` : null;
}

export class ModernCanvas {
	constructor(canvas) {
		this.canvas = canvas;
		this.context = canvas.getContext('2d');
		this.commands = [];
		this.picture = document.createElement('canvas');
		this.picture.width = 640;
		this.picture.height = 200;
		this.pictureContext = this.picture.getContext('2d');
		this.pictureImage = this.pictureContext.createImageData(640, 200);
	}

	// Loads the bundled Inter fonts; drawing works before they arrive (with a fallback font).
	static loadFonts() {
		const faces = [['Inter-Regular.otf', '400'], ['Inter-Regular.otf', '500'],
			['Inter-SemiBold.otf', '600'], ['Inter-Bold.otf', '700']];
		return Promise.all(faces.map(([file, weight]) => {
			const face = new FontFace('Inter', `url(fonts/${file})`, { weight });
			document.fonts.add(face);
			return face.load().catch(() => null);
		}));
	}

	resize() {
		const ratio = window.devicePixelRatio || 1;
		const rect = this.canvas.getBoundingClientRect();
		const width = Math.max(1, Math.round(rect.width * ratio));
		const height = Math.max(1, Math.round(rect.height * ratio));
		if (this.canvas.width !== width || this.canvas.height !== height) {
			this.canvas.width = width;
			this.canvas.height = height;
		}
	}

	// commands: a JSON string of new commands, or null to draw the last ones again.
	draw(commands, rgb) {
		if (commands) this.commands = JSON.parse(commands);
		if (rgb) {
			const out = this.pictureImage.data;
			for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
				out[j] = rgb[i]; out[j + 1] = rgb[i + 1]; out[j + 2] = rgb[i + 2]; out[j + 3] = 255;
			}
			this.pictureContext.putImageData(this.pictureImage, 0, 0);
		}
		this.resize();
		const ctx = this.context;
		const k = Math.min(this.canvas.width / WIDTH, this.canvas.height / HEIGHT);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.fillStyle = '#05070c';
		ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.setTransform(k, 0, 0, k, (this.canvas.width - WIDTH * k) / 2, (this.canvas.height - HEIGHT * k) / 2);
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, WIDTH, HEIGHT);
		ctx.clip();
		ctx.lineCap = 'round';
		ctx.textBaseline = 'alphabetic';
		for (const c of this.commands) {
			const draw = COMMANDS.has(c[0]) ? this[c[0]] : null;
			if (draw) draw.apply(this, c.slice(1));
		}
		ctx.restore();
	}

	bg() {
		const ctx = this.context;
		const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
		gradient.addColorStop(0, '#121a28');
		gradient.addColorStop(1, '#05070c');
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, WIDTH, HEIGHT);
	}

	rect(x, y, w, h, fill, radius) {
		const ctx = this.context;
		ctx.fillStyle = rgba(fill);
		if (radius > 0) {
			ctx.beginPath();
			ctx.roundRect(x, y, w, h, radius);
			ctx.fill();
		} else {
			ctx.fillRect(x, y, w, h);
		}
	}

	frame(x, y, w, h, stroke, width, radius) {
		const ctx = this.context;
		ctx.strokeStyle = rgba(stroke);
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.roundRect(x + width / 2, y + width / 2, w - width, h - width, radius);
		ctx.stroke();
	}

	line(x1, y1, x2, y2, stroke, width) {
		const ctx = this.context;
		ctx.strokeStyle = rgba(stroke);
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}

	disc(x, y, rx, ry, fill, stroke, width) {
		const ctx = this.context;
		ctx.beginPath();
		ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
		if (fill) {
			ctx.fillStyle = rgba(fill);
			ctx.fill();
		}
		if (stroke && width > 0) {
			ctx.strokeStyle = rgba(stroke);
			ctx.lineWidth = width;
			ctx.stroke();
		}
	}

	font(size, weight) {
		this.context.font = `${weight} ${size}px ${FAMILY}`;
	}

	// y is the middle of the capital letters.
	baseline(y, size) {
		return y + size * 0.364;
	}

	text(x, y, text, fill, size, weight, align) {
		const ctx = this.context;
		this.font(size, weight);
		ctx.fillStyle = rgba(fill);
		ctx.textAlign = align === 'r' ? 'right' : align === 'c' ? 'center' : 'left';
		ctx.fillText(text, x, this.baseline(y, size));
	}

	rich(x, y, parts, size, weight, align) {
		const ctx = this.context;
		this.font(size, weight);
		const widths = parts.map(([text]) => ctx.measureText(text).width);
		const total = widths.reduce((a, b) => a + b, 0);
		let left = align === 'r' ? x - total : align === 'c' ? x - total / 2 : x;
		ctx.textAlign = 'left';
		parts.forEach(([text, fill], i) => {
			ctx.fillStyle = rgba(fill);
			ctx.fillText(text, left, this.baseline(y, size));
			left += widths[i];
		});
	}

	classic(x, y, w, h) {
		const ctx = this.context;
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(this.picture, x, y, w, h);
		ctx.imageSmoothingEnabled = true;
	}
}
