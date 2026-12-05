# 其他官方与二手缓存的逐源权利证据

- Fanout 固定基线：`fc6a39de3373a0aa0b95e0336412b755198f5fae`。
- 对应公共权利清单基线：`96df2815828b26f44b8d8c5721b3a2c052b61187`；类别：`other-official-and-secondary-cache`。
- 当前类别结论：**BLOCK, unchanged**。公共清单聚合计数仍为 **6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK**。
- 当前直接抓取窗口：**2026-12-05T14:00:55Z–2026-12-05T14:02:48Z（UTC）**。
- Legal clearance claimed: **no**。本报告是项目证据盘点，不是法律意见，也不是公开仓库、Release、生产 JSON、媒体或地图部署的放行。

范围仅限 MOF、CAAC、MCA、MOE 2026 高校名单、MOE 等共同发布的第二轮“双一流”附件、MVA，以及 Wikipedia GDP/population 两个缓存。DataV、NBS、NOAA、USGS、USACIV 的已完成审计不在本轮重复；Wikipedia 所引上游 NBS/人口普查材料只作为未解决的上游边界记录。

## 1. 判断规则与材料边界

1. **ALLOW** 只表示引用的明确证据覆盖所述狭窄材料，并且全部条件仍须满足；它不扩散到整页所有媒体、上游数据、修改后的表格或混合生产文件。
2. **REVIEW** 表示材料特定的事实、署名、适用条款或 owner/legal 决定仍待完成。孤立事实或数值与整页/整表再分发是不同问题；本报告不裁定事实是否构成受保护作品，也不把“事实”标签当作自动许可。
3. **BLOCK** 表示当前证据包没有足够依据支持该项公开再分发，不是侵权裁决。公开可读、HTTP 200、字节与缓存一致、官方身份或源码 MIT 都不是数据授权。
4. 原始网页、响应头、当前二进制响应和机读证据仅保存在仓库外证据包；没有把原始网页或生产数据加入仓库。

## 2. 当前检索总览

直接 `curl` 是单次、只读、有限请求，没有重试失败请求。另记录了 `web_fetch` 的地址防护阻断和一次 `web_search` provider error；这些错误不是出版方条款，也不表示出版方拒绝授权。未使用浏览器、登录、绕过访问控制或外部写操作。

- 当前 200 且与冻结缓存逐字节一致：MOF HTML、CAAC XLSX、MCA HTML、MOE regular/adult XLS、Double First-Class PDF。
- 当前 200 的其他第一手页面：MOE “双一流”正文页、MOE “网站声明”、CAAC 首页及其显式静态跳转页、MCA 首页。
- 当前 403：CAAC 目录候选、MOE 202606 目录候选、MVA 正文页。403 响应体未被当作内容或权利证据。
- Wikipedia GDP 的 `web_fetch` 被地址防护阻断，直接连接另以 curl exit 35 / `SSL_ERROR_SYSCALL` 结束；population 的 `web_fetch` 同样被地址防护阻断。没有取得当前 Wikipedia 响应体，也没有在失败后循环重试。
- 本轮未出现 HTTP 401、429 或 5xx。检索失败不构成许可；403 或传输失败也不构成拒绝授权的法律结论。

## 3. 逐源证据与 scoped decisions

### 3.1 MOF — `mof-defence-2025`：REVIEW（仅原页层面），派生数据库仍 BLOCK

- 精确来源：<https://yss.mof.gov.cn/2025zyjs/202609/t20260916_3997526.htm>
- 当前状态：HTTP 200；2026-12-05T14:00:55Z–14:00:56Z；2,358,350 bytes；SHA-256 `90c39a19a14d533b27c1104531f246749cac67853f4a22eef147e789965dacec`，与冻结 HTML 完全一致。
- 短引文：**“版权所有，如需转载，请注明来源”**。
- 覆盖：该精确 MOF 页面显示的转载署名要求。若保留，必须标明财政部及具体来源页。
- 不覆盖：开放数据地位、修改、表格重构、抽取值数据库、批量派生再分发、其他部门或媒体。
- 决定：原页文字/原式转载为 **REVIEW**，须 owner/legal 确认该措辞与预期分发方式；孤立、准确署名的全国国防支出事实/数值为 **REVIEW**；修改表格、整表重构、批量数据库和混合生产派生物为 **BLOCK**。署名声明不自动允许修改或数据库再分发。

### 3.2 CAAC — `caac-2024`：BLOCK

- 精确数据 URL：<https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/P020250314353470214193.xlsx>
- 相关当前官方页：<https://www.caac.gov.cn/index.html>
- 当前状态：XLSX HTTP 200；2026-12-05T14:01:12Z；42,770 bytes；SHA-256 `aaea12704f7983d1e7aa378acadefd6036176a27ed0929caf3e6cca8f14357d1`，与冻结工作簿一致。首页静态跳转页 HTTP 200，SHA-256 `d65f016b1e28ab850c7348834de4ac635348e25c89e3805b3dbe6f11f62d3013`。目录候选 <https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/> 为 403，不作条款证据。
- 短引文：首页 **“版权所有：中国民用航空局”**。工作簿 XML 的关键词检查未见版权/许可/转载字段；这只是该文件的有限检查，不证明其他页面没有条款。
- 覆盖：当前工作簿身份、官方首页保留版权的声明，以及旅客吞吐量、货邮吞吐量、起降架次等事实字段的存在。
- 不覆盖：工作簿批量复制、修改、公开数据库再分发或派生 JSON。首页“版权所有”不是开放许可。
- 决定：原始/整表和批量派生 **BLOCK**；孤立、准确署名的事实/数值 **REVIEW**，仍须确认适用条款和用途；修改表格、生产 JSON 与媒体 **BLOCK**。当前没有新增可支持整体放行的证据。

### 3.3 MCA — `mca-2023-codes`：BLOCK

- 精确来源：<https://www.mca.gov.cn/mzsj/xzqh/2023/202301xzqh.html>
- 相关当前官方页：<https://www.mca.gov.cn/>
- 当前状态：代码表 HTTP 200；2026-12-05T14:01:13Z–14:01:14Z；1,449,027 bytes；SHA-256 `4909c8bc2384429a5da76c954c13bc3c7dec4bf2153b4a6dabaf0d1ce332771f`，与冻结 HTML 一致。首页 HTTP 200，SHA-256 `17f64fa1b4e719b111a93fdf29a76a88cc0ce858a0f7a66256afdf9041388930`。
- 短引文：首页 **“版权所有：中华人民共和国民政部”**。所审代码表正文未找到可引用的开放许可或批量再发布条款。
- 覆盖：行政区划代码和名称是官方发布的标识/事实信息；当前响应与固定缓存身份得到确认。
- 不覆盖：整表复制、批量代码库、与其他几何/名称表连接后的公开再发布。事实属性不等于整表授权，首页版权声明也不提供该授权。
- 决定：原始整表、批量代码库和混合派生 **BLOCK**；孤立、准确署名的代码/名称事实 **REVIEW**；修改/重构整表及生产输出 **BLOCK**。原判不变。

### 3.4 MOE 2026 高校名单 — `moe-2026-lists`：BLOCK

- 精确附件：<http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618416094865984.xls> 与 <http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618307096079727.xls>；当前抓取使用相同路径的 HTTPS。
- 当前官方条款：<https://www.moe.gov.cn/jyb_sy/s3634/201005/t20100504_87292.html>
- 当前状态：regular XLS 464,896 bytes / SHA-256 `29c40f083b639888e429cf40b68f9a75782d1ce81131c99aabca65b65b36eaea`；adult XLS 56,832 bytes / SHA-256 `34765edba0ceda935ca7d4455bc2eb105b94eee8d8d4d7c9150fba327cf11bbf`；均 HTTP 200 且与冻结附件一致。名单目录候选为 403，不据此推定条款。
- 条款短引文：**“任何媒体、互联网站和商业机构不得利用本网站发布的内容进行商业性的原版原式地转载，也不得歪曲和篡改本网站所发布的内容。”**
- 条款页身份：2026-12-05T14:02:15Z 取得，13,181 bytes，SHA-256 `c7ea1aa5a5bcab989316891f10b992048d8cbd3ca7c36718299809636b2b8148`。
- 覆盖：教育部网站声明对其网站内容提出的上述限制；学校标识码、主管部门、所在地、办学层次和备注属于名单所发布的事实字段。
- 不覆盖：该声明不是命名开放许可，不把非商业性原版转载、修改、批量提取或数据库再分发自动变成 ALLOW；对附件的适用方式及第三方材料仍需逐项判断。
- 决定：原始工作簿、商业性原版原式转载、歪曲/篡改、批量名单数据库和生产派生 **BLOCK**；孤立、准确署名的学校事实 **REVIEW**，须核对声明适用性与 owner/legal 决定。当前新条款支持维持而非放宽原判。

### 3.5 MOE 等第二轮“双一流” — `moe-double-first-class-2022`：BLOCK

- 精确正文：<https://www.moe.gov.cn/srcsite/A22/s7065/202202/t20220211_598710.html>
- 精确附件：<http://www.moe.gov.cn/srcsite/A22/s7065/202202/W020220214318455516037.pdf>；当前抓取使用相同路径的 HTTPS。
- 当前状态：正文 HTTP 200，17,827 bytes，SHA-256 `d29d43f7c627437a0b87ab644666b46d3158e005b28b42d3f2e5a6bd4c4731c8`；正文直接链接 PDF 和 3.4 的“网站声明”。PDF HTTP 200，143,886 bytes，SHA-256 `305f73ed08c091984a75e3c29289c166fbaf6778b87fb9802afa176104c1f7ac`，与冻结附件一致。
- 短引文：正文页脚 **“版权所有：中华人民共和国教育部”**；并适用上节所引、但范围仍须逐材料确认的网站声明。
- 覆盖：147 所建设高校及建设学科名单的官方身份、发布者与附件身份。它是官方名单/ designation，不是商业排名。
- 不覆盖：整份 PDF 再分发、批量学科数据库、修改名单或与其他高校数据混合后的公开 JSON。共同发布者身份也未被缩减成任一部门的开放授权。
- 决定：原始 PDF、整表/批量派生和生产/媒体输出 **BLOCK**；孤立、准确署名的学校/学科 designation 事实 **REVIEW**。没有开放许可或修改/数据库再发布授权的新证据。

### 3.6 MVA — `mva-veterans-2024`：BLOCK

- 精确来源：<https://www.mva.gov.cn/sy/zzxc/202408/t20240823_440196.html>
- 当前状态：`web_fetch` 地址防护阻断；直接响应为 **403 Forbidden**，因此没有当前正文、当前条款短引文或当前内容哈希。冻结 HTML 为 46,566 bytes，SHA-256 `1de56668816e4b92b4339524648219d9d9c6ade80e8da88e5ddd76757d7293f4`。
- 冻结页短引文：**“来源：《中国退役军人》杂志2024年08期”**；CSS 注释另有 **“License: none (public domain)”**。
- 覆盖：前一引文显示文章来源；后一引文仅属于 `http://meyerweb.com/eric/tools/css/reset/` 的 CSS reset 注释。
- 不覆盖：CSS 注释不是 MVA 文章、杂志内容、约 3900 万退役军人估计或其派生值的许可。当前 403 也不能被解释成任何授权或拒绝授权决定。
- 决定：文章、杂志来源内容、全国约数及派生生产值均 **BLOCK**；没有新证据改变 F6 原判。不得把 CSS reset 的 public-domain 字样洗涤为 MVA 内容授权。

### 3.7 Wikipedia GDP — `wikipedia-gdp-page-text`：ALLOW（仅适用页面文字，有条件）

- 精确来源：<https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_GDP>
- 许可链接：<https://creativecommons.org/licenses/by-sa/4.0/deed.en>
- 当前状态：未取得当前正文；`web_fetch` 地址防护阻断，直接 curl exit 35 / `SSL_ERROR_SYSCALL`。冻结 HTML SHA-256 `de9af839cd40a65a69451fc0e265a1bdf1d54e520764f38e293a871337b3fc8c`；原始网络取得时间未记录。
- 冻结页短引文：**“Text is available under the Creative Commons Attribution-ShareAlike 4.0 License; additional terms may apply.”**
- ALLOW 仅限：该 Wikipedia 页面中实际适用 CC BY-SA 4.0 的原创/贡献者文字。须保留适当署名与页面/许可链接、标明修改，并对适用的改编遵守 share-alike 和 additional terms；还须保存所使用页面版本。
- 不覆盖：NBS 上游材料、嵌入的非文字媒体/标志、其他权利或整表/混合生产 JSON 的无条件许可。
- 决定：适用页面文字 **ALLOW, conditional**；孤立 GDP 事实/数值 **REVIEW**，须追溯上游；抽取整表、修改/批量数据库及混合生产派生 **BLOCK**。CC BY-SA 不能洗涤上游 NBS 权利。

### 3.8 Wikipedia population — `wikipedia-population-page-text`：ALLOW（仅适用页面文字，有条件）

- 精确来源：<https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_population>
- 许可链接：<https://creativecommons.org/licenses/by-sa/4.0/deed.en>
- 当前状态：`web_fetch` 地址防护阻断；未取得当前正文。冻结 HTML SHA-256 `cfb7b48f880902d0e4d8e83fe66cc64795aced5ea31073b268a5db46f3a30fd7`；原始网络取得时间未记录。
- 冻结页短引文：**“Text is available under the Creative Commons Attribution-ShareAlike 4.0 License; additional terms may apply.”**
- ALLOW 仅限：与 3.7 相同的适用页面文字及全部署名、修改标注、share-alike、additional terms 和版本记录条件。
- 不覆盖：上游人口普查材料、嵌入非文字媒体、其他权利、抽取整表或混合生产数据。
- 决定：适用页面文字 **ALLOW, conditional**；孤立人口事实/数值 **REVIEW**；整表、修改/批量数据库及混合生产派生 **BLOCK**。CC BY-SA 不能洗涤上游人口普查权利。

## 4. 对缓存、生产派生和媒体的合并影响

| 材料 | 当前判断 | 原因 |
| --- | --- | --- |
| 两个 Wikipedia 页面中适用 CC BY-SA 的文字 | **ALLOW, conditional** | 只限文字且须完整遵守条件；不是上游数据许可。 |
| MOF 精确原页文字/原式转载 | **REVIEW** | 有署名措辞，但适用范围与公开再分发方式仍需 owner/legal 决定。 |
| 各官方来源孤立、准确署名的事实/数值 | **REVIEW**（MVA 除外，保持 BLOCK） | 事实属性被单独识别，但没有被当作自动开放许可；逐源适用性仍待确认。 |
| 官方原始 HTML/XLS/XLSX/PDF、整页/整表与批量数据库 | **BLOCK** | 当前证据未提供适用的开放批量再发布依据；MOE 还载有明确限制。 |
| 修改/重构表格、抽取值数据库、生产 JSON | **BLOCK** | MOF 署名、Wikipedia 文字许可、公开可读或缓存删除均不清除修改/批量派生问题。 |
| 截图、视频、历史与 Release 中的继承内容 | **BLOCK** | 底层类别未变，栅格化、转码或删除缓存不会完成权利审查。 |

因此 `other-official-and-secondary-cache` 保持 **BLOCK**。本报告不改变生产文件，不修改共享总报告，也不将 scoped ALLOW/REVIEW 聚合为类别放行。

## 5. 未解决 blocker 与所需下一证据

1. **MOF：**取得明确覆盖修改、表格/数值抽取、公开数据库及生产派生的适用条款或书面授权；否则维持 BLOCK 或替换。
2. **CAAC / MCA：**取得与具体附件/代码表对应的当前条款，而非仅首页“版权所有”；明确孤立事实、整表、修改和公开批量再分发的边界。
3. **MOE / Double First-Class：**将网站声明逐条映射到 XLS/PDF、非商业分发、修改、批量数据库和共同发布材料；必要时取得覆盖预期用途的书面许可。声明未提的用途不能推定允许。
4. **MVA：**取得当前正文和杂志/MVA 的内容权利依据；CSS reset 证据不得用于文章或数值。未取得前维持 BLOCK。
5. **Wikipedia：**若复用页面文字，归档精确版本、贡献者署名方式、许可链接、修改标注和 share-alike 处理；GDP/population 表格另审上游 NBS/人口普查来源，不能仅依靠 Wikipedia 页脚。
6. **最终集成：**任何后续 narrowing 都须重审受影响的 raw、当前/历史派生物、截图、视频和实际最终 HEAD/Release。当前证据没有触发类别重分类。

## 6. Focused validation

只运行与本报告和外部证据包直接相关的测试：

```bash
python3 -m py_compile full/tests/test_rights_secondary_caches.py
CHINACIV_SECONDARY_RIGHTS_EVIDENCE=/path/to/evidence.json \
  python3 -m unittest full/tests/test_rights_secondary_caches.py -v
git diff --check
```

验证覆盖精确 URL、原始响应哈希/HTTP 状态、冻结与当前身份、逐源 scoped decisions、Wikipedia 条件与上游边界，以及防止失败检索、MOF 署名或 Wikipedia 文字许可被篡改并扩张为整体放行的反例。测试通过不是法律结论。
