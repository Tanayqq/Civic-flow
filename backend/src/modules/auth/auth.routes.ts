import { Router } from 'express';
import { register, login, logout, getMe, deleteMyData } from './auth.controller';
import { authMiddleware } from '../../middleware/auth.middleware';
import { loginRateLimiter } from '../../middleware/rate-limit.middleware';

export const authRouter = Router();

authRouter.post('/register', register);
authRouter.post('/login', loginRateLimiter, login);
authRouter.post('/logout', logout);
authRouter.get('/me', authMiddleware as any, getMe as any);
authRouter.delete('/me/data', authMiddleware as any, deleteMyData as any);
