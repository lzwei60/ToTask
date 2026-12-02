# ToTask · 有条不紊

面向 **Windows 与 macOS** 的轻量个人桌面任务管理器。项目 → 任务 → 子任务，本地 SQLite 存储，Rust 后台时间提醒，无账号、无服务器、无多人协作。

## 下载安装

**[下载最新版 ToTask](https://github.com/lzwei60/ToTask/releases/latest)**。在发行页的 **Assets（附件）** 中选择对应系统的安装包。安装后即可离线创建项目和任务，无需注册账号或安装开发工具。

| 电脑 | 选择的文件 | 安装方式 |
| --- | --- | --- |
| Mac · Apple 芯片（M 系列） | 文件名含 `aarch64` 的 `.dmg` | 打开磁盘映像，把 ToTask 拖入「应用程序」 |
| Mac · Intel 芯片 | 文件名含 `x64` 或 `x86_64` 的 `.dmg` | 打开磁盘映像，把 ToTask 拖入「应用程序」 |
| Windows · x64 | `x64-setup.exe` | 双击运行，按向导安装。企业部署也可选 `.msi` |

可在 Mac 的「苹果菜单 → 关于本机」查看芯片。当前版本未配置正式代码签名，macOS Gatekeeper 或 Windows SmartScreen 可能提示无法验证开发者。Windows 首次安装时如缺少 WebView2，安装向导需要联网下载该组件。

第一次使用可直接添加任务。在「设置」中开启系统通知即可接收提醒，提醒需要应用在后台运行。换电脑前可在「设置 → 导出备份」保存 JSON 文件，再在新电脑恢复。

## 从源码运行

依赖：Node.js 20.19+（推荐 22）、Rust stable。

- macOS：安装 Xcode Command Line Tools：`xcode-select --install`。
- Windows：安装 Visual Studio Build Tools 的「使用 C++ 的桌面开发」、Windows SDK 与 Microsoft Edge WebView2。安装包可按 Tauri 默认策略引导安装缺失的 WebView2，此运行时体积不包含在应用安装包指标中。

```bash
npm ci
npm run desktop:dev
```

桌面启动与原生测试脚本兼容 Rust 已安装但 `$HOME/.cargo/bin` 尚未进入 PATH 的情况；没有找到 Rust 时，仍需通过官方 rustup 安装。

仅预览界面：

```bash
npm run dev
# http://127.0.0.1:1420
```

**浏览器预览仅使用 localStorage；不支持可靠后台提醒、托盘或开机启动，且不与桌面 SQLite 数据互通。** 不会申请浏览器通知权限来冒充桌面提醒。

## 已实现

- 项目创建、编辑、颜色、排序、完成、归档与恢复。
- 删除项目时保留任务到收集箱，或确认连同任务删除。
- 主任务与一级子任务；移动主任务时同步子任务的项目归属。
- 标题、备注、优先级、开始/截止时间、独立提醒配置。
- 我的日程、全部、收集箱、未来七天、逾期、完成记录、项目档案。
- 快速添加、标题搜索、排序、任务详情、未保存修改确认。
- Rust 后台开始、提前、到期、稍后提醒；睡眠唤醒/重启检查、合并补发、去重、免打扰。
- 系统托盘、单实例、关闭隐藏、退出确认、可选开机启动。
- JSON 导出/恢复；恢复前自动保留最近十份桌面数据快照。
- 纯本地资源，无远程字体、图片或业务服务器。

示例数据需用户主动点击「先看看示例」载入，不会自动污染正式数据；带时间的示例任务关闭通知。

## 验证与打包

```bash
npm run check           # TypeScript、ESLint、Vitest、Vite build
npm run native:test
npm run desktop:build
```

产物位于 `src-tauri/target/release/bundle/`。macOS 打包 `.app` / `.dmg`；Windows 打包 NSIS `.exe` / MSI。不能在 macOS 上验证 Windows 原生行为；仓库自带 GitHub Actions，分别使用原生 runner 构建 Windows x64、macOS Apple Silicon 和 Intel 安装包。

正式分发前还需配置 Apple Developer 签名、公证和 Windows 代码签名。目前未配置发布证书；未签名安装包可能被 Gatekeeper/SmartScreen 拦截，不应宣称可直接面向公众无警告分发。

## 目录

```text
src/
  components/         弹窗、项目表单、任务详情、偏好设置
  lib/model.ts        Zod 数据边界与 TypeScript 类型
  lib/tasks.ts        纯任务规则、视图、进度与时间转换
  lib/repository.ts   桌面 IPC / 浏览器预览存储适配
  lib/useDocument.ts  串行持久化队列，保存成功后发布界面状态
  test/               核心业务规则测试
src-tauri/src/
  model.rs            原生边界二次校验
  store.rs            SQLite、事务、乐观版本锁与恢复备份
  reminders.rs        原生提醒计算、调度、免打扰与去重
  lib.rs              窗口、托盘、命令与系统插件
```

## 数据与时间约定

- 桌面 SQLite 位于 Tauri 的 `app_data_dir()/totask.sqlite3`，应用标识 `com.totask.desktop`。macOS 通常为 `~/Library/Application Support/com.totask.desktop/`；Windows 通常为 `%APPDATA%\com.totask.desktop\`。
- 项目/任务完整文档存于 SQLite 单行 JSON 中，提醒投递与恢复备份使用独立表。第一版以简单可靠的事务快照为优先；非常大数据量下可迁移为关系型任务表和索引。目前尚未完成 1 万任务性能基准，不作已达标承诺。
- SQLite 使用 WAL、FULL synchronous、事务更新与 revision 检查；保存失败不乐观显示成功。不覆盖无法解析的已有文件。
- 时间存储为带时区的 ISO 8601，界面按当前系统时区显示。旅行或更改时区后，已安排的时间点保持不变，而不是固定当地钟表时间。
- 项目进度仅统计主任务。到达开始时间不代表已实际开始执行。
- 历史补提醒仅覆盖最近 24 小时，并合并成摘要；更早的截止事项仍可在「已逾期」查看。
- 项目完成/归档会暂停其全部提醒；恢复只安排未来提醒，不回放归档期间历史。
- 同一个任务、提醒类型和触发时间有持久化去重键。时间修改会产生新计划。
- 提醒线程等待下一到期点，最长每 30 秒复查时钟/唤醒；不是前端 setInterval，也不忙轮询。

## 必须理解的边界

1. **彻底退出、关机时不能提醒**；关闭窗口且保留后台进程才可以。
2. 勿扰模式、系统权限、系统通知中心策略可能抑制通知。首次在设置里主动申请权限；macOS 通知需优先使用安装后的正式 bundle 验证，开发运行的通知来源可能显示为终端或不正常。
3. 通知去重与 OS 通知不属于同一个事务。当前选择先持久化认领再投递，优先防重复；认领后立即崩溃的极短窗口可能漏一条提醒。不能承诺崩溃下 exactly-once 投递。
4. 第一版系统通知只提供内容提示；点击通知的 OS 行为由插件和系统决定，不保证直达具体任务。完成/稍后提醒从应用详情操作，跨平台通知按钮留待后续原生适配。
5. Windows 提示音跟随系统 toast 策略，应用内提示音开关主要控制 macOS，不应承诺覆盖 Windows 的系统设置。
6. 本地数据库与 JSON 备份未加密；删除任务仅是应用逻辑删除，不是磁盘安全擦除。
7. 浏览器预览不支持多标签协同编辑；有版本冲突时会阻止覆盖并提示刷新。
8. 尚未加入应用自动更新；请定期导出备份，备份恢复会替换当前数据。

完整需求与验收基线见 `docs/requirements.md`。

开发工具兼容：启动脚本只为当前构建进程补充可用的 Rust toolchain 路径；macOS 还会为工具链自带的 `rust-objcopy` 补充 LLVM 动态库回退路径，不修改系统 PATH 或 Rust 安装目录。

## 本次验证

2026-12-02：25 个前端业务测试、15 个原生测试通过；macOS Apple Silicon 安装包成功生成，DMG 约 2.36 MiB、应用约 4.84 MiB。已执行浏览器业务流程和原生启动冒烟测试。详细范围及**尚未验证项**见 `docs/verification.md`。

备份注意：覆盖导出同名文件时会在同目录保留 `.json.previous` 副本；桌面恢复前的自动快照保存在 SQLite `restore_backups` 表中。恢复不会擅自改变本机的开机启动注册状态。
