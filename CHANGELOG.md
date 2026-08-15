# Changelog

## v0.3.0 (2026-08-15)

- **描述缓存**：按 `attachmentId` 缓存图片描述（内容寻址，同一 id 永远同一份字节），
  历史轮次不再重复读图；修复"第二轮没发图却报 `[图片无法读取: vision empty]`"。
- **每图独立并行请求**：一张图失败只影响该图（占位符），不再连累整轮。
- **空内容重试 + 回退**：网关 HTTP 200 但内容为空时重试一次，仍空则回退
  `reasoning_content`；`maxTokens` 默认 1024 → 4096。
- **修复去重 bug**：原来按 `b.attachment.id` 去重（真实 ref 无此字段），同消息多图
  只有第一张会被描述；改用 `attachmentId`。
- 适配器接线修复：`resolveVisionBridge: (req) => ctx.get("visionBridge")?.(req)`
  （旧写法返回函数本身导致 `.then is not a function`），调用点改为 `await` + 判空。

## v0.2.0 (2026-08-15)

- `dsh-vision-collab` 用 `ctx.provide` 注册视觉桥（`ctx.set` 在 cordis v4 下
  直接抛 `cannot set property "visionBridge" without provide`，插件从未加载成功）。
- 补丁触发条件改为「含图且有桥则无条件桥接」，与模型是否声明 image 输入无关。
- `settings.yaml` 要求为 deepseek-v4-flash 声明 `input: [text, image]` 以放行发图。

## v0.1.0 (2026-08-14)

- 初始实现：`dsh-vision-collab`（visionBridge 服务）+ `dsh-vision`（image_vision 工具）
  + 适配器补丁说明。
