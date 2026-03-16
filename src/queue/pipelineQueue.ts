import { Queue, Worker, Job } from 'bullmq'
import IORedis from 'ioredis'
import { logger } from '../utils/logger'
import { runPipeline } from '../pipeline/pipelineRunner'
import { prisma } from '../db/prisma'
import { Prisma } from '@prisma/client'
import { publishToCMS } from '../services/cmsService'
import { buildSeoGraph, storeGraph, validateCrawlGraph } from '../graph/seoGraphEngine'
import { trackMetric } from '../utils/metrics'
import promClient from 'prom-client'
import { CrawlBudgetManager } from '../pipeline/crawlBudgetManager'
import { updateSlugCache } from '../utils/slugCache'

const connection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
  enableReadyCheck: false
}) as any

export const pipelineQueue = new Queue('pipeline', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000
    },
    removeOnComplete: 100,
    removeOnFail: 500
  }
})

const pipelineDuration = new promClient.Histogram({
  name: 'pipeline_duration_seconds',
  help: 'Duration of pipeline runs',
  labelNames: ['product_id', 'status', 'market_id'],
  buckets: [60, 300, 600, 1800, 3600]
})

const pagesGenerated = new promClient.Counter({
  name: 'pages_generated_total',
  help: 'Total number of pages generated',
  labelNames: ['product_id', 'page_type', 'market']
})

const pipelineErrors = new promClient.Counter({
  name: 'pipeline_errors_total',
  help: 'Total number of pipeline errors',
  labelNames: ['product_id', 'step', 'market']
})

const slugConflicts = new promClient.Counter({
  name: 'slug_conflicts_total',
  help: 'Total number of slug conflicts resolved',
  labelNames: ['product_id']
})

const crawlBudgetManager = new CrawlBudgetManager()

export const pipelineWorker = new Worker('pipeline', async (job: Job) => {
  const { productId, userId, marketId } = job.data
  const startTime = Date.now()

  logger.info('Worker starting pipeline', { jobId: job.id, productId, marketId })

  const pipelineRun = await prisma.pipelineRun.create({
    data: {
      productId,
      status: 'running',
      startedAt: new Date(),
      metadata: {
        heartbeat: new Date().toISOString(),
        marketId
      }
    }
  })

  const heartbeat = setInterval(async () => {
    await prisma.pipelineRun.update({
      where: { id: pipelineRun.id },
      data: {
        metadata: {
          heartbeat: new Date().toISOString(),
          currentStep: (pipelineRun as any).currentStep,
          marketId
        }
      }
    })
  }, 30000)

  try {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { markets: true }
    })

    if (!product) {
      throw new Error(`Product ${productId} not found`)
    }

    const result = await runPipeline(product, {
      pipelineRunId: pipelineRun.id,
      marketId,
      onStepStart: async (stepName, input) => {
        await prisma.pipelineRunStep.create({
          data: {
            pipelineRunId: pipelineRun.id,
            stepName,
            status: 'running',
            input,
            startedAt: new Date()
          }
        });
        (pipelineRun as any).currentStep = stepName
      },
      onStepComplete: async (stepName, output, reasoning, duration) => {
        await prisma.pipelineRunStep.update({
          where: {
            pipelineRunId_stepName: {
              pipelineRunId: pipelineRun.id,
              stepName
            }
          },
          data: {
            status: 'completed',
            output,
            reasoning,
            duration,
            completedAt: new Date()
          }
        })
        trackMetric('pipeline_step_duration', duration, { step: stepName })
      },
      onStepFailed: async (stepName, error, duration) => {
        await prisma.pipelineRunStep.update({
          where: {
            pipelineRunId_stepName: {
              pipelineRunId: pipelineRun.id,
              stepName
            }
          },
          data: {
            status: 'failed',
            error: error.message,
            duration,
            completedAt: new Date()
          }
        })
        trackMetric('pipeline_step_failure', 1, { step: stepName })
        pipelineErrors.labels(productId, stepName, marketId || 'none').inc()
      }
    })

    const { pagesToGenerate, pagesToDelay, pagesToNoindex } =
      await crawlBudgetManager.prioritizePages(productId, result.pages)

    const graph = buildSeoGraph(pagesToGenerate)
    await storeGraph(productId, graph)

    const validation = validateCrawlGraph(graph)
    if (!validation.valid) {
      logger.warn('Crawl graph validation failed', {
        productId,
        orphans: validation.orphans,
        unreachable: validation.unreachable
      })
    }

    const cmsResults = await publishToCMS(pagesToGenerate, product, {
      generateFullContent: false
    })

    for (let i = 0; i < pagesToGenerate.length; i++) {
      const page = pagesToGenerate[i]
      const nodeData = graph.nodes[page.slug]
      await upsertPageWithRetry(productId, page, nodeData, cmsResults[i]?.id)
      updateSlugCache(productId, page.slug)
      pagesGenerated.labels(
        productId,
        page.pageType || 'location',
        page.country || 'global'
      ).inc()
    }

    if (pagesToDelay.length > 0) {
      await storeDelayedPages(productId, pagesToDelay)
    }

    await prisma.pipelineRun.update({
      where: { id: pipelineRun.id },
      data: {
        status: 'completed',
        completedAt: new Date(),
        metadata: {
          ...(pipelineRun.metadata as any),
          completedAt: new Date().toISOString(),
          pagesGenerated: pagesToGenerate.length,
          pagesDelayed: pagesToDelay.length,
          pagesNoindex: pagesToNoindex.length,
          marketId
        }
      }
    })

    const duration = Date.now() - startTime
    trackMetric('pipeline_total_duration', duration, { productId, marketId: marketId || 'none' })
    trackMetric('pages_generated', pagesToGenerate.length, { productId })
    pipelineDuration.labels(productId, 'success', marketId || 'none').observe(duration / 1000)

    logger.info('Pipeline completed successfully', {
      productId,
      marketId,
      duration,
      pagesGenerated: pagesToGenerate.length,
      pagesDelayed: pagesToDelay.length,
      pipelineRunId: pipelineRun.id
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'pipeline.completed',
        entity: 'PipelineRun',
        entityId: pipelineRun.id,
        metadata: {
          duration,
          pagesGenerated: pagesToGenerate.length,
          pagesDelayed: pagesToDelay.length,
          marketId
        }
      }
    })

    return result
  } catch (error) {
    await prisma.pipelineRun.update({
      where: { id: pipelineRun.id },
      data: {
        status: 'failed',
        error: (error as Error).message,
        completedAt: new Date()
      }
    })

    trackMetric('pipeline_failure', 1, { productId, marketId: marketId || 'none' })
    pipelineDuration.labels(productId, 'failed', marketId || 'none').observe((Date.now() - startTime) / 1000)

    logger.error('Pipeline failed', {
      productId,
      marketId,
      error: (error as Error).message,
      pipelineRunId: pipelineRun.id
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'pipeline.failed',
        entity: 'PipelineRun',
        entityId: pipelineRun.id,
        metadata: {
          error: (error as Error).message,
          marketId
        }
      }
    })

    throw error
  } finally {
    clearInterval(heartbeat)
  }
}, {
  connection,
  concurrency: parseInt(process.env.MAX_CONCURRENT_PIPELINES || '2'),
  limiter: {
    max: 5,
    duration: 60000
  }
})

// FIXED: Retry with base slug preservation
async function upsertPageWithRetry(
  productId: string,
  page: any,
  nodeData: any,
  cmsId: string | undefined,
  maxRetries = 3
): Promise<void> {
  let attempt = 0
  const baseSlug = page.slug

  while (attempt < maxRetries) {
    try {
      await prisma.page.upsert({
        where: {
          productId_slug: {
            productId,
            slug: page.slug
          }
        },
        update: {
          topic: page.topic,
          pageType: page.pageType || 'location',
          country: page.country,
          state: page.state || null,
          city: page.city || null,
          clusterId: page.clusterId,
          dataBlocks: page.dataBlocks || {},
          keywords: page.keywords || [],
          signals: page.signals || {},
          sections: page.sections || [],
          metaTitle: page.metaTitle,
          metaDescription: page.metaDescription,
          metaRobots: page.shouldIndex === false ? 'noindex, follow' : null,
          inboundLinks: nodeData?.inboundLinks || [],
          outboundLinks: nodeData?.outboundLinks || [],
          centrality: nodeData?.centrality,
          opportunityScore: page.opportunityScore,
          searchVolume: page.searchVolume,
          keywordDifficulty: page.keywordDifficulty,
          priorityScore: page.priorityScore,
          generationOrder: page.generationOrder,
          cmsId: cmsId,
          publishedAt: cmsId ? new Date() : null,
          updatedAt: new Date()
        },
        create: {
          productId,
          slug: page.slug,
          topic: page.topic,
          pageType: page.pageType || 'location',
          country: page.country,
          state: page.state || null,
          city: page.city || null,
          clusterId: page.clusterId,
          dataBlocks: page.dataBlocks || {},
          keywords: page.keywords || [],
          signals: page.signals || {},
          sections: page.sections || [],
          metaTitle: page.metaTitle,
          metaDescription: page.metaDescription,
          metaRobots: page.shouldIndex === false ? 'noindex, follow' : null,
          inboundLinks: nodeData?.inboundLinks || [],
          outboundLinks: nodeData?.outboundLinks || [],
          centrality: nodeData?.centrality,
          opportunityScore: page.opportunityScore,
          searchVolume: page.searchVolume,
          keywordDifficulty: page.keywordDifficulty,
          priorityScore: page.priorityScore,
          generationOrder: page.generationOrder,
          cmsId: cmsId,
          publishedAt: cmsId ? new Date() : null
        }
      })
      return
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          attempt < maxRetries - 1) {
        attempt++
        slugConflicts.labels(productId).inc()
        // FIXED: Use baseSlug + attempt, not chained slugs
        page.slug = `${baseSlug}-${attempt}`
        logger.warn('Slug conflict detected, retrying with new slug', {
          originalSlug: baseSlug,
          newSlug: page.slug,
          productId,
          attempt,
          maxRetries
        })
        await new Promise(resolve => setTimeout(resolve, 100 * attempt))
      } else {
        throw error
      }
    }
  }
}

async function storeDelayedPages(productId: string, pagesToDelay: any[]) {
  await prisma.$transaction(
    pagesToDelay.map(page => prisma.page.upsert({
      where: {
        productId_slug: {
          productId,
          slug: page.slug
        }
      },
      update: {
        priorityScore: page.priorityScore,
        generationOrder: page.generationOrder,
        metadata: {
          delayed: true,
          delayReason: 'crawl_budget'
        }
      },
      create: {
        productId,
        slug: page.slug,
        topic: page.topic,
        pageType: page.pageType || 'location',
        country: page.country,
        state: page.state || null,
        city: page.city || null,
        dataBlocks: page.dataBlocks || {},
        keywords: page.keywords || [],
        signals: page.signals || {},
        sections: page.sections || [],
        priorityScore: page.priorityScore,
        generationOrder: page.generationOrder,
        metadata: {
          delayed: true,
          delayReason: 'crawl_budget'
        }
      }
    }))
  )
}

pipelineWorker.on('completed', (job) => {
  logger.info('Job completed', { jobId: job.id })
})

pipelineWorker.on('failed', (job, error) => {
  logger.error('Job failed', { jobId: job?.id, error: error.message })
})

pipelineWorker.on('stalled', (jobId) => {
  logger.warn('Job stalled', { jobId })
})

process.on('SIGTERM', async () => {
  await pipelineWorker.close()
  await pipelineQueue.close()
})
