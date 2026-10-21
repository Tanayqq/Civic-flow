import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../infrastructure/db';

export async function getCategories(_req: Request, res: Response, next: NextFunction) {
  try {
    const categories = await prisma.issueCategory.findMany({
      where: { active: true },
      select: { category_id: true, code: true, name_en: true, name_kn: true, description_en: true, description_kn: true, icon: true, active: true },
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
