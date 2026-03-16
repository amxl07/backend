import { logger } from '../utils/logger'
import { prisma } from '../db/prisma'

interface GraphNode {
  slug: string
  pageType: string
  inboundLinks: string[]
  outboundLinks: string[]
  centrality?: number
}

interface SeoGraph {
  nodes: Record<string, GraphNode>
  edges: Array<{ source: string; target: string; weight: number }>
}

interface GraphValidation {
  valid: boolean
  orphans: string[]
  unreachable: string[]
}

export function buildSeoGraph(pages: any[]): SeoGraph {
  logger.info('Building SEO graph', { pageCount: pages.length })

  const nodes: Record<string, GraphNode> = {}
  const edges: Array<{ source: string; target: string; weight: number }> = []

  for (const page of pages) {
    nodes[page.slug] = {
      slug: page.slug,
      pageType: page.pageType || 'location',
      inboundLinks: [],
      outboundLinks: [],
      centrality: page.centrality
    }
  }

  for (const page of pages) {
    if (page.links) {
      for (const [, target] of Object.entries(page.links)) {
        const targetSlug = (target as string).replace(/^\//, '')
        if (nodes[targetSlug]) {
          edges.push({ source: page.slug, target: targetSlug, weight: 1 })
          nodes[page.slug].outboundLinks.push(targetSlug)
          nodes[targetSlug].inboundLinks.push(page.slug)
        }
      }
    }
  }

  return { nodes, edges }
}

export async function storeGraph(productId: string, graph: SeoGraph): Promise<void> {
  logger.info('Storing SEO graph', {
    productId,
    nodeCount: Object.keys(graph.nodes).length,
    edgeCount: graph.edges.length
  })

  for (const [slug, node] of Object.entries(graph.nodes)) {
    await prisma.seoGraph.upsert({
      where: {
        productId_node: { productId, node: slug }
      },
      update: {
        nodeType: node.pageType,
        edges: {
          inbound: node.inboundLinks,
          outbound: node.outboundLinks
        },
        centrality: node.centrality,
        updatedAt: new Date()
      },
      create: {
        productId,
        node: slug,
        nodeType: node.pageType,
        edges: {
          inbound: node.inboundLinks,
          outbound: node.outboundLinks
        },
        centrality: node.centrality
      }
    })
  }
}

export function validateCrawlGraph(graph: SeoGraph): GraphValidation {
  const orphans: string[] = []
  const unreachable: string[] = []

  for (const [slug, node] of Object.entries(graph.nodes)) {
    if (node.inboundLinks.length === 0 && node.outboundLinks.length === 0) {
      orphans.push(slug)
    }
    if (node.inboundLinks.length === 0 && node.pageType !== 'hub') {
      unreachable.push(slug)
    }
  }

  return {
    valid: orphans.length === 0,
    orphans,
    unreachable
  }
}
