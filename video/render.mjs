// node render.mjs out.mp4 [fps] [seconds,seconds,... for stills]
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const [output, fpsText = "60", stills] = process.argv.slice(2);
const fps = Number(fpsText);
const WORKERS = 8;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2" };

const server = createServer(async (request, response) => {
	const path = decodeURIComponent(request.url.split("?")[0]);
	const body = await readFile(join(import.meta.dirname, path)).catch(() => null);
	response.writeHead(body ? 200 : 404, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
	response.end(body);
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/scene.html`;

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });

async function openPage() {
	const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
	page.on("pageerror", (error) => console.error(error));
	await page.goto(url);
	await page.waitForFunction(() => window.ready);
	return page;
}

async function capture(page, time, path) {
	await page.evaluate((value) => window.seek(value), time);
	return page.screenshot({ path, type: "png" });
}

if (stills) {
	const page = await openPage();
	for (const [index, time] of stills.split(",").map(Number).entries()) {
		await capture(page, time, `${output}-${String(index).padStart(2, "0")}.png`);
	}
} else {
	const pages = await Promise.all(Array.from({ length: WORKERS }, openPage));
	const count = Math.round((await pages[0].evaluate(() => window.duration)) * fps);
	const encoder = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", String(fps), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", output], { stdio: ["pipe", "inherit", "inherit"] });
	for (let start = 0; start < count; start += WORKERS) {
		const batch = pages.slice(0, count - start);
		const frames = await Promise.all(batch.map((page, offset) => capture(page, (start + offset) / fps)));
		for (const frame of frames) if (!encoder.stdin.write(frame)) await once(encoder.stdin, "drain");
	}
	encoder.stdin.end();
	await once(encoder, "close");
	console.log(`${count} frames -> ${output}`);
}
await browser.close();
server.close();
