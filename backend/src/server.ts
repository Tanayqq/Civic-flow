import { app } from './app';
import { env } from './config/env';
import { verifyDatabaseConnectivity } from './infrastructure/db';
import { scheduleGuestCleanup } from './modules/auth/guest-cleanup';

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
