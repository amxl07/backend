import promClient from 'prom-client'

if (process.env.ENABLE_METRICS === 'true') {
  promClient.collectDefaultMetrics({
    prefix: process.env.METRICS_PREFIX || 'seo_platform_'
  })
}

const customMetrics = new Map<string, promClient.Gauge>()

export function trackMetric(name: string, value: number, labels?: Record<string, string>) {
  if (process.env.ENABLE_METRICS !== 'true') return

  const metricName = `${process.env.METRICS_PREFIX || 'seo_platform_'}${name}`
  if (!customMetrics.has(metricName)) {
    customMetrics.set(metricName, new promClient.Gauge({
      name: metricName,
      help: `Custom metric: ${name}`,
      labelNames: labels ? Object.keys(labels) : []
    }))
  }

  const metric = customMetrics.get(metricName)!
  if (labels) {
    metric.labels(labels).set(value)
  } else {
    metric.set(value)
  }
}

export { promClient }
