const clips = await (await fetch("clips.json")).json();
const stage = document.getElementById("stage");
const SVG = "http://www.w3.org/2000/svg";

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const u = clamp(x); return u * u * (3 - 2 * u); };
const during = (t, start, length) => ease((t - start) / length);

function shape(parent, tag, attributes) {
	const node = document.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
	return parent.appendChild(node);
}
function scene() {
	const node = stage.appendChild(document.createElement("div"));
	node.className = "scene";
	return node;
}
function text(parent, x, y, size, html, color = "var(--ink)") {
	const node = parent.appendChild(document.createElement("div"));
	node.className = "at";
	node.style.cssText = `left:${x}px;top:${y}px;font-size:${size}px;line-height:1.5;color:${color}`;
	node.innerHTML = html;
	return node;
}

const PAPER = { x: 48, y: 44, width: 984, height: 336, rows: 4 };
const BARS = { x: 118, y: 408, width: 560, height: 132 };

function paperGrid(svg) {
	const step = 14;
	for (let x = 0; x <= PAPER.width; x += step) shape(svg, "path", { d: `M${PAPER.x + x} ${PAPER.y}v${PAPER.height}`, stroke: "var(--grid)", "stroke-width": x % 70 ? 0.6 : 1.4 });
	for (let y = 0; y <= PAPER.height; y += step) shape(svg, "path", { d: `M${PAPER.x} ${PAPER.y + y}h${PAPER.width}`, stroke: "var(--grid)", "stroke-width": y % 70 ? 0.6 : 1.4 });
}

function place(clip, seconds) {
	const span = clip.wave.length / clip.rate / PAPER.rows;
	const row = Math.min(PAPER.rows - 1, Math.floor(seconds / span));
	return { row, x: PAPER.x + ((seconds - row * span) / span) * PAPER.width };
}

function demo(clip) {
	const root = scene();
	const svg = shape(root, "svg", {});
	paperGrid(svg);
	const high = Math.max(...clip.wave.map(Math.abs));
	const pitch = PAPER.height / PAPER.rows;
	const rows = Array.from({ length: PAPER.rows }, () => []);
	clip.wave.forEach((value, index) => {
		const { row, x } = place(clip, index / clip.rate);
		rows[row].push(`${x.toFixed(1)} ${(PAPER.y + pitch * (row + 0.68) - (value / high) * pitch * 0.56).toFixed(1)}`);
	});
	const traces = rows.map((points, row) => {
		const clipPath = shape(svg, "clipPath", { id: `${clip.record}-${row}` });
		const reveal = shape(clipPath, "rect", { x: PAPER.x, y: PAPER.y, width: 0, height: PAPER.height });
		shape(svg, "polyline", { points: points.join(" "), fill: "none", stroke: "var(--ink)", "stroke-width": 1.7, "stroke-linejoin": "round", "clip-path": `url(#${clip.record}-${row})` });
		return reveal;
	});
	const pen = shape(svg, "circle", { r: 7, fill: "var(--red)" });
	const slot = BARS.width / clip.r.length;
	const bars = clip.r.map((value, index) => {
		const height = (Math.min(value, 1.6) / 1.6) * BARS.height;
		return shape(svg, "rect", { x: BARS.x + index * slot, y: BARS.y + BARS.height - height, width: slot - 2, height, fill: "var(--ink)" });
	});
	text(root, 48, 488, 32, "r =");
	text(root, 724, 488, 32, "p =");
	const answer = text(root, 800, 424, 78, clip.p ? "True" : "False", clip.p ? "var(--red)" : "var(--ink)");
	answer.style.fontWeight = 700;
	const label = text(root, 48, 552, 24, `cardiologist: ${clip.label}`, "var(--soft)");
	const total = clip.wave.length / clip.rate;
	return {
		root,
		seek(progress) {
			const now = clamp(progress) * total;
			const { row, x } = place(clip, Math.min(now, total - 0.001));
			traces.forEach((reveal, index) => reveal.setAttribute("width", index < row ? PAPER.width : index === row ? x - PAPER.x : 0));
			pen.setAttribute("cx", x);
			pen.setAttribute("cy", PAPER.y + pitch * (row + 0.68));
			pen.style.opacity = progress < 1 ? 1 : 0;
			bars.forEach((bar, index) => { bar.style.opacity = clip.peaks[index + 1] <= now ? 1 : 0; });
			answer.style.opacity = progress >= 1 ? 1 : 0;
			label.style.opacity = progress >= 1 ? 1 : 0;
		},
	};
}


const [OPENING, NORMAL, FIBRILLATION, EXTRA] = clips;

const CODE = [
	[["note", "# r: 64 heartbeat intervals, in seconds"]],
	[["change", "a = (1/r[1:] - 1/r[:-1]) // .094"]],
	[["result", '<b class="red">p</b> = '], ["count", "len({*zip(a, a[1:])})"], ["spread", " - 3*a.std()"], ["limit", " > 27"]],
];
const code = scene();
const parts = {};
CODE.forEach((line, row) => {
	const node = text(code, 0, row * 60, 38, "");
	for (const [name, source] of line) {
		const part = node.appendChild(document.createElement("span"));
		part.innerHTML = source;
		if (name === "note") part.style.color = "var(--soft)";
		parts[name] = part;
	}
});
const size = text(code, 0, 212, 30, "62 bytes, constants included", "var(--soft)");

const ACTS = { change: 10, count: 16.4, spread: 24.2, final: 30, end: 36 };
const FOCUS = [
	{ from: ACTS.change, names: ["change"] },
	{ from: ACTS.count, names: ["count"] },
	{ from: ACTS.spread, names: ["spread", "limit"] },
];

function seekCode(t) {
	const lift = during(t, ACTS.change - 0.7, 0.7);
	code.style.transform = `translate(60px, ${680 - 630 * lift}px)`;
	code.style.opacity = 1 - during(t, ACTS.final - 0.3, 0.4);
	size.style.opacity = 1 - lift;
	const focus = FOCUS.findLast((item) => t >= item.from);
	const strength = focus ? during(t, focus.from, 0.4) : 0;
	for (const [name, node] of Object.entries(parts)) {
		const lit = !focus || focus.names.includes(name);
		node.style.opacity = lit ? 1 : 1 - 0.78 * (focus === FOCUS[0] ? strength : 1);
	}
}

function formula(parent, y, size, tex) {
	const node = parent.appendChild(document.createElement("div"));
	node.style.cssText = `position:absolute;left:0;top:${y}px;width:1080px;text-align:center;font-size:${size}px`;
	katex.render(tex, node, { displayMode: true });
	return node;
}
function caption(parent, y, html) {
	const node = text(parent, 60, y, 29, html);
	node.style.width = "960px";
	node.style.whiteSpace = "normal";
	return node;
}

function changeAct() {
	const root = scene();
	caption(root, 262, "How much does the heart rate jump from one beat to the next? Round it down to steps of 5.6 beats per minute.");
	formula(root, 358, 34, String.raw`a_i=\left\lfloor\frac{1/r_{i+1}-1/r_i}{0.094}\right\rfloor`);
	const svg = shape(root, "svg", {});
	const shown = 15;
	const pitch = 64;
	const left = 92;
	const rate = FIBRILLATION.r.slice(0, shown).map((value) => 60 / value);
	const low = Math.min(...rate) - 6;
	const high = Math.max(...rate) + 6;
	const rateY = (value) => 700 - ((value - low) / (high - low)) * 185;
	const centre = 872;
	const unit = 7;
	text(root, 60, 494, 22, "heart rate, 1/r", "var(--soft)");
	text(root, 60, 742, 22, "change, a", "var(--soft)");
	shape(svg, "path", { d: `M60 ${centre}H1020`, stroke: "var(--soft)", "stroke-width": 1.5 });
	const beats = rate.map((value, index) => {
		const x = left + index * pitch;
		const link = index ? shape(svg, "path", { d: `M${x - pitch} ${rateY(rate[index - 1])}L${x} ${rateY(value)}`, stroke: "var(--ink)", "stroke-width": 2.5, opacity: 0.35 }) : null;
		const dot = shape(svg, "circle", { cx: x, cy: rateY(value), r: 8, fill: "var(--ink)" });
		return { link, dot };
	});
	const steps = FIBRILLATION.a.slice(0, shown - 1).map((value, index) => {
		const x = left + (index + 0.5) * pitch;
		const exact = (rate[index + 1] - rate[index]) / 60 / 0.094;
		const bar = shape(svg, "rect", { x: x - 17, width: 34, fill: "var(--red)" });
		const number = text(root, x - 40, 975, 25, String(value).replace("-", "\u2212"), "var(--red)");
		number.style.width = "80px";
		number.style.textAlign = "center";
		return { bar, number, exact, value };
	});
	return {
		root,
		seek(t) {
			beats.forEach(({ link, dot }, index) => {
				const seen = during(t, 0.5 + index * 0.09, 0.15);
				dot.style.opacity = seen;
				if (link) link.style.opacity = seen * 0.35;
			});
			const snap = during(t, 3.9, 0.5);
			steps.forEach(({ bar, number, exact, value }, index) => {
				const grow = during(t, 2.1 + index * 0.09, 0.3);
				const level = (exact + (value - exact) * snap) * grow * unit;
				bar.setAttribute("y", centre - Math.max(level, 0));
				bar.setAttribute("height", Math.abs(level));
				number.style.opacity = during(t, 4.1 + index * 0.03, 0.2);
			});
		},
	};
}

const PANELS = [
	{ clip: NORMAL, title: "normal" },
	{ clip: FIBRILLATION, title: "AF" },
	{ clip: EXTRA, title: "extra beats" },
];

function countAct() {
	const root = scene();
	caption(root, 262, "Plot each jump against the next and count the different squares it hits. AF keeps hitting new ones.");
	const svg = shape(root, "svg", {});
	const reach = Math.max(...PANELS.flatMap(({ clip }) => clip.a.map(Math.abs))) + 1;
	const width = 296;
	const cell = width / (2 * reach + 1);
	const top = 452;
	const panels = PANELS.map(({ clip, title }, index) => {
		const left = 60 + index * 332;
		const color = clip.p ? "var(--red)" : "var(--ink)";
		shape(svg, "rect", { x: left, y: top, width, height: width, fill: "none", stroke: "var(--soft)", "stroke-width": 1.5 });
		shape(svg, "path", { d: `M${left} ${top + width / 2}h${width}M${left + width / 2} ${top}v${width}`, stroke: "var(--soft)", "stroke-width": 0.8, opacity: 0.6 });
		const heading = text(root, left, top - 50, 27, title, color);
		heading.style.fontWeight = 700;
		const seen = new Set();
		const cells = clip.a.slice(1).map((next, order) => {
			const x = left + (clip.a[order] + reach) * cell;
			const y = top + (reach - next) * cell;
			const key = `${clip.a[order]},${next}`;
			const fresh = !seen.has(key);
			seen.add(key);
			const node = fresh ? shape(svg, "rect", { x: x + 0.5, y: y + 0.5, width: cell - 1, height: cell - 1, fill: color }) : null;
			return { x: x + cell / 2, y: y + cell / 2, node, total: seen.size };
		});
		const cursor = shape(svg, "circle", { r: 11, fill: "none", stroke: color, "stroke-width": 2.5 });
		const total = text(root, left, top + width + 14, 92, "0", color);
		total.style.cssText += "font-weight:700;width:296px;text-align:center;line-height:1.2";
		const unit = text(root, left, top + width + 124, 24, "different squares", "var(--soft)");
		unit.style.cssText += "width:296px;text-align:center";
		return { cells, cursor, total };
	});
	text(root, 60, 920, 24, "across: this jump &nbsp; up: the next jump &nbsp; 62 points each", "var(--soft)");
	return {
		root,
		seek(t) {
			const position = clamp((t - 0.8) / 4.6) * 62;
			for (const { cells, cursor, total } of panels) {
				const hit = Math.floor(position);
				cells.forEach(({ node }, order) => { if (node) node.style.opacity = order < hit ? 1 : 0; });
				const current = cells[Math.min(hit, cells.length - 1)];
				cursor.setAttribute("cx", current.x);
				cursor.setAttribute("cy", current.y);
				cursor.style.opacity = position > 0 && position < 62 ? 1 : 0;
				total.textContent = hit ? cells[hit - 1].total : 0;
			}
		},
	};
}

function spreadAct() {
	const root = scene();
	caption(root, 262, "Extra beats make big jumps that repeat. Subtract the size of the jumps, and they drop below the line.");
	const svg = shape(root, "svg", {});
	const zero = 330;
	const scale = 10.6;
	const at = (value) => zero + value * scale;
	const rows = PANELS.map(({ clip, title }, index) => {
		const y = 470 + index * 140;
		const count = new Set(clip.a.slice(1).map((next, order) => `${clip.a[order]},${next}`)).size;
		const color = clip.p ? "var(--red)" : "var(--ink)";
		const heading = text(root, 60, y + 12, 27, title, color);
		heading.style.fontWeight = 700;
		const bar = shape(svg, "rect", { y, height: 64, fill: color });
		const number = text(root, 0, y + 6, 34, "", color);
		number.style.fontWeight = 700;
		return { bar, number, count, score: count - 3 * clip.spread };
	});
	shape(svg, "path", { d: `M${zero} 446V840`, stroke: "var(--soft)", "stroke-width": 1.5 });
	shape(svg, "path", { d: `M${at(27)} 430V850`, stroke: "var(--red)", "stroke-width": 3, "stroke-dasharray": "10 8" });
	text(root, at(27) - 18, 852, 30, "27", "var(--red)");
	const before = text(root, 60, 940, 30, "different squares", "var(--soft)");
	const after = text(root, 60, 940, 30, "different squares \u2212 3 \u00d7 standard deviation of a", "var(--soft)");
	return {
		root,
		seek(t) {
			const grow = during(t, 0.3, 0.7);
			const pull = during(t, 2.2, 1.1);
			before.style.opacity = 1 - during(t, 2.0, 0.3);
			after.style.opacity = during(t, 2.0, 0.3);
			for (const { bar, number, count, score } of rows) {
				const value = (count + (score - count) * pull) * grow;
				bar.setAttribute("x", at(Math.min(value, 0)));
				bar.setAttribute("width", Math.abs(value) * scale);
				number.textContent = value.toFixed(0).replace("-", "\u2212");
				number.style.left = `${at(Math.max(value, 0)) + 14}px`;
			}
		},
	};
}

function finalAct() {
	const root = scene();
	const program = text(root, 60, 92, 39, 'a=(1/r[1:]-1/r[:-1])//.094\n<b class="red">p</b>=len({*zip(a,a[1:])})-3*a.std()&gt;27');
	const bytes = text(root, 60, 232, 96, "62 bytes", "var(--red)");
	bytes.style.fontWeight = 700;
	const rows = [
		["98 day-long recordings from a hospital in Japan", "89%", "of AF minutes caught"],
		["", "95%", "of other minutes cleared"],
		["54 day-long recordings of people in normal rhythm", "99.7%", "of minutes cleared"],
	];
	const lines = [[470, 0], [586, 1], [762, 2]].map(([y, index]) => {
		const [who, value, what] = rows[index];
		const group = scene();
		root.appendChild(group);
		if (who) text(group, 60, y - 50, 28, who, "var(--soft)");
		text(group, 60, y - 8, 66, value).style.fontWeight = 700;
		text(group, 290, y + 22, 34, what);
		return group;
	});
	const foot = text(root, 60, 896, 27, "The code was frozen before it saw either set.\nA minute is 64 heartbeats. Not a medical device.", "var(--soft)");
	const link = text(root, 60, 994, 27, "github.com/Galaxy-ghost/tiny-afib");
	return {
		root,
		seek(t) {
			program.style.opacity = during(t, 0.1, 0.4);
			bytes.style.opacity = during(t, 0.4, 0.4);
			lines.forEach((group, index) => { group.style.opacity = during(t, 0.9 + index * 0.4, 0.4); });
			foot.style.opacity = during(t, 2.2, 0.4);
			link.style.opacity = during(t, 2.2, 0.4);
		},
	};
}

const demos = [
	{ ...demo(OPENING), from: 0, draw: 0, to: 1 },
	{ ...demo(NORMAL), from: 1, draw: 1.7, to: 3.7 },
	{ ...demo(FIBRILLATION), from: 3.7, draw: 1.7, to: 6.5 },
	{ ...demo(EXTRA), from: 6.5, draw: 1.7, to: ACTS.change },
];
const acts = [
	{ ...changeAct(), from: ACTS.change, to: ACTS.count },
	{ ...countAct(), from: ACTS.count, to: ACTS.spread },
	{ ...spreadAct(), from: ACTS.spread, to: ACTS.final },
	{ ...finalAct(), from: ACTS.final, to: ACTS.end },
];

window.duration = ACTS.end;
window.seek = (t) => {
	demos.forEach(({ root, seek, from, draw, to }) => {
		const visible = t >= from && t < to;
		root.style.display = visible ? "" : "none";
		if (!visible) return;
		root.style.opacity = 1 - during(t, ACTS.change - 1, 0.3);
		seek(draw ? (t - from) / draw : 1);
	});
	acts.forEach(({ root, seek, from, to }) => {
		const visible = t >= from && t < to;
		root.style.display = visible ? "" : "none";
		if (!visible) return;
		root.style.opacity = during(t, from, 0.35) * (to === ACTS.end ? 1 : 1 - during(t, to - 0.25, 0.25));
		seek(t - from);
	});
	seekCode(t);
};
await document.fonts.ready;
window.seek(0);
window.ready = true;
