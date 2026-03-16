import { logger } from '../../utils/logger'
import { PipelineContext, Cluster } from '../../types/pipeline.types'

interface Pillar {
  topic: string
  keywords: string[]
  opportunityScore?: number
  searchVolume?: number
  keywordDifficulty?: number
}

export function pillarGenerator(
  clusters: Cluster[],
  context?: PipelineContext
): Pillar[] {
  logger.info('Generating pillars from clusters', {
    clusterCount: clusters.length
  })

  const pillars: Pillar[] = clusters.map(cluster => ({
    topic: cluster.topic,
    keywords: cluster.keywords,
    opportunityScore: 0.7,
    searchVolume: undefined,
    keywordDifficulty: undefined
  }))

  logger.info('Pillar generation completed', {
    pillarCount: pillars.length
  })

  return pillars
}
