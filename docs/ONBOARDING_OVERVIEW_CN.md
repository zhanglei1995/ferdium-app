# Ferdium 项目 Onboarding 总览

本文档整理了本次关于 `ferdium-app` 项目的 onboarding 沟通内容，适合新同事快速建立对项目的整体认知。

## 1. 项目一句话介绍

Ferdium 是一个基于 Electron 的桌面应用，用来把 WhatsApp、Slack、Telegram 等多种网页服务统一聚合到一个桌面工作台中，并提供工作区、待办、下载管理、自定义样式、本地持久化等扩展能力。

从工程形态上看，它不是单纯的前端项目，而是由以下三部分组成：

- Electron 主进程
- React + MobX 渲染层
- 内置 AdonisJS 本地服务

## 2. 总体架构

```mermaid
flowchart LR
    A["Electron Main Process"] --> B["Renderer: React UI"]
    A --> C["IPC API"]
    B --> C
    B --> D["MobX Stores"]
    D --> E["Actions"]
    D --> F["API Layer"]
    F --> G["Local API"]
    F --> H["Server API"]
    G --> I["Internal Server (AdonisJS)"]
    I --> J["SQLite / Local Persistence"]
    B --> K["Webviews / Services"]
    L["recipes/ Service Recipes"] --> K
```

可以把项目拆成五层理解：

### 2.1 桌面壳层

入口在 [src/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/index.ts)。

职责包括：

- 创建和管理窗口
- 单实例控制
- 系统托盘、快捷键、下载、窗口状态恢复
- Deep link、权限处理、平台差异适配
- 主进程与渲染进程的 IPC 桥接

### 2.2 界面层

入口在 [src/app.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/app.tsx)，路由在 [src/routes.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/routes.tsx)。

职责包括：

- 渲染登录、设置、服务管理、工作区等页面
- 初始化 `api`、`actions`、`stores`
- 组织用户交互流程

### 2.3 状态层

核心装配在 [src/stores/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/index.ts)。

主要 Store 包括：

- `AppStore`：应用生命周期和全局状态
- `SettingsStore`：用户设置
- `ServicesStore`：服务实例管理
- `UserStore`：用户与认证
- `UIStore`：弹窗、侧栏等界面状态
- `GlobalErrorStore`：全局错误状态

### 2.4 功能模块层

位于 [src/features](/C:/Users/zhanglei/workspace/ferdium-app/src/features)。

典型模块包括：

- `workspaces`
- `todos`
- `quickSwitch`
- `communityRecipes`
- `serviceProxy`
- `webControls`

### 2.5 数据与本地后端层

位于 [src/internal-server](/C:/Users/zhanglei/workspace/ferdium-app/src/internal-server)。

这是内置在桌面应用中的本地服务，负责：

- 本地数据持久化
- 偏好设置保存
- 配方及部分本地业务逻辑
- SQLite 数据读写

## 3. 关键目录地图

```text
ferdium-app/
├─ src/
│  ├─ index.ts                 # Electron 主进程入口
│  ├─ app.tsx                  # React 渲染进程入口
│  ├─ routes.tsx               # 前端路由
│  ├─ electron/                # 主进程能力与 IPC
│  ├─ stores/                  # MobX 状态中心
│  ├─ features/                # 业务功能模块
│  ├─ containers/              # 页面级容器组件
│  ├─ components/              # 通用 UI 组件
│  ├─ api/                     # API 抽象层
│  ├─ internal-server/         # 本地 AdonisJS 服务
│  ├─ helpers/                 # 工具函数
│  ├─ themes/ / styles/        # 主题与样式
│  ├─ i18n/                    # 国际化
│  └─ webview/                 # 服务网页承载相关
├─ recipes/                    # 服务配方子模块
├─ scripts/                    # 构建/迁移/辅助脚本
├─ test/                       # 测试
└─ package.json                # 脚本、依赖、工程配置
```

## 4. 启动时序

```mermaid
sequenceDiagram
    participant OS as "Operating System"
    participant Main as "Electron Main"
    participant Renderer as "React Renderer"
    participant Stores as "MobX Stores"
    participant API as "API Layer"
    participant Local as "Internal Server"
    participant Recipe as "Recipe / Service"

    OS->>Main: Launch app
    Main->>Main: Create window / init settings / single-instance lock
    Main->>Renderer: Load renderer page
    Renderer->>API: Create ServerApi + LocalApi
    Renderer->>Stores: Build stores and initialize()
    Stores->>Local: Read local settings/data
    Stores->>Recipe: Load available services/recipes
    Renderer->>Renderer: Render routes and layout
    Renderer->>Recipe: Open selected service in webview
    Main<->>Renderer: IPC for native capabilities
```

白话版流程：

1. 用户启动应用。
2. Electron 主进程初始化窗口和桌面能力。
3. 主窗口加载前端页面。
4. React 入口创建 `api`、`router`、`stores`。
5. 各个 store 执行初始化逻辑，读取本地设置和服务配置。
6. 渲染设置页、服务页、工作区等界面。
7. 用户打开具体服务后，由 recipe 和 webview 共同承载第三方网页服务。
8. 需要系统能力时，通过 IPC 找主进程配合。

## 5. 服务接入是怎么工作的

`recipes/` 是项目里非常关键的一层，可以理解为服务接入的“配方系统”。

一个 recipe 通常会定义：

- 服务名称
- 默认 URL
- 图标或展示信息
- 注入脚本或样式
- 未读消息识别逻辑
- 登录状态或页面行为适配

因此，Ferdium 不是把所有服务都硬编码在主应用里，而是通过 `recipes` 扩展服务生态。

## 6. 新增服务和新增功能的典型改动面

### 6.1 新增一个服务

通常优先通过 `recipes` 接入，而不是直接在主应用中硬编码。

常见涉及：

- [recipes](/C:/Users/zhanglei/workspace/ferdium-app/recipes)
- [src/stores/ServicesStore.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/ServicesStore.ts)
- `src/containers/settings/` 下的服务管理页面
- `src/webview/` 或相关功能模块
- `src/internal-server/` 中的持久化逻辑

可以简单概括为：

- `recipe` 决定怎么接
- `ServicesStore` 决定怎么管
- 设置页面决定怎么配
- `webview` 决定怎么运行

### 6.2 新增一个产品功能

通常沿着下面这条链路排查和开发：

- `src/features/`：功能模块入口
- `src/stores/`：全局状态和业务状态
- [src/routes.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/routes.tsx)：页面入口
- `src/containers/` 与 `src/components/`：UI 实现
- `src/api/`：本地或远程接口访问
- `src/electron/`：桌面能力与 IPC
- `src/internal-server/`：本地持久化支持

## 7. 新同事推荐阅读顺序

建议先按下面顺序建立心智模型：

1. [package.json](/C:/Users/zhanglei/workspace/ferdium-app/package.json)
2. [src/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/index.ts)
3. [src/app.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/app.tsx)
4. [src/routes.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/routes.tsx)
5. [src/stores/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/index.ts)
6. [src/stores/ServicesStore.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/ServicesStore.ts)
7. [src/stores/SettingsStore.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/SettingsStore.ts)
8. `src/features/workspaces`
9. `src/features/todos`
10. `recipes/`

## 8. 第一周 onboarding 建议

### 第一天：先把项目跑起来

重点理解 [package.json](/C:/Users/zhanglei/workspace/ferdium-app/package.json) 中这些脚本：

- `pnpm dev`
- `pnpm start`
- `pnpm start:all-dev`

目标是知道：这个项目通常是先构建渲染端，再由 Electron 启动桌面应用。

### 第二天：看启动主链路

建议按下面顺序读：

- [src/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/index.ts)
- [src/app.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/app.tsx)
- [src/routes.tsx](/C:/Users/zhanglei/workspace/ferdium-app/src/routes.tsx)
- [src/stores/index.ts](/C:/Users/zhanglei/workspace/ferdium-app/src/stores/index.ts)

读完后应能回答：

- Electron 主进程从哪里启动
- React 从哪里渲染
- 路由在哪里定义
- Stores 如何装配与初始化

### 第三到四天：挑一个功能模块精读

优先看边界较清晰的模块，例如：

- `src/features/workspaces`
- `src/features/todos`

目标是顺着“页面 -> store -> 数据来源”走通一次。

### 第五天：改一个小需求

例如：

- 改一个设置项文案
- 调整一个页面展示逻辑
- 修一个明显的 UI 问题
- 给列表补一个轻量交互

这样可以完整走一遍：

1. 定位代码
2. 修改 UI 或 Store
3. 本地运行验证
4. 确认影响范围

## 9. 排查问题时的心法

接到一个 bug 时，先判断它属于哪一层：

- 页面显示问题：看 `routes`、`containers`、`components`
- 状态问题：看 `stores`
- 服务接入或加载问题：看 `ServicesStore`、`features`、`webview`、`recipes`
- 桌面行为问题：看 `src/electron`
- 本地持久化问题：看 `src/internal-server`

每次看代码时，优先回答三个问题：

- 功能入口在哪
- 状态由谁持有
- 副作用最终发生在哪

## 10. 对新同事最重要的三个认知

- 这不是单纯的前端项目，而是 Electron、React 和本地服务组合起来的桌面应用。
- 真正的业务核心不只是页面，而是“服务管理 + 配方机制 + 状态流转”。
- 很多小需求都会横跨 UI、Store、IPC、Local Server 几层，先判断起点层级，效率会高很多。
