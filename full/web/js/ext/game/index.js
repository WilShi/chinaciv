// Game mode: a turn-based strategy layer on the real-data map (docs/GAME_DESIGN.md).
// One app mode ("game"); everything else in the app is untouched when the mode is off.
import { newGame, UNIT_TYPES, TECHS, TECH_ORDER } from "../../game/world.js";
import { apply } from "../../game/actions.js";
import { cityYields, cityAt, unitAt, unitType, reachable, attackTargets, canFoundCity, cityCanProduce, techAvailable, atWar, citiesOf, unitsOf, winnerOf, unitUpkeep, cityIncome, peaceStatus, unitStrength, effectiveUnitStrength } from "../../game/queries.js";
import { TERRAIN } from "../../game/terrain.js";
import { createGameLayer, factionColor } from "./mapLayer.js";
import { esc } from "../../format.js";

const MODE = "game";
const STORAGE = "chinaciv.game.v1";
const DISCLAIMER = "游戏推演数值，非统计数据";
const CSS_HREF = new URL("../../../css/game.css", import.meta.url).href;

function injectCss() {
  if (document.getElementById("game-css")) return Promise.resolve();
  const l = document.createElement("link");
  l.id = "game-css"; l.rel = "stylesheet"; l.href = CSS_HREF;
  const done = new Promise((resolve) => { l.onload = l.onerror = () => resolve(); setTimeout(resolve, 1500); });
  document.head.appendChild(l);
  return done;
}

export async function install(app) {
  await injectCss();
  const v = { state: null, layer: null, dock: null, selectedUnit: null, selectedCity: null, selectedCell: null, reach: null, targets: [], panel: "city", log: [] };
  const getView = () => (app.mode === MODE ? v : null);
  v.layer = createGameLayer(app, getView);
  let pendingFaction = null;

  // --- persistence -------------------------------------------------------------------------------------------------
  function validSave(s) {
    if (!s || typeof s !== "object" || Array.isArray(s) || s.version !== 1) return false;
    if (!s.grid || !Number.isInteger(s.grid.cols) || !Number.isInteger(s.grid.rows)) return false;
    const n = s.grid.cols * s.grid.rows;
    if (s.grid.cols <= 0 || s.grid.rows <= 0 || n > 200000) return false;
    if (!Array.isArray(s.factions) || !Number.isInteger(s.player) || !s.factions[s.player]) return false;
    if (!Array.isArray(s.terrain) || !Array.isArray(s.owner) || !Array.isArray(s.tiles)) return false;
    if (s.terrain.length !== n || s.owner.length !== n || s.tiles.length !== n) return false;
    if (!Array.isArray(s.cities) || !Array.isArray(s.units) || !Array.isArray(s.relations)) return false;
    const cellOk = (x) => !!x && Number.isInteger(x.cell) && x.cell >= 0 && x.cell < n && !!s.factions[x.faction];
    return s.cities.every(cellOk) && s.units.every((u) => cellOk(u) && Object.prototype.hasOwnProperty.call(UNIT_TYPES, u.type));
  }
  function save() {
    if (!v.state) return false;
    try { localStorage.setItem(STORAGE, JSON.stringify(v.state)); return true; } catch { return false; }
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE), parsed = raw ? JSON.parse(raw) : null;
      return validSave(parsed) ? parsed : null;
    } catch { return null; }
  }
  function resumeState(st) {
    v.state = structuredClone(st);
    v.log = Array.isArray(st.log) ? st.log.slice(0, 60) : [];
    v.selectedUnit = null; v.selectedCity = null; v.selectedCell = null; v.panel = "city";
    refreshSelection(); save(); openDock(); renderAll();
    if (v.state.phase === "over") showGameOver();
  }
  function exportSave() {
    if (!v.state) return;
    const blob = new Blob([JSON.stringify(v.state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "chinaciv-turn-" + v.state.turn + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    app.ui.toast("存档已导出为 JSON 文件");
  }
  const importInput = document.createElement("input");
  importInput.type = "file"; importInput.accept = ".json,application/json"; importInput.hidden = true;
  importInput.dataset.gameImportInput = ""; document.body.appendChild(importInput);
  importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!validSave(parsed)) throw new Error("不是有效的 ChinaCiv v1 存档");
      resumeState(parsed);
      app.ui.toast("存档已导入");
    } catch (err) { app.ui.toast("导入失败：" + (err.message || "无法读取文件")); }
    finally { importInput.value = ""; }
  });

  // --- state changes ----------------------------------------------------------------------------------------------
  function commit(result) {
    if (result.error) { app.ui.toast(result.error); return false; }
    v.state = result.state;
    for (const e of result.events) {
      const line = describe(e);
      if (line) { v.log.unshift("T" + result.state.turn + " · " + line); if (v.log.length > 60) v.log.length = 60; }
    }
    v.state.log = v.log.slice(0, 60);
    if (v.selectedUnit && !v.state.units.some((u) => u.id === v.selectedUnit.id)) v.selectedUnit = null;
    if (v.selectedCity && !v.state.cities.some((c) => c.id === v.selectedCity.id)) v.selectedCity = null;
    refreshSelection();
    save();
    renderAll();
    // Battle feedback: the most recent combat event is announced so the player sees what the attack did.
    const combat = result.events.find((e) => e.type === "unitDamaged" || e.type === "cityDamaged" || e.type === "unitKilled" || e.type === "cityCaptured");
    if (combat) {
      const st = v.state;
      const who = combat.attacker ? "我方单位" : (combat.type === "cityCaptured" ? "" : "敌方");
      if (combat.type === "cityCaptured") app.ui.toast("占领城市成功！");
      else if (combat.type === "unitKilled") app.ui.toast((combat.attacker ? "我方单位被消灭" : "敌方单位被消灭"));
      else app.ui.toast(who + ("受损 -" + combat.damage + " HP") + (combat.repelled ? "（被城墙击退）" : ""));
    }
    if (v.state.phase === "over") showGameOver();
    return true;
  }
  // A short how-to-play sheet; the real-data basis and the game-value disclaimer stay on it.
  function showHelp() {
    if (!v.dock) return;
    const prev = v.dock.innerHTML, prevHandler = v.dock.onclick;
    v.dock.innerHTML = ''
      + '<div class="game-help"><h2>怎么玩</h2>'
      + '<ol>'
      + '<li><b>选择势力</b>后，你执掌一个省级势力。地图上的圆圈是城市，★是首都，盾牌是单位。</li>'
      + '<li><b>点击单位</b>查看可达范围（高亮格）和攻击目标（红色格），再点击目标格即可移动或攻击。</li>'
      + '<li><b>开拓者</b>可以在距离其他城市 3 格以外的己方领地建立城市；<b>工人</b>可以开发六边形提高产出。</li>'
      + '<li>在<b>城市</b>面板设置生产项目；在<b>科技</b>面板选择研究，解锁更强的单位。</li>'
      + '<li>在<b>外交</b>面板宣战或议和。战争持续 10 回合以上且对方损失更重时才会接受议和。</li>'
      + '<li>点击<b>结束回合</b>：所有势力结算收入、人口、生产、科技与维护，然后进入下一回合。</li>'
      + '<li>快捷键：<b>N</b> 选择下一个未行动单位，<b>E</b> 结束回合。支持保存、导出和导入 JSON 存档。</li>'
      + '</ol>'
      + '<h3>胜利条件</h3><ul>'
      + '<li>征服：控制 20 座城市</li><li>科技：研究完全部 8 项科技</li><li>经济：连续 10 回合国库 ≥ 3000 金币</li><li>回合：150 回合后城市最多者获胜</li>'
      + '</ul><p class="game-muted">地图、城市、地形与资源来自真实数据；生产力、战斗力、科技点等均为游戏推演数值，非统计数据。</p>'
      + '<div class="game-actions"><button type="button" class="game-btn" data-game-act="closeHelp">明白了</button></div></div>';
    v.dock.onclick = (e) => { if (e.target.closest("[data-game-act='closeHelp']")) { v.dock.innerHTML = prev; v.dock.onclick = prevHandler; renderDock(); } };
  }
  // A finished game gets an explicit result screen rather than only a toast.
  function showGameOver() {
    const st = v.state, w = winnerOf(st);
    if (!w || !v.dock) return;
    const won = w.faction === st.player;
    const kind = { conquest: "征服胜利", science: "科技胜利", economy: "经济胜利", turns: "回合结算", elimination: "淘汰胜利" }[w.kind];
    const outcome = w.kind === "elimination" && w.defeated === st.player
      ? "你的势力失去了全部城市。"
      : (won ? "你以" + kind + "结束了这局游戏。" : esc(st.factions[w.faction].name) + "以" + kind + "结束了这局游戏。");
    const myCities = citiesOf(st, st.player).length;
    v.dock.innerHTML = ''
      + '<div class="game-over' + (won ? " is-win" : "") + '">'
      + '<h2>' + (won ? "胜利" : "游戏结束") + '</h2>'
      + '<p class="game-over-kind">' + outcome + '</p>'
      + '<dl class="game-kv">'
      + '<div><dt>结束回合</dt><dd>' + st.turn + '</dd></div>'
      + '<div><dt>你的城市</dt><dd>' + myCities + '</dd></div>'
      + '<div><dt>你的科技</dt><dd>' + st.factions[st.player].techs.length + ' / 8</dd></div>'
      + '<div><dt>建立城市</dt><dd>' + st.stats.citiesFounded + '</dd></div>'
      + '</dl>'
      + '<div class="game-actions"><button type="button" class="game-btn" data-game-act="new">再来一局</button><button type="button" class="game-btn game-btn-ghost" data-game-act="leave">返回地图</button></div>'
      + '<p class="game-disclaimer">' + DISCLAIMER + '</p></div>';
    v.dock.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.gameAct === "new") pickFaction();
      else if (b.dataset.gameAct === "leave") app.setMode(null);
    };
  }
  function describe(e) {
    const st = v.state, f = (id) => st.factions[id]?.name || ("势力" + id);
    const city = (id) => st.cities.find((c) => c.id === id)?.name || "城市";
    switch (e.type) {
      case "cityFounded": return f(st.cities.find((c) => c.id === e.cityId)?.faction) + "建立 " + e.name;
      case "cityCaptured": return f(e.by) + "占领了 " + city(e.cityId);
      case "cityGrew": return city(e.cityId) + "人口增长";
      case "cityStarved": return city(e.cityId) + "发生饥荒";
      case "unitBuilt": return city(e.cityId) + "建成" + UNIT_TYPES[e.unitType].name;
      case "productionBlocked": return city(e.cityId) + "周围没有空格，生产暂时受阻";
      case "unitKilled": return e.attacker ? "进攻单位被消灭" : "防守单位被消灭";
      case "unitDisbanded": return f(e.faction) + "因国库空虚解散了一个单位";
      case "techComplete": return f(e.faction) + "完成了「" + TECHS[e.tech].name + "」";
      case "war": return f(e.a) + "向" + f(e.b) + "宣战";
      case "peace": return f(e.a) + "与" + f(e.b) + "议和";
      case "factionEliminated": return f(e.faction) + "被消灭";
      case "victory": return f(e.faction) + "取得胜利（" + ({ conquest: "征服", science: "科技", economy: "经济", turns: "回合" })[e.kind] + "）";
      default: return null;
    }
  }
  function refreshSelection() {
    if (!v.state) { v.reach = null; v.targets = []; return; }
    const u = v.selectedUnit ? v.state.units.find((x) => x.id === v.selectedUnit.id) : null;
    v.selectedUnit = u || null;
    if (u && u.faction === v.state.player && !u.moved) {
      v.reach = reachable(v.state, u);
      v.targets = attackTargets(v.state, u);
    } else { v.reach = null; v.targets = []; }
    if (v.selectedCity) v.selectedCity = v.state.cities.find((c) => c.id === v.selectedCity.id) || null;
  }
  function renderAll() { app.requestDraw(); if (v.dock) renderDock(); }

  // --- dock panels ------------------------------------------------------------------------------------------------
  function yieldRow(y) {
    return '<span class="game-y" title="食物">🌾' + y.food + '</span><span class="game-y" title="产能">⚒' + y.prod + '</span><span class="game-y" title="金币">🪙' + y.gold + '</span>';
  }
  // Shows income vs. upkeep and warns when the treasury cannot sustain the army (units get disbanded at 0 gold).
  function treasuryNote(st, f) {
    const income = cityIncome(st, f), upkeep = unitUpkeep(st, f), net = income - upkeep;
    const cls = net < 0 ? " is-deficit" : st.factions[f].gold + net < 0 ? " is-warning" : "";
    const warn = net < 0 ? "（入不敷出：国库归零后单位将被解散，请减少单位或增加城市产出）" : st.factions[f].gold + net < 0 ? "（国库即将见底）" : "";
    return '<div class="game-treasury' + cls + '">收入 ' + income + ' · 维护 ' + upkeep + ' · 净 ' + (net >= 0 ? "+" : "") + net + warn + '</div>';
  }
  function renderDock() {
    const st = v.state, me = st.factions[st.player];
    const myCities = citiesOf(st, st.player);
    const yields = cityYields(st);
    const tabs = [["city", "城市"], ["unit", "单位"], ["tech", "科技"], ["diplo", "外交"], ["log", "日志"]];
    let body = "";
    if (v.panel === "city") {
      const c = v.selectedCity && v.selectedCity.faction === st.player ? v.selectedCity : (v.selectedCity || myCities[0]);
      if (!c) body = "<p class='game-empty'>你还没有城市。</p>";
      else {
        const y = yields.get(c.id);
        const mine = c.faction === st.player;
        const items = Object.values(UNIT_TYPES).filter((t) => cityCanProduce(st, c, t.id));
        const pct = c.producing ? Math.min(100, Math.round(100 * c.prodStore / UNIT_TYPES[c.producing].cost)) : 0;
        body = ''
          + '<div class="game-city-head"><h3>' + esc(c.name) + (c.isCapital ? " ★" : "") + '</h3><span class="game-tag">' + esc(st.factions[c.faction].name) + '</span></div>'
          + '<div class="game-row game-yields">' + yieldRow(y) + '</div>'
          + '<dl class="game-kv">'
          + '<div><dt>人口规模</dt><dd>' + c.size + '</dd></div>'
          + '<div><dt>真实人口参考</dt><dd>' + (c.popReal ? c.popReal.toLocaleString("zh-CN") : "—") + '<small>' + esc(c.popRealNote) + '</small></dd></div>'
          + '<div><dt>粮食储备</dt><dd>' + c.foodStore + ' / ' + (20 + 6 * c.size) + '</dd></div>'
          + '<div><dt>城墙</dt><dd>' + c.hp + ' / 200</dd></div>'
          + '</dl>';
        if (mine) {
          body += '<label class="game-label" for="game-prod">生产项目</label>'
            + '<select id="game-prod" class="game-select"><option value=""' + (!c.producing ? " selected" : "") + '>暂停生产（保留产能储备）</option>' + items.map((t) => '<option value="' + t.id + '"' + (c.producing === t.id ? " selected" : "") + '>' + t.name + ' · ' + t.cost + ' 产能 · 维护 ' + t.upkeep + '</option>').join("") + '</select>'
            + '<div class="game-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div>'
            + '<p class="game-muted">产能储备 ' + c.prodStore + (c.producing ? ' / ' + UNIT_TYPES[c.producing].cost : "") + '</p>';
        } else {
          body += '<p class="game-muted">敌方城市。' + (atWar(st, st.player, c.faction) ? "处于战争状态，可攻击。" : "处于和平状态。") + '</p>';
        }
        if (c.faction !== st.player && atWar(st, st.player, c.faction)) body += "<p class='game-warn'>占领后周围领土一并归属你。</p>";
      }
    } else if (v.panel === "unit") {
      const u = v.selectedUnit;
      if (!u) {
        const mine = unitsOf(st, st.player);
        body = '<p class="game-muted">你有 ' + mine.length + ' 个单位。点击地图上的单位查看。</p><ul class="game-list">'
          + mine.map((x) => '<li><button type="button" data-game-unit="' + x.id + '"' + (x.moved ? ' class="is-moved"' : "") + '>' + UNIT_TYPES[x.type].name + ' · HP ' + x.hp + (x.moved ? " · 已行动" : "") + '</button></li>').join("") + '</ul>';
      } else {
        const t = unitType(u), mine = u.faction === st.player;
        body = '<div class="game-city-head"><h3>' + t.name + '</h3><span class="game-tag">' + esc(st.factions[u.faction].name) + '</span></div>'
          + '<dl class="game-kv">'
          + '<div><dt>生命</dt><dd>' + u.hp + ' / ' + t.hp + '</dd></div>'
          + '<div><dt>战斗力（当前 / 满血）</dt><dd>' + (t.strength ? (effectiveUnitStrength(st, u).toFixed(1) + ' / ' + unitStrength(st, u)) : "—") + '</dd></div>'
          + '<div><dt>移动力</dt><dd>' + (u.moved ? 0 : u.moves) + ' / ' + t.moves + '</dd></div>'
          + '<div><dt>维护</dt><dd>' + t.upkeep + ' 金币/回合</dd></div>'
          + '</dl>'
          + '<p class="game-muted">所在格：' + TERRAIN[st.terrain[u.cell]].name + (st.tiles[u.cell].developed ? "（已开发）" : "") + '</p>';
        if (mine) {
          if (u.type === "settler") body += '<button type="button" class="game-btn" data-game-act="found"' + (!canFoundCity(st, u.cell, st.player) ? " disabled" : "") + '>在此建立城市</button>';
          if (u.type === "worker") body += '<button type="button" class="game-btn" data-game-act="develop"' + (u.moved || st.tiles[u.cell].developed || st.owner[u.cell] !== st.player || st.tiles[u.cell].city ? " disabled" : "") + '>开发所在六边形</button>';
          body += '<p class="game-muted">点击高亮格移动；点击红色目标攻击。' + (v.reach ? '可达 ' + v.reach.size + ' 格。' : "") + '</p>'
            + '<button type="button" class="game-btn game-btn-ghost" data-game-act="deselect">取消选择</button>';
        } else body += "<p class='game-muted'>敌方单位。</p>";
      }
    } else if (v.panel === "tech") {
      const rows = TECH_ORDER.map((id) => {
        const t = TECHS[id], done = me.techs.includes(id), avail = techAvailable(st, st.player, id);
        const pct = me.researching === id ? Math.min(100, Math.round(100 * me.research / t.cost)) : 0;
        let status;
        if (done) status = "已研究";
        else if (avail) status = me.researching === id ? ("研究中 " + pct + "%") : ("可研究 · " + t.cost + " 点");
        else status = "前置：" + t.requires.map((r) => TECHS[r].name).join("、");
        const btn = (!done && avail && me.researching !== id) ? '<button type="button" class="game-btn game-btn-sm" data-game-research="' + id + '">研究</button>' : "";
        return '<li class="game-tech ' + (done ? "is-done" : avail ? "is-avail" : "is-locked") + '"><b>' + t.name + '</b><span class="game-muted">' + status + '</span>' + btn + '</li>';
      });
      body = '<p class="game-muted">科技点 ' + me.research + (me.researching ? ' · 正在研究「' + TECHS[me.researching].name + '」' : "") + '。每回合获得产能的 25%。</p><ul class="game-list">' + rows.join("") + '</ul>';
    } else if (v.panel === "diplo") {
      const others = st.factions.filter((f) => f.alive && f.id !== st.player);
      body = '<ul class="game-list">' + others.map((f) => {
        const w = atWar(st, st.player, f.id), terms = w ? peaceStatus(st, st.player, f.id) : null;
        const btn = w
          ? '<button type="button" class="game-btn game-btn-sm" title="' + terms.reason + '" data-game-diplo="peace" data-game-target="' + f.id + '">议和</button>'
          : '<button type="button" class="game-btn game-btn-sm game-btn-danger" data-game-diplo="war" data-game-target="' + f.id + '">宣战</button>';
        const detail = w ? '<small class="game-war-detail">第 ' + terms.turns + ' 回合 · 对方损失 ' + terms.enemyLosses + ' / 我方 ' + terms.ownLosses + '</small>' : "";
        return '<li class="game-diplo"><b>' + esc(f.name) + '</b><span class="game-tag">' + citiesOf(st, f.id).length + ' 城</span><span class="game-rel' + (w ? " is-war" : "") + '">' + (w ? "战争" : "和平") + '</span>' + detail + btn + '</li>';
      }).join("") + '</ul><p class="game-muted">议和需战争持续 10 回合以上，且对方损失更重时才会接受。损失按实际 HP 与占领城市计算。</p>';
    } else {
      body = '<ol class="game-log">' + (v.log.map((l) => "<li>" + esc(l) + "</li>").join("") || "<li>暂无事件</li>") + '</ol>';
    }
    v.dock.innerHTML = ''
      + '<header class="game-head"><div class="game-title"><b>' + esc(me.name) + '</b><span class="game-turn">第 ' + st.turn + ' 回合</span></div>'
      + '<div class="game-res"><span title="城市粮食储备合计">🌾 ' + me.food + '</span><span title="金币">🪙 ' + me.gold + '</span><span title="科技点">🔮 ' + me.research + '</span><span title="城市">🏙 ' + myCities.length + '</span></div>'
      + treasuryNote(st, st.player)
      + '<div class="game-research">' + (me.researching ? ('研究：' + TECHS[me.researching].name + ' ' + Math.round(100 * me.research / TECHS[me.researching].cost) + '%') : "未设定研究") + '</div></header>'
      + '<nav class="game-tabs" role="tablist">' + tabs.map(([id, label]) => '<button type="button" role="tab" aria-selected="' + (v.panel === id) + '" class="' + (v.panel === id ? "on" : "") + '" data-game-panel="' + id + '">' + label + '</button>').join("") + '</nav>'
      + '<div class="game-body" role="tabpanel">' + body + '</div>'
      + '<footer class="game-foot"><p class="game-disclaimer">' + DISCLAIMER + '</p><div class="game-actions">'
      + '<button type="button" class="game-btn" data-game-act="save">保存</button>'
      + '<button type="button" class="game-btn game-btn-ghost" data-game-act="export">导出</button>'
      + '<button type="button" class="game-btn game-btn-ghost" data-game-act="import">导入</button>'
      + '<button type="button" class="game-btn game-btn-ghost" data-game-act="help">帮助</button>'
      + '<button type="button" class="game-btn game-btn-ghost" data-game-act="new">新游戏</button>'
      + '<button type="button" class="game-btn game-btn-primary" title="结束回合（E）" data-game-act="end"' + (st.phase === "over" ? " disabled" : "") + '>结束回合</button>'
      + '</div></footer>';
    v.dock.onclick = onDockClick;
  }
  function onDockClick(e) {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.gamePanel) { v.panel = b.dataset.gamePanel; renderDock(); return; }
    if (b.dataset.gameUnit) { v.selectedUnit = v.state.units.find((u) => u.id === +b.dataset.gameUnit); v.selectedCity = null; refreshSelection(); renderAll(); return; }
    if (b.dataset.gameResearch) { commit(apply(v.state, { type: "setResearch", tech: b.dataset.gameResearch })); return; }
    if (b.dataset.gameDiplo) { commit(apply(v.state, { type: "diplomacy", target: +b.dataset.gameTarget, to: b.dataset.gameDiplo })); return; }
    switch (b.dataset.gameAct) {
      case "found": { const r = apply(v.state, { type: "foundCity", unitId: v.selectedUnit.id }); if (commit(r)) { v.panel = "city"; v.selectedCity = v.state.cities.at(-1); v.selectedUnit = null; refreshSelection(); renderAll(); } break; }
      case "develop": commit(apply(v.state, { type: "developTile", unitId: v.selectedUnit.id })); break;
      case "deselect": v.selectedUnit = null; refreshSelection(); renderAll(); break;
      case "save": app.ui.toast(save() ? "游戏已保存" : "保存失败：浏览器存储不可用"); break;
      case "export": exportSave(); break;
      case "import": importInput.click(); break;
      case "help": showHelp(); break;
      case "new": if (confirm("放弃当前进度并开始新游戏？")) pickFaction(); break;
      case "leave": app.setMode(null); break;
      case "end": commit(apply(v.state, { type: "endTurn" })); break;
    }
  }
  function onDockChange(e) {
    if (e.target.id !== "game-prod" || !v.state) return;
    const c = v.selectedCity || citiesOf(v.state, v.state.player)[0];
    if (c && c.faction === v.state.player) commit(apply(v.state, { type: "setProduction", cityId: c.id, item: e.target.value || null }));
  }

  // --- map interaction -------------------------------------------------------------------------------------------
  function onMapClick(e) {
    if (app.mode !== MODE || !v.state) return false;
    const st = v.state, cell = e.cell;
    if (cell == null) return false;
    v.selectedCell = cell;
    const u = unitAt(st, cell), c = cityAt(st, cell);
    const sel = v.selectedUnit;
    if (sel && sel.faction === st.player && !sel.moved) {
      if (v.targets.some((t) => t.cell === cell)) { commit(apply(st, { type: "attack", unitId: sel.id, to: cell })); return true; }
      if (v.reach && v.reach.has(cell) && (!u || u.id === sel.id)) { commit(apply(st, { type: "moveUnit", unitId: sel.id, to: cell })); return true; }
    }
    if (u) { v.selectedUnit = u; v.selectedCity = c || null; v.panel = "unit"; }
    else if (c) { v.selectedCity = c; v.selectedUnit = null; v.panel = "city"; }
    else { v.selectedUnit = null; v.selectedCity = null; }
    refreshSelection(); renderAll();
    return true;
  }
  const offClick = app.on("mapclick", onMapClick);
  const offMode = app.on("mode", ({ name }) => { if (name !== MODE && v.dock) { app.ui.undock("right"); v.dock = null; } });

  // --- mode -------------------------------------------------------------------------------------------------------
  function startNew(faction) {
    const st = newGame(app.data.world, app.data.cities, app.data.states || [], { playerState: faction ?? 0, seed: (Date.now() % 2147483647) >>> 0 });
    v.state = st; v.log = Array.isArray(st.log) ? st.log : []; v.selectedUnit = null; v.selectedCity = null; v.selectedCell = null; v.panel = "city";
    refreshSelection();
    const cap = st.cities.find((c) => c.faction === st.player && c.isCapital) || citiesOf(st, st.player)[0];
    if (cap) app.flyTo(app.w.grid.cx(cap.cell), app.w.grid.cy(cap.cell), Math.max(0.9, app.cam.scale * 0.8), 0);
    save(); openDock(); renderAll();
    app.ui.toast("你执掌" + st.factions[st.player].name + "。点击单位移动，结束回合推进。");
  }
  function openDock() {
    v.dock = app.ui.dock("right", { width: app.isMobile() ? 0 : 380, label: "中华方略图 · 回合制游戏" });
    v.dock.onchange = onDockChange;
    renderDock();
  }
  function pickFaction() {
    v.state = null; v.selectedUnit = null; v.selectedCity = null; v.selectedCell = null;
    const st = newGame(app.data.world, app.data.cities, [], { playerState: 0 });
    const list = st.factions.map((f) => '<button type="button" class="game-btn game-faction" data-game-faction="' + f.stateIdx + '"><i style="background:' + factionColor(f.id) + '"></i>' + esc(f.name) + '</button>').join("");
    const saved = load();
    const el = app.ui.dock("right", { width: app.isMobile() ? 0 : 380, label: "选择势力" });
    v.dock = el;
    el.innerHTML = ''
      + '<header class="game-head"><div class="game-title"><b>中华方略图</b><span class="game-turn">回合制游戏</span></div></header>'
      + '<div class="game-body"><p>你将以 31 个大陆省级势力之一的身份，在真实中国地理上建立城市、发展科技、经营外交并争夺胜利。</p>'
      + '<p class="game-muted">地图、城市、地形与资源来自真实数据；生产力、战斗力等为游戏推演数值，非统计数据。</p>'
      + '<h4>选择你的势力</h4><div class="game-factions">' + list + '</div>'
      + (saved ? '<button type="button" class="game-btn" data-game-act="continue">继续上次游戏</button>' : "")
      + '<button type="button" class="game-btn game-btn-ghost" data-game-act="import">导入 JSON 存档</button></div>';
    el.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.gameFaction != null) { pendingFaction = +b.dataset.gameFaction; startNew(pendingFaction); }
      else if (b.dataset.gameAct === "continue") resumeState(saved);
      else if (b.dataset.gameAct === "import") importInput.click();
    };
  }
  function selectNextUnit() {
    if (!v.state) return;
    const ready = unitsOf(v.state, v.state.player).filter((u) => !u.moved).sort((a, b) => a.id - b.id);
    if (!ready.length) { app.ui.toast("所有单位均已行动，可以结束回合"); return; }
    const current = v.selectedUnit?.id ?? 0;
    const next = ready.find((u) => u.id > current) || ready[0];
    v.selectedUnit = next; v.selectedCity = null; v.panel = "unit";
    refreshSelection(); renderAll();
    app.flyTo(app.w.grid.cx(next.cell), app.w.grid.cy(next.cell), Math.max(0.9, app.cam.scale), 0);
  }
  function onKeyDown(e) {
    if (app.mode !== MODE || !v.state || v.state.phase === "over" || e.repeat) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable=true]")) return;
    if (v.dock?.querySelector(".game-help, .game-over")) return;
    if (e.key.toLowerCase() === "n") { e.preventDefault(); e.stopPropagation(); selectNextUnit(); }
    else if (e.key.toLowerCase() === "e") { e.preventDefault(); e.stopPropagation(); commit(apply(v.state, { type: "endTurn" })); }
  }
  document.addEventListener("keydown", onKeyDown, true);

  app.registerMode(MODE, {
    enter() {
      // Re-entering resumes the current game, including its result sheet; a fresh visit offers factions.
      if (v.state) { openDock(); renderAll(); if (v.state.phase === "over") showGameOver(); }
      else pickFaction();
      app.requestDraw();
    },
    exit() { if (v.dock) { app.ui.undock("right"); v.dock = null; } app.requestDraw(); },
    onEscape() { return false; },
  });
  app.ui.addTopButton({ id: "btn-game", icon: "⚔", label: "游戏", title: "进入回合制游戏模式", onClick: () => app.setMode(app.mode === MODE ? null : MODE) });
  return () => { offClick(); offMode(); document.removeEventListener("keydown", onKeyDown, true); importInput.remove(); v.layer.offs.forEach((f) => f()); };
}
