import { OpenAI } from 'openai'
import { logger } from './logger'

function getEmbeddingClient(): OpenAI | null {
  // Groq does not support embeddings API, so only use OpenAI if available
  if (process.env.OPENAI_KEY) {
    return new OpenAI({ apiKey: process.env.OPENAI_KEY })
  }
  return null
}

// Simple local embeddings using word frequency vectors (no API needed)
function localEmbeddings(texts: string[]): number[][] {
  const allWords = new Set<string>()
  const tokenized = texts.map(t => {
    const words = t.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean)
    words.forEach(w => allWords.add(w))
    return words
  })

  const vocab = Array.from(allWords).slice(0, 128)
  return tokenized.map(words => {
    const vec = vocab.map(w => words.filter(tw => tw === w).length)
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1
    return vec.map(v => v / norm)
  })
}

export async function getEmbeddings(texts: string[]): Promise<number[][]> {
  const client = getEmbeddingClient()

  if (!client) {
    logger.info('Using local word-frequency embeddings (no OpenAI key set)')
    return localEmbeddings(texts)
  }

  try {
    const response = await client.embeddings.create({
      model: 'text-embedding-3-small',
      input: texts
    })
    return response.data.map(d => d.embedding)
  } catch (error) {
    logger.error('Embeddings API error, using local embeddings', { error: (error as Error).message })
    return localEmbeddings(texts)
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom === 0 ? 0 : dot / denom
}
