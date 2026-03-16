import { logger } from '../../utils/logger'
import { PipelineContext, Cluster } from '../../types/pipeline.types'
import { ClusterSchema } from '../../validation/pipeline.schemas'
import { validateStepOutput } from '../../utils/pipeline.utils'
import { getEmbeddings, cosineSimilarity } from '../../utils/embeddings'

export async function clusterBuilder(
  keywords: string[],
  context?: PipelineContext
): Promise<Cluster[]> {
  logger.info('Starting cluster building', {
    keywordCount: keywords.length
  })

  try {
    const embeddings = await getEmbeddings(keywords)
    const numClusters = Math.min(10, Math.ceil(keywords.length / 5))
    const clusters = await kMeansClustering(keywords, embeddings, numClusters)

    const result = await Promise.all(clusters.map(async (cluster, index) => {
      const topic = await generateClusterTopic(cluster.keywords)
      return {
        topic,
        keywords: cluster.keywords,
        productId: context?.productId || 'unknown'
      }
    }))

    const validated = validateStepOutput(
      result,
      ClusterSchema,
      'clusterBuilder',
      context?.productId || 'unknown'
    )

    logger.info('Cluster building completed', {
      clusterCount: result.length
    })

    return validated
  } catch (error) {
    logger.error('Cluster building failed', {
      error: (error as Error).message
    })
    throw error
  }
}

async function kMeansClustering(
  keywords: string[],
  embeddings: number[][],
  k: number
): Promise<Array<{ keywords: string[] }>> {
  if (k === 0 || embeddings.length === 0) {
    return [{ keywords }]
  }

  let centroids = initializeCentroids(embeddings, k)
  let assignments: number[] = new Array(keywords.length).fill(-1)
  let changed = true
  let iterations = 0
  const maxIterations = 100

  while (changed && iterations < maxIterations) {
    changed = false
    iterations++

    for (let i = 0; i < keywords.length; i++) {
      const newCluster = findNearestCentroid(embeddings[i], centroids)
      if (assignments[i] !== newCluster) {
        assignments[i] = newCluster
        changed = true
      }
    }

    if (changed) {
      centroids = recalculateCentroids(embeddings, assignments, k)
    }
  }

  const clusters: Array<{ keywords: string[] }> = Array.from({ length: k }, () => ({ keywords: [] }))
  assignments.forEach((clusterIdx, i) => {
    if (clusterIdx >= 0 && clusterIdx < k) {
      clusters[clusterIdx].keywords.push(keywords[i])
    }
  })

  return clusters.filter(c => c.keywords.length > 0)
}

function initializeCentroids(embeddings: number[][], k: number): number[][] {
  const centroids: number[][] = []
  centroids.push(embeddings[Math.floor(Math.random() * embeddings.length)])

  for (let i = 1; i < k; i++) {
    const distances = embeddings.map(point => {
      const minDist = Math.min(
        ...centroids.map(c => 1 - cosineSimilarity(point, c))
      )
      return minDist
    })
    const totalDist = distances.reduce((a, b) => a + b, 0)

    // FIXED: Division by zero guard
    if (totalDist === 0) {
      const remainingIndices = embeddings
        .map((_, idx) => idx)
        .filter(idx => !centroids.some(c => c === embeddings[idx]))
      if (remainingIndices.length > 0) {
        const randomIdx = remainingIndices[Math.floor(Math.random() * remainingIndices.length)]
        centroids.push(embeddings[randomIdx])
      } else {
        centroids.push(centroids[0])
      }
      continue
    }

    const probs = distances.map(d => d / totalDist)
    const rand = Math.random()
    let cumulative = 0
    for (let j = 0; j < embeddings.length; j++) {
      cumulative += probs[j]
      if (rand < cumulative) {
        centroids.push(embeddings[j])
        break
      }
    }
  }
  return centroids
}

function findNearestCentroid(point: number[], centroids: number[][]): number {
  let minDist = Infinity
  let minIdx = 0
  centroids.forEach((centroid, idx) => {
    const dist = 1 - cosineSimilarity(point, centroid)
    if (dist < minDist) {
      minDist = dist
      minIdx = idx
    }
  })
  return minIdx
}

function recalculateCentroids(
  embeddings: number[][],
  assignments: number[],
  k: number
): number[][] {
  const centroids: number[][] = []
  for (let i = 0; i < k; i++) {
    const clusterPoints = embeddings.filter((_, idx) => assignments[idx] === i)
    if (clusterPoints.length > 0) {
      const centroid = clusterPoints[0].map((_, dim) =>
        clusterPoints.reduce((sum, point) => sum + point[dim], 0) / clusterPoints.length
      )
      centroids.push(centroid)
    } else {
      centroids.push(embeddings[Math.floor(Math.random() * embeddings.length)])
    }
  }
  return centroids
}

async function generateClusterTopic(keywords: string[]): Promise<string> {
  const wordFreq: Record<string, number> = {}
  const stopwords = new Set(['for', 'in', 'near', 'with', 'and', 'or', 'the', 'a', 'an', 'of', 'to', 'at', 'by'])

  keywords.forEach(keyword => {
    const words = keyword.toLowerCase().split(/\s+/)
    words.forEach(word => {
      if (!stopwords.has(word) && word.length > 2) {
        wordFreq[word] = (wordFreq[word] || 0) + 1
      }
    })
  })

  const sortedWords = Object.entries(wordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([word]) => word)

  return sortedWords.join(' ') || keywords[0]
}
