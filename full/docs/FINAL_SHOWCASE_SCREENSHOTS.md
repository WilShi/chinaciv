# ChinaCiv 最终展示截图与独立图片审计

状态：**20 张最终 quality=90 JPEG 已完成，独立 Chromium 进程审计 211/211 通过。**

- 分支：`parallel/final-showcase-screens`
- 最终产品 HEAD / `sourceHead`：`3cf113e66a8ec4422b512343e272d47b43592529`
- 启动时使用完整 `git rev-parse HEAD` 核对该值；后续本地提交只增加本报告、两套取证脚本和最终展示素材，不改变产品输入。
- 浏览器：已安装 Chromium `149.0.7827.55`；桌面主要为 1440×900、DPR 1，移动图为真实 390×844、DPR 1。
- Git 展示目录：`docs/media/showcase/`，共 20 张 JPEG 与 `manifest.json`；JPEG 合计 **5,774,488 bytes**，最大单图 417,308 bytes。
- `manifest.json` SHA-256：`11d3dbb04fbc569bdd052d71afaf4156f39040f396aebc4598c1f74add330b90`。

每张图的实际最终 URL、URL hash 及 URL SHA、场景说明、可见关键文本及其图像 bounds、viewport/clip/尺寸、bytes、quality、SHA-256、UI hash、主图/小地图/相关 Canvas hash、相机、选择、章节、console/page error、失败请求、非预期外网请求和双截图 SHA 均在 `docs/media/showcase/manifest.json` 的对应 `scenes[]` 项中。本地 HTTP 端口是临时审计端口，不是公开部署地址。

## 最终图片清单

| 场景 ID | 文件 | 尺寸 | bytes | SHA-256 |
|---|---|---:|---:|---|
| national-search | `01-national-search.jpg` | 1440×900 | 319,040 | `5f61ec16dd031c026f5f8cce4ddf733846dc6588915446603d4242c05f36a13c` |
| lens-band | `02-lens-band.jpg` | 1440×900 | 307,355 | `6ca597e407a30d59bcb90a964c9e6196f9212b2b46472c43aed66e68c99b7683` |
| worldcover-valid | `03-worldcover-valid.jpg` | 1440×900 | 364,850 | `acfe434a917cc19c5ae01c83c38121b80998dab2b6dce4828fa5e3e6f4d875a2` |
| worldcover-null | `04-worldcover-null.jpg` | 1440×900 | 237,635 | `69dccde7a4b63c38d295420ae3c5958c07fbc85fef8a4ed18baf6df33ef43527` |
| resources-map | `05-resources-map.jpg` | 1440×900 | 302,045 | `ece5c08b6f651cbe9a7dd9611985154eed473a86df873d12151a43654c41c136` |
| city-resources | `06-city-resources.jpg` | 1440×900 | 417,308 | `fc422c9b4c20c2c6d15bec27ed30bbdce1c74b2265074d372be66d6fce30c3f3` |
| city-compare | `07-city-compare.jpg` | 1440×900 | 400,164 | `baf9a54ae7958390d1d8744b1824a6fe9e9709b83492b6e25411c5249e77193a` |
| city-citizens-census | `08-city-citizens-census.jpg` | 1440×900 | 402,914 | `3732c15dd2d53b8294fb66d19e3b98d6b49ab356a9a0a45f33b5c53e81eddd3a` |
| city-citizens-null | `09-city-citizens-null.jpg` | 1440×900 | 281,642 | `48bd26241b86b9b3913595a6049e89e2207f5bc6144844af223d85a742ca3841` |
| explorer-filter-table | `10-explorer-filter-table.jpg` | 1440×900 | 367,642 | `1fd9c4b658d2a8f37636ee4581eadc7a424b5fe5fe4e29a4ff44b5c478a7b812` |
| explorer-scatter | `11-explorer-scatter.jpg` | 1440×900 | 378,338 | `8766a332eae7f8154c75ede9470d35c709a4379d617566699e2424b9bf967930` |
| explorer-counties-csv | `12-explorer-counties-csv.jpg` | 1440×900 | 383,254 | `df4f3ed50a5863d2200cae298558ca9b89f9a3aca9e34bd299c6de33bae5d7e1` |
| almanac-yields | `13-almanac-yields.jpg` | 1440×900 | 179,746 | `8973b56829ca7eaedcce8b69e2ad077197cbaa54f97b8218fbd7dd60ab40c94b` |
| almanac-events | `14-almanac-events.jpg` | 1440×900 | 168,111 | `377647ae44cb572f12857b2fcd85173ccff3eabe01c92725dc708cd0d01d7bcd` |
| almanac-facilities | `15-almanac-facilities.jpg` | 1440×900 | 181,922 | `418d0802d5ce6f067dff9c698bed5d20f126932e2080854b682989325e354927` |
| china-report-advisor | `16-china-report-advisor.jpg` | 1440×900 | 289,741 | `6c668638457e14fd04a90c9d32aafe815bd7982f9d641ebcfef1fa48f7317192` |
| share-download | `17-share-download.jpg` | 1440×900 | 403,354 | `468431cb098b87a508552e9cd32d611aedc67d77f93dc93b647ed01ccf65b299` |
| mobile-navigation | `18-mobile-navigation.jpg` | 390×844 | 101,654 | `e6b6e056f88b78deb487dca13c71174d7c0f48af0dcd0d993856dba2ca23ccf0` |
| art-gallery | `19-art-gallery.jpg` | 1408×837 | 137,474 | `9fe2f4545fb5f53b14807f15c1f6d98ce180b3558a1b2dc4fa64e5e7687c541a` |
| performance-diagnostics | `20-performance-diagnostics.jpg` | 1440×900 | 150,299 | `858582dfe536fa7283b332702bbc54fd5b80395e277af3156dfba05830afe3b9` |

场景覆盖：全国导航与中英文搜索；GDP 透镜和 band；南京 35,721 个 WorldCover 有效样本与台湾真实 null tooltip；Energy 资源过滤和地图联动；City View Resources、Compare、Citizens 省级普查精确 read-out 及上海真实 null；Explorer 过滤/表格、真实 X/Y+大小/颜色散点、2,819 县级全集与实际 CSV；Almanac 核心指标、事件和设施；全国报告及实际打开的相关 Advisor；真实分享/PNG 下载；390×844 触控导航与南京 320100 几何；真实生产城市 Banners 画廊和画廊实测性能状态。

## 取证与独立审计

### Capture 门槛

`full/tests/final_showcase_capture.mjs` 只使用真实 URL、原生点击/键盘/触控、实际下载事件及已有 `window.__app` 调试入口。没有注入假记录、替换生产响应、下载数据/浏览器或修改应用源码。县级 CSV 实际检查 BOM、文件名和 2,819 条记录；分享 PNG 实际检查 1600×900 IHDR，独立复验的 PNG 为 2,560,770 bytes 且 SHA 一致。

每个场景等待异步数据、字体、相机、动画及最终重绘稳定；同一最终状态双 JPEG 必须字节一致，关键文本必须位于实际裁剪区域。20 个场景及全部网络/生产输入断言通过前，最终 JPEG 只保存在内存中，不写成功素材。17 份生产 JSON 采集前后 SHA-256 完全一致。

Banners 图使用有界裁剪：只隐藏 sticky header 和无关画廊区，请求的 Banners 区及其 Canvas 不改内容。性能图来自现有 `dev/art.html` 的真实 `Rendered` 状态，不虚构主应用性能 HUD。

### 独立 Chromium 审计

`full/tests/final_showcase_images_audit.mjs` 在不同 Node/Chromium 进程中重新读取磁盘文件。最终 capture Chromium browser PID 为 **38231**，独立 audit browser PID 为 **52265**。

- 20/20：bytes、SOI/EOI JPEG 签名、SHA-256、尺寸和文件大小门槛通过。
- 20/20：Chromium `Image.decode` 与 Canvas RGBA readback 通过；检查非空、非均匀、颜色数、亮度范围/方差、完整像素 SHA 和关键文本区域墨迹。
- 20 个完整像素 hash、20 个 manifest UI hash、20 个独立场景指纹均不同；190/190 场景对有解码像素差异，最小 40×25 RGB 网格平均差为 **2.471333**。
- 独立重启本地 HTTP 并重新操作 20 个场景，重新断言可见关键文本、URL hash、相机、选择、章节、console/page error、失败请求和外网请求。
- **18 个场景**跨进程重渲染 JPEG 字节完全一致。
- `almanac-events` 的跨进程 JPEG 未字节一致，但规范化 UI hash、场景证据、所有 Canvas hash 和最终状态完全一致，40×25 RGB 网格平均差为 **0**，关键文本区域审计通过；未把它写成字节一致。
- `performance-diagnostics` 的真实绘制毫秒数会变化，采用独立 DOM 正则、关键文本墨迹和像素网格容差，实测网格平均差约 **0.000667**。其余容差场景要求网格差严格小于 0.75。
- 临时 `127.0.0.1` origin 只做端口规范化；pathname、hash 和产品状态不规范化或忽略。

最终结果：**211/211 assertions，0 failed**。审计没有使用 OCR；关键文本证据来自独立实时 DOM、精确语义状态、解码文本区域以及精确或严格容差的图像复现。

通过后才复制到 Git。`git-delivery-sha.json` 再次逐文件执行源/目标 `Buffer.equals`、bytes 和 SHA-256 检查，20 张 JPEG 与 manifest 全部相同。

## 实际命令

以下命令均在本 worktree 执行；`OUT` 仅用于下面展示，实际运行时使用了完整隔离路径。

```bash
cd /home/node/.openclaw/workspace/projects/chinaciv-final-screens/full
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens \
  node tests/final_showcase_capture.mjs

node tests/final_showcase_images_audit.mjs \
  /home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens \
  /home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens/independent-audit.json

npm run check:js
npm run test:js
npm run test:http
python3 -m pipeline check

cd /home/node/.openclaw/workspace/projects/chinaciv-final-screens
python3 -m unittest tests.test_pipeline -v
mkdir -p docs/media/showcase
cp /home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens/*.jpg \
  /home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens/manifest.json \
  docs/media/showcase/
node --input-type=module  # 源/Git Buffer.equals、bytes、SHA-256；结果写入 git-delivery-sha.json

git diff --exit-code 3cf113e66a8ec4422b512343e272d47b43592529 -- full/web/data data reference
git diff --check
```

## 回归、输入和文件大小

| 检查 | 实际结果 |
|---|---|
| Capture | 20/20 场景，20 张 quality=90 JPEG，双截图字节一致 |
| 独立媒体/状态审计 | **211/211 PASS** |
| Git 复制后 SHA 复验 | 20 JPEG + manifest PASS |
| `npm run check:js` | 277/277 files PASS |
| `npm run test:js` | 267/267 PASS |
| `npm run test:http` | 129/129 HTTP 200 |
| 根 `python3 -m unittest tests.test_pipeline -v` | 15/15 PASS |
| full `python3 -m pipeline check` | 12 PASS / 0 WARN / 7 SKIP / 0 FAIL；SKIP 均为当前干净工作树明确的 `INPUT_MISSING` |
| 生产/受保护输入 | `full/web/data`、根 `data/`、`reference/` 相对固定产品 HEAD 无差异；17 份生产 JSON 前后 SHA 相同 |
| 文件大小 | 20 JPEG 合计 5,774,488 bytes；Git 目录约 5.7 MB |
| 磁盘 | 最终检查可用约 25 GB；未发生 ENOSPC |
| `git diff --check` | PASS |

## 证据路径

隔离证据根目录：`/home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/screens/`。

- `capture.log`、`capture-report.json`：最终采集与 20/20 结果。
- `manifest.json`：每图完整 URL/UI/Canvas/网络/双截图取证。
- `independent-audit.json`、`independent-audit.log`：最终 211/211 独立审计。
- `git-delivery-sha.json`：复制后逐文件字节和 SHA 复验。
- `check-js-final.log`、`test-js.log`、`test-http.log`、`test-root-pipeline.log`、`pipeline-check.log`：回归结果。
- `capture-failure-*.json`、`independent-audit-failure-*.json/log`：开发过程中的真实失败证据均保留；最终通过报告没有覆盖或改写这些历史失败。

## 明确限制

本次只证明同一固定产品 HEAD 的真实本地应用、生产 JSON、Chromium 画面和上述媒体/状态审计通过。不能据此声称：

- 公开地图或标准地图合规已经完成；
- 私有 GitHub 仓库可匿名访问，或已经 push/部署；
- 长介绍视频、Release、Release Asset 回读或远程 CI 已完成；
- 非 Chromium、完整设备矩阵、真实屏幕阅读器或 OCR 文本识别已经验收；
- 画廊合成样例成为中国生产统计；画廊除 Banners 外的合成语义仍按原界面明确保留；
- ChinaCiv 已成为完整回合制游戏。

共享 README、Gallery、Release 和视频由 integrator/后续任务处理，本工作树没有越权修改、push、deploy 或创建 Release。
