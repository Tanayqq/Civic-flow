import { expect, it } from 'vitest';
import { testDatabaseUrl } from '../../test-database';

it('tests use their own local database, and refuse any other computer', () => {
  expect(new URL(testDatabaseUrl('postgresql://u:p@localhost:5432/civicflow_dev?schema=public', 'civicflow_test')).pathname).toBe('/civicflow_test');
  for (const host of ['db.example.com', 'localhost.example.com', '10.0.0.5'])
    expect(() => testDatabaseUrl(`postgresql://u:p@${host}/civicflow_test`, 'civicflow_test')).toThrow('Refusing to run tests');
  expect(new URL(process.env.DATABASE_URL!).pathname).toBe('/civicflow_test');
});
