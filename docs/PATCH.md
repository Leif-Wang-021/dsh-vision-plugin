# DSH 补丁说明（v0.5）

对 DSH 安装目录（`resources\host`）应用 **三处** 修改（需管理员权限）：

| # | 文件 | 作用 |
|---|---|---|
| 1 | `node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/index.js` | 视觉桥：含图且有桥时先经桥处理，图片字节不进 deepseek 请求 |
| 2 | 同上的适配器接线 | `resolveVisionBridge` 调用视觉桥（`?.(req)`） |
| 3 | `node_modules/@deepseek-ai/dsh-host-apiproxy/lib/index.js` | 配置白名单加入 `dsh-vision-collab`，设置页卡片才能读写 |

> 说明：这些文件与 `~/.dsh/profiles/node_modules/@deepseek-ai/*` 对应副本为硬链接（同一文件），仅需修改一处。

## 一、授予写权限（管理员 PowerShell）

    icacls "D:\Program Files\DeepSeek Harness\resources\host\node_modules\@deepseek-ai\dsh-llm-pi-ai" /grant "$env:USERNAME:(OI)(CI)M" /t
    icacls "D:\Program Files\DeepSeek Harness\resources\host\node_modules\@deepseek-ai\dsh-host-apiproxy" /grant "$env:USERNAME:(OI)(CI)M" /t

（若目录 owner 不是当前用户，先 takeown /f <目录> /r /d y。）

## 二、补丁 1+2：dsh-llm-pi-ai 视觉桥

文件：`D:\Program Files\DeepSeek Harness\resources\host\node_modules\@deepseek-ai\dsh-llm-pi-ai\lib\index.js`

**修改一（stream() 图片处理）**——将：

    const containsImage = options.messages.some((message) => contentHasImage(message.content));
    if (containsImage && !model.input.includes("image")) throw new LlmError(`pi-ai model "${model.id}" does not support image input`, "UNSUPPORTED_CONTENT");

替换为（含图且有视觉桥则无条件先桥接）：

    let containsImage = options.messages.some((message) => contentHasImage(message.content));
    if (containsImage && typeof this.config.resolveVisionBridge === "function") {
        const bridged = await this.config.resolveVisionBridge({ messages: options.messages, model, attachments: typeof this.config.resolveAttachments === "function" ? this.config.resolveAttachments() : void 0 });
        if (bridged && Array.isArray(bridged.messages)) {
            options = Object.assign({}, options, { messages: bridged.messages });
        }
        containsImage = options.messages.some((message) => contentHasImage(message.content));
    }
    if (containsImage && !model.input.includes("image")) {
        throw new LlmError(`pi-ai model "${model.id}" does not support image input`, "UNSUPPORTED_CONTENT");
    }

**修改二（适配器接线）**——在 `new PiAiAdapter({ ... })` 的 `resolveAttachments` 一行后新增：

    resolveVisionBridge: (req) => ctx.get("visionBridge")?.(req)

> 必须把 `req` 传入并调用桥（`?.(req)` 返回桥的 Promise）；写成 `() => ctx.get("visionBridge")`
> 会返回函数本身，调用点报 `.then is not a function`。

## 三、补丁 3：apiproxy 配置白名单

文件：`D:\Program Files\DeepSeek Harness\resources\host\node_modules\@deepseek-ai\dsh-host-apiproxy\lib\index.js`

在 `WEB_SETTINGS_NAMESPACES` 数组中追加一项（数组位于该文件约 892 行）：

    "dsh-vision-collab"

即：

    const WEB_SETTINGS_NAMESPACES = [
        "agent-loop",
        "shell",
        "locale",
        "permission",
        "ui-conversation",
        "ui-theme",
        "web-search-deepseek",
        "dsh-vision-collab"
    ];

> 原因：`settings.mutate`/`describe` 的 RPC 层只服务白名单内的命名空间（`settings-not-exposed`），
> 插件注册的节不在名单里时，设置页卡片的保存会被拒绝。该白名单由 apiproxy 硬编码，必须打此补丁。

## 四、生效方式

三处修改保存后，重启 Harness 生效。

## 版本说明

- **v0.5**：新增补丁 3（apiproxy 白名单）；修正补丁文件路径为 `resources\host`（DSH 桌面端新版架构）。
- **v0.3**：修复适配器接线（`resolveVisionBridge` 需调用桥而非返回函数）。
- **v0.2**：触发条件改为「含图且有桥则无条件桥接」；`dsh-vision-collab` 用 `ctx.provide` 注册视觉桥；
  `settings.yaml` 需为 deepseek-v4-flash 声明 `input: [text, image]`。
