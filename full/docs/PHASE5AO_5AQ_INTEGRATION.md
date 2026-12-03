# Phase 5AO–5AQ 并行开发主线集成与联合验收

## 集成范围

三个 Kimi Code worker 从同一基线 `77cbeb46cd43845d9255b7d6ddf388a76c3b5b13` 在独立 worktree 完成实现和本地提交，由主线逐一审查后无冲突 cherry-pick：

| 阶段 | worker 原提交 | 主线提交 | 范围 |
| --- | --- | --- | --- |
| 5AO | `c5b79b36dff25290258e4224720da07790b8b6f7` | `5186d48` | City View 精确 footprint/锚点 cell 资源关联、地图双向定位与空态/不可用语义 |
| 5AP | `d138a6d878c8d13b7d6a352cbd36ca52e850da9d` | `8f1b00e` | 7 类/1,905 条生产资源的 Almanac 目录、来源/单位/null/mapped-sum 与 Energy 深链 |
| 5AQ | `3b6d1c9060198af3a65f59222e49d1711a748cb8` | `20c787b` | 98 canonical、35 aliases、未知图标安全 fallback 和完整 SVG/Canvas/DPR 画廊矩阵 |

本集成提交另注册 `package.json` focused/browser 命令和现有 GitHub Actions 步骤，更新根/full README、parity、data contracts，并使 Phase 5AA 的旧资源空态断言与 5AO 的真实南京六条记录对齐。没有删除其他 5AA 场景或放宽可选数据故障断言。

未修改 `web/data/*.json`、raw/cache/reviewed/reference、地图几何、统计值、Release 或根 `docs/DATA_SOURCES_FULL.md`。没有 push、公开部署、新 Release、submodule 或历史重写。

## 主线最终证据

所有命令均在合并后的主工作区运行，输出位于仓库外 `outputs/chinaciv/parallel/integration/`。

### 核心

- `npm run test:js`：**156/156 PASS**，另有 MP4 组件测试成功。
- `npm run check:js`：**220/220 PASS**。
- `npm run test:http`：**118/118 PASS**。
- `python3 -m pipeline check`：**16 PASS / 0 WARN / 0 SKIP / 0 FAIL**。
- 根 `python3 -m unittest discover -s tests -v`：**15/15 PASS**。
- 证据：`core.log` 与 `core.exitcode=0`。

### 新功能与针对性现有浏览器回归

| 套件 | 最终 Chromium 断言 | 独立媒体 | 证据 |
| --- | ---: | ---: | --- |
| Phase 5AO | 27/27 | 2/2 | `city.log`，`city/phase5ao/` |
| Phase 5AP | 49/49 | 2/2 | `isolated/phase5ap.log`，`isolated/phase5ap-out/` |
| Phase 5AQ | 75/75 | 2/2 | `icons.log`，`icons/progress/phase5aq/` |
| Phase 5AA（更新资源契约后） | 56/56 | 4/4 | `phase5aa-updated/test.log`，`phase5aa-updated/out/` |
| Phase 5Z | 62/62 | 4/4 | `city.log`，`city/regression/` |
| Phase 5AM | 40/40 | 4/4 | `almanac.log`，`almanac/progress/phase5am/` |
| 5AN | 50/50 | 4/4 | `almanac.log`，`almanac/progress/phase5an/` |
| Phase 5AJ | 115/115 | 4/4 | `almanac.log`，`almanac/progress/phase5aj/` |
| Phase 5AI | 172/172 | 4/4 | `icons.log`，`icons/progress/phase5ai/` |
| **合计** | **646/646** | **30/30** | 全部最终退出码 0 |

真实浏览器均为本机 Chromium `149.0.7827.55`、真实本地 HTTP 与未修改生产 JSON。地图/画廊断言包含真实像素，不只是 DOM；JPEG 由独立 Chromium 进程解码和核验。

## 并发失败分类与契约修复

首次四组并行总验收保留在原始日志中，没有改写为成功：

- 5AA 首次在 650 ms 延迟 citizens 响应场景读到一个已 ready host，为 30/31；低负载隔离复跑越过该点，随后准确暴露旧断言仍要求南京“没有可靠的城市行政区成员关系”，结果 40/41。
- 5AP 首次在四组浏览器高负载下于 mineral 第二次 Reload 的 Energy 等待超时，27 个已完成断言保留；隔离完整复跑为 **49/49 + 2/2**，无需改生产代码。
- 5AA 仅更新已过期资源语义：南京生产 `cell=8635` 必须保留六条精确相交记录，包括 WRI `wri-WRI1070758` 的 2060 MW 与 MRDS `mrds-10182901` 的 null；无关 citizens/districts 故障不能擦除或伪造资源关联。更新后 **56/56 + 4/4**。

这说明并发开发减少了实现等待时间，但重型浏览器总验收需要控制并发；不以高负载超时作为放宽产品断言的理由。

## 边界

本报告只覆盖上表列出的核心、功能和回归范围，不冒称所有历史浏览器阶段、完整离线重建、非 Chromium、真实屏幕阅读器、完整 Almanac、全国 WorldCover、公开地图合规、公开部署或远程 GitHub Actions 已完成。私有远程同步仍受既有 PAT `workflow` scope 阻塞；本轮未重试 push。
