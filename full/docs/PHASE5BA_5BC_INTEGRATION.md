# Phase 5BA–5BC 三路并行开发主线集成验收

## 范围与提交

本批以 `481635a655cf29d088dac30de25d9cb3f470b6a2` 为共同基线，三个独立 Kimi Code worktree 各只有一个 writer。主线逐条核对真实 exitcode、源码 diff、局部提交、生产数据边界与测试证据后依次 cherry-pick；worker 自述不作为验收依据。

| 阶段 | worker / 原提交 | 主线提交 | 范围 |
|---|---|---|---|
| 5BA Explorer encodings | `chinaciv-phase5ba` / `3a3f29ed581816b7f681d5e93d1aea2f45624d8d` | `707b8c3e6b284c2575efa5c99360f2e61449558e` | 全结果真实数值大小/颜色编码、缺失视觉与图例 |
| 5BA clean-checkout repair | 同一原会话 / `98dd1bf9573486c7265e4253bec88e3d836a1191` | `30f6f662573491205312767ee30f496e9723f034` | 固定真实 before 证据，干净输出 SHA 门禁与 ENOENT fallback |
| 5BB Almanac indicators | `chinaciv-phase5bb` / `0dbeb35215fa93f7d1ee996c97b26c84432f684d` | `26611e5210e0188557c5760287ca4a1fc003de66` | 生产派生核心指标、对账、来源与原生入口 |
| 5BC Citizens census | `chinaciv-phase5bc` / `fd3f8daacfbbfd9fb14ac7c543041ae8fda70b1c` | `8f49a3db4f875305c5cd27f8c520caab2c845505` | 省级普查精确表、原生披露与键盘/触控类别审查 |

所有 worker/修复 session exitcode 均为 0，结束时 worktree 均干净。integrator 独立预合并复跑分别为 **35/35**（5BA+5AX/5AR/5AU）、**41/41**（5BB+5AJ/5AY/5AZ）和 **40/40**（5BC+5Z/5AA/5AL units）。公共 package/CI、根/full README、PARITY、DATA_CONTRACTS 和本报告由主线统一处理。没有 push、公开部署、新 Release、可见性变更、历史重写或 submodule。

根 `docs/DATA_SOURCES_FULL.md` 的既有未暂存修改始终没有 stage/reset/stash/覆盖；每步核验 SHA-256 均为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。本批没有修改生产 JSON、raw/cache/reviewed/reference 或统计/几何数据。

## 集成产品结果

- **5BA：** 现有全结果 Canvas 散点图新增可关闭的真实 number 大小/颜色编码。大小使用有界线性面积映射，颜色使用五站连续色带；二者只使用 linear 原值，不继承 X/Y log。真实 0/负数保留，null/NaN/Infinity 不变成 0，也不删除本来可绘制的 X/Y 点；独立缺失计数、虚线/斜线视觉、原值/单位/来源/年份/scope 与键盘/触控地图选择均可审计。5AR storage v1、advisor hash 与 5AU CSV 字节保持不变。
- **5BB：** Almanac `page=yields` 从静态五条定义升级为直接由现有 `nation/states/cities/lenses/sources.json` 派生的真实核心指标目录。人口、五个 yield 与失业复用 5AZ 模型，展示真实总量、单位、年份、来源、覆盖、独立合计与兼容排行榜；null 不排名，真实 0 不当作 null。只复用已有 state/lens/Advisor 原生入口，不生成新生产统计、增长、跨年份人均或城市行业值。
- **5BC：** City View Citizens 只通过当前城市真实 `province_id` 派生年龄、3 岁及以上教育、户口登记地三组的省级/全国精确对照。原生 disclosures 与类别按钮支持 Tab、Enter/空格、焦点、指针和 390×844 触控；null/0/小份额、表总体、全国对照、stale-response 与 shared loader 契约保持明确。不生成城市/县级普查、职业、通勤或出生地值。

## 主线组合核心检查

所有命令均在集成后的主工作树执行，日志为 `outputs/chinaciv/parallel/integration/batch5/core.log`，exitcode=0。

| 检查 | 最终实测 |
|---|---:|
| `npm run test:js` | **267/267 Node tests**，同一成功命令包含 MP4 组件测试 |
| `npm run check:js` | **275/275 files** |
| `npm run test:http` | **129/129 requests** |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 `python3 -m unittest tests.test_pipeline -v` | **15/15** |

## 真实 Chromium 与独立媒体验收

最终新功能及直接旧回归合计 **347/347 Chromium assertions**，独立媒体审计 **14/14**。浏览器均为真实 Chromium `149.0.7827.55`、本地 HTTP 与未修改生产数据。地图/图表断言包含真实最终像素；JPEG 均在功能断言后生成并独立解码/审计。

| 套件 | 最终 Chromium | 独立媒体 | 输出 |
|---|---:|---:|---|
| Phase 5BA | **46/46** | **2/2** | `browser-5ba/` |
| Phase 5AX 直接旧回归 | **40/40** | **2/2** | `browser-5ax/` |
| Phase 5BC | **30/30** | **2/2** | `browser-5bc/` |
| Phase 5AA 直接旧回归 | **56/56** | **4/4** | `browser-5aa/` |
| Phase 5BB | **93/93** | **2/2** | `browser-5bb/` |
| Phase 5AY 直接旧回归 | **82/82** | **2/2** | `browser-5ay/` |

重型浏览器最多两路：lane A 依次执行 5BA→5AX→5BC→5AA，lane B 执行 5BB→5AY；两个 exitcode 均为 0。本轮最终集成没有出现需要隔离复跑的资源争用失败，也没有修改断言或 timeout 来消除资源问题。机器证据为 `integration/batch5/evidence.json`，汇总按各报告真实 schema 检查 `passed/assertions/failed/failure` 与媒体 `browserPass/pass`。

## 基线证据与旧测试修复

5BA 初版在 worker 输出中通过，但干净输出会因 before 文件不存在而在 after 断言前退出。原会话将未修改基线产生的真实报告和上海 CSV 原样固定为：

- `tests/fixtures/phase5ba-before-report.json`，4,156 bytes，SHA-256 `7167141bb307c97cf2da209366954e57ab67cdfd9c1358d197774724667d63d3`；
- `tests/fixtures/phase5ba-before-shanghai.csv`，471 bytes，SHA-256 `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b`。

只有当前输出 `ENOENT` 时才复制这些字节；首个 after 断言强制原始 baseline、两份 SHA、8/8、CSV BOM/长度，全部 after 功能与 CSV 字节断言仍实际执行。真实 CSV 的 CRLF 未被改写；集成 whitespace 检查使用命令级 `cr-at-eol`，初次通用检查日志原样保留。

5BC 初跑旧 Phase5AA 为 36/37，未修改的 archived baseline 也以相同 `1551/1693` 几何失败，证明是旧 fixture 固定 wheel 输入不足，而非新功能回拉。原会话只修正 `phase5aa_acceptance.mjs`：读取实际剩余滚动距离，发送真实 `1342px` wheel，等待到达实际底部，再保留并加强 intervention/active/afterAsync 底部断言。改动树和打上同一测试补丁的原始基线均为 **56/56 + 4/4**；原始红报告仍保留。没有修改共享 production navigation。

## 明确限制与后续必交付

本批不冒称 Explorer brush/only-selection/图表导出、单事件定位、灾害损失/死亡/风险、人口增长、失业率、城市行业、兼容人均 GDP 分母、完整 Almanac、全国土地覆盖、公开地图合规、非 Chromium、真实屏幕阅读器、完整设备矩阵、完整离线重建或远程 GitHub Actions 已完成。CI 已本地注册并实际运行等价命令，但本批没有 push，因此不冒称远程 CI 已运行。

用户指定的最终展示仍必须完成：从同一最终 HEAD 制作约 2–3 分钟中文 1080p 长介绍视频、16–24 张有信息差异的 quality-90 JPEG，更新 Git Gallery/README，并在私有 Release 上传后通过 Asset API 回读 SHA 和完整解码。该媒体交付不因本批功能验收通过而被省略。

详细实现和样本见 [5BA](PHASE5BA_REPORT.md)、[5BB](PHASE5BB_REPORT.md)、[5BC](PHASE5BC_REPORT.md)。
