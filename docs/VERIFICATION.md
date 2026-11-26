# ChinaCiv 验证记录

验证日期：2026-11-26

## 编码代理与模型

- Kimi Code CLI：官方 2.8.1
- 模型：`kimi/kimi-k3.1-pro`
- 接口：DashScope OpenAI 兼容端点
- API 响应中的模型字段已确认是 `kimi/kimi-k3.1-pro`
- Kimi Code 文件写入工具已用独立 smoke task 验证

## 数据与自动化测试

- 数据管线：PASS
- 生成结果：35 个地图要素（34 个省级区域及南海边界图层）、80 个主要城市、5,868 个六边形中心
- `python3 -m unittest discover -s tests -v`：15/15 通过
- 连续两次完整构建字节一致
- 四个浏览器 JavaScript 文件均通过 `node --check`
- `python3 tests/http_smoke.py`：页面、CSS、JavaScript、四个 JSON 数据文件均返回 HTTP 200
- `python3 -m pipeline serve --port 8766`：实际启动及页面/数据请求通过

重点数据抽查：

- 广东 2024(r) GDP：14,148,890 百万 CNY
- 江苏 2024(r) GDP：13,669,690 百万 CNY
- 广东 2020 人口：126,012,510
- 山东 2020 人口：101,527,453
- 香港、澳门、台湾在这两个经济数据集中保持 `null`，未写成 0

## 独立 Chromium 浏览器验收

使用本机 Chromium + Playwright，而不是仅依赖编码代理自报结果。

- 23/23 断言通过
- Canvas 地图实际渲染，非空白且颜色丰富
- 地理、GDP、人口、城市透镜切换正常
- 中文搜索广东并核对 GDP/人口精确值通过
- 英文搜索 Shenzhen 并核对 Natural Earth 城市详情通过
- 香港缺失值展示为 `null / 未覆盖`，不是 0
- 数据来源与方法对话框打开、内容、关闭均正常
- 缩放与重置控件正常
- 390 px 移动端页面无重大横向溢出
- JavaScript 控制台错误：0
- 失败资源请求：0

机器可读结果见 `docs/browser-report.json`。

## 安全与交付

- 对项目目录扫描当前 DashScope API Key：未检出
- 未进行公开部署或 git push
- 地图合规、数据年份和覆盖范围限制见 README；公开生产部署仍需使用经批准的标准地图数据并完成适用审核程序
