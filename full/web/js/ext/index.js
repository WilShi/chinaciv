// Extension loader. Each entry exports install(app, options) (sync or async); options carries the initial hash and navigation guard.
// `app` is the API object built in main.js (also window.__app). A missing folder is fine: it is reported with
// console.info and skipped, so an extension can be left out without breaking the app. A failing install() is logged
// as an error and does not stop the others. Modules are fetched in parallel and installed in list order.
// layers/: static map layers (roads, rail, ports, forts, wonders, trade routes) and their toggles.
const MODULES = ["./cityView/index.js", "./advisors/index.js", "./layers/index.js", "./game/index.js", "./history/index.js"];

export async function installExtensions(app, list = MODULES) {
  const initialHash = location.hash;
  let navigated = false;
  const onNav = () => { navigated = true; };
  addEventListener("popstate", onNav);
  addEventListener("hashchange", onNav);
  const options = { initialHash, didNavigate: () => navigated };
  const loads = list.map((spec) => import(spec).then((m) => ({ m }), (err) => ({ err })));
  const installed = [];
  for (let k = 0; k < list.length; k++) {
    const spec = list[k];
    const { m, err } = await loads[k];
    if (err) {
      console.info(`extension ${spec} not loaded (${err.message || err})`);
      continue;
    }
    if (typeof m.install !== "function") {
      console.info(`extension ${spec} has no install(app); skipped`);
      continue;
    }
    try {
      await m.install(app, options);
      installed.push(spec);
    } catch (e) {
      console.error(`extension ${spec} failed to install`, e);
    }
  }
  removeEventListener("popstate", onNav);
  removeEventListener("hashchange", onNav);
  app.extensions = installed;
  app.emit?.("extensions", installed);
  return installed;
}
