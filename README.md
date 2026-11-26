# ChinaCiv / 中华方略图

一个离线、静态、中文的中国数据地图 MVP。它受 USACIV 的策略地图视觉启发，但**是数据可视化，不是完整回合制游戏**：没有战斗、顾问、资源模拟或实时指标。

主图提供省级 2024 年修订 GDP、2020 年普查人口、主要城市 Natural Earth 估计人口和中性地理四种透镜；支持平移、缩放、重置、中英文搜索、省份/城市详情、来源与方法对话框。香港、澳门、台湾在这两个经济数据集中保持 `null`，灰色表示缺失或未覆盖，绝不当作 0。

## 运行

浏览器端无框架、无 npm、无构建步骤、无 API key，也不请求任何运行时外部服务。生成数据已包含在 `web/data/`。

```bash
python3 -m pipeline serve --port 8765
```

打开 <http://127.0.0.1:8765>。停止服务请按 `Ctrl-C`。也可使用任意静态 HTTP 服务器托管 `web/`；不要用 `file://` 直接打开，因为浏览器会限制 ES module / fetch。

快捷键：`/` 聚焦搜索，`+` / `-` 缩放，`0` 重置，`?` 打开来源与方法，`Esc` 关闭详情或对话框。触屏支持拖动和双指缩放。

## 从缓存重建

要求 Python 3.11+ 和 pandas 3.0.6（仅重建/完整测试使用；浏览器无依赖）。管道只读取 `data/raw/`，不联网、不修改原始文件。

```bash
python3 -m pipeline build
python3 -m pipeline check
```

默认选择 80 座城市、生成标称半径 25 km 的六边形中心。可显式调整：

```bash
python3 -m pipeline build --hex-size 30 --cities 80
```

城市数量允许 60–100。自定义参数会改变生成数据；验收结果对应默认 25 km / 80 城市配置。

输出：

- `data/interim/province_economy.csv`：34 个省级区域的规范化经济数据；未覆盖单元格为空。
- `web/data/provinces.json`：34 个省级命名要素及 `100000_JD`，含投影几何、名称映射、GDP、人口与来源 ID。
- `web/data/cities.json`：80 个 Natural Earth 中国城市点，保留全部源属性、经纬度与估计人口。
- `web/data/hexes.json`：唯一 ID 的离线六边形中心及其省级关联。
- `web/data/sources.json`：来源 URL、缓存文件、SHA-256、年份、口径与方法。

JSON 不写入生成时间戳；规范化换行、键顺序、要素排序和浮点量化均固定，因此同一缓存与参数的两次构建逐字节一致。

## 测试与验证

```bash
python3 -m unittest discover -s tests -v
node --check web/js/app.js
node --check web/js/map.js
node --check web/js/lenses.js
node --check web/js/format.js
python3 tests/http_smoke.py
```

测试覆盖 34+1 几何要素、几何顶点保留、31 个大陆经济单元、指定 GDP/人口抽查、单位与年份、缺失非零规则、城市字段/坐标/唯一 ID、六边形关联、严格 JSON、原始文件 SHA-256、投影/多边形/网格函数，以及临时目录内两次完整构建的字节级确定性。HTTP 脚本绑定随机本地端口，实际请求页面、JavaScript、CSS 和全部 JSON，然后关闭服务。

手动检查确定性可连续执行两次并比较摘要：

```bash
python3 -m pipeline build && sha256sum web/data/*.json data/interim/province_economy.csv
python3 -m pipeline build && sha256sum web/data/*.json data/interim/province_economy.csv
```

## 数据口径与方法

- **省级映射**：`pipeline/mapping.py` 是唯一、显式审核的英文名—DataV adcode—中文名映射，覆盖 34 个省级区域。`100000_JD` 是南海边界几何，不是省份，不生成普通省份面板或六边形。
- **GDP**：pandas `read_html` 的表索引 3，列 `2024(r)`，单位为**百万 CNY**。GDP 页面是 Wikipedia 二手汇编，原始发布为国家统计局（NBS）；它不是 NBS API，也未混用 2025(p) 临时值。
- **人口**：表索引 5，列 `2020 [6]`，为 2020 年普查人口。GDP 与人口年份不同，不计算 2024/2020 跨年份人均 GDP。
- **城市**：筛选 `adm0name == "China"` 的约 400 个点，按源名称及一级行政区去重，再按 `pop_max` 降序、`scalerank` 和 Natural Earth ID 确定性选取前 80。中文名采用显式 Natural Earth ID 映射，未映射项保留英文源名。源名称或行政区字段中的问题不会被静默修正。
- **投影**：中国 Albers 等积圆锥投影，球半径 6371.0088 km，中央经线 105°E、原点 35°N、标准纬线 25°N / 47°N。浏览器与管道共用公里世界坐标；插图比例尺独立。
- **几何**：保留所有源 feature、polygon、ring 和顶点，不删除节点；投影坐标四舍五入至 0.01 km（约 10 m）。完全位于 18°N 以南的多边形及 `100000_JD` 在独立南海插图中绘制，避免远海几何压缩大陆主图。
- **六边形**：尖顶六边形，标称尺寸是中心到顶点的半径 `r`（默认 25 km；正六边形中也等于边长），不是直径或屏幕像素。行距 `1.5r`，列距 `sqrt(3)r`，完整单元名义面积 `3√3r²/2`，默认约 1623.80 km²。只按中心点做点在面内关联；单元不沿省界裁切，不能据此精确计算面积。等积投影减少但不能消除离散中心采样误差。
- **颜色**：GDP、人口及城市透镜使用所选记录的五分位分组；灰色是缺失/未覆盖。色阶用于同数据集内部比较，不表示跨年份增长或实时变化。

## 限制

1. 经济 MVP 只覆盖 31 个大陆省级单元；香港、澳门、台湾即使原二手表含部分数值，也按任务范围保留为 `null`。
2. Natural Earth `pop_max` 的都市定义与年份不一，不是当前官方城市人口，更不是 2026 年统计；80 城只是人口/等级筛选子集，并非完整城市名录。源数据可能存在拼写、位置或行政区字段误差。
3. 经济数据来自缓存的 Wikipedia 二手汇编，不是直接从 NBS 接口取得；本 MVP 不提供官方更新、历史时间轴或人均指标。
4. DataV 几何仅用于技术演示，不是官方测绘边界。公开生产部署必须换用经批准的标准地图数据并完成适用的中国地图审核/合规步骤。
5. 六边形是省界内的采样中心，不是精确土地覆盖或行政面积；小岛可能没有中心落入，边界附近存在采样归属近似。南海插图为独立比例尺。
6. 应用为静态桌面/移动浏览器 MVP；未提供账号、后端、数据编辑、游戏机制或公开部署配置。

## 致谢

原创精简实现，视觉与产品思路受 [USACIV](https://karpathy.ai/usaciv)（Andrej Karpathy，MIT）启发。参考许可原样保留在 `reference/usaciv-LICENSE`，应用内许可副本为 `web/LICENSE-USACIV.txt`。感谢阿里云 DataV.GeoAtlas、Natural Earth（公共领域）、国家统计局以及公开二手经济表的整理者。各数据权利与限制仍归原来源所有。
