import { Router } from 'express';
import { resolveAuthority, listAuthorities, searchStations } from './authority.controller';

export const authorityRouter = Router();

authorityRouter.get('/', listAuthorities);
authorityRouter.get('/resolve', resolveAuthority);
authorityRouter.get('/stations', searchStations);
