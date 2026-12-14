import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { mkdir, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ak");
const OUTER = path.resolve(process.env.CHINACIV_PHASE5AK_OUTER_ZIP || path.join(OUT, "package", "chinaciv.zip"));
const RUN = path.join(OUT, "runtime");
const PUBLIC_ROOT = path.join(RUN, "public");
const DOWNLOAD = path.join(OUT, "downloaded-chinaciv-source.zip");
const MOBILE_DOWNLOAD = path.join(OUT, "mobile-downloaded-chinaciv-source.zip");
const SOURCE_ROOT = path.join(RUN, "downloaded-source");
const jpegNames = [
  "phase5ak-desktop-about-license.jpg", "phase5ak-mobile-help-source.jpg",
  "phase5ak-cityview-nanjing.jpg", "phase5ak-source-art-gallery.jpg",
];
const productionNames = ["admin_areas", "cities", "citizens", "counties", "disasters", "districts", "infrastructure", "land_cover", "lenses", "military", "nation", "resources", "sources", "states", "trade", "wonders", "world"];
const results = [], captures = new Map(), finalFrames = [], cleanInput = [], responses = [];
const consoleErrors = [], failedRequests = [], externalRequests = [], downloadHttp = [];
const sha = value => createHash("sha256").update(value).digest("hex");
let browser, browserVersion = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
let publicServer, sourceServer, downloadEvidence = null, sourceNpmContract = null;

await mkdir(OUT, { recursive: true });
await rm(RUN, { recursive: true, force: true });
await mkdir(PUBLIC_ROOT, { recursive: true });
await mkdir(SOURCE_ROOT, { recursive: true });
await Promise.all(jpegNames.map(name => unlink(path.join(OUT, name)).catch(() => {})));

const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
async function serve(root) {
  const port = await freePort();
  const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".png": "image/png", ".zip": "application/zip" };
  const server = createHttpServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
      let file = path.resolve(root, `.${pathname}`);
      if (file !== root && !file.startsWith(root + path.sep)) throw new Error("unsafe path");
      if (pathname.endsWith("/")) file = path.join(file, "index.html");
      const body = await readFile(file);
      const contentType = mime[path.extname(file)] || "application/octet-stream";
      if (file.endsWith("/chinaciv-source.zip")) downloadHttp.push({ url: `http://127.0.0.1:${port}${pathname}`, status: 200, contentType });
      response.writeHead(200, { "Content-Type": contentType, "Content-Length": body.length }); response.end(body);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); response.end("Not found");
    }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  return { root, port, origin: `http://127.0.0.1:${port}`, process: { kill() { server.close(); } } };
}
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", body => { stdout += body; });
    child.stderr.on("data", body => { stderr += body; });
    child.on("error", reject);
    child.on("close", status => resolve({ status, stdout, stderr }));
  });
}
async function python(code, args = []) {
  return run(process.env.PYTHON || "python3", ["-c", code, ...args]);
}
async function extract(archive, target) {
  const result = await python([
    "import pathlib,sys,zipfile",
    "target=pathlib.Path(sys.argv[2])",
    "with zipfile.ZipFile(sys.argv[1]) as z:",
    " assert z.testzip() is None",
    " for n in z.namelist():",
    "  p=pathlib.PurePosixPath(n)",
    "  assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in n",
    " z.extractall(target)",
  ].join("\n"), [archive, target]);
  check(`safe real extraction of ${path.basename(archive)}`, result.status === 0, result);
}
async function zipEvidence(archive) {
  const result = await python([
    "import hashlib,json,pathlib,sys,zipfile",
    "p=sys.argv[1]",
    "with zipfile.ZipFile(p) as z:",
    " names=z.namelist()",
    " embedded=z.read('chinaciv/chinaciv-source.zip') if 'chinaciv/chinaciv-source.zip' in names else None",
    " print(json.dumps({'bytes':__import__('pathlib').Path(p).stat().st_size,'sha256':hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest(),'entries':len(names),'crcPass':z.testzip() is None,'embeddedSha256':hashlib.sha256(embedded).hexdigest() if embedded else None,'embeddedBytes':len(embedded) if embedded else None}))",
  ].join("\n"), [archive]);
  check(`ZIP CRC and inventory evidence for ${path.basename(archive)}`, result.status === 0, result.stderr);
  return JSON.parse(result.stdout);
}
function watch(page, label) {
  page.on("pageerror", error => consoleErrors.push({ label, text: String(error) }));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", response => {
    const row = { label, url: response.url(), status: response.status(), contentType: response.headers()["content-type"] || null };
    responses.push(row);
    if (response.status() >= 400) failedRequests.push(row);
  });
  page.on("requestfailed", request => failedRequests.push({ label, url: request.url(), error: request.failure()?.errorText || "failed" }));
}
async function blockExternal(context, label) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    externalRequests.push({ label, url: url.href });
    return route.abort("blockedbyclient");
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 3 && !document.getElementById("loading"));
  await settle(page);
}
async function mapPixels(page) {
  return page.locator("#map").evaluate(canvas => {
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set(); let nonblank = 0;
    for (let i = 0; i < data.length; i += 1600) {
      colors.add(`${data[i]},${data[i+1]},${data[i+2]},${data[i+3]}`);
      if (data[i+3] && (data[i] || data[i+1] || data[i+2])) nonblank++;
    }
    return { width: canvas.width, height: canvas.height, uniqueColors: colors.size, nonblank };
  });
}
async function frameState(page, kind, requiredText, servedRoot, archiveSha256) {
  return page.evaluate(({ kind, requiredText, servedRoot, archiveSha256 }) => {
    const visibleText = [...document.querySelectorAll("h1,h2,h3,h4,p,a,button,span,div")]
      .filter(element => element.children.length === 0 && element.getClientRects().length)
      .map(element => element.textContent.trim()).filter(Boolean).join("\n");
    const canvas = document.getElementById("map") || [...document.querySelectorAll("canvas")].find(item => item.getClientRects().length);
    const app = window.__app;
    return {
      kind, servedRoot, archiveSha256, url: location.href, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      scrollWidth: document.documentElement.scrollWidth, visibleText, requiredTextPresent: requiredText.every(text => visibleText.includes(text)),
      helpOpen: app ? app.help.isOpen : null, pediaOpen: app ? app.pedia.isOpen : null, pediaPage: app ? app.pedia.page : null,
      city: app?.state.selectedCity?.id || null, cityAdcode: app?.state.selectedCity?.official_city?.adcode || null,
      mode: app?.mode || null, section: document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab || null,
      gallerySections: [...document.querySelectorAll("main section")].map(section => ({ id: section.id, status: section.dataset.status })),
      canvas: canvas ? canvas.toDataURL("image/png") : null,
    };
  }, { kind, requiredText, servedRoot, archiveSha256 });
}
async function captureFinal(page, file, kind, requiredText, servedRoot, archiveSha256 = null) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important;caret-color:transparent!important}" });
  if (await page.locator("#toast").count()) await page.waitForFunction(() => document.getElementById("toast").hidden);
  if (await page.evaluate(() => !!window.__app)) await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, kind, requiredText, servedRoot, archiveSha256));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${file} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page, kind, requiredText, servedRoot, archiveSha256);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, kind, requiredText, servedRoot, archiveSha256);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { canvas: beforeCanvas, ...beforeUI } = before, { canvas: afterCanvas, ...afterUI } = after;
  const frameHash = sha(afterCanvas), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  check(`${file} is a stable asserted final-state/final-frame quality-90 JPEG`, first.equals(second) && firstHash === secondHash
    && JSON.stringify(beforeUI) === JSON.stringify(afterUI) && sha(beforeCanvas) === frameHash && after.requiredTextPresent
    && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8,
  { firstHash, secondHash, frameHash, uiHash, bytes: first.length, state: afterUI });
  captures.set(file, first);
  finalFrames.push({ file, kind, quality: 90, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    servedRoot, archiveSha256, requiredText, frameHash, uiHash, jpegSha256: firstHash, state: afterUI });
}
async function realDownload(page, link, target) {
  const downloadEvent = page.waitForEvent("download", { timeout: 20000 });
  await link.click();
  const download = await downloadEvent;
  await download.saveAs(target);
  const bytes = await readFile(target), response = downloadHttp.filter(row => row.url === download.url()).at(-1);
  const evidence = { suggestedFilename: download.suggestedFilename(), failure: await download.failure(), url: download.url(),
    status: response?.status || null, contentType: response?.contentType || null, bytes: bytes.length, sha256: sha(bytes) };
  check("real Help browser download has filename, HTTP 200, ZIP content type and complete bytes", evidence.suggestedFilename === "chinaciv-source.zip"
    && evidence.failure === null && evidence.status === 200 && evidence.contentType?.startsWith("application/zip") && evidence.bytes > 1000000, evidence);
  return evidence;
}

const productionBefore = [];
for (const name of productionNames) productionBefore.push(`${sha(await readFile(path.join(ROOT, "web/data", `${name}.json`)))}  ${name}.json`);
try {
  const outerEvidence = await zipEvidence(OUTER);
  check("current outer and independent source builds are byte-identical", outerEvidence.embeddedSha256 === sha(await readFile(path.join(path.dirname(OUTER), "dist/chinaciv/chinaciv-source.zip"))), outerEvidence);
  await extract(OUTER, path.join(PUBLIC_ROOT, "nested"));
  publicServer = await serve(PUBLIC_ROOT);
  const publicBase = `${publicServer.origin}/nested/chinaciv/`;

  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  await blockExternal(desktopContext, "public-desktop");
  const desktop = await desktopContext.newPage(); watch(desktop, "public-desktop");
  await ready(desktop, publicBase);
  const homePixels = await mapPixels(desktop);
  check("fresh outer extraction runs at an explicit nested subpath with a real nonuniform map", homePixels.uniqueColors > 30 && homePixels.nonblank > 100
    && await desktop.evaluate(() => location.pathname === "/nested/chinaciv/" && window.__app.data.world.states.length === 34
      && window.__app.data.world.geography.some(feature => feature.id === "100000_JD")
      && window.__app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && window.__app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"), homePixels);

  const ogResponse = await desktop.request.get(`${publicBase}og-image.png`);
  const ogBytes = await ogResponse.body();
  const ogDecoded = await desktop.evaluate(async url => {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data, colors = new Set(); let nonblank = 0;
    for (let i = 0; i < pixels.length; i += 400) { colors.add(`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`); if (pixels[i+3] && (pixels[i] || pixels[i+1] || pixels[i+2])) nonblank++; }
    return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, nonblank };
  }, `${publicBase}og-image.png`);
  check("packaged OG PNG is HTTP 200, decodes at 1440x900 and has real nonuniform pixels", ogResponse.status() === 200
    && ogResponse.headers()["content-type"]?.startsWith("image/png") && sha(ogBytes) === "d7983f0c9ae25a3e2d2199b3ad62beae592dd57f6d9a0292dc56aeccc89ecdd6"
    && ogDecoded.width === 1440 && ogDecoded.height === 900 && ogDecoded.uniqueColors > 100 && ogDecoded.nonblank > 1000, ogDecoded);

  await ready(desktop, `${publicBase}#state=710000&page=sources`);
  check("Almanac Sources deep link restores Taiwan and real source content under the nested URL", await desktop.evaluate(() => window.__app.pedia.page === "sources"
    && window.__app.data.world.states[window.__app.state.selectedState]?.fips === "710000"
    && document.querySelector("#pedia-body h2")?.textContent.includes("数据来源") && document.getElementById("pedia-body").innerText.includes("SHA-256")));
  await desktop.reload({ waitUntil: "networkidle" }); await settle(desktop);
  check("Sources Reload preserves the deep link and selected Taiwan", await desktop.evaluate(() => window.__app.pedia.page === "sources" && location.hash.includes("state=710000")));
  const historyLength = await desktop.evaluate(() => history.length);
  await desktop.locator('#pedia-nav [data-slug="yields"]').click(); await settle(desktop);
  await desktop.goBack(); await settle(desktop);
  check("Back restores Sources without adding a history entry", await desktop.evaluate(length => window.__app.pedia.page === "sources" && history.length === length, historyLength + 1));
  await desktop.goForward(); await settle(desktop);
  check("Forward restores Yields", await desktop.evaluate(() => window.__app.pedia.page === "yields"));
  const externalHref = await desktop.locator('#pedia-nav [data-slug="sources"]').evaluate(async button => {
    button.click(); await new Promise(resolve => requestAnimationFrame(resolve));
    return document.querySelector("#pedia-body a[target='_blank']")?.getAttribute("href");
  });
  await desktop.evaluate(() => {
    window.__phase5akExternalClick = null;
    document.getElementById("pedia-body").addEventListener("click", event => {
      const anchor = event.target.closest("a[target='_blank']"); if (!anchor) return;
      event.preventDefault(); window.__phase5akExternalClick = anchor.href;
    }, true);
  });
  await desktop.locator("#pedia-body a[target='_blank']").first().click();
  check("external source navigation is locally intercepted and never requested", await desktop.evaluate(href => window.__phase5akExternalClick === href, externalHref)
    && externalRequests.length === 0, { externalHref, externalRequests });

  await ready(desktop, `${publicBase}#page=about`);
  for (const [name, expected] of [["LICENSE", "MIT License"], ["NOTICE", "DataV"]]) {
    const response = await desktop.request.get(`${publicBase}${name}`);
    const text = await response.text();
    check(`public ${name} is a readable real existing license/attribution document`, response.status() === 200 && text.includes(expected)
      && await desktop.locator(`#pedia-body a[href="${name}"]`).isVisible(), { status: response.status(), bytes: text.length });
  }
  await captureFinal(desktop, jpegNames[0], "desktop-about-license", ["关于 ChinaCiv", "MIT LICENSE", "第三方权利 NOTICE"], PUBLIC_ROOT);

  await desktop.locator("#pedia [data-close]").click(); await settle(desktop);
  await desktop.locator("#btn-help").click();
  downloadEvidence = await realDownload(desktop, desktop.locator('.help-card a[href="chinaciv-source.zip"]'), DOWNLOAD);
  check("Help download exactly matches the source archive embedded in the current outer ZIP", downloadEvidence.sha256 === outerEvidence.embeddedSha256
    && downloadEvidence.bytes === outerEvidence.embeddedBytes, { outer: outerEvidence, download: downloadEvidence });
  const downloadedZipEvidence = await zipEvidence(DOWNLOAD);
  check("browser-downloaded source ZIP passes CRC independently", downloadedZipEvidence.crcPass && downloadedZipEvidence.sha256 === downloadEvidence.sha256, downloadedZipEvidence);
  await extract(DOWNLOAD, path.join(SOURCE_ROOT, "download"));
  const sourceTree = path.join(SOURCE_ROOT, "download", "chinaciv");
  const sourcePackagePath = path.join(sourceTree, "package.json"), sourceLockPath = path.join(sourceTree, "package-lock.json");
  const [sourcePackageBytes, sourceLockBytes, rootPackageBytes, rootLockBytes] = await Promise.all([
    readFile(sourcePackagePath), readFile(sourceLockPath), readFile(path.join(ROOT, "package.json")), readFile(path.join(ROOT, "package-lock.json")),
  ]);
  const sourcePackage = JSON.parse(sourcePackageBytes), sourceLock = JSON.parse(sourceLockBytes), rootPackage = JSON.parse(rootPackageBytes);
  sourceNpmContract = {
    sourceTree, packageJson: sourcePackagePath, packageLockJson: sourceLockPath,
    packageSha256: sha(sourcePackageBytes), lockSha256: sha(sourceLockBytes),
    packageBytes: sourcePackageBytes.length, lockBytes: sourceLockBytes.length,
    name: sourcePackage.name, testJs: sourcePackage.scripts?.["test:js"] || null,
    playwright: sourcePackage.devDependencies?.playwright || null,
  };
  check("downloaded source root has its own exact npm manifests and test:js/lock identity", path.dirname(sourcePackagePath) === sourceTree
    && path.dirname(sourceLockPath) === sourceTree && sha(sourcePackageBytes) === sha(rootPackageBytes) && sha(sourceLockBytes) === sha(rootLockBytes)
    && sourcePackage.name === "chinaciv-full" && sourcePackage.scripts?.["test:js"] === rootPackage.scripts?.["test:js"]
    && sourcePackage.devDependencies?.playwright === "1.61.1" && sourceLock.name === "chinaciv-full"
    && sourceLock.lockfileVersion === 3 && sourceLock.packages?.[""]?.name === "chinaciv-full"
    && sourceLock.packages?.[""]?.devDependencies?.playwright === "1.61.1"
    && sourceLock.packages?.["node_modules/playwright"]?.version === "1.61.1", sourceNpmContract);

  const checks = [
    ["pipeline check", process.env.PYTHON || "python3", ["-m", "pipeline", "check"]],
    ["focused package tests", process.env.PYTHON || "python3", ["-m", "unittest", "tests.test_phase5ak_package", "-v"]],
    ["complete JavaScript unit tests", "npm", ["--prefix", sourceTree, "run", "test:js"]],
  ];
  for (const [name, command, args] of checks) {
    const result = await run(command, args, { cwd: sourceTree, env: { ...process.env, CHINACIV_OUT: path.join(OUT, "clean-input-test-output") } });
    const log = path.join(OUT, `clean-${name.replaceAll(" ", "-")}.log`);
    await writeFile(log, result.stdout + result.stderr);
    cleanInput.push({ name, command: [command, ...args], cwd: sourceTree, log, status: result.status, stdout: result.stdout, stderr: result.stderr });
    check(`downloaded source clean-input ${name} exits zero without excluded raw/cache`, result.status === 0 && !/Missing script/.test(result.stdout + result.stderr),
      { status: result.status, cwd: sourceTree, log, tail: (result.stdout + result.stderr).split("\n").slice(-15).join("\n") });
  }
  const syntaxFiles = [];
  async function collectSyntax(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) await collectSyntax(target);
      else if (/\.(js|mjs)$/.test(entry.name)) syntaxFiles.push(target);
    }
  }
  await collectSyntax(path.join(sourceTree, "web")); await collectSyntax(path.join(sourceTree, "tests"));
  const syntaxFailures = [];
  for (const file of syntaxFiles.sort()) {
    const result = await run(process.execPath, ["--check", file]);
    if (result.status !== 0) syntaxFailures.push({ file, error: result.stderr });
  }
  cleanInput.push({ name: "JavaScript syntax", files: syntaxFiles.length, failures: syntaxFailures });
  check("downloaded source web/tests JavaScript syntax all pass without node_modules", syntaxFiles.length > 100 && syntaxFailures.length === 0,
    { files: syntaxFiles.length, failures: syntaxFailures });

  await ready(desktop, `${publicBase}#city=ne-1159151385&view=city&section=landcover`);
  await desktop.waitForSelector('[data-city-landcover="ne-1159151385"]');
  const cityState = await desktop.evaluate(() => ({ mode: window.__app.mode, city: window.__app.state.selectedCity?.id,
    adcode: window.__app.state.selectedCity?.official_city?.adcode, section: document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab,
    text: document.querySelector(".cv-dock")?.innerText || "", pixels: document.getElementById("map").dataset.inset }));
  check("nested Nanjing City View landcover deep link restores real identity, section and pixels", cityState.mode === "city" && cityState.city === "ne-1159151385"
    && cityState.adcode === "320100" && cityState.section === "landcover" && cityState.text.includes("35,721") && cityState.pixels === "rendered", cityState);
  await captureFinal(desktop, jpegNames[2], "cityview-nanjing", ["南京", "土地覆盖", "35,721"], PUBLIC_ROOT, downloadEvidence.sha256);
  await ready(desktop, `${publicBase}#state=320000&lens=landcover_tree_share`);
  const lensPixels = await mapPixels(desktop);
  check("nested map/lens deep link loads real tree-share values and paints a nonuniform map", await desktop.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share"
    && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865)
    && lensPixels.uniqueColors > 30, lensPixels);

  await desktop.evaluate(async names => { await Promise.all(names.map(name => window.__app.loadData(name))); }, productionNames);
  const publicData = [...new Set(responses.filter(row => row.label === "public-desktop" && row.url.includes("/nested/chinaciv/data/") && row.url.endsWith(".json") && row.status === 200)
    .map(row => new URL(row.url).pathname.split("/").at(-1)))].sort();
  const historyManifest = JSON.parse(await readFile(path.join(sourceTree, "web/data/history/manifest.json"), "utf8"));
  const expectedPublicData = [...productionNames.map(name => `${name}.json`), "manifest.json", "aliases.json", ...historyManifest.eras.map(id => `${id}.json`), ...(historyManifest.literature || []).map(id => `${id}.json`)].sort();
  check("all core and history production JSON requests succeed from the unpacked public subpath", JSON.stringify(publicData) === JSON.stringify(expectedPublicData), publicData);
  check("public requests never assume the development web/source-tree path", responses.filter(row => row.label === "public-desktop")
    .every(row => new URL(row.url).pathname.startsWith("/nested/chinaciv/") && !new URL(row.url).pathname.includes("/web/")), responses.filter(row => row.label === "public-desktop").map(row => row.url));

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  await blockExternal(mobileContext, "public-mobile");
  const mobile = await mobileContext.newPage(); watch(mobile, "public-mobile");
  await ready(mobile, publicBase);
  check("390x844 unpacked map has no horizontal overflow and retains its real inset", await mobile.evaluate(() => document.documentElement.scrollWidth <= 390
    && document.getElementById("map").dataset.inset === "rendered"));
  await mobile.locator("#btn-help").tap();
  const mobileLink = mobile.locator('.help-card a[href="chinaciv-source.zip"]');
  await mobileLink.scrollIntoViewIfNeeded();
  check("390x844 Help source download link is visible, readable and within the viewport", await mobileLink.isVisible() && await mobileLink.evaluate(link => {
    const rect = link.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
  }));
  await captureFinal(mobile, jpegNames[1], "mobile-help-source", ["操作指南", "chinaciv-source.zip"], PUBLIC_ROOT, downloadEvidence.sha256);
  const mobileDownloadEvidence = await realDownload(mobile, mobileLink, MOBILE_DOWNLOAD);
  check("mobile Help download is also byte-identical to the current embedded source", mobileDownloadEvidence.sha256 === outerEvidence.embeddedSha256, mobileDownloadEvidence);
  await mobile.keyboard.press("Escape");
  await mobile.locator("#btn-pedia").tap(); await mobile.locator('#pedia-nav [data-slug="sources"]').tap();
  check("390x844 Almanac navigation opens Sources without overflow", await mobile.evaluate(() => window.__app.pedia.page === "sources"
    && document.documentElement.scrollWidth <= 390 && document.getElementById("pedia-body").innerText.includes("SHA-256")));
  await mobile.locator('#pedia-nav [data-slug="about"]').tap();
  check("mobile license and NOTICE entries remain visible and readable", await mobile.locator('#pedia-body a[href="LICENSE"]').isVisible()
    && await mobile.locator('#pedia-body a[href="NOTICE"]').isVisible());

  sourceServer = await serve(SOURCE_ROOT);
  const sourceBase = `${sourceServer.origin}/download/chinaciv/web/`;
  const sourceContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await blockExternal(sourceContext, "downloaded-source");
  const gallery = await sourceContext.newPage(); watch(gallery, "downloaded-source-gallery");
  await gallery.goto(`${sourceBase}dev/art.html`, { waitUntil: "networkidle" });
  await gallery.waitForFunction(() => document.querySelectorAll("main section").length === 9
    && [...document.querySelectorAll("main section")].every(section => section.dataset.status === "complete"));
  const galleryBefore = await gallery.evaluate(() => ({ url: location.href, sections: [...document.querySelectorAll("main section")].map(section => ({ id: section.id, status: section.dataset.status })),
    text: document.body.innerText, canvas: document.querySelector("canvas").toDataURL("image/png") }));
  check("browser-downloaded extracted source serves all nine real Art Gallery renderer sections", galleryBefore.sections.length === 9
    && galleryBefore.text.includes("合成样例 / 非真实地点 / 不进入生产数据") && galleryBefore.text.includes("真实中国生产记录") && galleryBefore.canvas.length > 10000,
  { url: galleryBefore.url, sections: galleryBefore.sections });
  await gallery.locator("#opt-light").check();
  check("source Art Gallery light control changes real canvas pixels", await gallery.evaluate(before => document.body.classList.contains("light")
    && document.querySelector("canvas").toDataURL("image/png") !== before, galleryBefore.canvas));
  await gallery.locator("#opt-light").uncheck();
  await Promise.all([gallery.waitForNavigation({ waitUntil: "networkidle" }), gallery.locator("#btn-reload").click()]);
  await gallery.waitForFunction(() => [...document.querySelectorAll("main section")].every(section => section.dataset.status === "complete"));
  check("source Art Gallery Reload restores the same real canvas", await gallery.evaluate(before => document.querySelector("canvas").toDataURL("image/png") === before, galleryBefore.canvas));
  await captureFinal(gallery, jpegNames[3], "source-art-gallery", ["Art gallery", "合成样例 / 非真实地点 / 不进入生产数据"], SOURCE_ROOT, downloadEvidence.sha256);

  const trailer = await sourceContext.newPage(); watch(trailer, "downloaded-source-trailer");
  await trailer.goto(`${sourceBase}dev/trailer.html`, { waitUntil: "networkidle" });
  await trailer.waitForFunction(() => window.__trailer?.state.phase === "ready");
  const trailerReady = await trailer.evaluate(() => ({ frames: window.__trailer.sb.frames, fps: window.__trailer.sb.fps,
    renderEnabled: !document.getElementById("btn-render").disabled, time: document.getElementById("time").textContent,
    preview: document.getElementById("preview").toDataURL("image/png") }));
  check("downloaded source Trailer registry and real 900-frame renderer reach ready", trailerReady.frames === 900 && trailerReady.fps === 30
    && trailerReady.renderEnabled && trailerReady.preview.length > 10000, { ...trailerReady, preview: `${trailerReady.preview.length} data URL chars` });
  await trailer.locator("#scrub").focus();
  for (let i = 0; i < 30; i++) await trailer.locator("#scrub").press("ArrowRight");
  check("Trailer scrub control draws a different real frame and updates time", await trailer.evaluate(before => document.getElementById("time").textContent === "1.00 s"
    && document.getElementById("preview").toDataURL("image/png") !== before, trailerReady.preview));
  await trailer.locator("#btn-test").click();
  check("Trailer existing MP4 muxer error/self-test path passes without rendering a full MP4", (await trailer.locator("#status").innerText()).includes("MP4 self-test passed"));

  const faultContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const fault = await faultContext.newPage();
  const expectedFaultErrors = []; fault.on("pageerror", error => expectedFaultErrors.push(String(error)));
  fault.on("console", message => { if (message.type() === "error") expectedFaultErrors.push(message.text()); });
  await fault.route("**/web/data/world.json", route => route.fulfill({ status: 404, contentType: "text/plain", body: "Phase 5AK deliberate missing input" }));
  await fault.goto(`${sourceBase}dev/trailer.html`, { waitUntil: "networkidle" });
  await fault.waitForFunction(() => window.__trailer?.state.phase === "error");
  check("Trailer missing-input error path is visible and isolated as an expected fault", (await fault.locator("#status").innerText()).includes("Could not load")
    && await fault.locator("#status.err").count() === 1 && expectedFaultErrors.length > 0, { status: await fault.locator("#status").innerText(), expectedFaultErrors });
  await faultContext.close();

  const productionAfter = [];
  for (const name of productionNames) productionAfter.push(`${sha(await readFile(path.join(ROOT, "web/data", `${name}.json`)))}  ${name}.json`);
  check("all 17 production JSON files remain byte-identical after package and browser acceptance", JSON.stringify(productionAfter) === JSON.stringify(productionBefore));
  check("all ordinary public/downloaded-source scenarios have zero unexpected console or page errors", consoleErrors.length === 0, consoleErrors);
  check("all required public/downloaded-source requests succeed", failedRequests.length === 0, failedRequests);
  check("no external request escaped local interception", externalRequests.length === 0, externalRequests);
  check("exactly four distinct final UI states are gated for JPEG output", captures.size === 4 && new Set(finalFrames.map(frame => frame.uiHash)).size === 4
    && finalFrames.every(frame => frame.quality === 90 && frame.state.requiredTextPresent), finalFrames.map(frame => ({ file: frame.file, kind: frame.kind, uiHash: frame.uiHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body, { flag: "wx" });
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AK", baseline: "d457e6784239c87c446ebc850fbfb2d26778072b", browser: browserVersion, processId: process.pid,
    outerZip: OUTER, publicServedRoot: PUBLIC_ROOT, downloadedSourceServedRoot: SOURCE_ROOT,
    sourceNpmContract, download: downloadEvidence, assertions: results.length, passed: results.filter(row => row.pass).length,
    failed: results.filter(row => !row.pass).length, pass: !failure && results.length > 0 && results.every(row => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, responses, consoleErrors, failedRequests, externalRequests, cleanInput, finalFrames,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map(file => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [],
    jpegWrittenOnlyAfterAllAssertionsPassed, fullTrailerRerender: false,
  };
  await writeFile(path.join(OUT, "phase5ak-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AK report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); publicServer?.process.kill("SIGTERM"); sourceServer?.process.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}
