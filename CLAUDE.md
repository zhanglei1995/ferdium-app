# CLAUDE.md

本文件为 Claude Code (claude.ai/code) 在本项目中工作时提供指导。

## 项目概述

Ferdium 是一款支持 WhatsApp、Slack、Telegram、Hangouts 等多种服务的消息应用。它是一个基于 Electron 的桌面应用程序，前端使用 React，状态管理使用 MobX，并内置 AdonisJS 本地服务器用于数据持久化。

## 开发命令

```bash
# 启动开发模式（监听模式，构建渲染进程）
pnpm dev

# 运行 Electron 应用（需要先构建）
pnpm start

# 同时运行开发服务器和 Electron 应用
pnpm start:all-dev

# 使用本地 API 服务器运行
pnpm start:local

# 使用线上 API 运行
pnpm start:live

# 调试模式（详细日志）
pnpm debug

# 生产构建
pnpm build

# 运行测试
pnpm test
pnpm test:watch  # 监听模式

# 类型检查
pnpm typecheck

# 代码检查
pnpm lint
pnpm lint:fix

# Biome 代码检查
pnpm biome:check
pnpm biome:check:fix

# 运行单个测试文件
pnpm test -- path/to/test.test.ts

# 准备代码（类型检查 + 代码检查 + biome + prettier + i18n）
pnpm prepare-code
```

## 架构

### 技术栈
- **框架**: Electron 37.6.0
- **前端**: React 18.3.1 + TypeScript
- **状态管理**: MobX 6.x + mobx-react
- **UI 库**: Material UI (@mui/material)
- **本地服务器**: AdonisJS 5.x + SQLite
- **打包工具**: esbuild
- **打包工具**: electron-builder
- **包管理器**: pnpm 10.14.0

### 关键目录
- `src/` - 主应用源码
- `src/electron/` - Electron 主进程（窗口管理、IPC、系统集成）
- `src/components/` - React UI 组件
- `src/stores/` - MobX 状态存储（AppStore、SettingsStore、ServicesStore 等）
- `src/features/` - 功能模块（todos、workspaces、quickSwitch、serviceProxy 等）
- `src/api/` - 服务通信 API 层
- `src/internal-server/` - AdonisJS 本地服务器（设置/偏好存储）
- `src/helpers/` - 工具函数
- `recipes/` - Git 子模块，包含服务配方

### 状态管理
应用使用位于 `src/stores/` 的 MobX 状态存储。主要存储：
- `AppStore` - 应用状态
- `SettingsStore` - 用户偏好设置
- `ServicesStore` - 服务/配方管理
- `UIStore` - UI 状态（模态框、侧边栏等）
- `UserStore` - 用户认证

### 调试
由于 Electron 存在可能导致数据丢失的 bug，请使用 `src/preload-safe-debug` 模块而非直接使用 `debug` 包：

```typescript
import debug from '../preload-safe-debug';
const log = debug('Ferdium:feature');
```

### IPC 通信
Electron 主进程和渲染进程通过 IPC 通信。API 处理器位于 `src/electron/ipc-api/`。

### 本地服务器
内部服务器（AdonisJS）负责：
- 本地数据存储（SQLite）
- 配方管理
- 用户设置持久化
- Franz 账户导入

## 重要说明

- 需要 Node 22.18.0 和 pnpm 10.14.0（在 package.json 中通过 volta 强制执行）
- `recipes/` 目录是 Git 子模块 - 使用 `git submodule update --init --recursive` 初始化
- i18n 使用 formatjs 的提取/编译工作流
- Prettier 和 ESLint 处理代码格式化