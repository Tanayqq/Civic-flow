import { app } from './app';
import { env } from './config/env';
import { verifyDatabaseConnectivity } from './infrastructure/db';
import { recordServerProblem } from './infrastructure/server-problems';
import { scheduleGuestCleanup } from './modules/auth/guest-cleanup';

// Also receives unhandled promise rejections. The process state is unknown, so record it and let Render restart us.
process.on('uncaughtException', async (err) => {
  // Stack frames only: the message can contain citizen data or connection details.
  const frames = String(err?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).join('\n');
  console.error('[SERVER_CRASHED]', frames);
  setTimeout(() => process.exit(1), 3000).unref();
  await recordServerProblem('Server', 'CRASHED');
  process.exit(1);
});

async function bootstrap() {
  // Verify database connectivity and PostGIS extension on startup
  await verifyDatabaseConnectivity();

  const server = app.listen(env.PORT, () => {
    console.log(`CivicFlow Backend running on port ${env.PORT} [${env.NODE_ENV}]`);
  });
  scheduleGuestCleanup();

  process.on('SIGTERM', () => {
    console.log('SIGTERM received, closing server...');
    server.close(() => {
      process.exit(0);
    });
  });
}

bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err.message);
  process.exit(1);
});
