// ChinaCiv Almanac: methods, limitations, and the exact cached source bibliography.
import { esc, cleanVisibleCopy } from "../format.js";
import { icon } from "./icon.js";
import { PEDIA_PAGES, formatPediaPage, normalizePediaHash, resolvePediaPage, sourceFileModel } from "./pediaCore.js";
import { renderStateCatalog } from "./pediaCatalog.js";
import { renderLensCatalog } from "./pediaLensCatalog.js";
import { renderResourceCatalog } from "./pediaResourceCatalog.js";
import { infrastructureLayerHref, renderInfrastructureCatalog, renderInfrastructureStatus } from "./pediaInfrastructureCatalog.js";
import { earthquakeLayerHref, renderEventCatalog, renderEventStatus } from "./pediaEventCatalog.js";
import { renderYieldCatalog } from "./pediaYieldCatalog.js";

function injectYieldCatalogCss() {
  if (document.getElementById("pedia-yields-css")) return;
  const link = document.createElement("link");
  link.id = "pedia-yields-css";
  link.rel = "stylesheet";
  link.href = new URL("../../css/pedia-yields.css", import.meta.url).href;
  document.head.appendChild(link);
}

function injectResourceCatalogCss() {
  if (document.getElementById("pedia-resources-css")) return;
  const link = document.createElement("link");
  link.id = "pedia-resources-css";
  link.rel = "stylesheet";
  link.href = new URL("../../css/pedia-resources.css", import.meta.url).href;
  document.head.appendChild(link);
}

function injectEventCatalogCss() {
  if (document.getElementById("pedia-events-css")) return;
  const link = document.createElement("link");
  link.id = "pedia-events-css";
  link.rel = "stylesheet";
  link.href = new URL("../../css/pedia-events.css", import.meta.url).href;
  document.head.appendChild(link);
}

export function initPedia(data) {
  injectYieldCatalogCss();
  injectResourceCatalogCss();
  injectEventCatalogCss();
  const landCoverage = data.world.land_cover.coverage;
  const phase5wAddedTileCount = landCoverage.tile_count - 63;
  const modal = document.getElementById("pedia");
  const card = modal.querySelector(".modal-card");
  const nav = document.getElementById("pedia-nav");
  const body = document.getElementById("pedia-body");
  const copyObserver = new MutationObserver(() => cleanVisibleCopy(body));
  copyObserver.observe(body, { childList: true, subtree: true });
  let restoreFocus = null;
  let currentPage = null;
  let syncUrl = () => {};
  let infrastructureState = { status: "idle", data: null, error: null };
  let infrastructureGeneration = 0;
  const infrastructureView = { query: "", sort: "passengers", direction: "desc", page: 1, pageSize: 25 };
  const infrastructureMarkup = () => infrastructureState.status === "ready"
    ? renderInfrastructureCatalog(infrastructureState.data, data.sources, location.hash, infrastructureView)
    : renderInfrastructureStatus(infrastructureState.status === "idle" ? "loading" : infrastructureState.status, infrastructureState.error);
  const eventDefaults = { query: "", year: "all", minMagnitude: "", maxMagnitude: "", minDepth: "", maxDepth: "", sort: "original", direction: "asc", page: 1, pageSize: 25 };
  const eventView = { ...eventDefaults };
  let eventState = { status: "idle", data: null, error: null };
  let eventGeneration = 0;
  const eventMarkup = () => eventState.status === "ready"
    ? renderEventCatalog(eventState.data, data.sources, location.hash, eventView)
    : renderEventStatus(eventState.status === "idle" ? "loading" : eventState.status, eventState.error);
  const h2 = (text) => `<h2>${icon("pedia", "📖", { size: 24 })}<span>${esc(text)}</span></h2>`;
  const pages = {
    "关于本图": () => `${h2("关于 ChinaCiv / 中华方略图")}
      <p><b>这是数据可视化，不是完整回合制游戏。</b>Phase 5W 保留 USACIV 的完整前端架构与高级模块，展示真实中国地理、资源、交通、官方社会经济、人口普查、双一流高校、全国公开国防背景、全国333个地级与2819/2842个县级几何，以及北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南 ESA 土地覆盖。23个县级新 adcode 没有可核验几何并保持真实缺口。</p>
      <p>34 个省级命名区域和 <code>100000_JD</code> 几何全部保留。主图是中国 Albers 等积投影（中央经线 105°E、原点 35°N、标准纬线 25°N/47°N）上的标称 25 km 六边形；“南海诸岛”附图使用独立比例尺，并与有界南移后的主图复用同一几何。</p>
      <p>香港、澳门、台湾在指定 GDP 与人口表中为 <b>null</b>，不是 0。GDP 为 2024(r)，人口为 2020 普查，绝不混算人均 GDP。</p>
      <p><b>地图声明：</b>${esc(data.nation.map_notice)}</p>
      <p>USACIV 原作者 Andrej Karpathy，中国适配不改变原数据权利。阅读 <a href="LICENSE" target="_blank" rel="noopener">MIT LICENSE</a> 与 <a href="NOTICE" target="_blank" rel="noopener">第三方权利 NOTICE</a>；代码许可不把数据、几何或媒体重新许可为 MIT。</p>`,
    "核心指标": () => `${h2("核心指标与缺失值")}
      ${renderYieldCatalog({ nation: data.nation, states: data.states, cities: data.cities || [...data.w.cityByCell.values()], lenses: data.lenses.lenses, sources: data.sources }, location.hash)}`,
    "省级区域": () => `${h2("省级区域")}
      ${renderStateCatalog(data.states, location.hash)}
      <p><code>100000_JD</code> 是南海断续线几何，不是省份，不生成省份面板或六边形归属，也不出现在上方目录中。台湾省缺少的专题资料明确标为“台湾省资料暂缺”，24 个网格的 WorldCover 值继续为 null。</p>`,
    "地形与网格": () => `${h2("地形与网格")}
      <p>Phase 2 使用真实 ETOPO1 中国窗口样本计算陆地平均/最高高程、起伏与可用水深；缺失为 null，水深为负值。Natural Earth v5.1.2 提供概化湖泊和河流中心线，不推断完整水系或流向。</p>
      <p>Phase 5W 使用 ESA WorldCover 2021 v200：北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南${landCoverage.tile_count}个精确相交3°瓦片，${landCoverage.covered_cells}个网格、${landCoverage.valid_samples.toLocaleString("zh-CN")}个有效源样本。此前十八个批次及全部逐网格聚合完整保留，山西使用独立贡献批次，新增${phase5wAddedTileCount}个扩展层缓存tile，北京/天津/河北/云南既有9个扩展层对象与主缓存58个既有文件均不变。主缓存4 GiB硬预算不变；分层路径由环境变量配置，不写入机器绝对路径。10 m 栅格按250 m中心网格抽样；无有效样本的网格为 null，类别0=no-data且不进分母。份额是面积近似，不是法定面积或全国覆盖。永久水体80不改写 ETOPO 水深；无森林亚类或独立牧场。</p>
      <p>尖顶六边形的标称尺寸为中心到顶点 25 km，名义面积为 ${data.world.methodology.hex_nominal_area_km2.toLocaleString()} km²。按中心点做点在面内归属，不沿省界裁切；极小区域可分配一个未占用锚点以便选择。</p>
      <p>原始 feature、polygon、ring 和顶点均保留；投影坐标量化到 0.01 km。完全位于 18°N 以南的多边形与南海边界进入独立插图。</p>`,
    "数据透镜": () => `${h2("数据透镜")}
      <p>GDP 与人口透镜按省份扩展到其六边形。主要城市透镜是每省入选 80 城的 Natural Earth pop_max 合计，只是筛选子集；没有入选城市时为 null，不写 0。</p>
      ${renderLensCatalog(data.lenses, data.sources, location.hash)}`,
    "资源与设施": () => `${h2("资源与交通设施")}
      <p>WRI v1.3.0 只展示容量 ≥500 MW 的中国电厂；容量 MW 与历史报告/估计 GWh 分开。MRDS 是矿床/地点记录，value=null，绝不作为运营矿山或产量。</p>
      <p>Natural Earth v5.1.2 道路/铁路为概化线，不是导航网络。OurAirports 提供机场点和英尺海拔；CAAC 2024 经审核 IATA 或唯一源中文名连接，旅客为人次、货邮为吨、起降为架次。</p>
      <p>NBS 16-25 提供 23 个沿海港口名称行的 2024 货物吞吐量与全国控制；单位为万吨并换算公吨，位置未审核、全部为 null，不绘制港口点。货运 OD、页岩与军事点位保持不可用，不生成演示记录。</p>
      ${renderResourceCatalog(data.resources, data.sources, location.hash)}
      ${infrastructureMarkup()}`,
    "物理事件": () => `${h2("USGS 记录地震事件")}
      ${eventMarkup()}`,
    "高级模块": () => `${h2("高级模块状态")}
      <p>City View、九位 Advisors 与 Explorer、资源、道路铁路、军事、奇观、贸易、公民与城区模块均通过扩展 API 保留。Phase 3 已填充真实资源、交通、机场与物理事件。</p>
      <p>Phase 4A 加入 NBS 2025 年鉴与 2020 人口普查的官方核验字段：31 个省级公民背景、33 个行政区城市指标和 3 个未映射来源行。市民与城区只呈现有依据的省级背景，不生成就业城区、LQ 或徽章。</p>
      <p>Phase 4B 共有 19 个来源和 19 个透镜。高校模块加入 147 所第二轮双一流建设高校的官方 designation：143 所经教育部 2026 名单精确核验并以 DataV 城市中心示意定位，4 所名称不一致或军事院校保持未映射。点位不是校园坐标，名单按学校代码排序，不是 R&D、R1、在校生或商业排名。</p>
      <p>全国国防背景另有财政部 2025 决算、退役军人事务部 2024 约数和 2020 普查全国现役军人年龄/教育附录。军事点位、训练区、地区人员和县级退役军人仍不可用，空数组不表示零。</p>
      <p>Phase 5A 共有 21 个来源，新增 MCA 2023 代码与 DataV 河北/石家庄几何的逐项交叉审核：河北11个地级和石家庄22个县级 feature，完整保留9,056个顶点。它们只是明确范围的子集，不是全国县级覆盖；人口、GDP、面积与土地覆盖保持 null，DataV 不是批准标准地图。搜索、Explorer 与地图均按真实几何选择/框选，代表网格不是归属。</p>
      <p>Phase 5B 共有 22 个来源和 20 个透镜。新增 ESA WorldCover 2021 v200 江苏/浙江垂直切片：7个真实S3瓦片、192个有样本网格，南京网格8635与宁波网格9373均有独立源像素重算。土地覆盖透镜、Land顾问、City View与地形着色只使用有效样本；其他区域保持 null。DataV GCJ-02与ESA WGS84直接对齐的偏移未消除，仅作研究演示。</p>
      <p><b>Phase 5F 首批土地覆盖扩展：</b>沿用22个来源和20个透镜，新增安徽/上海省级多边形抽样及2个官方S3缓存tile；该阶段总范围为沪苏浙皖9个tile、282个有样本网格、7,841,353个有效样本。原Phase 5B逐网格类别聚合的规范化SHA-256为 <code>557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468</code>，交界网格只累加新省真实样本。上海与合肥锚点同南京/宁波一样接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5G 山东批次：</b>沿用22个来源和20个透镜，新增山东省级多边形抽样及3个官方S3缓存tile；该阶段五省范围为12个tile、401个有样本网格、11,492,924个有效样本。Phase 5F的282个合并网格规范化SHA-256为 <code>e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468</code>，5B/5F各自批次也分别校验。济南与青岛锚点接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5H 江西批次：</b>仍沿用22个来源和20个透镜，只新增江西省级多边形抽样及3个官方S3缓存tile；该阶段六省范围为15个tile、524个有样本网格、15,009,154个有效样本。Phase 5G的401个合并网格规范化SHA-256为 <code>d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a</code>，5B/5F/5G各自批次也分别校验。南昌与赣州锚点接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5I 福建批次：</b>仍沿用22个来源和20个透镜，只新增福建省级多边形抽样及4个官方S3缓存tile；该阶段七省范围为19个tile、602个有样本网格、17,599,447个有效样本。Phase 5H的524个合并网格规范化SHA-256为 <code>83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400</code>，5B/5F/5G/5H各自批次也分别校验。福州与厦门锚点接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5J 河南批次：</b>仍沿用22个来源和20个透镜，只新增河南省级多边形抽样及4个官方S3缓存tile；该阶段八省范围为23个tile、707个有样本网格、21,318,309个有效样本。Phase 5I的602个合并网格规范化SHA-256为 <code>96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16</code>，5B/5F/5G/5H/5I各自批次也分别校验。郑州与洛阳锚点接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5K 湖北批次：</b>沿用22个来源和20个透镜，新增湖北省级多边形抽样及2个官方S3缓存tile；该阶段九省级单元范围为25个tile、829个有样本网格、25,365,405个有效样本。Phase 5J的707个合并网格规范化SHA-256为 <code>670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c</code>，5B/5F/5G/5H/5I/5J各自批次也分别校验。武汉使用已有审核连接420100；现有真实城市点没有宜昌，因此选择仙桃作第二锚点且不写入未经审核的420500城市连接。武汉与仙桃接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5L 湖南批次：</b>仍沿用22个来源和20个透镜，只新增湖南省级多边形抽样及1个官方S3缓存tile；该阶段十省级单元范围为26个tile、966个有样本网格、29,831,364个有效样本。Phase 5K的829个合并网格规范化SHA-256为 <code>f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7</code>，5B/5F/5G/5H/5I/5J/5K各自批次也分别校验。长沙使用已有真实Natural Earth ID与审核连接430100；湘潭和常德也只使用现有真实城市点，不补造未经审核的行政市连接。三个湖南锚点均接受独立源像素重算；其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5M 广东批次：</b>仍沿用22个来源和20个透镜，只新增广东省级多边形精确相交抽样及4个官方S3缓存tile；该阶段十一省级单元范围为30个tile、1,094个有样本网格、33,519,308个有效样本。Phase 5L的966个合并网格规范化SHA-256为 <code>d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a</code>，5B/5F/5G/5H/5I/5J/5K/5L各自批次也分别校验。广州使用已有真实Natural Earth ID与审核连接440100，深圳使用已有真实Natural Earth ID与审核连接440300；湛江只使用现有真实城市点，不补造未经审核的440800行政市连接。三个广东锚点均接受独立源像素重算；行政市几何与Natural Earth城市点语义分离，其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5N 广西批次：</b>仍沿用22个来源和20个透镜，只新增广西省级多边形精确相交抽样及3个官方S3缓存tile；该阶段十二省级单元范围为33个tile、1,251个有样本网格、38,367,980个有效样本。Phase 5M的1,094个合并网格规范化SHA-256为 <code>52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870</code>，5B/5F/5G/5H/5I/5J/5K/5L/5M各自批次也分别校验。南宁使用已有真实Natural Earth ID与审核连接450100；河池和柳州只使用现有真实城市点，不补造未经审核的行政市连接。三个广西锚点均接受独立源像素重算；行政市几何与Natural Earth城市点语义分离，其余省份仍为null，绝不宣称全国覆盖。</p>
      <p><b>Phase 5O 海南批次：</b>仍沿用22个来源和20个透镜，新增海南完整133个源polygon的已发布COG抽样及9个官方S3缓存tile；该阶段十三省级单元范围为42个tile、1,294个有样本网格、39,107,935个有效样本。Phase 5N的1,251个合并网格规范化SHA-256为 <code>ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a</code>。3个未发布理论tile及14个相关polygon明确为无数据，不因下载外观裁掉源几何，也不把海洋/无数据格算作覆盖。海口使用已有真实Natural Earth ID与审核连接460100；三亚只使用既有460200行政区代表格；三沙460300继续cell=null、land_cover=null，不伪造城市或土地覆盖。</p>
      <p><b>Phase 5P 重庆批次：</b>仍沿用22个来源和20个透镜，新增重庆完整5个源polygon、5个ring和590个顶点的已发布COG抽样及2个官方S3缓存tile，复用N27E108/N30E108；该阶段十四省级单元范围为44个tile、1,353个有样本网格、40,884,449个有效样本。Phase 5O的1,294个合并网格规范化SHA-256为 <code>ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22</code>。重庆4个理论相交tile均在官方冻结清单发布，无缺失瓦片；海南既有3个未发布理论tile继续明确为无数据。重庆使用已有真实Natural Earth ID ne-1159151327与审核连接500000，万州使用已有真实城市点ne-1159146887且不补造审核连接；渝中500103和万州500101只使用既有县级行政区代表格，父级直接为500000，不虚构地级层级。</p>
      <p><b>Phase 5Q 四川批次：</b>仍沿用22个来源和20个透镜，新增四川完整4个源polygon、4个ring和1,187个顶点的已发布COG抽样及10个官方S3缓存tile，复用N24E102/N27E105/N30E105/N30E108；当前十五省级单元范围为54个tile、1,700个有样本网格、51,432,537个有效样本。Phase 5P的1,353个合并网格规范化SHA-256为 <code>106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1</code>。四川14个理论相交tile均在官方冻结清单发布，无缺失瓦片。成都使用已有真实Natural Earth ID ne-1159151533与审核连接510100；南充、泸州、内江、遂宁、绵阳仅使用已有真实城市点，不补造未经审核join。成都与绵阳行政区代表格及县→市→省路径使用既有DataV记录，行政市点与Natural Earth点语义保持分离。</p>
      <p><b>Phase 5R 贵州批次：</b>仍沿用22个来源和20个透镜，只新增贵州完整3个源polygon、3个ring和664个顶点的已发布COG抽样；6个理论相交tile N24E102/N24E105/N24E108/N27E102/N27E105/N27E108全部复用既有缓存，新增下载为0且无缺失瓦片。当前十六省级单元范围为54个tile、1,786个有样本网格、55,118,392个有效样本。Phase 5Q的1,700个合并网格规范化SHA-256为 <code>f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098</code>。贵阳使用已有真实Natural Earth ID ne-1159151325与审核连接520100；520102与520302只通过既有DataV县级记录分别连接520100、520300，再到贵州省520000，不虚构城市点或审核连接。</p>
      <p><b>Phase 5S 云南批次：</b>仍沿用22个来源和20个透镜，只新增云南完整1个源polygon、1个ring和1,053个顶点的已发布COG抽样；12个理论相交tile均发布，N21E096/N21E099/N21E102/N24E096四个新增对象进入仓库外扩展层，其余8个复用主层。该阶段十七省级单元范围为58个tile、2,025个有样本网格、63,017,393个有效样本。Phase 5R的1,786个合并网格规范化SHA-256为 <code>21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0</code>。昆明使用已有真实Natural Earth ID ne-1159151371与审核连接530100；530102与532901只通过既有DataV县级记录分别连接530100、532900，再到云南省530000，不虚构城市点或审核连接。</p>
      <p><b>Phase 5U 北京批次：</b>仍沿用22个来源和20个透镜，只新增北京完整1个源polygon、1个ring和243个顶点的已发布COG抽样；N39E114/N39E117两个精确相交tile均发布并进入仓库外扩展层，无复用tile或官方缺失tile。当前十八省级单元范围为60个tile、2,045个有样本网格、63,417,526个有效样本。Phase 5S的2,025个合并网格规范化SHA-256为 <code>0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069</code>。北京使用已有真实Natural Earth ID ne-1159151595与审核连接110000；东城110101和海淀110108使用既有DataV县级代表格，父级直接为北京市110000，不虚构地级层级、城市点或审核连接。</p>
      <p><b>Phase 5V 天津与河北批次：</b>仍沿用22个来源和20个透镜，新增天津完整2个源polygon、2个ring和254个顶点，以及河北完整4个源polygon、4个ring和1,137个顶点的已发布COG抽样。天津4个、河北8个理论相交tile均发布；N39E111/N42E114/N42E117三个新对象进入仓库外扩展层，其余复用既有主层/扩展层。当前二十省级单元范围为63个tile、2,188个有样本网格、68,262,884个有效样本。Phase 5U的2,045个合并网格规范化SHA-256为 <code>386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70</code>。天津使用已有真实Natural Earth ID ne-1159151381与审核连接120000，石家庄使用ne-1159149907与130100；和平120101直接到天津市120000，长安130102经130100到河北省130000，不虚构城市点、行政路径或审核连接。</p>
      <p><b>Phase 5W 山西批次：</b>仍沿用22个来源和20个透镜，新增山西完整1个源polygon、1个ring和468个顶点的已发布COG抽样。7个理论相交tile均发布；N36E108唯一新增对象进入仓库外扩展层，其余六块复用既有主层/扩展层。当前二十一省级单元范围为${landCoverage.tile_count}个tile、${landCoverage.covered_cells}个有样本网格、${landCoverage.valid_samples.toLocaleString("zh-CN")}个有效样本。Phase 5V的2,188个合并网格规范化SHA-256为 <code>f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb</code>。太原使用已有真实Natural Earth ID ne-1159151365与审核连接140100，大同使用ne-1159146991且不补造审核连接；小店140105经140100到山西省140000，平城140213经140200到山西省140000，不虚构城市点、行政路径或审核连接。</p>
      <p>Phase 5C 沿用相同22个来源，将审核几何扩展为河北/江苏/浙江35个地级 feature，以及石家庄/南京/宁波43个县级 feature，共78个 feature、24,387个源顶点。江苏/浙江地级响应复用既有冻结字节，南京11个与宁波10个县级响应有独立SHA-256清单。搜索、Explorer、地图真实包含点拾取、几何框选、详情及南京/宁波 City View 跳转均使用同一记录。</p>
      <p><b>Phase 5D 全国地级扩展：</b>31个大陆省级冻结响应共449个原始 feature，经 MCA 2023 逐省逐项核验后，全国333个地级 feature 达到 <b>333/333</b>；保留43个既有县级 feature，共376个 feature、150,736个源顶点。30个 DataV 标为 city、实为 MCA 县级省直辖单位的记录没有计入333。三沙市没有25 km网格中心落入几何，cell=null，但599个源顶点完整保留。</p>
      <p><b>Phase 5E 全国县级扩展：</b>在333个地级基础上，329个地级子响应与31个省级响应共360个冻结文件、3,177条源记录经 MCA 2023 逐项核验，县级达到 <b>2819/2842</b>；总计3,152个 feature、1,111,258个源顶点、5,362个 polygon、5,372个 ring。东莞/中山/儋州/嘉峪关的404响应没有造成任何 MCA 县级缺口；其余23个新 adcode 在父响应和独立 adcode 端点均不可用，明确保持缺失。25个旧代码/非目标记录不改名补齐，30个省直辖县级单位以 source_level=city、MCA level=county 显式跨walk。全国视图只画地级边界，放大后按视口画县界；选中县始终使用真实几何。仍不宣称2842完整覆盖，DataV 仍不是批准标准地图。</p>
      <p>全国完整县级几何与统计、货运 OD、页岩、军事点位等仍未接入；相关界面显示“待接入”而不是生成演示值。开发艺术画廊与 trailer maker（含原合成音轨）位于 <code>dev/art.html</code> 和 <code>dev/trailer.html</code>。</p>`,
    "来源": () => `${h2("数据来源与缓存校验")}
      <p>当前共有 22 个来源：4 个初始只读缓存、Phase 2/3 的物理与设施来源、Phase 4A 的国家统计年鉴和人口普查年鉴、Phase 4B 的高校/城市中心与全国公开国防背景来源，以及 Phase 5A/5C/5D/5E 的 MCA 区划代码与 DataV 审核几何、Phase 5B/5F/5G/5H/5I/5J/5K/5L/5M/5N/5O/5P/5Q/5R/5S/5U/5V/5W 的 ESA WorldCover 京津冀晋沪苏浙皖闽粤桂琼豫鄂湘赣鲁渝蜀黔滇栅格。初始缓存取得时间为 null；后续下载与官方 JPG 均记录真实取得时间，全国地级复用响应明确记录 datav_cities 来源，全国县级新增326个响应记录真实 UTC 与 SHA-256；Phase 5F 两个、Phase 5G三个、Phase 5H三个、Phase 5I四个、Phase 5J四个、Phase 5K两个、Phase 5L一个、Phase 5M四个、Phase 5N三个、Phase 5O九个、Phase 5P两个和Phase 5Q十个新tile均记录精确请求/最终URL、UTC与SHA-256；Phase 5R没有新下载；Phase 5S四个新对象记录扩展层真实取得时间，八个复用对象保持原有真实取得时间；Phase 5U两个北京新对象同样记录扩展层真实URL、UTC、字节数与SHA-256，既有58块主层瓦片不重新下载；Phase 5V三个天津/河北新对象也只进入扩展层，复用对象不重新下载；Phase 5W一个山西新对象同样只进入扩展层，六块复用对象不重新下载。以下 SHA-256 均在构建与检查中重新计算。</p>
      ${data.sources.map((s) => `<h4>${esc(s.title)}</h4><p>${esc(s.description)}<br><span class="muted">${esc(s.publisher)} · ${esc(s.license)}${s.vintage ? " · " + esc(s.vintage) : ""} · <a href="${esc(s.homepage)}" target="_blank" rel="noopener">产品/发布页</a></span></p>
        ${s.metadata?.units ? `<p class="muted">规范化单位：<code>${esc(JSON.stringify(s.metadata.units))}</code>${s.metadata.vertical_datum ? `；${esc(s.metadata.vertical_datum)}` : ""}${s.metadata.crs ? `；${esc(s.metadata.crs)}` : ""}</p>` : ""}
        ${(s.files || []).map((sourceFile) => { const f = sourceFileModel(sourceFile); return `<table data-source-file="${esc(f.file)}"><tr><td><code>${esc(f.file)}</code><br>请求 URL：<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.url)}</a>${f.finalUrl && f.finalUrl !== f.url ? `<br>最终 URL：<a href="${esc(f.finalUrl)}" target="_blank" rel="noopener">${esc(f.finalUrl)}</a>` : "<br>最终 URL 与请求一致"}<br><span class="muted">取得时间：${esc(f.retrieved)} · 内容类型：${esc(f.contentType)}<br>缓存审计：${esc(f.provenance)}${f.reusedFromCache ? ` · reused_from_cache=${esc(f.reusedFromCache)}` : ""}</span></td><td>${esc(f.bytes)}<br><code>${esc(f.sha256)}</code></td></tr></table>`; }).join("")}`).join("")}`,
  };
  const redrawInfrastructure = (focus = null) => {
    if (body.dataset.page !== "resources") return;
    const catalog = body.querySelector("[data-infrastructure-catalog]");
    if (!catalog) return;
    const scrollTop = body.scrollTop;
    catalog.outerHTML = infrastructureMarkup();
    body.scrollTop = scrollTop;
    if (!focus) return;
    const target = body.querySelector(focus.selector);
    if (!target) return;
    target.focus({ preventScroll: true });
    if (Number.isInteger(focus.selection) && typeof target.setSelectionRange === "function") {
      target.setSelectionRange(focus.selection, focus.selection);
    }
  };
  const ensureInfrastructure = () => {
    if (infrastructureState.status !== "idle") return;
    if (typeof data.loadInfrastructure !== "function") {
      infrastructureState = { status: "failed", data: null, error: new Error("app.loadData is unavailable") };
      redrawInfrastructure();
      return;
    }
    const generation = ++infrastructureGeneration;
    infrastructureState = { status: "loading", data: null, error: null };
    redrawInfrastructure();
    Promise.resolve().then(() => data.loadInfrastructure()).then((value) => {
      if (generation !== infrastructureGeneration) return;
      infrastructureState = value == null
        ? { status: "unavailable", data: null, error: null }
        : { status: "ready", data: value, error: null };
      redrawInfrastructure();
    }, (error) => {
      if (generation !== infrastructureGeneration) return;
      infrastructureState = { status: "failed", data: null, error };
      redrawInfrastructure();
    });
  };
  const redrawEvents = (focus = null) => {
    if (body.dataset.page !== "events") return;
    const catalog = body.querySelector("[data-event-catalog]");
    if (!catalog) return;
    const scrollTop = body.scrollTop;
    catalog.outerHTML = eventMarkup();
    body.scrollTop = scrollTop;
    if (!focus) return;
    const target = body.querySelector(focus.selector);
    if (!target) return;
    target.focus({ preventScroll: true });
    if (Number.isInteger(focus.selection) && typeof target.setSelectionRange === "function") {
      target.setSelectionRange(focus.selection, focus.selection);
    }
  };
  const ensureEvents = () => {
    if (eventState.status !== "idle") return;
    if (typeof data.loadDisasters !== "function") {
      eventState = { status: "failed", data: null, error: new Error("app.loadData is unavailable") };
      redrawEvents();
      return;
    }
    const generation = ++eventGeneration;
    eventState = { status: "loading", data: null, error: null };
    redrawEvents();
    Promise.resolve().then(() => data.loadDisasters()).then((value) => {
      if (generation !== eventGeneration) return;
      eventState = value == null
        ? { status: "unavailable", data: null, error: null }
        : { status: "ready", data: value, error: null };
      redrawEvents();
    }, (error) => {
      if (generation !== eventGeneration) return;
      eventState = { status: "failed", data: null, error };
      redrawEvents();
    });
  };
  const revealActive = () => {
    nav.querySelector("button.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const show = (reference, { sync = true } = {}) => {
    const page = resolvePediaPage(reference);
    if (!page || !pages[page.name]) return false;
    if (currentPage?.slug === page.slug && body.dataset.page === page.slug) return true;
    currentPage = page;
    body.dataset.page = page.slug;
    body.innerHTML = pages[page.name]();
    body.scrollTop = 0;
    if (page.slug === "resources") ensureInfrastructure();
    if (page.slug === "events") ensureEvents();
    nav.querySelectorAll("button").forEach((button) => {
      const on = button.dataset.page === page.name;
      button.classList.toggle("active", on);
      button.setAttribute("aria-current", on ? "page" : "false");
    });
    if (!modal.hidden) revealActive();
    if (sync) syncUrl();
    return true;
  };
  nav.innerHTML = `<div class="hd">数据典籍</div>` + PEDIA_PAGES.map((page) => `<button type="button" data-page="${esc(page.name)}" data-slug="${esc(page.slug)}">${esc(page.name)}</button>`).join("");
  nav.onclick = (event) => { const button = event.target.closest("button[data-page]"); if (button) show(button.dataset.page); };
  let navTouchScroll = null;
  const restoreNavTouchScroll = () => {
    if (!navTouchScroll) return;
    const { top, overflow } = navTouchScroll;
    navTouchScroll = null;
    body.style.overflowY = overflow;
    body.scrollTop = top;
  };
  nav.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    restoreNavTouchScroll();
    navTouchScroll = { top: body.scrollTop, overflow: body.style.overflowY };
    body.style.overflowY = "hidden";
    body.scrollTop = navTouchScroll.top;
  });
  nav.addEventListener("pointerup", restoreNavTouchScroll);
  nav.addEventListener("pointercancel", restoreNavTouchScroll);
  let bodyTouchOverflow = "";
  body.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") body.style.overflowY = bodyTouchOverflow;
  });
  const stopBodyMomentum = () => {
    const top = body.scrollTop;
    bodyTouchOverflow = body.style.overflowY === "hidden" ? bodyTouchOverflow : body.style.overflowY;
    body.style.overflowY = "hidden";
    body.scrollTop = top;
  };
  body.addEventListener("touchend", stopBodyMomentum);
  body.addEventListener("touchcancel", stopBodyMomentum);
  body.addEventListener("input", (event) => {
    if (event.target.matches("[data-airport-search]")) {
      infrastructureView.query = event.target.value;
      infrastructureView.page = 1;
      redrawInfrastructure({ selector: "[data-airport-search]", selection: event.target.selectionStart });
      return;
    }
    const fields = [
      ["[data-event-search]", "query"], ["[data-event-min-magnitude]", "minMagnitude"],
      ["[data-event-max-magnitude]", "maxMagnitude"], ["[data-event-min-depth]", "minDepth"], ["[data-event-max-depth]", "maxDepth"],
    ];
    const field = fields.find(([selector]) => event.target.matches(selector));
    if (!field) return;
    eventView[field[1]] = event.target.value;
    eventView.page = 1;
    redrawEvents({ selector: field[0], selection: event.target.selectionStart });
  });
  body.addEventListener("change", (event) => {
    if (event.target.matches("[data-airport-sort]")) {
      infrastructureView.sort = event.target.value;
      infrastructureView.page = 1;
      redrawInfrastructure({ selector: "[data-airport-sort]" });
      return;
    }
    if (event.target.matches("[data-event-year-filter]")) {
      eventView.year = event.target.value;
      eventView.page = 1;
      redrawEvents({ selector: "[data-event-year-filter]" });
    } else if (event.target.matches("[data-event-sort]")) {
      eventView.sort = event.target.value;
      eventView.page = 1;
      redrawEvents({ selector: "[data-event-sort]" });
    }
  });
  body.onclick = (event) => {
    const direction = event.target.closest("[data-airport-direction]");
    if (direction) {
      infrastructureView.direction = infrastructureView.direction === "desc" ? "asc" : "desc";
      infrastructureView.page = 1;
      redrawInfrastructure({ selector: "[data-airport-direction]" });
      return;
    }
    const airportPage = event.target.closest("[data-airport-page]");
    if (airportPage && !airportPage.disabled) {
      infrastructureView.page = Number(airportPage.dataset.airportPage);
      redrawInfrastructure({ selector: `.infrastructure-pagination [data-airport-page="${infrastructureView.page}"][aria-label]` });
      return;
    }
    const eventDirection = event.target.closest("[data-event-direction]");
    if (eventDirection) {
      eventView.direction = eventView.direction === "desc" ? "asc" : "desc";
      eventView.page = 1;
      redrawEvents({ selector: "[data-event-direction]" });
      return;
    }
    const eventPage = event.target.closest("[data-event-page]");
    if (eventPage && !eventPage.disabled) {
      eventView.page = Number(eventPage.dataset.eventPage);
      redrawEvents({ selector: `.event-pagination [data-event-page="${eventView.page}"][aria-label]` });
      return;
    }
    if (event.target.closest("[data-event-reset]")) {
      Object.assign(eventView, eventDefaults);
      redrawEvents({ selector: "[data-event-search]" });
      return;
    }
    const eventLink = event.target.closest("[data-event-link]");
    if (eventLink) {
      eventLink.setAttribute("href", earthquakeLayerHref(location.hash));
      if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) close({ sync: false });
      return;
    }
    const lensLink = event.target.closest("[data-lens-link]");
    if (lensLink) {
      if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) close({ sync: false });
      return;
    }
    const yieldLink = event.target.closest("[data-yield-state-link], [data-yield-advisor-link]");
    if (yieldLink) {
      if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) close({ sync: false });
      return;
    }
    const resourceLink = event.target.closest("[data-resource-link]");
    if (resourceLink) {
      if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) close({ sync: false });
      return;
    }
    const infrastructureLink = event.target.closest("[data-infrastructure-link]");
    if (infrastructureLink) {
      infrastructureLink.setAttribute("href", infrastructureLayerHref(infrastructureLink.dataset.infrastructureLink, location.hash));
      if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) close({ sync: false });
      return;
    }
    if (!event.target.closest("[data-pedia-sources]")) return;
    event.preventDefault();
    show("sources");
    nav.querySelector("button.active")?.focus({ preventScroll: true });
  };
  const close = ({ sync = true } = {}) => {
    if (modal.hidden) return false;
    modal.hidden = true;
    currentPage = null;
    delete body.dataset.page;
    const target = restoreFocus && document.contains(restoreFocus) ? restoreFocus : document.getElementById("btn-pedia");
    restoreFocus = null;
    target?.focus({ preventScroll: true });
    if (sync) syncUrl();
    return true;
  };
  modal.onclick = (event) => { if (event.target === modal || event.target.closest("[data-close]")) close(); };
  document.addEventListener("keydown", (event) => {
    if (modal.hidden || event.key !== "Tab") return;
    const visibleModals = [...document.querySelectorAll(".modal:not([hidden])")];
    if (visibleModals.at(-1) !== modal) return;
    const focusable = [...card.querySelectorAll("button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex='-1'])")].filter((element) => element.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (!card.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  const open = (page = "about", { sync = true } = {}) => {
    if (!resolvePediaPage(page)) return false;
    if (modal.hidden) {
      const active = document.activeElement;
      restoreFocus = active && active !== document.body && !modal.contains(active) ? active : null;
    }
    if (!show(page, { sync: false })) return false;
    modal.hidden = false;
    (nav.querySelector("button.active") || card.querySelector("[data-close]"))?.focus({ preventScroll: true });
    revealActive();
    if (sync) syncUrl();
    return true;
  };
  const hashState = {
    get: () => modal.hidden ? null : formatPediaPage(currentPage?.slug),
    set() {
      const normalized = normalizePediaHash(location.hash);
      if (normalized.hash !== location.hash) {
        history.replaceState(null, "", location.pathname + location.search + normalized.hash);
      }
      if (normalized.slug) open(normalized.slug, { sync: false });
      else close({ sync: false });
    },
  };
  return {
    open,
    close,
    connectHash(hash) { syncUrl = hash.soon; return hash.register("page", hashState); },
    get isOpen() { return !modal.hidden; },
    get page() { return currentPage?.slug || null; },
  };
}
