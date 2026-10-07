# Changelog

## 2026-10-07 — 项目停止维护

- **本项目已停止维护（unmaintained）**，终版 `v0.6.1`。
- 停止原因：DeepSeek V4.1 Flash 已原生支持图像输入，本插件「外挂多模态模型代读图片」
  的存在前提消失，适配器补丁 / 发图门禁声明 / 设置卡片均不再必要。
- 保留 MIT 许可，欢迎自由 fork 继续维护。

## v0.6.1 (2026-08-17)

- 修复合并后客户端 bundle 的注册 id(`__ModuleLoader__.load` 的 id 改为插件包名
  `@deepseek-ai/dsh-vision`),修复「loaded without registering」加载失败。

## v0.6.0 (2026-08-16)

- **二合一**：`dsh-vision` 与 `dsh-vision-collab` 合并为单个 `dsh-vision` 插件——
  `visionBridge` 自动桥接、`image_vision` 备用工具、设置页「视觉协同模型」配置卡片同包提供。
- 设置节名 `dsh-vision-collab` 保留（兼容已保存配置与 apiproxy 白名单补丁）；配置项统一
  （桥与工具共用 `Config`，含 `output` / `providers` failover 链）。
- 安装简化：`cordis.patch.yml` 只需注册一个插件。

## v0.5.0 (2026-08-16)

- **设置页配置卡片**：`dsh-vision-collab` 在「设置 → 插件 → 插件配置」注册「视觉协同模型」
  卡片——从用户已配置的供应商（`llm.providers` / `llm.models`）中选择视觉模型，保存至
  `dsh-vision-collab` 设置节（`{ provider, model }`），视觉桥按请求实时生效。
- **客户端模块**：新增 `client.js`（`dsh.client` 清单 + `exports["./client"]`），随
  Harness 客户端模块系统加载；凭据与端点按所选供应商的 `llm-pi-ai` 设置节解析
  （apiKeyEnv / baseURL），未选择时回退插件默认配置。

## v0.4.1 (2026-08-15)

- 注入的描述文本增加来源标注前缀「[图片内容(已由视觉模型读取并转为文字)]」：
  避免对话模型把描述误认为用户手打的文字，进而要求图片路径而非直接作答。

## v0.4.0 (2026-08-15)

- **供应商 failover 链**：新增 `providers` 配置（备用端点数组，按序尝试）。主端点
  不可用或返回空响应时自动切换备用端点，消除单点故障；各端点失败原因汇总于占位文本。
- **Promise 级描述缓存**：缓存条目为 Promise 而非字符串——同一图片的并发步骤共享
  同一次识别请求；识别失败的条目自动驱逐，后续轮次可重试。缓存上限 128（LRU）。
- **结构化证据输出**：新增 `output: 'evidence'` 选项，指示视觉模型返回结构化 JSON
  （摘要、OCR 全文、版面、语义、不确定项），注入前渲染为可读文本；模型未按指令返回
  JSON 时自动降级为原文。
- **可操作失败引导**：占位文本附排查方向（检查视觉端点配置 / 稍后重试）。
- `dsh-vision` 工具同步支持 `providers` failover 链。
- 设计思路借鉴 [liustack/modlens](https://github.com/liustack/modlens)（MIT）：
  failover 链、Promise 级缓存、结构化证据、失败引导；实现为独立代码，未直接复制其源码。

## v0.3.0 (2026-08-15)

- **图像描述缓存**：以 `attachmentId` 为键缓存图像描述（内容寻址，同一标识始终对应
  同一份字节数据），历史轮次不再重复识别图像；修复了后续轮次中历史图片被重复识别
  而偶发失败（`[图片无法读取: vision empty]`）的问题。
- **每张图片独立并行请求**：单张图片识别失败仅影响该图片（降级为占位文本），
  不影响其他图片及整体请求。
- **空响应处理**：视觉端点返回 HTTP 200 但内容为空时自动重试一次，仍为空则回退
  使用 `reasoning_content`；`maxTokens` 默认值由 1024 提升至 4096。
- **修复图片去重逻辑**：原实现按 `b.attachment.id` 去重（真实引用无此字段），
  同一消息含多张图片时仅首张被识别；现改为使用 `attachmentId`。
- **适配器接线修复**：`resolveVisionBridge` 改为 `(req) => ctx.get("visionBridge")?.(req)`
  （原写法返回函数本身，导致调用点 `.then is not a function` 错误）；调用点改为
  `await` 并对结果判空。

## v0.2.0 (2026-08-15)

- `dsh-vision-collab` 改用 `ctx.provide` 注册视觉桥服务（`ctx.set` 在 cordis v4
  下抛 `cannot set property "visionBridge" without provide`，导致插件从未成功加载）。
- 补丁触发条件改为「含图且有视觉桥则无条件桥接」，与模型是否声明图像输入无关。
- `settings.yaml` 需为 `deepseek-v4-flash` 声明 `input: [text, image]` 以通过发图门禁。

## v0.1.0 (2026-08-14)

- 初始实现：`dsh-vision-collab`（`visionBridge` 服务）、`dsh-vision`
  （`image_vision` 工具）及适配器补丁说明。
