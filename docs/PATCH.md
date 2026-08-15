# dsh-llm-pi-ai 适配器补丁说明（v0.3）

对 DSH 安装目录中的以下文件应用两处修改（需管理员权限）：

    D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai\lib\index.js

> 说明：该文件与 `~/.dsh/profiles/node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/index.js`
> 为硬链接（同一文件），仅需修改一处。

## 一、授予写权限（管理员 PowerShell）

    takeown /f "D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai" /r /d y
    icacls "D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai" /grant "$env:USERNAME:(OI)(CI)M" /t

（若该目录的 owner 已是当前用户，可仅执行 icacls。）

## 二、修改一：stream() 中的图片处理逻辑（视觉桥分支）

将以下代码段（位于 `let containsImage = options.messages.some((message) => contentHasImage(message.content));` 之后）：

    if (containsImage && !model.input.includes("image")) {
        if (typeof this.config.resolveVisionBridge === "function") {
            await this.config.resolveVisionBridge({ messages: options.messages, model, attachments: typeof this.config.resolveAttachments === "function" ? this.config.resolveAttachments() : void 0 }).then((bridged) => { options = Object.assign({}, options, { messages: bridged.messages }); });
            containsImage = options.messages.some((message) => contentHasImage(message.content));
        } else {
            throw new LlmError(`pi-ai model "${model.id}" does not support image input`, "UNSUPPORTED_CONTENT");
        }
    }

替换为（v0.2 起：只要含图且存在视觉桥，则无条件先经视觉桥处理，与模型是否声明图像
输入无关——settings 中 deepseek 声明了 `input: [text, image]` 以通过发图门禁，
故不能以模型能力作为桥的关断条件）：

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

（同时将原行 `const containsImage = ...` 改为 `let containsImage = ...`。）

## 三、修改二：适配器接线

在 `new PiAiAdapter({ ... })` 对象的 `resolveAttachments` 一行之后新增：

    resolveVisionBridge: (req) => ctx.get("visionBridge")?.(req)

> 注意：必须将 `req` 传入并调用视觉桥（`?.(req)` 返回桥的 Promise）。若写成
> `resolveVisionBridge: () => ctx.get("visionBridge")`，则返回的是桥函数本身，
> 调用点执行 `.then(...)` 时会报 `resolveVisionBridge(...).then is not a function`
> （v0.2 期间存在的问题，已修复）。

## 四、生效方式

修改并保存后，重启 Harness 生效。

## 版本变更说明

- **v0.3**：修复适配器接线问题——原写法 `() => ctx.get("visionBridge")` 返回桥函数
  本身而非调用结果，含图请求报 `this.config.resolveVisionBridge(...).then is not a function`。
  现改为 `(req) => ctx.get("visionBridge")?.(req)`，调用点同步改为 `await` + 结果判空。
- **v0.2**：触发条件由「含图且模型不支持图片」改为「含图且有视觉桥则无条件桥接」，
  修复声明 `input: [text, image]` 后桥不触发、图片直发 deepseek 报
  `unknown variant image_url` 的问题；`dsh-vision-collab` 改用 `ctx.provide` 注册
  视觉桥（`ctx.set` 在 cordis v4 下直接抛错，插件从未加载成功）；`settings.yaml`
  需为 `deepseek-v4-flash` 声明 `input: [text, image]`（图片随后被桥替换为文字，
  不会进入 deepseek 的请求）。
