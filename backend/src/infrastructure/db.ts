import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

/**
 * Startup database health & PostGIS availability check.
 * Validates connection and ensures PostGIS spatial extension is ready.
 * NEVER prints or leaks the database connection string.
 */
export async function verifyDatabaseConnectivity(): Promise<void> {
  try {
    // 1. Check basic DB connectivity
    await prisma.$queryRaw`SELECT 1`;
  } catch (error: any) {
    console.error('\n======================================================');
    console.error(' [FATAL] DATABASE CONNECTION FAILED                   ');
    console.error('======================================================');
    console.error(' Error: Could not connect to PostgreSQL database.');
    console.error(` Details: ${error?.message || error}`);
    console.error(' (Connection string omitted for security)');
    console.error('======================================================\n');
    throw new Error('Database connection failed. Terminating process.');
  }

  try {
    // 2. Check if PostGIS extension is installed and functional
    const result = await prisma.$queryRaw<Array<{ postgis_version: string }>>`SELECT PostGIS_Version() as postgis_version`;
    if (!result || result.length === 0) {
      throw new Error('PostGIS version query returned empty result.');
    }
    console.log(`[Database] Connected successfully. PostGIS Version: ${result[0].postgis_version}`);
  } catch (error: any) {
    console.error('\n======================================================');
    console.error(' [FATAL] POSTGIS EXTENSION MISSING OR INACCESSIBLE   ');
    console.error('======================================================');
    console.error(' Error: PostGIS spatial extension is not installed or enabled.');
    console.error(' Run "CREATE EXTENSION IF NOT EXISTS postgis;" in your database SQL console.');
    console.error('======================================================\n');
    throw new Error('PostGIS extension check failed. Terminating process.');
  }
}
