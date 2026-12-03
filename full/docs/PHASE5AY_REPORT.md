# Phase 5AY — USGS 物理事件目录

## 范围与加载路径

- 基线：`8640cfb4beebff0c616a15df24bca8e3504954a5`；分支：`parallel/phase5ay`。
- 修改仅限 `full/web/js/ui/pedia.js`、既有 loader 注入处 `full/web/js/main.js`，并新增 `pediaEventCatalog.js`、`pedia-events.css` 与 `phase5ay_*` 测试。未修改 Explorer、City View、renderer、生产 `web/data/**`、raw/cache/reviewed/reference、README、PARITY、package/CI/Release。
- 目录直接消费生产 `disasters.json`。`main.js` 只把既有 `app.loadData` 生命周期以 `loadDisasters` 注入 Almanac；目录与既有地震地图图层共享同一个按名字缓存的 Promise。正常桌面实测只有 1 次 `disasters.json` 请求。
- loading、ready、unavailable（404/null）、failed（500/解析/网络）均有独立 UI；页切换阻止 stale response 改写当前页，终态不会因来回切页重试。

## Before / After

未修改生产代码的 Chromium before 探针通过 **48/48**：

- `#page=events` 只有查询范围与缺失值说明，生产首条 ID/地点未出现，事件行与操作控件均为 0。
- 共享 loader 已保存全部 851 条真实事件，证明 before 的缺口是目录 UI 而不是生产数据。
- 5AP 七类资源、5AW 25 个机场当前页与 23 个港口、三个交通链接保持；九页 deep link、Reload、Back/Forward、焦点和 390×844 基线通过。

After 提供：

- 851 条记录的原始顺序和全部唯一 USGS ID；每页 25 条，非法页码收敛到边界。
- 按 ID、USGS 原文 place、province_id 搜索；真实 year、震级与 depth_km 范围筛选；原始顺序、时间、ID、地点、省份与数值排序。
- 数值升/降序均 null-last，ties 按原记录顺序，真实 0 与 null 分离；搜索、筛选、排序和分页后恢复对应控件焦点。
- 表头、`aria-sort`、结果 live status、有界分页、键盘和 ≥44 px 触控控件；390×844 无页面横向溢出。
- 原样展示 UTC `time` / `updated`、地点、year、province_id/state、magnitude、magnitude_type、depth_km、status 和 source，不转换本地时区，不推断中文地点。
- 明确展示 M≥4.5、2020-01-01 至 2025-01-01（排他结束）、17–55°N / 72–136°E、省级几何筛选及年度独立对账。
- 唯一地图操作复用 `layers=earthquakes`，保留 camera、selection、lens、advisor、filter 和 extension hash；不创建事件 ID URL、灾害 OD、单事件选择或新坐标。

## 真实样本与数据对账

生产 `disasters.json` SHA-256：`01319ccc48bce6b806b0db82976bac506b8f5d131d8725da069fab4ef3924815`。

- 总数 851；2020–2024 年分别独立重算为 153、176、168、121、233；17 个 state 汇总和深度范围 `[1.358, 142.52]` km、最大震级 7.4 均与记录重算一致。
- `us70006t1x`：`2020-01-01T03:01:58.092Z`，`41 km SE of Zigong, China`，510000，M4.8 `mb`，10 km，`reviewed`，updated `2020-03-21T17:13:23.040Z`。
- `us7000m9g4`：`2024-04-02T23:58:12.173Z`，`15 km S of Hualien City, Taiwan`，710000，M7.4 `mww`，40 km，`reviewed`。
- `us6000pgc2`：`2024-12-29T19:51:36.526Z`，`24 km E of Pizitou, Taiwan`，710000，M4.6 `mww`，24.705 km，`reviewed`。
- focused 测试逐条检索全部 851 个 ID，并验证增删记录会改变动态计数与渲染，而非只匹配硬编码常量。

## 验证命令与结果

所有命令在 `full/` 下执行，浏览器输出均使用：

```sh
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ay/out
```

```sh
node tests/phase5ay_before.mjs
node --test tests/phase5ay_event_catalog.test.mjs
node tests/phase5ay_acceptance.mjs
node tests/phase5ay_media_audit.mjs
npm run check:js
node --test tests/phase5aj_pedia.test.mjs tests/phase5ap_resource_catalog.test.mjs tests/phase5aw_infrastructure_catalog.test.mjs tests/phase5al_data_loader.test.mjs
node tests/phase5aw_acceptance.mjs && node tests/phase5aw_media_audit.mjs
```

结果：

- Phase5AY focused：**13/13**；与指定旧测试合并终跑：**49/49**。
- JavaScript 语法：**251/251**。
- Phase5AY Chromium：**82/82**；正常场景 console/page error = 0、失败请求 = 0；仅两个有预期的 404/500 故障探针被单独记录。
- Phase5AY 独立 media audit：**2/2**；独立 Chromium 重放的最终 UI、地图帧和 JPEG 均匹配。
- 直接旧 Chromium 回归仅 Phase5AW：**92/92**，独立 media audit **2/2**；roads、rail、hubs 的链接与像素均通过。

报告与证据位于 `$CHINACIV_OUT/progress/phase5ay/`。全部断言通过后才写出两张 quality-90 JPEG：`phase5ay-desktop-event.jpg`（1440×900）和 `phase5ay-mobile-390-event.jpg`（390×844）；独立审计确认 JPEG 签名、尺寸、非空像素、可见真实记录及哈希。

## 限制

- 本目录不覆盖也不推算灾害声明、损失、死亡、FEMA 等价物或风险等级；这些字段保持 null。筛选为 0 只表示无匹配目录记录，不等于全国无地震。
- 既有 API 没有 Almanac 单事件选择契约，因此只提供既有图层链接，不做单事件定位。
- 验证使用已安装真实 Chromium 149.0.7827.55；未覆盖 Firefox、WebKit 或真实设备浏览器。未下载数据/浏览器、未安装依赖、未 push/deploy。
