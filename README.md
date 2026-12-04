# 用电需求分析知识库

Vue 3 + Element Plus 知识库子应用。业务页面集中在 `src/pages/knowledge-base`，支持独立开发和 single-spa / SystemJS 接入。

## 本地开发

建议 Node.js 22、pnpm 10.28.0。

```bash
npx pnpm@10.28.0 install
npx pnpm@10.28.0 dev
```

独立运行支持以下模式，默认 `pnpm dev` 启动 Mock：

```bash
pnpm dev:mock    # 本地 Mock，不请求后端；账号：admin / 12345678
pnpm dev:local   # 本地后端，通过 /api 代理到 127.0.0.1:3000
pnpm dev:java    # 本地 Java 后端，通过 /api 代理到 127.0.0.1:8080
pnpm dev:server  # 服务器真实后端：https://120.46.206.202/api/
```

连接真实后端时使用以下账号；密码以对应后端环境的配置为准，不使用 Mock 演示密码。

| 账号 | 身份 | 角色代码 |
| --- | --- | --- |
| `admin` | 国网总部知识运营组 | `hq` |
| `admin01` | 福建泉州市公司分析专责 | `qz` |
| `admin02` | 福建省公司分析专责 | `fj` |
| `admin03` | 蒙东赤峰市公司分析专责 | `cf` |
| `admin04` | 蒙东省公司分析专责 | `md` |
| `admin05` | 柔性专家 | `ex` |

部署构建默认使用服务器真实后端：

```bash
npx pnpm@10.28.0 build          # 独立站点 dist/，连接服务器真实后端
npx pnpm@10.28.0 build:micro    # single-spa 子应用 dist-micro/
npx pnpm@10.28.0 exec vitest run
```

主应用接入、会话字段、路由和部署要求见 [主应用接入说明](docs/主应用接入.md)。接口接入见 [知识库接口草案](docs/知识库接口草案.md)。
服务器发布步骤见 [前端部署](docs/前端部署.md)。

## 目录

- `src/pages/knowledge-base`：智能问答、知识、文档库、待办、运营及新增、上传流程
- `src/auth/session.ts`：主应用会话和本地演示登录的适配点
- `src/router/index.ts`：仅保留知识库与登录路由
- `src/http/axios.ts`：知识库接口请求与令牌注入
- `src/main.ts`：独立站点入口
- `src/micro.ts`：single-spa 生命周期入口
- `src/styles`：Element Plus 的 `kb` 样式命名空间及页面基础样式

项目保留原底座的 MIT 许可证，来源说明见 [项目底座说明](docs/项目底座说明.md)。
