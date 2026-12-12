# agy-max-plugins

Antigravity Max 的插件仓库。这里放 11 个内置/可选插件，核心仓库另行负责宿主、安装器与插件市场。

## 目录

```
plugins/<id>/          插件源码（module.json + service.mjs + 客户端脚本 + lib/）
tests/                 跨插件的集成测试
scripts/register-core.mjs  测试时注册核心解析钩子
scripts/build.mjs      打包、签名、生成 catalog 与离线集合
```

插件启动时由核心加载 `serverEntry`；客户端脚本由核心按 `clientStage` 顺序插入页面。

## 插件只能通过 `@agy-max/core/<file>` 访问核心

运行时插件代码只允许两种导入：

1. 自己目录内的相对路径；
2. `@agy-max/core/<file>`，且 `<file>` 必须在核心的公开列表内。

公开文件：`agy-fast-bundle.mjs`、`analytics.mjs`、`credential-vault.mjs`、`dashboard.mjs`、`database.mjs`、`goals.mjs`、`launcher.mjs`、`memory-booster.mjs`、`package.mjs`、`paths.mjs`、`pricing.mjs`、`prism-service.mjs`、`protobuf.mjs`、`proxy.mjs`、`session-parser.mjs`、`settings.mjs`、`ssh-remote.mjs`、`ssh-uninstall-credentials.mjs`、`transcript-search.mjs`、`update-manager.mjs`、`updates.mjs`、`workspace-explorer.mjs`。

`@agy-max/core-src/<path>` 只给测试读取核心内部文件，运行时禁止使用；`tests/plugin-contract.test.mjs` 会检查这条规则。

## module.json

- `id`、`version`、`coreApi`（当前为 2）
- `defaultInstalled`、`category`、`displayName`、`description`（多语言对象）
- `serverEntry`、`settingsSchema`
- `clientScripts`、`clientStage`、`clientStages`、`clientOrder`
- `clientHelpers`（插件自己的辅助脚本）、`coreClientHelpers`（核心内联的 `dashboard.mjs`、`account-helpers.mjs`、`zh-tw.mjs`）
- `inlineModuleScripts`、`dataFiles`、`sharedDataFiles`

`settingsSchema` 导出的 `*_KEYS` 必须与核心 `MODULE_CATALOG` 的 `settingsKeys` 一致（有测试校验）。

新插件的设置项放在插件自己这里，不进核心：`settings.mjs` 导出 `PLUGIN_SETTINGS = { defaults, validate(key, value), coerce(key, value) }`，`module.json` 写同样的 `settingsKeys`（彻底清除时删除），核心目录里该插件的 `settingsKeys` 留空。插件加载时核心登记这些设置项，卸载时注销，已保存的值留在设置文件里供重装使用。`pet-bot` 是第一个这样做的插件。

窗口端插件可在 `__agyModuleBus.registerController(id, { id: 'main', create(env) })` 登记控制器，返回 `{ syncOptions?, renderSettingsSection?, dispose? }`；核心在插件启用时创建，停用或卸载时销毁。需要操作其他会话的插件用 `__agyNativeAdapter.conversations`（`list`、`createProject`、`create`、`send`、`cancel`、`readTrajectory`）。

## 测试

测试需要同级的核心仓库，或通过环境变量指定：

```sh
npm test
AGY_MAX_CORE_DIR=/path/to/agy-max npm test
```

`scripts/register-core.mjs` 会调用核心的 `registerPluginResolver()`，并用 `@agy-max/core-src/<path>` 映射到核心检出目录，供集成测试读取 `native-host`、客户端源码和 `sidecars/`。

本机若设置了 `http://127.0.0.1:1082` 之类的代理环境变量，`ssh-remote-egress` 里“普通登录保留自己的网络”一条会失败，这是环境导致的既有基线问题。

## 构建与签名

```sh
npm run build                     # 输出到 dist/
node scripts/build.mjs /tmp/out --tag plugins-2026.12.13
```

私钥从 `AGY_PLUGINS_SIGNING_KEY` 读取，默认 `~/.config/agy-max-plugins/signing-key.pem`；缺失时会自动生成，绝不会写进仓库或打印内容。

产物：

- `agy-plugin-<id>-v<version>.bundle.gz`：核心可直接安装的模块包，ed25519 签名覆盖 id、version 和每个文件的 sha256。
- `catalog.json` / `catalog.json.sig`：插件目录及其签名。
- `agy-max-plugins-offline-<tag>.collection.gz`：离线导入集合。

插件需要更高的核心接口时，旧核心仍要能装到旧版：用 `--carry <已发布的 .bundle.gz>` 把旧版原样带进新目录（要求同一把密钥签名）。核心会按自己支持的接口挑最新的一版。

发布时把上述文件上传到 `wangbingnan136/agy-max-plugins` 的 GitHub Release；核心从 `https://github.com/wangbingnan136/agy-max-plugins/releases/latest/download/catalog.json` 读取目录。

## 开发调试

在核心的 RPC 里挂载本地插件目录，改完重启宿主即可：

```
modules.mountDev { id, path }
modules.unmountDev { id }
```

核心只认 `module.json` 里的 `id`，不会复制或删除开发者目录。
