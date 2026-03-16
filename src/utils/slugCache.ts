import { prisma } from '../db/prisma'
import { logger } from './logger'

const existingSlugsCache = new Map<string, Set<string>>()
const cacheTimestamps = new Map<string, number>()
const CACHE_TTL = 5 * 60 * 1000

export async function getExistingSlugs(productId: string): Promise<Set<string>> {
  const now = Date.now()
  const lastUpdated = cacheTimestamps.get(productId) || 0

  if (!existingSlugsCache.has(productId) || (now - lastUpdated) > CACHE_TTL) {
    logger.debug('Loading existing slugs from DB', { productId })
    const pages = await prisma.page.findMany({
      where: { productId },
      select: { slug: true }
    })
    existingSlugsCache.set(productId, new Set(pages.map(p => p.slug)))
    cacheTimestamps.set(productId, now)
  }

  return existingSlugsCache.get(productId)!
}

export function updateSlugCache(productId: string, slug: string) {
  if (existingSlugsCache.has(productId)) {
    existingSlugsCache.get(productId)!.add(slug)
    cacheTimestamps.set(productId, Date.now())
  }
}

export function invalidateSlugCache(productId: string) {
  existingSlugsCache.delete(productId)
  cacheTimestamps.delete(productId)
}

export function clearSlugCache(productId?: string) {
  if (productId) {
    existingSlugsCache.delete(productId)
    cacheTimestamps.delete(productId)
  } else {
    existingSlugsCache.clear()
    cacheTimestamps.clear()
  }
}
