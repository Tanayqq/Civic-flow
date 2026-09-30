import { Router } from 'express';
import { getCategories } from './issue.controller';

export const issueRouter = Router();

issueRouter.get('/categories', getCategories);
