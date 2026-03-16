import { z } from 'zod'

export const DataBlocksSchema = z.object({
  insights: z.array(z.object({
    text: z.string(),
    source: z.string().optional(),
    confidence: z.number().optional()
  })).optional(),
  examples: z.array(z.object({
    title: z.string(),
    description: z.string(),
    location: z.string().optional()
  })).optional(),
  faq: z.array(z.object({
    question: z.string(),
    answer: z.string()
  })).optional(),
  statistics: z.array(z.object({
    label: z.string(),
    value: z.string(),
    trend: z.string().optional()
  })).optional()
})

export const BasePageSchema = z.object({
  slug: z.string().min(1),
  topic: z.string().min(1),
  pageType: z.enum(['pillar', 'cluster', 'location', 'hub', 'industry']),
  country: z.string().optional(),
  state: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  keywords: z.array(z.string()),
  signals: z.record(z.any()),
  sections: z.array(z.string()),
  metaTitle: z.string().optional(),
  metaDescription: z.string().optional(),
  opportunityScore: z.number().optional(),
  searchVolume: z.number().optional(),
  keywordDifficulty: z.number().optional(),
  priorityScore: z.number().optional(),
  dataBlocks: DataBlocksSchema,
  productId: z.string(),
  clusterId: z.string().optional(),
  links: z.record(z.string()).optional(),
  inboundLinks: z.array(z.string()).optional(),
  outboundLinks: z.array(z.string()).optional(),
  shouldIndex: z.boolean().optional(),
  generationOrder: z.number().optional()
})

export const LocationPageSchema = BasePageSchema.extend({
  locationData: z.object({
    population: z.number().optional(),
    businessDensity: z.number().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    timezone: z.string().optional()
  }).optional()
})

export const ClusterSchema = z.object({
  id: z.string().optional(),
  topic: z.string().min(1),
  keywords: z.array(z.string()),
  pillarId: z.string().optional(),
  pillarSlug: z.string().optional(),
  productId: z.string()
})

export const SerpResultSchema = z.object({
  keyword: z.string(),
  urls: z.array(z.string()),
  titles: z.array(z.string()),
  headingPattern: z.array(z.string()),
  searchVolume: z.number().optional(),
  competition: z.number().optional(),
  serpFeatures: z.array(z.string()),
  topDomains: z.array(z.string())
})

export const KeywordOpportunitySchema = z.object({
  keyword: z.string(),
  opportunity: z.enum(['high', 'medium', 'low']),
  recommended: z.boolean(),
  score: z.number(),
  reason: z.string()
})
