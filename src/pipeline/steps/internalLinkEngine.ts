import { logger } from '../../utils/logger'
import { PipelineContext, BasePage } from '../../types/pipeline.types'

interface PageNode {
  page: BasePage
  clusterId?: string
  pillar?: string
  country?: string
  city?: string
  intent: string
  centrality: number
  outboundLinks: string[]
}

export function internalLinkEngine(
  pages: BasePage[],
  context?: PipelineContext
): BasePage[] {
  logger.info('Building internal links with graph algorithm', {
    pageCount: pages.length
  })

  const { graph, linkedPages } = buildInitialGraph(pages)
  const centrality = calculateCentrality(graph)
  const finalPages = enhanceWithAuthorityLinks(linkedPages, graph, centrality)
  return finalPages
}

function buildInitialGraph(pages: BasePage[]): {
  graph: Map<string, PageNode>,
  linkedPages: BasePage[]
} {
  const graph = new Map<string, PageNode>()
  const linkedPages: BasePage[] = []

  pages.forEach(page => {
    const intent = detectPageIntent(page)
    graph.set(page.slug, {
      page,
      clusterId: page.clusterId,
      pillar: page.pageType === 'pillar' ? page.slug : undefined,
      country: page.country,
      city: page.city,
      intent,
      centrality: 0,
      outboundLinks: []
    })
  })

  pages.forEach(page => {
    const node = graph.get(page.slug)!
    const links: Record<string, string> = {}

    if (page.pageType === 'pillar') {
      const clusterLinks = findClusterLinks(page, graph)
      Object.assign(links, clusterLinks)
      node.outboundLinks.push(...Object.values(clusterLinks).map(l => l.replace('/', '')))
    }

    if (page.country) {
      const geoLinks = findGeographicLinks(page, graph)
      Object.assign(links, geoLinks)
      node.outboundLinks.push(...Object.values(geoLinks).map(l => l.replace('/', '')))
    }

    const intentLinks = findIntentSimilarityLinks(page, graph)
    Object.assign(links, intentLinks)
    node.outboundLinks.push(...Object.values(intentLinks).map(l => l.replace('/', '')))

    if (node.clusterId) {
      const siblingLinks = findClusterSiblings(page, graph)
      Object.assign(links, siblingLinks)
      node.outboundLinks.push(...Object.values(siblingLinks).map(l => l.replace('/', '')))
    }

    linkedPages.push({
      ...page,
      links
    })
  })

  graph.forEach((node, slug) => {
    const inboundLinks = Array.from(graph.values())
      .filter(n => n.outboundLinks.includes(slug))
      .map(n => n.page.slug)
    node.page.inboundLinks = inboundLinks
  })

  return { graph, linkedPages }
}

function calculateCentrality(graph: Map<string, PageNode>): Map<string, number> {
  const centrality = new Map<string, number>()
  const damping = 0.85
  const iterations = 20

  graph.forEach((_, slug) => centrality.set(slug, 1))

  for (let i = 0; i < iterations; i++) {
    const newCentrality = new Map<string, number>()

    graph.forEach((node, slug) => {
      let score = 1 - damping
      graph.forEach((otherNode, otherSlug) => {
        if (otherNode.outboundLinks.includes(slug)) {
          const outboundCount = otherNode.outboundLinks.length
          score += damping * (centrality.get(otherSlug) || 0) / Math.max(outboundCount, 1)
        }
      })
      newCentrality.set(slug, score)
    })

    const maxScore = Math.max(...newCentrality.values())
    newCentrality.forEach((score, slug) => {
      centrality.set(slug, score / maxScore)
    })
  }

  return centrality
}

function enhanceWithAuthorityLinks(
  pages: BasePage[],
  graph: Map<string, PageNode>,
  centrality: Map<string, number>
): BasePage[] {
  return pages.map(page => {
    const node = graph.get(page.slug)!
    const links = { ...page.links }
    const authorityLinks = findAuthorityLinks(page, graph, centrality)
    Object.assign(links, authorityLinks)
    node.centrality = centrality.get(page.slug) || 0
    return {
      ...page,
      links,
      centrality: node.centrality
    }
  })
}

function detectPageIntent(page: BasePage): string {
  const title = page.topic.toLowerCase()
  const sections = page.sections?.join(' ').toLowerCase() || ''

  if (title.includes('buy') || title.includes('price') || sections.includes('pricing')) {
    return 'transactional'
  }
  if (title.includes('best') || title.includes('top') || title.includes('review')) {
    return 'commercial'
  }
  if (title.includes('what') || title.includes('how') || title.includes('guide')) {
    return 'informational'
  }
  if (title.includes('near') || title.includes('in') || page.city) {
    return 'local'
  }
  return 'informational'
}

function findClusterLinks(page: BasePage, graph: Map<string, PageNode>): Record<string, string> {
  const links: Record<string, string> = {}
  const node = graph.get(page.slug)
  if (!node || page.pageType !== 'pillar') return links

  const clusterPages = Array.from(graph.values())
    .filter(n =>
      n.clusterId === node.clusterId &&
      n.page.slug !== page.slug &&
      n.page.pageType !== 'pillar'
    )
    .slice(0, 10)

  clusterPages.forEach((n, i) => {
    links[`cluster_${i}`] = `/${n.page.slug}`
  })
  return links
}

function findGeographicLinks(page: BasePage, graph: Map<string, PageNode>): Record<string, string> {
  const links: Record<string, string> = {}
  if (!page.country) return links

  const nearbyPages = Array.from(graph.values())
    .filter(n =>
      n.country === page.country &&
      n.page.slug !== page.slug &&
      (!page.city || n.city === page.city || !n.city)
    )
    .slice(0, 5)

  nearbyPages.forEach((n, i) => {
    links[`nearby_${i}`] = `/${n.page.slug}`
  })
  return links
}

function findIntentSimilarityLinks(page: BasePage, graph: Map<string, PageNode>): Record<string, string> {
  const links: Record<string, string> = {}
  const node = graph.get(page.slug)
  if (!node) return links

  const similarPages = Array.from(graph.values())
    .filter(n =>
      n.intent === node.intent &&
      n.page.slug !== page.slug &&
      n.clusterId !== node.clusterId
    )
    .slice(0, 3)

  similarPages.forEach((n, i) => {
    links[`intent_${i}`] = `/${n.page.slug}`
  })
  return links
}

function findAuthorityLinks(
  page: BasePage,
  graph: Map<string, PageNode>,
  centrality: Map<string, number>
): Record<string, string> {
  const links: Record<string, string> = {}
  const authorityPages = Array.from(graph.values())
    .filter(n =>
      n.page.slug !== page.slug &&
      (centrality.get(n.page.slug) || 0) > 0.7
    )
    .sort((a, b) => (centrality.get(b.page.slug) || 0) - (centrality.get(a.page.slug) || 0))
    .slice(0, 2)

  authorityPages.forEach((n, i) => {
    links[`authority_${i}`] = `/${n.page.slug}`
  })
  return links
}

function findClusterSiblings(page: BasePage, graph: Map<string, PageNode>): Record<string, string> {
  const links: Record<string, string> = {}
  const node = graph.get(page.slug)
  if (!node || !node.clusterId) return links

  const siblings = Array.from(graph.values())
    .filter(n =>
      n.clusterId === node.clusterId &&
      n.page.slug !== page.slug
    )
    .slice(0, 4)

  siblings.forEach((n, i) => {
    links[`sibling_${i}`] = `/${n.page.slug}`
  })
  return links
}
