import { logger } from './logger'
import { prisma } from '../db/prisma'

const slugCache = new Map<string, Set<string>>()

interface SlugOptions {
  city?: string | null
  state?: string | null
  country?: string
  topic: string
  productId: string
  pageType?: string
  existingSlugs?: Set<string>
  retryAttempt?: number
}

export async function generateSafeSlug(options: SlugOptions): Promise<string> {
  const { city, state, country, topic, productId, pageType, existingSlugs, retryAttempt } = options

  let baseSlug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  if (city) {
    baseSlug = `${baseSlug}-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  }
  if (state && !city) {
    baseSlug = `${baseSlug}-${state.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  }
  if (country && !city && !state) {
    baseSlug = `${baseSlug}-${country.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  }

  return makeUnique(productId, baseSlug, existingSlugs, retryAttempt)
}

async function makeUnique(
  productId: string,
  baseSlug: string,
  existingSlugs?: Set<string>,
  retryAttempt: number = 0
): Promise<string> {
  let slug = baseSlug
  let counter = 1

  if (!slugCache.has(productId)) {
    const pages = await prisma.page.findMany({
      where: { productId },
      select: { slug: true }
    })
    slugCache.set(productId, new Set(pages.map(p => p.slug)))
  }

  const productSlugs = slugCache.get(productId)!
  const usedSlugs = existingSlugs || productSlugs

  // FIXED: If this is a retry, use baseSlug with retry counter
  if (retryAttempt > 0) {
    slug = `${baseSlug}-${retryAttempt}`
    if (!usedSlugs.has(slug)) {
      usedSlugs.add(slug)
      return slug
    }
  }

  while (usedSlugs.has(slug)) {
    slug = `${baseSlug}-${counter}`
    counter++
  }

  usedSlugs.add(slug)
  if (existingSlugs) {
    productSlugs.add(slug)
  }

  return slug
}

export function clearSlugCache(productId?: string) {
  if (productId) {
    slugCache.delete(productId)
  } else {
    slugCache.clear()
  }
}
