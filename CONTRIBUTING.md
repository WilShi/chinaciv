# 参与 ChinaCiv

感谢改进 ChinaCiv。项目欢迎缺陷修复、真实数据来源、测试、文档、可访问性与视觉改进。所有贡献都应遵守 [行为准则](CODE_OF_CONDUCT.md)，并保持项目最基本的原则：**能验证的才展示，缺失的保持未知。**

## 开始之前

- 搜索现有 [Issues](https://github.com/WilShi/chinaciv/issues) 和 [Pull Requests](https://github.com/WilShi/chinaciv/pulls)，避免重复工作。
- 小型、明确的修复可以直接提交 PR；新数据体系、重大交互或许可变化建议先开 Issue 讨论。
- 功能问题、功能建议和数据问题分别使用对应模板。安全漏洞请改用 [私密安全报告流程](SECURITY.md)，不要公开敏感细节。
- 确认你有权提交代码、图片、数据和其他材料。公开可读不等于允许再分发。

## Fork 与分支

标准流程是 **fork → feature branch → focused 测试 → 适用时真实浏览器 → PR → 维护者审查与 CI**。

1. 在 GitHub 上 Fork `WilShi/chinaciv`。
2. 克隆自己的 Fork，并从最新默认分支建立聚焦的功能分支：

```bash
git clone https://github.com/YOUR_USERNAME/chinaciv.git
cd chinaciv
git switch -c fix/short-description
```

3. 一个 PR 只处理一个可审查的问题。不要把无关格式化、生产数据重建、媒体替换或生成产物混入功能修复。
4. 不要提交凭据、令牌、私钥、个人信息、大型原始 TIFF、官方来源 JPG、本地缓存、`node_modules` 或测试输出。

## 开发与验证

运行静态应用只需要 Python 3.11+：

```bash
cd full
python3 -m pipeline serve --port 8765
```

开发依赖、缓存和重建说明见 [开发文档](docs/DEVELOPMENT.md)。提交前至少完成：

1. **Focused 测试：**运行覆盖改动的现有测试；只有项目已有测试体系中的新行为才增加对应测试。
2. **相关回归：**按改动范围运行根 MVP、JavaScript、HTTP、数据契约或公开文档测试，不要只检查文件能导入。
3. **真实浏览器：**UI、Canvas、URL、下载、触控或可访问性改动必须用真实 Chromium 操作验证，覆盖直接加载、Reload 和相关 Back/Forward；移动改动还应覆盖 390×844。
4. **数据确定性：**数据管道改动需要从固定输入重建，比较输出与哈希，并说明任何有意变化。
5. **文档：**更新与行为不符的说明、来源、年份、单位、限制和测试命令。

常用命令：

```bash
# 仓库根目录
python3 -m unittest discover -s tests -v
python3 -m unittest tests.test_public_docs -v
git diff --check

# full/
python3 -m unittest discover -s tests -v
python3 -m pipeline check
npm run test:js
npm run check:js
npm run test:http
npm run test:browser:phase5ac
```

干净检出中的 `INPUT_MISSING` SKIP 是显式的输入门，不是完整通过，也不是可以忽略的失败。命令选择、浏览器安装和输出目录见 [测试文档](docs/TESTING.md)。

## 数据贡献的额外要求

数据 PR 必须在描述中提供：

- 原始来源名称、规范 URL、发布者与获取时间；
- 参考年份、出版年份、地理层级、单位、估计/修订状态；
- 许可或使用条款，以及是否允许所需的使用与再分发；
- 固定输入的字节数、SHA-256 和不可变保存方式；
- `null`、真实 0、未覆盖、未映射、不适用和估计值的语义；
- 从固定输入到生产 JSON 的确定性重建命令与结果；
- 行政区/Natural Earth 连接依据、人工复核和已知缺口。

不得把缺失值填成 0，不得把省级值冒充城市值，不得根据名称猜测坐标或行政归属，不得伪造数据、来源、测试、审核状态或许可。完整规则见 [数据治理](docs/DATA_GOVERNANCE.md)。

## 提交 Pull Request

- 使用清晰标题，说明行为变化而非只写“update”。
- 填写 PR 模板中的所有适用部分，链接相关 Issue。
- 列出实际运行的命令和结果；未运行的检查明确写“未运行”及原因，不能复制历史结果冒充本次验证。
- UI 改动附上真实前后截图或录屏，并注明浏览器、视口与测试提交。
- 数据改动附出来源和重建证据；不要只提交无法追溯的生产 JSON。
- 保持分支可审查，回应审查意见时说明修改与复测范围。

**维护者审查通过且所需 CI 通过后才会合并。** 维护者可能要求缩小范围、补充测试、修正来源或拒绝无法满足数据/许可边界的贡献。提交 PR 不代表自动合入，也不代表项目认可第三方数据权利或地图合规。

## 审查标准

审查重点关注：

- 行为是否与说明一致，是否引入无关变化；
- 真实 0、`null`、空态、失败态与异步生命周期是否保持；
- 搜索、深链、历史、键盘、触控和下载等既有契约是否保留；
- 数据是否可复核、可重建、单位与年份是否准确；
- 测试是否实际执行目标行为，失败是否被诚实保留；
- 许可、署名、隐私、安全和地图部署边界是否清楚。
