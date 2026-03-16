import { logger } from '../../utils/logger'
import { PipelineContext, BasePage, LocationPage, Market } from '../../types/pipeline.types'
import { LocationPageSchema } from '../../validation/pipeline.schemas'
import { validateStepOutput } from '../../utils/pipeline.utils'
import { generateSafeSlug } from '../../utils/slugGenerator'
import { getExistingSlugs } from '../../utils/slugCache'

export async function locationExpansion(
  pages: BasePage[],
  markets: Market[],
  locationMap: Map<string, any>,
  context?: PipelineContext
): Promise<LocationPage[]> {
  logger.info('Starting location expansion', {
    pageCount: pages.length,
    markets: markets.map(m => m.country),
    availableLocations: locationMap.size
  })

  try {
    const variants: LocationPage[] = []
    const existingSlugs = await getExistingSlugs(context?.productId || 'unknown')

    for (const market of markets) {
      const locations = Array.from(locationMap.values())
        .filter(loc => loc.country === market.country)
        .slice(0, market.maxLocations || 50)

      logger.info(`Location expansion for ${market.country}`, {
        totalAvailable: Array.from(locationMap.values()).filter(loc => loc.country === market.country).length,
        using: locations.length,
        maxAllowed: market.maxLocations
      })

      for (const page of pages) {
        for (const loc of locations) {
          const slug = await generateSafeSlug({
            city: loc.city,
            state: loc.state,
            country: loc.country,
            topic: page.topic,
            productId: page.productId,
            pageType: 'location',
            existingSlugs
          })

          // FIXED: Update cache immediately
          existingSlugs.add(slug)

          variants.push({
            ...page,
            pageType: 'location',
            country: loc.country,
            state: loc.state || null,
            city: loc.city || null,
            slug,
            locationData: {
              population: loc.population,
              businessDensity: loc.businessDensity,
              latitude: loc.latitude,
              longitude: loc.longitude,
              timezone: loc.timezone
            }
          })
        }
      }
    }

    const validated = validateStepOutput(
      variants,
      LocationPageSchema,
      'locationExpansion',
      context?.productId || 'unknown'
    )

    logger.info('Location expansion completed', {
      variantCount: variants.length
    })

    return validated
  } catch (error) {
    logger.error('Location expansion failed', {
      error: (error as Error).message
    })
    throw error
  }
}
