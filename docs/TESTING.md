# ChinaCiv 测试与验收

测试必须证明目标行为真实工作，而不是只验证导入、文件存在或自报状态。本页列出可复现命令和结果解释；历史报告中的数字不自动代表当前提交或远程 CI。

## 快速检查

从仓库根目录：

```bash
python3 -m unittest tests.test_public_docs -v
python3 -m unittest discover -s tests -v
python3 tests/http_smoke.py
git diff --check
```

`tests.test_public_docs` 检查公开首页和社区文件的必需章节、公开 clone、贡献/PR/许可/数据边界、最终 Release 目标、真实展示图片子集、本地 Markdown 链接/图片目标，以及内部工作区路径和常见凭据泄漏。它不联网验证 GitHub 链接，也不证明 Release 已发布或仓库可见性已经改变。

## 完整应用的 Python、JS 与 HTTP

```bash
cd full
python3 -m pip install -e '.[dev]'
npm ci --include=dev

python3 -m unittest discover -s tests -v
python3 -m pipeline check
npm run test:js
npm run check:js
npm run test:http
```

- Python 测试覆盖来源、转换、几何、单位、数据契约和确定性。
- `pipeline check` 检查生产 JSON 契约；结构性或语义性错误仍是失败。
- `npm run test:js` 执行 Node 单元测试和 MP4 muxer 组件检查，不代替真实浏览器。
- `check:js` 检查 JavaScript/MJS 语法；`test:http` 通过静态 HTTP 请求验证页面、模块和 JSON。

## `INPUT_MISSING` 的准确含义

干净 Git 检出没有 ignored interim、大型 WorldCover TIFF、官方 NBS/普查 JPG 或恢复后的 Release 媒体时，依赖这些输入的测试应以明确的 `INPUT_MISSING` 原因 SKIP。

这意味着：

- 未安装的完整来源环境没有被伪称为完整通过；
- 不依赖大型输入的生产 JSON、核心结构和文档测试仍应实际运行；
- 必需生产文件缺失、JSON 损坏、单位/数值错误不能借 SKIP 隐藏；
- `pipeline check` 的 SKIP 数量与 unittest 的 SKIP 数量是不同统计，不应混用；
- 不得创建零字节文件、伪造图片或复制无关数据来绕过输入门。

完整本地缓存环境中的结果与干净检出结果应分开报告，并注明命令、提交和输入范围。

## 真实 Chromium 验收

安装锁定依赖和浏览器：

```bash
cd full
npm ci --include=dev
npx playwright install chromium
```

CI 或缺少系统库的 Linux 环境使用：

```bash
npx playwright install --with-deps chromium
```

基础共享浏览器验收：

```bash
npm run test:browser:phase5ac
```

根据改动选择对应 focused lane，例如：

```bash
npm run test:browser:phase5ab  # 搜索与实体导航
npm run test:browser:phase5ad  # 分享、剪贴板与 PNG 下载
npm run test:browser:phase5af  # 深链、Reload 与历史
npm run test:browser:phase5ag  # 移动、键盘与 reduced-motion
npm run test:browser:phase5ao  # City View Resources
npm run test:browser:phase5as  # City View Compare
npm run test:browser:phase5ba  # Explorer 散点大小/颜色
npm run test:browser:phase5bc  # City View Citizens
npm run test:browser:phase6c   # 网络、产品接缝与移动预览
```

`full/package.json` 和 `.github/workflows/ci.yml` 是完整命令清单。不要用“运行了另一条 lane”替代覆盖本次改动的测试。

### 浏览器测试应证明什么

适用时覆盖：

- 真实 HTTP 加载、无意外控制台错误和失败必需请求；
- Canvas/小地图实际像素变化，而非只检查 DOM；
- 鼠标、键盘、焦点恢复及 390×844 触控；
- 直接深链、Reload、Back/Forward、异步旧响应隔离；
- 真实 0、负数、`null`、空态、404、500、坏 JSON 和网络失败；
- 实际 CSV/PNG 下载内容、文件名、字节和安全转义；
- 生产 JSON、来源、年份、单位和估计语义没有因 UI 改动而改变。

截图是证据而不是断言替代品。需要 JPEG 审计的 lane 应在全部行为断言后生成图片，再独立解码并核对尺寸、哈希和最终帧。

## 数据与确定性

已有完整固定缓存时：

```bash
cd full
python3 -m pipeline all --offline
python3 -m pipeline check
```

确定性测试分为两层，不能混写：

- 根快速套件中的 `tests.test_pipeline.DeterminismTests.test_two_complete_builds_are_byte_identical` 在 `tests/` 下的临时目录中，使用已跟踪的根 `data/raw/` 输入直接调用根 `build_all` 两次，比较 4 个 MVP JSON 和 `province_economy.csv` 的字节。它不运行 `full` 的 `python3 -m pipeline all --offline`，也不需要完整来源缓存。可单独复现：

  ```bash
  python3 -m unittest tests.test_pipeline.DeterminismTests.test_two_complete_builds_are_byte_identical -v
  ```

- `full/tests/test_integration.py` 的 `test_deterministic_build_and_raw_immutability` 才是在两个独立临时输出目录中进行完整离线重建，并比较 40 个 JSON 的 SHA-256 及 raw/cache 前后哈希。它由 `requires_full_local_build` 门控；干净检出缺少所需输入时以 `INPUT_MISSING` SKIP，不属于根快速套件。上面“已有完整固定缓存时”列出的完整离线命令是手动重建步骤，不是根 discovery 的隐式步骤。

完整数据 PR 还应保存重建前后相关输出的 SHA-256、解释有意差异，并证明原始缓存和审核输入没有被意外修改。具体来源和元数据要求见 [数据治理](DATA_GOVERNANCE.md)。

打包完整性 focused 检查：

```bash
cd full
npm run test:package:phase5ak
```

## 输出与证据

浏览器和打包产物写入 `CHINACIV_OUT`，默认是当前工作目录的 `./out/`。CI 将其指向运行器的输出目录。不要覆盖已跟踪历史截图或把临时报告误加入提交。

测试报告至少写明：

- 当前提交与改动范围；
- 实际命令、退出码、通过/失败/跳过数量；
- Python、Node、Chromium 等关键版本（适用时）；
- 输入缓存是否完整，任何 `INPUT_MISSING` 的原因；
- 失败日志和后续复跑，不能只保留最后一次绿色结果；
- 未运行的范围与剩余限制。

## 远程 CI

工作流分为 Python、Node 和真实 Chromium jobs，定义在 [ci.yml](../.github/workflows/ci.yml)。Pull Request 必须由维护者审查，并在所需 CI 通过后才会合并。本地等价命令的通过结果不能冒充 GitHub Actions 状态；公开文档专项测试目前随根 MVP unittest 一并执行。
