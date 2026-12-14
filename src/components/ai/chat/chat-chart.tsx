'use client'

import { useFormatter } from 'next-intl'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis
} from 'recharts'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/components/ui/chart'
import { chartColors } from '@/lib/ai/chart'
import type { AiChart } from '@/types/ai/schema'

/**
 * A chart the model showed with `show_chart`, drawn with shadcn/ui Chart (Recharts). Loaded on its own the first time
 * a reply has a chart. Lines and areas start their value axis near the data, bars and areas from zero.
 */
export default function ChatChart({ chart }: { chart: AiChart }) {
  const format = useFormatter()
  const number = (value: unknown) =>
    typeof value === 'number'
      ? `${format.number(value, { maximumFractionDigits: 2 })}${chart.unit ? ` ${chart.unit}` : ''}`
      : ''
  const tooltip = (config: ChartConfig) => (
    <ChartTooltip
      content={
        <ChartTooltipContent
          formatter={(value, name, item) => (
            <div className='flex w-full items-center justify-between gap-3'>
              <span className='flex items-center gap-1.5 text-muted-foreground'>
                <span className='size-2 rounded-[2px]' style={{ background: item.color ?? item.payload?.fill }} />
                {config[String(name)]?.label ?? name}
              </span>
              <span className='font-mono font-medium tabular-nums text-foreground'>{number(value)}</span>
            </div>
          )}
        />
      }
    />
  )

  if (chart.type === 'pie') {
    const fills = chartColors(chart.series[0].colors ?? [], chart.labels.length)
    const data = chart.labels.map((label, index) => ({
      key: `p${index}`,
      label,
      value: chart.series[0].values[index] ?? 0,
      fill: fills[index]
    }))
    const config: ChartConfig = Object.fromEntries(
      data.map(item => [item.key, { label: item.label, color: item.fill }])
    )
    return (
      <ChartContainer config={config} className='mx-auto aspect-square max-h-72'>
        <PieChart>
          {tooltip(config)}
          <Pie data={data} dataKey='value' nameKey='key' innerRadius='45%' strokeWidth={2}>
            {data.map(item => (
              <Cell key={item.key} fill={item.fill} />
            ))}
          </Pie>
          <ChartLegend content={<ChartLegendContent nameKey='key' />} className='flex-wrap' />
        </PieChart>
      </ChartContainer>
    )
  }

  const keys = chart.series.map((_, index) => `s${index}`)
  const colors = chartColors(
    chart.series.map(series => series.color),
    chart.series.length
  )
  const config: ChartConfig = Object.fromEntries(
    chart.series.map((series, index) => [keys[index], { label: series.name, color: colors[index] }])
  )
  const data = chart.labels.map((label, row) => ({
    label,
    ...Object.fromEntries(chart.series.map((series, index) => [keys[index], series.values[row]]))
  }))
  const axes = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis dataKey='label' tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
      <YAxis
        tickLine={false}
        axisLine={false}
        width='auto'
        domain={chart.type === 'line' ? ['auto', 'auto'] : [0, 'auto']}
        tickFormatter={value => format.number(value, { notation: 'compact', maximumFractionDigits: 1 })}
      />
      {tooltip(config)}
      {keys.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
    </>
  )
  return (
    <ChartContainer config={config} className='aspect-auto h-64 w-full'>
      {chart.type === 'bar' ? (
        <BarChart data={data}>
          {axes}
          {keys.map(key => (
            <Bar key={key} dataKey={key} fill={`var(--color-${key})`} radius={4} />
          ))}
        </BarChart>
      ) : chart.type === 'area' ? (
        <AreaChart data={data}>
          {axes}
          {keys.map(key => (
            <Area
              key={key}
              dataKey={key}
              type='monotone'
              fill={`var(--color-${key})`}
              fillOpacity={0.25}
              stroke={`var(--color-${key})`}
              connectNulls
            />
          ))}
        </AreaChart>
      ) : (
        <LineChart data={data}>
          {axes}
          {keys.map(key => (
            <Line
              key={key}
              dataKey={key}
              type='monotone'
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              dot={data.length <= 31}
              connectNulls
            />
          ))}
        </LineChart>
      )}
    </ChartContainer>
  )
}
