# DataV / GeoAtlas / AMap 当前权利证据

- 固定基线：`fc6a39de3373a0aa0b95e0336412b755198f5fae`。
- 对应总清单类别：`datav-province-admin-city-geometry`。
- 本轮检索窗口：**2026-12-05T13:00:00Z 至 2026-12-05T13:04:49Z（UTC）**。
- 当前结论：**BLOCK；类别不变**。本轮没有取得任何当前 DataV/GeoAtlas 或 AMap 官方条款正文，也没有取得针对本项目的书面再发布授权。
- 机读证据：`outputs/chinaciv/publication/fanout/datav-rights/evidence.json`。该路径是仓库外证据包位置，不是公开下载链接。

本报告是项目证据盘点，**不构成法律意见，不宣称标准地图合规，也不构成公开部署或再发布放行**。DataV 几何不是获批标准地图；公开可读、接口可访问、源码 MIT、哈希固定、技术测试通过或用户确认视频，都不能替代第三方权利依据。

## 1. 范围与证据规则

本轮只补足当前第一手条款的检索记录，并重述其对不同材料形态的证据缺口；不重复已完成的冻结 GeoJSON 字段审计。此前研究报告 F1 仅证明所审冻结响应的结构及未见内嵌权利字段，不能证明当前服务条款，更不能提供外部授权。

采用以下保守规则：

1. 搜索摘要、AI 摘要、失败信息和本项目 NOTICE 都不是出版方授权。
2. 只有实际取得、能够确定出版方与适用范围的当前官方条款，或明确的书面授权，才可能支持缩小 BLOCK 范围；还必须逐条覆盖具体材料与公开再发布方式。
3. 检索失败不等于出版方拒绝授权，但也不构成任何许可。没有明确适用授权时保持 **BLOCK**，而不是用 REVIEW 掩盖缺少授权的事实。
4. 数据再发布、公开源码/Release、公开地图部署是不同决定；即便以后取得数据许可，也仍须单独处理适用的标准地图与地图审核要求。

## 2. 当前官方来源检索台账

下表记录精确候选 URL 和实际失败类型。**所有来源的条款短引文均为“无”**，因为没有响应正文可引；不得把本表中的搜索查询或错误描述当作条款引文。

| 出版方 / 候选官方 URL | 有依据的少量尝试 | 检索结果与失败类型 | 条款短引文 | 适用 / 不适用范围 |
| --- | --- | --- | --- | --- |
| Alibaba Cloud DataV/GeoAtlas — `https://datav.aliyun.com/portal/school/atlas/area_selector` | `web_search` 查询 `site:datav.aliyun.com GeoAtlas 区域选择器 仅供学习交流使用 条款`；`web_fetch` 上述 URL；`tavily_search` 限定 `datav.aliyun.com`/`aliyun.com`；`tavily_extract` 上述 URL | 搜索为 `provider_error`；直接抓取为 `private/internal/special-use IP address` 防护阻断；Tavily 搜索/提取在 TLS 建立前 `ECONNRESET` | 无 | 目标是当前 GeoAtlas 区域选择器及其可能显示的使用条件。未取得正文，因此既不能证明它包含授权，也不能证明它不包含授权；不覆盖任何 raw、派生或媒体放行。 |
| AMap — `https://lbs.amap.com/home/legal/` | `web_search` 查询 `site:lbs.amap.com 高德地图 开放平台 服务条款 数据 复制 修改 发布`；`web_fetch` 上述 URL；`tavily_search` 限定 `lbs.amap.com`/`amap.com`；`tavily_extract` 上述 URL | 搜索为 `provider_error`；直接抓取为地址防护阻断；Tavily 搜索/提取为 TLS `ECONNRESET` | 无 | 目标是当前高德开放平台法律/服务条款及其对数据复制、修改、公开再发布的约束。未建立 AMap 与每个 DataV 字段/几何的具体权利链，也未取得任何可适用条款。 |
| Alibaba Cloud 通用条款候选（适用性未核验）— `https://terms.alicdn.com/legal-agreement/terms/suit_bu1_alibaba_cloud/suit_bu1_alibaba_cloud202107091605_49213.html` | 一次 `web_fetch` | 地址防护阻断 | 无 | 即使以后取得，也须先证明该通用协议确实适用于 GeoAtlas 响应，再判断其是否覆盖公开再发布；不能由域名或“阿里云”名称推定适用。 |

这些失败具有通用连接/防护特征，不应被描述成特定网站拒绝访问。按照任务边界未使用浏览器，未绕过地址防护，未登录账户，未联系出版方，也未进行任何外部写操作。

### 已有本地文字的正确边界

本项目 `NOTICE` 当前写有 **“仅供学习交流使用”**，并将其描述为 DataV 条款内容。该句只是本项目已有的二手转述；本轮没有独立刷新其官方原文、上下文、版本或适用对象。因此它不能被扩大解释为公开再发布许可，也不能据此推定禁止范围之外均已获准。

## 3. 按材料形态的证据判断

这里的 **BLOCK** 表示“当前证据包没有足够依据支持公开再发布”，不是法院式侵权结论，也不是对私人技术演示是否可用的判断。

| 材料形态 | 代表性材料 | 判断 | 当前依据与未覆盖范围 | 缩小 BLOCK 所需具体证据 |
| --- | --- | --- | --- | --- |
| raw GeoJSON | `data/raw/china_provinces.geojson`、`full/data/cache/datav_admin_geometry/*.json`、`full/data/cache/datav_cities/*.json` | **BLOCK** | 冻结响应的结构、来源 URL、字节数与哈希只证明身份，不授予复制或再发布权；当前 DataV/AMap 条款正文和项目书面授权均缺失。 | 当前官方条款或书面授权明确覆盖所取 GeoJSON 的复制、公开仓库/Release 再发布及所需署名；记录原文、精确 URL、版本/生效日期、取得时间和条款适用范围。 |
| 中心点 / 简化几何 | DataV `center`/`centroid` 派生点、城市示意点、抽取/简化后的 polygon/ring/vertex | **BLOCK** | 取中心点、抽稀、简化、投影或改字段不会自动消除源几何的权利与条件；没有明确适用于这些派生处理的授权。中心点也不是校区或实际设施坐标。 | 条款/授权须明确允许修改、简化、中心点提取及这些派生几何的公开再发布；若改由其他来源独立取得点位，须保存新来源的独立许可与可审计生成链，不能仅改名。 |
| 派生生产 JSON | `full/web/data/admin_areas.json`、`counties.json`、`cities.json`、`world.json` | **BLOCK** | 这些文件保留 DataV 派生几何/点位；删除 raw cache 不会清除生产派生物。混合数据中的 Natural Earth、NBS、WRI 等义务还须各自处理，本报告不作混合放行。 | 除覆盖 raw 的依据外，还须明确覆盖生产转换和公开分发；逐文件确认哪些字段/几何来自 DataV，并单独解决其他嵌入来源。否则替换受影响几何/点位并重新审计最终文件。 |
| 截图 / 视频 | 最终 showcase JPEG、其他 ChinaCiv 图像，以及外部 master/preview MP4 中含 DataV 几何或点位的场景 | **BLOCK** | 栅格化、缩放、嵌入 UI 或编码为视频不会自动去除底层几何义务。V2.1 用户对精确版本的内容/视觉确认不是 DataV/AMap 授权；本轮也未逐场景重审媒体。 | 需要覆盖渲染图、公开展示及视频再发布的适用条款/授权，保留要求的署名，并逐场景核验实际嵌入内容；公开地图部署及适用地图审核仍是独立门槛。 |

**本轮没有任何 ALLOW 或 REVIEW 放行项，也没有改变总清单的 6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK 聚合计数。**

## 4. 解除阻塞或替换的可执行路径

1. **归档当前第一手条款：**保存实际官方页面的正文、精确最终 URL、取得时间、内容哈希、版本/生效日期及页面所示适用产品。搜索摘要不能替代正文。
2. **建立权利链：**确认 DataV/GeoAtlas、Alibaba Cloud 与 AMap 各条款的发布者、权利人和适用关系；不能仅凭项目 NOTICE 中的“AMap-related obligations”推定某一协议覆盖全部数据。
3. **逐项映射授权：**把复制、修改/简化、中心点提取、生产 JSON、公开仓库/Release、截图和视频分别映射到明确条款；记录署名、用途、分发和修改条件。仅有“可访问”“可下载”“学习交流”或服务调用权限不等于公开再发布授权。
4. **条款不清时取得书面授权：**授权须识别本项目、具体材料、公开分发方式、派生物和媒体范围及期限；不得由沉默或公开可读性推定许可。
5. **无法取得依据就替换：**使用许可明确且适用于预期公开分发的独立几何/点位，保存替代来源和生成链，并移除受影响的 raw、历史/当前派生物及媒体后重新审计。若公开部署中国地图，另用适用的获批标准地图输入并完成适用审核；本报告不声称任何替换已经合规。
6. **最终集成复核：**只有证据发生变化后才重评本类别；随后重审所有继承媒体及实际最终 HEAD/Release，而不是仅删除缓存或修改许可证文字。

## 5. Focused validation

验证仅覆盖本报告和外部机读证据的 schema、失败检索边界及反虚假放行规则，不运行完整测试、构建、浏览器或媒体渲染：

```bash
python3 -m py_compile full/tests/test_rights_datav.py
CHINACIV_DATAV_RIGHTS_EVIDENCE=/path/to/evidence.json \
  python3 -m unittest full/tests/test_rights_datav.py -v
git diff --check
```

实际命令、stdout/stderr 和退出码保存在仓库外证据包的 `commands.log` 与 `exitcodes.json`。测试通过只证明证据结构和防误放行断言符合预期，不是法律或地图合规结论。
