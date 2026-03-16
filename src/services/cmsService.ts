import axios, { AxiosInstance } from 'axios'
import { logger } from '../utils/logger'

interface CMSPublishOptions {
  generateFullContent?: boolean
}

interface CMSResult {
  id?: string
  status: string
}

function getStrapiClient(): AxiosInstance | null {
  const baseURL = process.env.STRAPI_URL
  const token = process.env.STRAPI_API_TOKEN

  if (!baseURL || !token) {
    return null
  }

  return axios.create({
    baseURL,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    timeout: 10000
  })
}

export async function publishToCMS(
  pages: any[],
  product: any,
  options?: CMSPublishOptions
): Promise<CMSResult[]> {
  const client = getStrapiClient()

  if (!client) {
    logger.info('Strapi CMS not configured, skipping publish', {
      hint: 'Set STRAPI_URL and STRAPI_API_TOKEN to enable CMS publishing',
      pageCount: pages.length
    })
    return pages.map(() => ({ status: 'skipped' }))
  }

  logger.info('Publishing to Strapi CMS', {
    pageCount: pages.length,
    productId: product.id
  })

  const results: CMSResult[] = []

  for (const page of pages) {
    try {
      // Check if page already exists by slug
      const existing = await client.get('/api/pages', {
        params: {
          'filters[slug][$eq]': page.slug
        }
      })

      const strapiData = {
        data: {
          title: page.metaTitle || page.topic,
          slug: page.slug,
          content: page.html || page.content || '',
          metaTitle: page.metaTitle || page.topic,
          metaDescription: page.metaDescription || '',
          pageType: page.pageType,
          keywords: page.keywords?.join(', ') || '',
          productId: product.id,
          productName: product.name,
          country: page.country || '',
          state: page.state || '',
          city: page.city || '',
          shouldIndex: page.shouldIndex !== false,
          dataBlocks: page.dataBlocks ? JSON.stringify(page.dataBlocks) : '{}',
          publishedAt: new Date().toISOString()
        }
      }

      const existingPages = existing.data?.data
      if (existingPages && existingPages.length > 0) {
        // Update existing page
        const pageId = existingPages[0].id
        const response = await client.put(`/api/pages/${pageId}`, strapiData)
        results.push({ id: String(response.data.data.id), status: 'updated' })
        logger.debug('Updated page in Strapi', { slug: page.slug, id: pageId })
      } else {
        // Create new page
        const response = await client.post('/api/pages', strapiData)
        results.push({ id: String(response.data.data.id), status: 'created' })
        logger.debug('Created page in Strapi', { slug: page.slug })
      }
    } catch (error) {
      const errMsg = (error as Error).message
      logger.error('Failed to publish page to Strapi', {
        slug: page.slug,
        error: errMsg
      })
      results.push({ status: 'error' })
    }
  }

  const created = results.filter(r => r.status === 'created').length
  const updated = results.filter(r => r.status === 'updated').length
  const errors = results.filter(r => r.status === 'error').length

  logger.info('Strapi CMS publish completed', { created, updated, errors })

  return results
}
