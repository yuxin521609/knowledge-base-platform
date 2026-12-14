# 用电需求分析知识库

Vue 3 + Element Plus 知识库子应用。业务页面集中在 `src/pages/knowledge-base`，支持独立开发和 single-spa / SystemJS 接入。

## 本地开发

使用 pnpm 10.28.0。项目通过 `.npmrc` 固定检查运行时为 Node.js 22.22.1，首次运行 pnpm 命令会自动下载并缓存该版本，无需切换机器全局 Node。

```bash
npx pnpm@10.28.0 install
npx pnpm@10.28.0 dev
```

当前版本全部运行入口使用后端接口，默认 `pnpm dev` 启动后端接口接入模式：

```bash
pnpm dev:client  # 后端接口，默认同源 /api/v1/knowledge
```

旧的 dev:mock/dev:local/dev:java/dev:server 命令作为后端接口模式的兼容别名保留，不再请求自有 Node、Java 或 Mock。

浏览器沿用平台登录会话，服务令牌及组织身份由可信网关注入；不调用自有账号密码登录。开发联调可在本地 `.env.local` 设置 `VITE_CLIENT_PROXY_TARGET=https://实际后端网关源站`，再重启 Vite。没有配置时照常同源请求并报错，不阻拦页面操作，也不回退旧服务器。

临时使用固定 Token 联调时，在 `.env.local` 填写 `VITE_CLIENT_DEBUG_TOKEN`（普通服务令牌）和 `VITE_CLIENT_DEBUG_WORKFLOW_TOKEN`（工作流令牌）后重启。开发请求按接口范围添加 Bearer 请求头；此配置不进入 Git，也不用于生产构建，详见 [后端接口接入](docs/后端接口接入.md#临时-token-联调)。

部署构建默认使用同源后端接口：

```bash
npx pnpm@10.28.0 build          # 独立站点 dist/，请求同源后端网关
npx pnpm@10.28.0 build:micro    # single-spa 子应用 dist-micro/
npx pnpm@10.28.0 exec vitest run
```

## 文档

当前维护以下三份文档：

| 文档                                         | 用途                                                      |
| -------------------------------------------- | --------------------------------------------------------- |
| [后端接口接入](docs/后端接口接入.md)         | 本地启动、部署、平台会话、当前能力及限制                  |
| [后端接口补充需求](docs/后端接口补充需求.md) | 发给后端：知识/文档库缺少的接口、参数、返回字段和验收场景 |
| [主应用接入](docs/主应用接入.md)             | single-spa / SystemJS 挂载、资源与路由约定                |

历史更新、原型分析、自有接口草案及重复清单统一移入 [docs/archive](docs/archive/)，仅保留历史参考，不作为当前启动、部署或接口契约依据。

## 提交检查

提交钩子先运行 `pnpm exec lint-staged`，再运行 `pnpm run typecheck`。使用项目本地依赖和固定 Node，避免 IDE/终端选择旧 Node 后出现 ESLint 运行错误。

lint-staged 只检查支持的代码、样式和文档格式；`.env` 不交给 ESLint，自动生成的 `types/auto` 和历史文档 `docs/archive` 不参与格式化。其余代码校验规则继续生效。

如果提交失败，先按报错修复，再用 `pnpm exec lint-staged` 和 `pnpm run typecheck` 验证。lint-staged 失败时会还原该次自动修复，不能靠重复提交消除不可自动修复的错误。

## 目录

- `src/pages/knowledge-base/client`：后端类型、接口、适配层及审核流程；独立替代页面未用于当前路由
- `src/auth/session.ts`：平台会话读取；其中旧独立登录方法只作历史兼容
- `src/router/index.ts`：保留原知识库页面，业务请求由后端适配层接管；旧登录地址重定向知识库
- `src/pages/knowledge-base/client/http.ts`：后端请求、错误编号、Cookie和下载处理
- `src/main.ts`：独立站点入口
- `src/micro.ts`：single-spa 生命周期入口
- `src/styles`：Element Plus 的 `kb` 样式命名空间及页面基础样式

项目最初基于 [un-pany/v3-admin-vite](https://github.com/un-pany/v3-admin-vite) 开发（原始版本 `c2c895d71d571e9c18c2453fa85469a479c79fc6`），保留其 MIT 许可证，见 [LICENSE](LICENSE)。
