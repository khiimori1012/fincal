import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { generateStrongPassword, validateStrongPassword } from '@cc/core';
import { hashPassword, randomId } from './auth.js';
import { resolveDatabasePath } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

for (const envCandidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
]) {
  if (fs.existsSync(envCandidate) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envCandidate);
    break;
  }
}

function usage(): never {
  console.error(
    'Usage: node apps/server/dist/cli-reset-password.js <user-email> [new-strong-password]'
  );
  console.error('  If [new-strong-password] is omitted, a 14-char strong password is generated.');
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length < 1 || args.includes('-h') || args.includes('--help')) {
  usage();
}

const email = args[0].trim().toLowerCase();
const customPassword = args[1] ?? '';

let nextPassword: string;
if (customPassword) {
  const check = validateStrongPassword(customPassword);
  if (!check.valid) {
    console.error(`[reset-password] 密码不符合强度要求：${check.message}`);
    process.exit(1);
  }
  nextPassword = customPassword;
} else {
  nextPassword = generateStrongPassword(14);
}

const dbPath = resolveDatabasePath();
if (!fs.existsSync(dbPath)) {
  console.error(`[reset-password] 未找到数据库文件：${dbPath}`);
  console.error('请通过 DB_PATH 环境变量指定线上 SQLite 文件路径。');
  process.exit(1);
}

const db = new Database(dbPath, { fileMustExist: true });
db.pragma('busy_timeout = 5000');

try {
  const user = db
    .prepare('SELECT id, email, name FROM users WHERE email = ?')
    .get(email) as { id: string; email: string; name: string } | undefined;

  if (!user) {
    console.error(`[reset-password] 未找到邮箱对应的账号：${email}`);
    process.exit(1);
  }

  const now = new Date().toISOString();
  const workspaces = db
    .prepare('SELECT workspace_id FROM workspace_members WHERE user_id = ?')
    .all(user.id) as Array<{ workspace_id: string }>;

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(nextPassword),
      user.id
    );
    const insAudit = db.prepare(
      `INSERT INTO audit_logs
       (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
       VALUES (?, ?, '', 'ops_cli', '系统运维脚本', 'system', 'ops_password_reset', ?, ?, ?, ?)`
    );
    for (const ws of workspaces) {
      insAudit.run(
        randomId('aud'),
        ws.workspace_id,
        JSON.stringify({ targetUserId: user.id, targetEmail: user.email }),
        JSON.stringify({ targetUserId: user.id, targetEmail: user.email, resetByCli: true }),
        `通过服务端运维 CLI 重置账号 ${user.name}（${user.email}）登录密码`,
        now
      );
    }
  });
  tx();

  try {
    db.pragma('wal_checkpoint(PASSIVE)');
  } catch {
    // ignore checkpoint busy
  }

  console.log('============================================================');
  console.log(`[reset-password] 密码已重置成功`);
  console.log(`数据库：${dbPath}`);
  console.log(`账号：  ${user.name} <${user.email}>`);
  console.log(`新密码：${nextPassword}`);
  console.log('请通过安全渠道发给用户，并提醒其首次登录后立即修改密码。');
  console.log('============================================================');
} finally {
  db.close();
}
