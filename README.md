# dsh-vision-plugin

Multi-model vision collaboration for DeepSeek Harness: **deepseek stays the
sole conversation model; a multimodal model (mimo-v2.5) works as its "eyes"**
— images are read by mimo-v2.5, converted to text descriptions, and injected
into deepseek's context. deepseek never receives image bytes.

DeepSeek Harness 多模型协同看图插件：**deepseek 是唯一、全程的对话模型和回答者**；
图片由 mimo-v2.5 只作"眼睛"读取，转成文字描述注入 deepseek 的上下文。图片字节绝不发给 deepseek。

- **版本**: v0.3.0
- **许可证**: MIT

---

## 核心定位（不可动摇的底线）

> **deepseek 是唯一、全程的对话模型和回答者。** 图片视觉能力是"附加在 deepseek
> 这个默认模型身份上"的，mimo-v2.5 只是它的"眼睛"，**绝不由 mimo 取而代之，
> 也不出现在对话/回答里**。

## 特性

1. **默认模型不变**：deepseek-v4-flash 保持默认对话模型，纯文本对话完全不受影响。
2. **直发图片可用**：把图片拖进输入框直接发送，不会报"当前模型不支持视觉 / image_url"。
3. **多模型协同（非切换）**：deepseek 收到含图请求 → mimo-v2.5 只做"读图"（像素→文字描述）
   → 描述以文字注入 deepseek 上下文 → deepseek 自己组织最终回答。
4. **兜底工具**：`image_vision` 工具——给图片路径即可让模型直接看懂。
5. **独立、可分享**：不依赖 cc-switch、不依赖 Codex、不依赖本地转发端口；
   不含任何硬编码密钥，凭据自动来自 Harness 自己的供应商凭据（`OPENCODE_GO_API_KEY` / `~/.dsh/.credentials.yaml`）。

## 架构

| 组成部分 | 说明 |
|---|---|
| `plugins/dsh-vision-collab` | 注册 `visionBridge` 服务：读图 → 调 mimo-v2.5 → 把图片块替换成文字块 |
| `plugins/dsh-vision` | 提供 `image_vision` 兜底工具（指定图片路径看图） |
| 适配器补丁（见 `docs/PATCH.md`） | 修改 `dsh-llm-pi-ai`：含图且有桥时无条件走桥，图片字节不进 deepseek 的请求 |
| `settings.yaml` 声明 | deepseek-v4-flash / mimo-v2.5 声明 `input: [text, image]`（界面放行发图） |

```
用户发图 → host 门禁放行(input 声明) → 适配器发现图片块 → visionBridge
         → mimo-v2.5 读图(每图独立请求) → 文字描述替换图片块 → deepseek 只收到文字 → 回答
```

## 安装

> 前置：DeepSeek Harness 桌面版；一个 OpenAI 兼容的 API key（本项目默认 opencode-go 套餐，
> 也可在插件配置里换成任意兼容端点）。

1. **放置插件**：把 `plugins/dsh-vision`、`plugins/dsh-vision-collab` 两个目录复制到
   `~/.dsh/profiles/web/node_modules/@deepseek-ai/` 下。
2. **注册插件**：编辑 `~/.dsh/profiles/web/cordis.patch.yml`，加入：
   ```yaml
   - insert:
       - id: dsh-vision
         name: '@deepseek-ai/dsh-vision'
       - id: dsh-vision-collab
         name: '@deepseek-ai/dsh-vision-collab'
   ```
3. **声明输入能力**：在 `~/.dsh/settings.yaml` 的 `llm-pi-ai.providers.opencode-go.models`
   里给 `deepseek-v4-flash`（和 `mimo-v2.5`）加上 `input: [text, image]`（host 侧
   `MODEL_DOES_NOT_SUPPORT_IMAGES` 门禁才会放行发图）。
4. **打适配器补丁**：按 `docs/PATCH.md` 修改
   `D:\Program Files\DeepSeek Harness\resources\app\node_modules\@deepseek-ai\dsh-llm-pi-ai\lib\index.js`
   （需要管理员权限；该文件与 profile 副本是硬链接，只改一处即可）。
5. **重启 Harness**，然后直接拖图发送测试。

## 配置

`dsh-vision-collab` 的配置（`cordis.patch.yml` 中 insert 时传入 `config`）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `baseUrl` | `https://opencode.ai/zen/go/v1` | 视觉端点（OpenAI 兼容） |
| `model` | `mimo-v2.5` | 读图模型（必须是多模态） |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | 凭据引用的环境变量名 |
| `credentialsPath` | `~/.dsh/.credentials.yaml` | 凭据文件（env 里没有时回退读取） |
| `timeoutMs` | `120000` | 单次请求超时 |
| `maxTokens` | `4096` | 读图响应 token 预算 |
| `language` | `zh` | 描述语言 |

`dsh-vision` 工具同样支持 `baseUrl` / `model` / `apiKeyEnv` / `maxTokens` 等配置，
并可用 `DSH_VISION_BASE_URL` / `DSH_VISION_MODEL` / `DSH_VISION_API_KEY` 环境变量覆盖。

## 使用条件与注意事项

- **需要管理员权限**打适配器补丁（修改 `Program Files` 下的文件）；**DSH 升级会覆盖补丁，需重新打**。
- **图片会发送到视觉端点**（默认 opencode.ai 的 mimo-v2.5）做读图。使用前请确认你对
  图片内容的隐私要求与端点提供方的数据政策。
- **描述缓存是进程内存级**：同一张图（按 attachmentId）在同一进程内只读图一次；
  重启 Harness 后缓存清空，会重新读图。
- **补丁与 dsh-llm-pi-ai 的特定实现耦合**（`stream()` 内的图片处理逻辑），DSH 大版本更新
  后补丁位置可能失效，需要按 `docs/PATCH.md` 重新核对锚点。
- **包名使用 `@deepseek-ai` scope** 是 Harness 插件加载器的解析要求，本项目与 DeepSeek
  官方无任何关联，不构成官方插件的声明。
- 多张图时每张图独立并行请求；单张失败只降级为占位符，不影响整轮。
- 网关偶发返回空内容时会自动重试一次，并回退使用 `reasoning_content`。

## 开发方式声明（vibe coding）

> 本项目采用 **vibe coding** 方式开发：代码由 AI 协作生成，人类进行架构决策、
> 调试与修复。**代码未经第三方安全审计**，功能、可靠性与安全性请自行评估后再使用。
> 欢迎 fork、修改和提 PR。

## 版本

- `v0.3.0`：描述缓存（attachmentId）、每图独立并行请求、空内容重试 + `reasoning_content`
  回退、`maxTokens` 4096、修复同消息多图去重。详见 `CHANGELOG.md`。

## 许可证

[MIT](LICENSE) © 2026 Leif-Wang-021
