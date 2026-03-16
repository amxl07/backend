import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('Seeding database...')

  const product = await prisma.product.create({
    data: {
      name: 'Business Operations Platform',
      tagline: 'Streamline your business operations',
      description: 'A comprehensive platform for managing business operations, workflows, and team collaboration.',
      industries: ['Technology', 'Healthcare', 'Finance', 'Retail'],
      countries: ['USA', 'UK', 'Canada', 'Australia'],
      problems: ['Inefficient workflows', 'Poor team coordination', 'Data silos', 'Manual processes'],
      solutions: ['Workflow automation', 'Team collaboration tools', 'Unified data platform', 'Process optimization'],
      features: ['Dashboard analytics', 'Task management', 'Real-time notifications', 'API integrations'],
      benefits: ['50% faster workflows', 'Better team alignment', 'Data-driven decisions', 'Reduced manual work'],
      statistics: [
        { label: 'Companies using', value: '10,000+' },
        { label: 'Tasks automated', value: '1M+' },
        { label: 'Time saved', value: '50%' }
      ],
      use_cases: ['Project management', 'Customer onboarding', 'Inventory tracking', 'HR processes'],
      optional_keywords: ['business automation', 'workflow software', 'operations management']
    }
  })

  console.log('Created product:', product.id)

  const markets = await Promise.all([
    prisma.market.create({
      data: {
        productId: product.id,
        country: 'USA',
        enabled: true,
        priority: 10,
        maxLocations: 50
      }
    }),
    prisma.market.create({
      data: {
        productId: product.id,
        country: 'UK',
        enabled: true,
        priority: 8,
        maxLocations: 20
      }
    }),
    prisma.market.create({
      data: {
        productId: product.id,
        country: 'Canada',
        enabled: true,
        priority: 7,
        maxLocations: 15
      }
    })
  ])

  console.log('Created markets:', markets.length)

  const locations = [
    { country: 'USA', state: 'New York', city: 'New York', latitude: 40.7128, longitude: -74.006, population: 8336817 },
    { country: 'USA', state: 'California', city: 'Los Angeles', latitude: 34.0522, longitude: -118.2437, population: 3979576 },
    { country: 'USA', state: 'Illinois', city: 'Chicago', latitude: 41.8781, longitude: -87.6298, population: 2693976 },
    { country: 'UK', state: 'England', city: 'London', latitude: 51.5074, longitude: -0.1278, population: 8982000 },
    { country: 'UK', state: 'England', city: 'Manchester', latitude: 53.4808, longitude: -2.2426, population: 553230 },
    { country: 'Canada', state: 'Ontario', city: 'Toronto', latitude: 43.6532, longitude: -79.3832, population: 2731571 }
  ]

  for (const loc of locations) {
    await prisma.location.create({ data: loc })
  }

  console.log('Created locations:', locations.length)
  console.log('Seeding complete!')
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
