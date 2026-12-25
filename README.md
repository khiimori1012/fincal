# 财历 FinCal · 财税与统计合规日历

合并「税务征期 + 统计申报 + 出口退税/关务/外管局基准汇率 + 日常工作备注」的多端合规日历与防逾期双人交叉复核台账。采用 TypeScript 全栈（React 19 / Vite + Node 22 / Hono + SQLite WAL 单文件），单进程常驻内存约 50–70 MB。

## 本地快速启动

```bash
git clone https://github.com/khiimori1012/fincal.git
cd fincal
npm ci

# 方式一：单进程生产模式（前后端统一提供服务）
npm run build
npm start
# 打开浏览器访问 http://127.0.0.1:8085

# 方式二：前后端热重载开发模式
npm run dev
# 前端 http://127.0.0.1:5173 -> 代理后端 http://127.0.0.1:8085
```

### 本地演示账号（仅 `DEMO_MODE=true` 时自动初始化，密码均为 `demo123456`）

- **经办人**：`lin@trade-demo.example.com`（林会计）
- **管理员 / 复核人**：`wang@trade-demo.example.com`（王经理）

> 当 `DEMO_MODE=false`（线上生产模式）时，空库启动仅写入内置法定节假日，**不会**创建演示账号，登录页也会自动隐藏演示快捷入口与预填账密。

## 群晖 NAS（Container Manager / Docker Compose）生产部署

仓库已内置生产级多阶段 [Dockerfile](Dockerfile) 与 [docker-compose.yml](docker-compose.yml)（`network_mode: host`，兼容本机 MailPlus `127.0.0.1:465` 与群晖反代）：

1. 在群晖 `/volume1/docker/fincal/` 准备 `.env`（可参考 [.env.example](.env.example)）：
   - `HOST=127.0.0.1`、`PORT=8085`、`PUBLIC_BASE_URL=https://cal.example.com:8443`
   - `DEMO_MODE=false`、`ALLOW_REGISTRATION=true`、`INVITE_CODES=<你的内测邀请码>`
   - 群晖反代监听外部 HTTPS `8443` → 转发至本机 `http://127.0.0.1:8085`。
2. 从本机一键安全同步并构建部署（自动跳过 `.env` 与 `data/`，部署后自动验收 `/api/health`）：

```bash
# 替换成自己的部署账号、主机和端口
export NAS_USER=deploy NAS_HOST=nas.example.com NAS_SSH_PORT=22

# 先预览变更（不改动 NAS）
./scripts/deploy-nas.sh --dry-run

# 正式同步代码并重建容器
./scripts/deploy-nas.sh
```

## 账号运维与数据备份

- **空间成员密码重置**：空间管理员可在「设置 → 团队与通知 → 空间成员与权限」中直接重置本空间成员密码（自动生成 14 位强密码并写入审计留痕；跨空间共享账号受租户隔离保护）。
- **空间管理员忘密兜底 CLI**：

```bash
# 在群晖 /volume1/docker/fincal 目录下执行（留空第二个参数自动生成 14 位强密码）
docker compose exec fincal node apps/server/dist/cli-reset-password.js admin@company.example.com
```

- **每日自动在线备份**：服务端内置 `node-cron` 每日 `03:15`（`Asia/Shanghai`）调用 SQLite Online Backup API 备份至 `data/backups/compliance-YYYYMMDD-HHmmss.db`，默认自动滚动保留 30 天（`BACKUP_RETENTION_DAYS`）；容器收到 `SIGTERM` 时自动停止定时任务并完成 WAL checkpoint 安全关闭。

## 自动化测试

```bash
npm run build
npm test
```

覆盖 `@cc/core` 节假日/调休与确定性 UTC+8 算法、多城市征期包、双人防自审状态机、强密码校验，以及 `@cc/server` 端到端登录、邀请码门禁、防爆破限流、SSRF 防护、CORS 与安全响应头、隐藏明文开发者邮箱、管理员/CLI 密码重置、SQLite 在线备份、`.ics` 自动停催与 Excel/A4 归档导出。

## 环境变量说明（切勿将真实密钥写入代码库）

> 服务端启动时自动加载 `.env`（不覆盖显式传入的环境变量）。

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `HOST` / `PORT` | `127.0.0.1` / `8085` | 监听地址与端口（群晖 Docker 推荐 `127.0.0.1:8085` 配合反代 `8443`） |
| `DB_PATH` | `<repo>/data/compliance.db` | SQLite 数据文件绝对路径（Docker Compose 固定为 `/app/data/compliance.db`） |
| `BACKUP_RETENTION_DAYS` | `30` | 每日自动在线备份文件保留天数 |
| `PUBLIC_BASE_URL` | `http://localhost:8085` | 公网访问域名（如 `https://cal.example.com:8443`），用于通知直达链接与 CORS 白名单 |
| `DEMO_MODE` | `true` | 生产请务必设为 `false`（关闭演示账号初始化与登录页演示入口） |
| `ALLOW_REGISTRATION` | `true` | 设为 `false` 可彻底关闭公开注册 |
| `INVITE_CODES` | 空 | 逗号分隔的内测邀请码；非空时注册页强制校验邀请码 |
| `CORS_ORIGINS` | 空 | 可选额外允许跨域的来源列表（逗号分隔） |
| `ALLOW_PRIVATE_WEBHOOKS` | `false` | 默认拦截指向回环/内网地址的 Webhook（防 SSRF）；仅纯内网部署时可设为 `true` |
| `SESSION_SECRET` | 自动持久化生成 | 会话签名密钥 |
| `WXPUSHER_APP_TOKEN` | 空 | WxPusher 应用 Token（可选） |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | 空 | 邮件提醒与用户反馈 SMTP 参数（群晖 MailPlus 推荐 `127.0.0.1:465` + `fincal@example.com`） |
| `SMTP_TLS_SERVERNAME` / `SMTP_IGNORE_TLS` | 空 | 本机 `127.0.0.1:465` 连 MailPlus 时指定证书域名（如 `mail.example.com`） |
| `FEEDBACK_TO_EMAIL` | 空 | 右下角「意见反馈」目标收件邮箱；已配 SMTP 时自动对前端隐藏明文邮箱防爬虫 |

## 开源许可

本项目采用 [MIT 许可](LICENSE)。
