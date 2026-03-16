export interface Cluster {
  id?: string
  topic: string
  keywords: string[]
  pillarId?: string
  pillarSlug?: string
  productId: string
}
export interface PageWithCluster extends BasePage {
  clusterId?: string
  clusterTopic?: string
}
export interface Market {
  id: string
  productId: string
  country: string
  enabled: boolean
  launchedAt?: Date | null
  priority: number
  maxLocations: number
  population?: number | null
  businessDensity?: number | null
  competitorCount?: number | null
  metadata?: any
}
export interface PipelineContext {
  stepName: string
  productId: string
  attempt: number
  pipelineRunId: string
  marketId?: string
}
export interface DataBlocks {
  insights?: Array<{
    text: string
    source?: string
    confidence?: number
  }>
  examples?: Array<{
    title: string
    description: string
    location?: string
  }>
  faq?: Array<{
    question: string
    answer: string
  }>
  statistics?: Array<{
    label: string
    value: string
    trend?: string
  }>
}
export interface BasePage {
  slug: string
  topic: string
  pageType: PageType
  country?: string
  state?: string
  city?: string
  keywords: string[]
  signals: Record<string, any>
  sections: string[]
  metaTitle?: string
  metaDescription?: string
  opportunityScore?: number
  searchVolume?: number
  keywordDifficulty?: number
  priorityScore?: number
  dataBlocks: DataBlocks
  productId: string
  clusterId?: string
  links?: Record<string, string>
  inboundLinks?: string[]
  outboundLinks?: string[]
  shouldIndex?: boolean
  generationOrder?: number
}
export interface LocationPage extends BasePage {
  locationData?: {
    population?: number
    businessDensity?: number
    latitude?: number
    longitude?: number
    timezone?: string
  }
}
export interface SerpResult {
  keyword: string
  urls: string[]
  titles: string[]
  headingPattern: string[]
  searchVolume?: number
  competition?: number
  serpFeatures: string[]
  topDomains: string[]
}
export interface KeywordOpportunity {
  keyword: string
  opportunity: 'high' | 'medium' | 'low'
  recommended: boolean
  score: number
  reason: string
}
export interface SERPGap {
  keyword: string
  missingTopics: string[]
  contentTypes: string[]
  avgWordCount: number
  topDomains: string[]
}
export interface PagePriority {
  slug: string
  score: number
  shouldIndex: boolean
  generationOrder: number
}
export interface Product {
  id: string
  name: string
  tagline: string
  description: string
  industries: any
  countries: any
  problems: any
  solutions: any
  features: any
  benefits: any
  statistics: any
  use_cases: any
  optional_keywords: any
}
export type PageType = 'pillar' | 'cluster' | 'location' | 'hub' | 'industry'
