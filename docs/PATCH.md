# dsh-llm-pi-ai 视觉桥补丁说明(v0.3)

请以管理员身份对 DSH 安装里的这个文件做两处修改:
  D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai\lib\index.js

> 注意:该文件与 `~/.dsh/profiles/node_modules/@deepseek-ai/dsh-llm-pi-ai/lib/index.js` 是硬链接(同一文件),只改一处即可。

## 需要先放开写权限(管理员 PowerShell):
takeown /f "D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai" /r /d y
icacls "D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai" /grant "$env:USERNAME:(OI)(CI)M" /t
（若 takeown 处目录本来 owner 就是当前用户，可只跑 icacls。）

## 第一处:stream() 里的图片处理逻辑(视觉桥分支)

把原来这段(在 `let containsImage = options.messages.some((message) => contentHasImage(message.content));` 之后):

    if (containsImage && !model.input.includes("image")) {
        if (typeof this.config.resolveVisionBridge === "function") {
            await this.config.resolveVisionBridge({ messages: options.messages, model, attachments: typeof this.config.resolveAttachments === "function" ? this.config.resolveAttachments() : void 0 }).then((bridged) => { options = Object.assign({}, options, { messages: bridged.messages }); });
            containsImage = options.messages.some((message) => contentHasImage(message.content));
        } else {
            throw new LlmError(`pi-ai model "${model.id}" does not support image input`, "UNSUPPORTED_CONTENT");
        }
    }

替换为(v0.2+ 逻辑:**只要含图且有视觉桥,就无条件先走桥**,与模型是否声明 image 输入无关——因为 settings 里 deepseek 声明了 `input: [text, image]` 以放行发图,所以不能用模型能力来关断桥):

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

（同时把原行 `const containsImage = ...` 改成 `let containsImage = ...`）

## 第二处:适配器接线
在 `new PiAiAdapter({ ... })` 对象里,`resolveAttachments` 那行后加一行:

    resolveVisionBridge: (req) => ctx.get("visionBridge")?.(req)

> ⚠️ 必须把 `req` 传进去并**调用**桥(`?.(req)` 返回桥的 Promise)。不能写成
> `resolveVisionBridge: () => ctx.get("visionBridge")` —— 那会返回函数本身,
> 调用点取 `.then` 时报 `resolveVisionBridge(...).then is not a function`(v0.2 的坑,已修)。

改完保存，重启 Harness 即可。

## 版本变更说明
- **v0.3**:修复适配器接线 bug——旧写法 `() => ctx.get("visionBridge")` 返回桥函数本身而非调用结果,
  含图请求报 `this.config.resolveVisionBridge(...).then is not a function`。改为
  `(req) => ctx.get("visionBridge")?.(req)`,调用点同步改为 `const bridged = await …` + 结果判空。
- **v0.2**:触发条件从「含图且模型不支持图片」改为「含图且有桥则无条件桥接」——修复了声明
  `input: [text, image]` 后桥不触发、图片直发 deepseek 报 `unknown variant image_url` 的问题;
  dsh-vision-collab 改用 `ctx.provide` 注册视觉桥(旧版 `ctx.set` 在 cordis v4 下直接抛错,插件从未加载成功);
  settings.yaml 中 deepseek-v4-flash 声明 `input: [text, image]`(放行发图,图片随后被桥替换成文字)。
