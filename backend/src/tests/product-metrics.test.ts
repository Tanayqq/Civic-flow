import {describe,it,expect,vi,afterEach} from 'vitest';
import {validateLocalMetricUrls} from '../scripts/report-product-metrics';
afterEach(()=>vi.restoreAllMocks());
describe('local metrics URL guard',()=>{
 it('allows optional DIRECT_URL to be absent and prints only host/database',()=>{const log=vi.spyOn(console,'log').mockImplementation(()=>{});expect(()=>validateLocalMetricUrls('postgresql://user:secret@localhost:5432/test_db')).not.toThrow();expect(log).toHaveBeenCalledTimes(1);expect(log).toHaveBeenCalledWith('DATABASE_URL','localhost','/test_db');});
 it('validates a configured direct URL before allowing metrics',()=>{vi.spyOn(console,'log').mockImplementation(()=>{});expect(()=>validateLocalMetricUrls('postgresql://localhost/db','postgresql://127.0.0.1/db')).not.toThrow();expect(()=>validateLocalMetricUrls('postgresql://localhost/db','postgresql://remote.invalid/db')).toThrow('Localhost metrics only');expect(()=>validateLocalMetricUrls('postgresql://remote.invalid/db')).toThrow('Localhost metrics only');});
});
