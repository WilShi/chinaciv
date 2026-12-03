# Phase 5AV — China City View Districts

## 范围与结论

- 基线：`a7b9cf9b776585c4eb354c49574a82b92acb4a2e`；分支：`parallel/phase5av`。
- 中国 Districts 现在直接展示已审核的 2024 行政区 GDP、执业（助理）医师和普通、职业本专科在校生；单位分别为百万 CNY、人、名学生。
- 已有行明确展示 `name`、`adcode`、`scope`、`pending_reason`，并说明行政区包括市辖县。字段缺失为 `null / 不可用`，真实 0 保持 0。
- 空行业目录不再影响已有行政区行的就绪状态；不生成行业岗位表、LQ、strength、专业化城区、城市类型徽章或地图 plaque，也不把空目录称为产业多元化。
- 未修改 `index.js`、`model.js`、`mapLayer.js`、Advisor/Explorer/Almanac/renderer、生产数据、package/CI/Release。`china.js` 仅有最小必要改动：中国分支原本绕过通用 `districts.js`，因此新增导入并将 Districts 参数委托给新渲染函数；`h.onDistricts?.([])` 保持不变。

## 未修改 before 的真实观测

命令：

```sh
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out node tests/phase5av_before.mjs
```

结果：Chromium `149.0.7827.55`，14/14；未截图，先保存真实 UI、hash、布局和地图像素观测。生产 JSON 经 HTTP 与磁盘逐字节一致。

需要如实区分任务描述与基线：当前基线的中国分支已经使用 NBS 文案，实际 before 未出现 BLS/QCEW，也未把 `emp=null` 显示成就业计数；美国通用渲染器仍含这些文案，但中国分支不调用它。实际可复现缺陷是学生单位误为“人”，以及缺少明确 `scope`、`pending_reason`、统一 null/0 状态模型和完整可访问表头。

| 样本 | 生产 join / before | after |
| --- | --- | --- |
| 南京 `ne-1159151385` / `320100` | GDP 1,850,100 百万 CNY；医师 45,824 人；学生 834,347，单位误为“人” | 三项精确值不变，学生改为 834,347 名学生；补齐行政区元数据、来源与行业边界 |
| 郑州 `ne-1159151375` / `410100` | GDP 1,453,200；`doctors=null`，显示 `null / 未核验`；学生 1,432,172 | GDP/学生不变；医师显示 `null / 不可用`，不是 0；学生单位为名学生 |
| 东莞 `ne-1159151333` | `districts.json.cities[id]` 与 `official_city` 均无行；`data-empty`，无指标表 | 保持“城市无审核连接行”，与 optional unavailable 和已有空行业行分离；Compare 三项仍为 null |

三市 before 的 `section=districts`、ready 状态和 deep link 均真实记录；`districts/placed/inCity` 均为 0。南京 390×844 无页面横向溢出。南京桌面 before 与最终 after 的真实地图 PNG SHA-256 均为 `92fb293f3bab621709cbdeebcbfb690a31880b73da3f90cf5299f9d0f4ca6303`，未增加 plaque。

## 实现

- `districtIndicators.js`：纯模型区分 `loading`、`unavailable`、请求 `failed`、城市无行 `missing`、非法记录 `invalid` 和已有行 `ready`；校验 own-property、记录形状、有限非负数，保留 null 与真实 0，固定 `mapPlaques=[]`。
- `districts.js`：新增中国专用渲染；使用 `<dl>`、`<caption>`、`scope="col"`、`scope="row"` 和精确 `data-value`/`data-null`， escaping 所有记录文本。美国通用路径保留。
- `china.css`：仅为行政区定义列表、指标表和长文本增加换行/宽度约束。
- focused 覆盖生产样本、全部状态、空 catalog、null/0、非法 ID/记录、XSS、禁用美国文案和无 plaque 规则。

## 验证

所有命令在 `full/` 下运行，最终均通过：

```sh
node --test tests/phase5av_district_indicators.test.mjs
# 7/7

CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out node tests/phase5av_acceptance.mjs
# 27/27；真实生产值与 Compare 对照；Reload/Back/Forward；键盘焦点；loading/404/500；
# 桌面、390×844、长中英文 fixture、地图像素、console/request；全部断言后写两张 quality 90 JPEG

CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out node tests/phase5av_media_audit.mjs
# 独立 Chromium 进程媒体审计 2/2；尺寸、JPEG hash、真实内容、像素方差和不同地图/UI 均通过

node --test tests/phase5aa_cityview_sections.test.mjs tests/phase5z_cityview_state.test.mjs tests/phase5as_city_compare.test.mjs tests/phase5ao_city_resources.test.mjs
# 38/38

npm run check:js
# 237/237

CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out/regression/phase5as node tests/phase5as_acceptance.mjs
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out/regression/phase5as node tests/phase5as_media_audit.mjs
# 唯一直接旧 Chromium 回归：29/29；独立媒体审计 2/2；Compare set/history、camera/resource restore 通过
```

Phase5AV 正常/fixture 上下文无意外 console error 或 failed request；只有明确标记的 districts 404/500，各请求一次并保持原生命周期。最终两张 Phase5AV JPEG 为南京桌面和郑州移动 null 场景；Phase5AS 回归媒体单独位于 `regression/phase5as/`。

生产 SHA-256 未变：

- `cities.json`：`0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164`
- `districts.json`：`5a27e0a217d93ec0bbc846dfec9e19ebb8b350f9e7f7fd203d1a4c784a47bbb4`

## 输出与限制

证据位于 `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5av/out`：before/after JSON、两张 Phase5AV JPEG、独立媒体审计，以及单独的 Phase5AS 回归证据。

仍需取得并审核与行政区同地理范围、雇主所在地口径的新公共行业岗位表，才能实现真实行业岗位、LQ、strength、district catalogue、专业化城区和徽章。GDP、医师、学生不能换算或推断这些缺失数据；本任务没有下载数据、安装依赖、push 或 deploy。
