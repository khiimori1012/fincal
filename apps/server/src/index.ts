import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import cron, { type ScheduledTask } from 'node-cron';
import { initDatabase, resolveDatabasePath, runOnlineDatabaseBackup } from './db.js';
import { createApp } from './app.js';
import { runGlobalCalendarSync } from './calendar-sync.js';
import { runGlobalFxAutoSync } from './fx.js';
import { runReminderSweep } from './notifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Auto-load local .env without overriding explicitly exported shell env vars (Node 22+)
for (const envCandidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
]) {
  if (fs.existsSync(envCandidate) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envCandidate);
    break;
  }
}

const port = Number(process.env.PORT || 8085);
const host = process.env.HOST || '127.0.0.1';
const staticDir = path.resolve(__dirname, '../../web/dist');
const dbPath = resolveDatabasePath();

const db = initDatabase(dbPath);
const app = createApp(db, { staticDir, autoSyncFx: true });

const cronTasks: ScheduledTask[] = [];
let startupSyncTimer: ReturnType<typeof setTimeout> | null = null;

// Run reminder sweep every minute (idempotent via notification_logs.trigger_key)
if (process.env.DISABLE_CRON !== 'true') {
  cronTasks.push(
    cron.schedule(
      '* * * * *',
      async () => {
        try {
          await runReminderSweep(db);
        } catch (err) {
          console.error('[cron] reminder sweep error:', err);
        }
      },
      { timezone: 'Asia/Shanghai' }
    )
  );

  // Daily online SQLite backup (03:15 Asia/Shanghai) with rolling retention (default 30 days)
  cronTasks.push(
    cron.schedule(
      '15 3 * * *',
      async () => {
        try {
          const res = await runOnlineDatabaseBackup(db);
          if (!res.skipped) {
            console.log(
              `[cron] sqlite backup done: file=${res.fileName}, bytes=${res.sizeBytes}, pruned=${res.prunedCount}`
            );
          }
        } catch (err) {
          console.error('[cron] sqlite backup error:', err);
        }
      },
      { timezone: 'Asia/Shanghai' }
    )
  );

  // Daily unified calendar auto-sync + manual-update reminder reconciliation (08:30 Asia/Shanghai)
  cronTasks.push(
    cron.schedule(
      '30 8 * * *',
      async () => {
        try {
          const res = await runGlobalCalendarSync(db);
          console.log(
            `[cron] calendar auto-sync done: workspaces=${res.workspaces}, holidays=${res.holidaysSyncedYears.join(',') || '-'}, taxUpd=${res.taxUpdatedOccurrences}, fxUpd=${res.fxUpdated}, remindersCreated=${res.remindersCreated}, remindersResolved=${res.remindersResolved}`
          );
        } catch (err) {
          console.error('[cron] calendar auto-sync error:', err);
        }
      },
      { timezone: 'Asia/Shanghai' }
    )
  );

  // Auto-sync official CFETS / SAFE / live BOC FX benchmark rates 4x daily (after 09:15 CFETS release & afternoon SAFE release)
  cronTasks.push(
    cron.schedule(
      '25 9,10,14,18 * * *',
      async () => {
        try {
          const res = await runGlobalFxAutoSync(db);
          if (res.totalUpdated > 0 || res.totalFailed > 0) {
            console.log(
              `[cron] fx auto-sync done: workspaces=${res.workspaces}, updated=${res.totalUpdated}, failed=${res.totalFailed}`
            );
          }
        } catch (err) {
          console.error('[cron] fx auto-sync error:', err);
        }
      },
      { timezone: 'Asia/Shanghai' }
    )
  );

  // Startup unified sync for holidays, official tax calendar, due FX rates & manual-update reminders (non-blocking)
  startupSyncTimer = setTimeout(() => {
    runGlobalCalendarSync(db)
      .then((res) => {
        console.log(
          `[startup] calendar auto-sync done: workspaces=${res.workspaces}, holidays=${res.holidaysSyncedYears.join(',') || '-'}, taxUpd=${res.taxUpdatedOccurrences}, fxUpd=${res.fxUpdated}, remindersCreated=${res.remindersCreated}, remindersResolved=${res.remindersResolved}`
        );
      })
      .catch((err) => {
        console.error('[startup] calendar auto-sync error:', err);
      });
  }, 1500);
}

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname: host,
  },
  (info) => {
    console.log(
      `[compliance-calendar] Server listening on http://${host}:${info.port} (db=${dbPath}, staticDir=${staticDir})`
    );
  }
);

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[compliance-calendar] Received ${signal}, shutting down gracefully...`);

  if (startupSyncTimer) {
    clearTimeout(startupSyncTimer);
    startupSyncTimer = null;
  }
  for (const task of cronTasks) {
    try {
      task.stop();
    } catch {
      // ignore
    }
  }

  const forceTimer = setTimeout(() => {
    console.error('[compliance-calendar] Forced exit after graceful shutdown timeout');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  const finalizeDb = () => {
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (err) {
      console.error('[compliance-calendar] WAL checkpoint warning:', err);
    }
    try {
      db.close();
    } catch (err) {
      console.error('[compliance-calendar] DB close warning:', err);
    }
    console.log('[compliance-calendar] Shutdown complete.');
    process.exit(0);
  };

  if (typeof server.close === 'function') {
    server.close(() => finalizeDb());
  } else {
    finalizeDb();
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
