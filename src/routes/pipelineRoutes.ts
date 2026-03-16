import { Router, Request, Response } from 'express'
import { prisma } from '../db/prisma'
import { pipelineQueue } from '../queue/pipelineQueue'

export const pipelineRoutes = Router()

pipelineRoutes.get('/runs', async (_req: Request, res: Response) => {
  try {
    const runs = await prisma.pipelineRun.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50
    })
    res.json(runs)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pipeline runs' })
  }
})

pipelineRoutes.post('/run', async (req: Request, res: Response) => {
  try {
    const { productId, marketId } = req.body
    if (!productId) {
      return res.status(400).json({ error: 'productId is required' })
    }

    const product = await prisma.product.findUnique({
      where: { id: productId }
    })
    if (!product) {
      return res.status(404).json({ error: 'Product not found' })
    }

    const job = await pipelineQueue.add('run-pipeline', {
      productId,
      marketId,
      userId: (req as any).userId || null
    })

    res.status(202).json({
      jobId: job.id,
      status: 'queued',
      message: 'Pipeline run queued successfully'
    })
  } catch (error) {
    res.status(500).json({ error: 'Failed to queue pipeline run' })
  }
})

pipelineRoutes.get('/:runId', async (req: Request, res: Response) => {
  try {
    const run = await prisma.pipelineRun.findUnique({
      where: { id: req.params.runId },
      include: {
        steps: {
          orderBy: { createdAt: 'asc' }
        }
      }
    })
    if (!run) {
      return res.status(404).json({ error: 'Pipeline run not found' })
    }
    res.json(run)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pipeline run' })
  }
})
