export * from '../backend/src/scripts/validate-seed-data';
import { runValidation } from '../backend/src/scripts/validate-seed-data';

if (require.main === module) {
  const success = runValidation();
  process.exit(success ? 0 : 1);
}
