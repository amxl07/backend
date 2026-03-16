import { OpenAI } from 'openai'
import { logger } from '../../utils/logger'
import { PipelineContext, BasePage, DataBlocks } from '../../types/pipeline.types'
import { withRetry } from '../../utils/pipeline.utils'

function getLLMClient(): OpenAI {
  if (process.env.GROQ_API_KEY) {
    return new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: 'https://api.groq.com/openai/v1'
    })
  }
  return new OpenAI({ apiKey: process.env.OPENAI_KEY })
}

function getLLMModel(): string {
  if (process.env.GROQ_API_KEY) {
    return process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'
  }
  return process.env.OPENAI_MODEL || 'gpt-4'
}

export async function generateAIInsights(
  page: BasePage,
  product: any,
  location: any,
  context?: PipelineContext
): Promise<DataBlocks> {
  logger.info('Generating AI insights', {
    pageSlug: page.slug,
    location: location ? `${location.city}, ${location.country}` : 'none'
  })

  try {
    const prompt = buildInsightPrompt(page, product, location)

    const response = await withRetry(
      async () => {
        const completion = await getLLMClient().chat.completions.create({
          model: getLLMModel(),
          messages: [
            {
              role: 'system',
              content: 'You generate structured data blocks for SEO pages. Return ONLY valid JSON with insights, examples, and FAQ sections.'
            },
            { role: 'user', content: prompt }
          ],
          temperature: 0.7,
          max_tokens: 1000,
          response_format: { type: 'json_object' }
        })

        const content = completion.choices?.[0]?.message?.content
        if (!content) {
          logger.warn('LLM returned empty content', { pageSlug: page.slug })
          return { insights: [], examples: [], faq: [] }
        }

        try {
          return JSON.parse(content)
        } catch (parseError) {
          logger.error('Failed to parse LLM response', {
            error: (parseError as Error).message,
            content: content.substring(0, 100)
          })
          return { insights: [], examples: [], faq: [] }
        }
      },
      context || { stepName: 'aiInsightGenerator', productId: product.id, attempt: 1, pipelineRunId: '' },
      2
    )

    const dataBlocks: DataBlocks = {
      insights: Array.isArray(response.insights) ? response.insights : [],
      examples: Array.isArray(response.examples) ? response.examples : [],
      faq: Array.isArray(response.faq) ? response.faq : []
    }

    logger.info('AI insights generated', {
      insightCount: dataBlocks.insights!.length,
      exampleCount: dataBlocks.examples!.length,
      faqCount: dataBlocks.faq!.length
    })

    return dataBlocks
  } catch (error) {
    logger.error('AI insight generation failed', {
      error: (error as Error).message
    })
    return {
      insights: [],
      examples: [],
      faq: []
    }
  }
}

function buildInsightPrompt(page: BasePage, product: any, location: any): string {
  const locationContext = location
    ? `Location: ${location.city}, ${location.state || ''} ${location.country}
       Population: ${location.population || 'Unknown'}
       Business Density: ${location.businessDensity || 'Unknown'}`
    : 'No specific location'

  return `Generate JSON data blocks for a page about "${page.topic}" (type: ${page.pageType}) for a product that helps with:
Product: ${product.name}
Description: ${product.description}
Industries: ${JSON.stringify(product.industries)}
${locationContext}

Return a JSON object with these exact keys:
{
  "insights": [{"text": "specific insight", "source": "source if any"}],
  "examples": [{"title": "example title", "description": "example description", "location": "location if applicable"}],
  "faq": [{"question": "frequently asked question", "answer": "concise answer"}]
}

Requirements:
- Insights: 3-5 unique, factual insights
- Examples: 2-3 concrete examples
- FAQ: 3-5 common questions with concise answers
- Each item should be unique and valuable
- Do NOT generate full page content`
}
