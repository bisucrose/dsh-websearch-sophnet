# Sophnet Web Search · DeepSeek Harness 插件

把你从 Sophnet 导出的 `moltbot/search/web` 搜索方法封装成 DSH 原生 **搜索 Provider**。模型仍使用 Harness 自带的 `web_search` / `web_fetch`，不新增同名工具，也不通过模型生成搜索内容。

## 安装

需要已安装 DeepSeek Harness（DSH）`0.3.0` 或更高版本。本包是 DSH 插件，离开 DSH 环境无法独立运行。

在 DSH 中安装：**插件 → 市场 → 搜索 `dsh-web-search-sophnet`**，或通过 DSH 插件管理器安装 npm 包。

安装后请先到 **插件 → 已安装 → Sophnet 联网搜索 → 配置** 填写 Sophnet API Key（见下方「配置」）。

## 功能

- 注册 Provider ID：`sophnet`，接入 `ctx.web`。
- 保持原接口：POST `https://www.sophnet.com/api/open-apis/moltbot/search/web`，请求体仅包含 `query`；在客户端裁剪结果数量。
- 支持 DSH 凭据引用、环境变量和原 OpenClaw 配置；不会把 Key 写进日志。
- 返回结构化标题、链接、摘要和发布时间；过滤无效链接并按 URL 去重。
- 支持超时、取消、错误分类和 2 MiB 响应上限。
- 默认仅在未指定搜索引擎或仍为内置默认引擎时选择 Sophnet；**不会覆盖显式选择的 `ddg` 等其他 Provider**。

## 凭据读取顺序

1. 插件配置中的 `apiKey`（不推荐明文保存）。
2. DSH 凭据服务中的 `apiKeyEnv` 引用，默认 `SOPHNET_API_KEY`；也会尝试 `SOPH_API_KEY`。
3. `~/.openclaw/openclaw.json` 的 `tools.web.search.sophnet.apiKey`。
4. 同一文件的 `models.providers.sophnet.apiKey`。
5. 启动环境变量 `SOPHNET_API_KEY`、`SOPH_API_KEY`。

建议在插件配置里保持 `apiKeyEnv: SOPHNET_API_KEY`，把实际 Key 存到 DSH 凭据服务，不要提交到软件包。

## 配置

打开 DSH 侧栏 **插件 → 已安装 → Sophnet 联网搜索**，该行带有 **配置（Configure）** 按钮，点开即是本插件的配置页，改完点 **保存** 生效（字段均为热更新，无需重启）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| 服务地址（`baseURL`） | `https://www.sophnet.com` | 服务源，只接受 HTTPS（localhost 允许 http）；搜索路径固定，避免把凭据发往任意路径 |
| 凭据引用名（`apiKeyEnv`） | `SOPHNET_API_KEY` | API Key 在 DSH 凭据服务中的引用名 |
| API Key | 空 | 只写不读：保存时写入上面的凭据引用；留空则保持现有 Key 不变。页面会显示该引用当前「已配置 / 未配置」 |
| 默认结果数（`defaultCount`） | `10` | 未指定数量时返回的结果数，1–10 |
| 最大结果数（`maxCount`） | `10` | 单次搜索最多返回的结果数，1–10。接口单次固定返回约 10 条，不接受数量参数，调大无效 |
| 超时（`timeoutMs`） | `15000` | 请求超时，1000–120000 毫秒 |
| 自动选用（`autoSelect`） | `true` | 未指定搜索引擎或仍为内置默认引擎时自动选择 Sophnet；不会覆盖明确选择的其他引擎 |

配置页的 Key 写入的是 DSH 凭据服务（而不是明文配置），与上面「凭据读取顺序」第 2 条对应。若你想改用别的引用名，先改「凭据引用名」并保存，再填写 Key。

如需明确指定引擎，请在当前 Profile 的 `web` 配置中设置：

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: sophnet
    fetchProvider: http
```

> 修改 `web` 配置会替换该行的整个 `config`，请保留 `fetchProvider` 等其他现有字段。若禁用本插件，记得把 `searchProvider` 改回仍已注册的 Provider。

## 测试

```sh
npm test
```

测试通过 `test/resolve-peer.mjs` 把可选的 `@deepseek-ai/schemastery` 对等依赖映射到 DSH Profile 目录（与 Host 运行时的解析位置一致）；单元测试使用模拟响应，不消耗 Sophnet 配额、不读取真实 Key。
