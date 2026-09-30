import { Router } from 'express';
import { resolveAuthority } from './authority.controller';

export const authorityRouter = Router();

authorityRouter.get('/resolve', resolveAuthority);
