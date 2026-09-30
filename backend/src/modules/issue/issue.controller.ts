import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../infrastructure/db';

export async function getCategories(_req: Request, res: Response, next: NextFunction) {
  try {
    const categories = await prisma.issueCategory.findMany({
      where: { active: true },
      orderBy: { name_en: 'asc' },
    });

    return res.json({
      success: true,
      data: { categories },
    });
  } catch (err) {
    return next(err);
  }
}
