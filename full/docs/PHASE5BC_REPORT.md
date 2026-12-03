# Phase 5BC — China City View 居民省级普查的可访问真实交互

## 结论与边界

基线为 `481635a655cf29d088dac30de25d9cb3f470b6a2`，分支为 `parallel/phase5bc`。居民页已从静态条升级为可键盘、触控和焦点审查的省级/全国精确对照表。三组均保留原类别顺序、计数、份额、表总体及全国对照；没有创建城市或县级普查值，没有引入 ACS 职业、通勤、出生地或外国出生语义。

本阶段 focused、Chromium、独立媒体、语法和指定单元回归均绿。初跑发现并经未修改基线复现的 Phase5AA wheel fixture 几何缺陷已按后续授权仅修正测试：变更树与打上同一测试补丁的未修改基线控制均为 56/56 Chromium + 4/4 独立媒体审计。共享 production navigation 未改，也未 push/deploy。

## 未修改 before

命令：

```sh
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out node tests/phase5bc_before.mjs
```

真实 Chromium `149.0.7827.55`，14/14，无截图。`phase5bc-before-report.json` 记录：

- 南京 `ne-1159151385` 只通过 `province_id=320000` 连接江苏省；七章节、`section=citizens`、Reload/Back/Forward、标题焦点及移动布局保持原有契约。
- 年龄、教育、户口登记地共 14 个静态 `<div class="cv-share-row">`，均无 `tabindex`、按钮角色或类别读数；键盘和触控不能审查单项。
- 江苏年龄计数分别为 12,891,948、53,350,723、18,505,345，总体 84,748,016。大学专科 8,187,482，全国 112,303,002；登记地在省外 10,308,610，全国 124,837,153。教育和户口表总体分别为 82,756,266、29,979,948。
- 上海 `ne-1159151605` / `310000` 的年龄表是真实 `null`，教育和户口登记地仍显示 11 个类别；没有把全国年龄值填补给上海。
- 延迟响应保留 loading；500 保留 failed，不变成 0。390×844 无页面横向溢出。

生产 `citizens.json` 经 HTTP 与磁盘逐字节一致，SHA-256 为 `e53a12b9668d1ee0d99f7f066eb9f18c0bb1c79329603b04c9a47e0a9c39ab45`，本阶段未修改它。

## 实现

- `web/js/ext/cityView/citizenCensus.js`
  - `chinaCensusModel` 只接受当前城市的真实六位 `province_id`，拒绝 inherited/missing/非法 ID，检查 `cities={}`、`counties={}` 与 province-only 范围。
  - 对年龄、3 岁及以上教育、户口登记地逐表校验类别定义、有限非负安全整数计数、原记录 share 与 `count/total` 的一致性，并独立合计省级及全国计数。输出 share 由计数和总体重新计算。
  - 任何非空表的畸形计数、share、总体、全国对照、教育大专及以上汇总或年龄补充字段不一致都会整页 fail closed；不使用全国值补齐省级缺口。显式 null 表独立保留，真实 0 与 null 分离。
  - `chinaCitizensHtml` 对所有城市、省份和类别文本 escaping。五列表逐项展示省级 count/share 与全国 count/share；`censusPercent` 对很小但非零的份额自动增加小数位，不把文本变成 `0.00%`。
  - 年龄表默认展开；长教育、户口表使用原生 `<details>/<summary>` 按需展开，不增加 URL 参数或城市选择。每个类别是原生 button，Tab 可达，Enter/空格和触控固定类别，焦点/指针/固定状态产生 `aria-live="polite"` 精确读数。离开焦点后恢复已固定类别。
- `web/js/ext/cityView/china.js` 仅将中国居民渲染/挂载委托给上述 helper。仍使用既有唯一 `app.loadData("citizens")` Promise、generation 和 connected-host stale-response 防护；其他六章节未改。
- `web/css/cityview.css` 仅添加 census 表格、披露、焦点、读数和移动布局。390×844 类别与 summary 触控目标至少 44 CSS px，无页面/host/dock 横向溢出。
- 全数表标题明确为年龄 1-5、教育 1-6（3 岁及以上，大学专科与“大专及以上含专科，不是学士学位比例”）、户口登记地 7-1。行业/职业长表和通勤继续 null；不生成职业、通勤或城市排名。户口登记地不等于出生地或外国出生。

## Focused 与真实 Chromium after

```sh
node --test tests/phase5bc_citizen_census.test.mjs
# 9/9 PASS

CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out node tests/phase5bc_acceptance.mjs
# 30/30 PASS；全部断言后仅写两张 quality-90 JPEG

CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out node tests/phase5bc_media_audit.mjs
# 独立 Chromium 进程，2/2 PASS
```

Focused 覆盖南京精确样本、全部 31 省与全国对账、7 个真实年龄 null、西藏教育 null、0/小份额、非法计数/总体/全国记录/汇总/继承属性、XSS、表名与范围文案。31 省全部通过独立计数合计和 share 重算。

真实 Chromium 覆盖：

- 南京全部 14 个类别及全国 count/share、三组表总体；Tab 经 summary 到年龄类别，Enter/空格固定，教育点击，户口 summary/类别 Enter，焦点离开后的固定读数恢复。
- Reload/Back/Forward、七章节、deep link、标题焦点、quick-panel 关闭后 Open 按钮焦点与进入前地图 PNG 逐字节恢复。
- 延迟 Citizens 的 loading；南京→宁波只绘制浙江省，不绘制过期江苏省，单 Promise/单请求。
- 上海真实年龄 null；标记的 404→unavailable、500→failed、不一致记录整页 invalid；标记的移动 0/小份额/XSS fixture 安全显示且不改生产文件。
- 真实 390×844 触控、44 px 目标、无横向溢出。正常及 fixture 上下文无意外 console error/pageerror/failed request；只有明确标记的 404/500。

## 指定回归、原始红证据与 fixture 修正

```sh
npm run check:js
# 266/266 PASS

node --test tests/phase5bc_citizen_census.test.mjs tests/phase5z_cityview_state.test.mjs tests/phase5aa_cityview_sections.test.mjs tests/phase5al_data_loader.test.mjs
# 40/40 PASS
```

按要求，直接旧 Chromium 只运行 Phase5AA。最初变更树及用 `git archive HEAD` 建立的未修改基线控制均为 36/37，红报告原样保存在 `out/regression/phase5aa/progress/phase5aa/` 和 `out/baseline-phase5aa/progress/phase5aa/`，没有覆盖或删除。两者均显示：

- 原 fixture 固定 `wheel(0,1200)` 后 `scrollTop=1551`、`scrollHeight=2452`、`clientHeight=759`，实际最大 scrollTop 为 `1693`，因此用户滚轮并未到测试假设的底部。
- 异步加载后 active 始终为 Resources，没有拉回 Economy；但 `afterAsync.scrollTop + clientHeight` 比 `scrollHeight` 少 142，触发原有底部断言。
- 原基线 after 为 `3504 + 759 != 4405`；原变更树 after 为 `2980 + 759 != 3881`。这是测试输入不足，不是产品导航回拉。

后续明确授权仅修改 `tests/phase5aa_acceptance.mjs`。修正后 fixture 等待真实 camera/两帧稳定，在 dock 上读取 `from=351`、`maxScroll=1693`，计算并实际发送 `delta=1693-351=1342` 的真实 wheel；随后等待 `scrollTop` 到达实际底部且 active 离开 Economy，再等待两个真实帧采样。没有使用任意延长 timeout、scroll snapping 或共享 production navigation 修改。

原断言全部保留并加强前置验证：intervention 不在 Economy 且已到实际底部；延迟响应后 active 与 intervention 相同；`afterAsync` 仍满足原 `>= scrollHeight-4` 底部断言。两个 fresh 控制均通过：

```sh
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out/final-controls/changed-phase5aa node tests/phase5aa_acceptance.mjs
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out/final-controls/changed-phase5aa node tests/phase5aa_media_audit.mjs
# 56/56 Chromium + 4/4 independent media PASS

# 临时 git archive 基线仅复制同一 patched phase5aa_acceptance.mjs；其他应用字节不来自变更树。
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out/final-controls/patched-baseline-phase5aa node <temporary-baseline>/tests/phase5aa_acceptance.mjs
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out/final-controls/patched-baseline-phase5aa node <temporary-baseline>/tests/phase5aa_media_audit.mjs
# 56/56 Chromium + 4/4 independent media PASS
```

两个修正后控制均在 wheel 后到达 `scrollTop=1693`，active=Compare。异步后变更树为 `3122+759=3881`，基线为 `3646+759=4405`，都精确位于各自实际底部且 active 保持 Compare。临时 archive 已删除，fresh JSON/JPEG/审计证据保留。Phase5BC 产品文件在上述 fixture 修正前后 SHA-256 不变，因此既有 30/30 + 2/2 证据仍对应最终产品字节。

## 最终媒体

两张 JPEG 都在全部 30 个 Phase5BC 浏览器断言成功后生成，连续两张截图逐字节相同，前后 UI/地图状态相同。独立 Chromium 解码审计验证尺寸、JPEG/SHA-256、像素方差、真实城市/省份/类别/null、不同地图与 UI。

| 文件 | 尺寸 | SHA-256 |
| --- | --- | --- |
| `phase5bc-desktop-nanjing-citizens.jpg` | 1440×900 | `c3b0ce97d4a08700b78dde5d83af7572060489af32ca8bfa3099f259c57c79f4` |
| `phase5bc-mobile-shanghai-null.jpg` | 390×844 | `cb39c8bee553f33429561d6476075de6f4d6bdf617a956dc56c50c197d360e75` |

南京桌面最终审查大学专科 8,187,482 / 全国 112,303,002；上海移动最终保留年龄 null 并审查博士研究生 134,088 / 全国 1,277,349。真实最终地图 SHA-256 分别为 `92fb293f3bab621709cbdeebcbfb690a31880b73da3f90cf5299f9d0f4ca6303` 和 `a2174a27edcfe38da05a7cd5d15b0633105bddd3a54731aefb0a96554b80de2c`。

## 输出和未覆盖范围

证据位于 `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bc/out`：before、after、独立媒体审计、两张 Phase5BC JPEG、原样保存的 Phase5AA 红报告，以及 `final-controls/` 下变更树/ patched-baseline 各自 56/56 + 4/4 的 fresh 证据。未下载数据或浏览器，未安装依赖，未修改生产 JSON/raw/cache/reviewed/reference、package/CI/Release、Explorer/Almanac/topbar/report、共享 renderer/navigation 或其他 helper。

没有测试 Firefox/WebKit、真实屏幕阅读器、完整 axe 审核、DPR2、200% 浏览器缩放或所有设备尺寸；触控为真实 Chromium CDP/Playwright 输入，不声称实体设备或屏幕阅读器验证。没有生成任何城市/县级人口普查、职业、通勤、出生地或排名值。所有规定门槛通过后只创建一个本地提交，不 push、不 deploy、不发布 release。
