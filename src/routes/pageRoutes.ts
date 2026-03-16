import { Router, Request, Response } from 'express'
import { prisma } from '../db/prisma'

export const pageRoutes = Router()

pageRoutes.get('/', async (_req: Request, res: Response) => {
  try {
    const pages = await prisma.page.findMany({
      select: { slug: true, topic: true, pageType: true, country: true, city: true },
      orderBy: { createdAt: 'desc' },
      take: 500
    })
    res.json(pages)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pages' })
  }
})

pageRoutes.get('/:slug', async (req: Request, res: Response) => {
  try {
    const page = await prisma.page.findFirst({
      where: { slug: req.params.slug }
    })
    if (!page) {
      return res.status(404).json({ error: 'Page not found' })
    }
    res.json(page)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch page' })
  }
})
