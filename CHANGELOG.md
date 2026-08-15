# Changelog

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
