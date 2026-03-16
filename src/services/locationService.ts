import { prisma } from '../db/prisma'
import { logger } from '../utils/logger'
import { Market } from '../types/pipeline.types'
import axios from 'axios'
import * as fs from 'fs'
import * as path from 'path'

const GEONAMES_USERNAME = process.env.GEONAMES_USERNAME
const CORE_LOCATIONS = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../data/core-locations.json'), 'utf-8')
)

export async function discoverLocationsForMarkets(
  product: any,
  markets: Market[]
): Promise<any[]> {
  logger.info('Discovering locations for markets', {
    productId: product.id,
    markets: markets.map(m => m.country)
  })

  const allLocations: any[] = []

  for (const market of markets) {
    try {
      let locations = await fetchFromGeoNames(market.country)

      if (!locations || locations.length === 0) {
        locations = CORE_LOCATIONS[market.country] || []
        logger.info('Using fallback location data', {
          country: market.country,
          count: locations.length
        })
      }

      locations = locations.filter((loc: any) =>
        (loc.population || 0) > 50000
      )

      if (locations.length > market.maxLocations) {
        logger.info(`Limiting locations for ${market.country}`, {
          original: locations.length,
          limited: market.maxLocations
        })
        locations = locations.slice(0, market.maxLocations)
      }

      locations = locations.map((loc: any) => ({
        ...loc,
        businessDensity: calculateIndustryDensity(loc, product.industries),
        country: market.country,
        state: loc.state || '',
        city: loc.city || ''
      }))

      for (const loc of locations) {
        await prisma.location.upsert({
          where: {
            country_state_city: {
              country: loc.country,
              state: loc.state,
              city: loc.city
            }
          },
          update: {
            population: loc.population,
            latitude: loc.latitude,
            longitude: loc.longitude,
            businessDensity: loc.businessDensity,
            metadata: {
              ...loc.metadata,
              updatedAt: new Date().toISOString()
            }
          },
          create: {
            country: loc.country,
            state: loc.state,
            city: loc.city,
            latitude: loc.latitude,
            longitude: loc.longitude,
            population: loc.population,
            businessDensity: loc.businessDensity,
            metadata: loc.metadata
          }
        })
      }

      allLocations.push(...locations)
    } catch (error) {
      logger.error(`Failed to fetch locations for ${market.country}`, {
        error: (error as Error).message
      })
      const fallback = CORE_LOCATIONS[market.country] || []
      allLocations.push(...fallback)
    }
  }

  return allLocations
}

async function fetchFromGeoNames(country: string): Promise<any[]> {
  if (!GEONAMES_USERNAME) return []

  try {
    const countryCode = await getCountryCode(country)
    // FIXED: HTTPS endpoint
    const response = await axios.get(
      `https://secure.geonames.org/searchJSON`,
      {
        params: {
          country: countryCode,
          featureClass: 'P',
          population: 50000,
          maxRows: 1000,
          username: GEONAMES_USERNAME,
          orderby: 'population'
        },
        timeout: 10000
      }
    )

    return response.data.geonames.map((city: any) => ({
      city: city.name,
      state: city.adminName1 || '',
      country,
      latitude: parseFloat(city.lat),
      longitude: parseFloat(city.lng),
      population: city.population,
      timezone: city.timezone
    }))
  } catch (error) {
    logger.error('GeoNames API error', { error: (error as Error).message })
    return []
  }
}

async function getCountryCode(countryName: string): Promise<string> {
  const countryCodes: Record<string, string> = {
    'USA': 'US',
    'United States': 'US',
    'UK': 'GB',
    'United Kingdom': 'GB',
    'Germany': 'DE',
    'France': 'FR',
    'Canada': 'CA',
    'Australia': 'AU',
    'Spain': 'ES',
    'Italy': 'IT',
    'Japan': 'JP'
  }
  return countryCodes[countryName] || countryName.substring(0, 2).toUpperCase()
}

function calculateIndustryDensity(location: any, industries: string[]): number {
  const population = location.population || 100000
  return Math.min(1, population / 1000000)
}

export async function getLocationData(country: string, state?: string, city?: string) {
  return prisma.location.findFirst({
    where: {
      country,
      state: state || '',
      city: city || ''
    }
  })
}
