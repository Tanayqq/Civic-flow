import { Router } from 'express';
import { resolveAuthority, listAuthorities } from './authority.controller';

export const authorityRouter = Router();

authorityRouter.get('/', listAuthorities);
authorityRouter.get('/resolve', resolveAuthority);
