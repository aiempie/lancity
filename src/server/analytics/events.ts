/** Job types of the analytics domain (`<domain>.<action>`). Payloads are small JSON, see `analytics-schema.ts`. */
export const ANALYTICS_JOB = {
  /** Upstream `analytic_export_task`: payload `{ exportId }`. */
  exportPlot: 'analytics.export_plot',
  /** Upstream `export_analytics_to_csv_email`: payload `AnalyticCsvEmailJob`. */
  exportCsvEmail: 'analytics.export_csv_email'
} as const
