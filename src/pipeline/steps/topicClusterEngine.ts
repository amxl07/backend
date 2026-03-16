import { logger } from '../../utils/logger'
import { PipelineContext, Cluster } from '../../types/pipeline.types'

export function topicClusterEngine(
  clusters: Cluster[],
  context?: PipelineContext
): Cluster[] {
  logger.info('Running topic cluster engine', {
    clusterCount: clusters.length
  })

  const enhanced = clusters.map(cluster => ({
    ...cluster,
    keywords: [...new Set(cluster.keywords)]
  }))

  logger.info('Topic cluster engine completed', {
    clusterCount: enhanced.length
  })

  return enhanced
}
