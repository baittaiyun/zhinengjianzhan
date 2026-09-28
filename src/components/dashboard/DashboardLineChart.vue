<script setup lang="ts">
import { computed, ref } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import VChart from 'vue-echarts'

use([CanvasRenderer, LineChart, GridComponent, TooltipComponent])

export type LineSeries = {
  id: string
  label: string
  color: string
  values: number[]
}

const props = withDefaults(
  defineProps<{
    labels: string[]
    series: LineSeries[]
    height?: number
    compact?: boolean
    showLegend?: boolean
    showGrid?: boolean
    fill?: boolean
    curve?: 'linear' | 'step'
    independentScale?: boolean
    dualAxis?: boolean
    formatValue?: (value: number, series: LineSeries) => string
  }>(),
  {
    height: 160,
    compact: false,
    showLegend: true,
    showGrid: true,
    fill: true,
    curve: 'linear',
    independentScale: false,
    dualAxis: false,
    formatValue: (v: number) => String(v)
  }
)

const hidden = ref<Set<string>>(new Set())

const visibleSeries = computed(() => props.series.filter((s) => !hidden.value.has(s.id)))

const showExternalLegend = computed(
  () => props.showLegend && !props.compact && props.series.length > 1
)

function axisBounds(values: number[]) {
  const min = Math.min(...values, 0)
  const max = Math.max(...values, 1)
  const pad = (max - min) * 0.12 || 1
  return { min: Math.max(0, min - pad), max: max + pad }
}

function xLabelInterval(index: number, total: number) {
  if (total <= 1) return true
  const mid = Math.floor((total - 1) / 2)
  return index === 0 || index === mid || index === total - 1
}

function toggleSeries(id: string) {
  const next = new Set(hidden.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  hidden.value = next
}

const chartOption = computed<EChartsOption>(() => {
  const compact = props.compact
  const seriesList = visibleSeries.value
  const multi = seriesList.length > 1
  const showArea = props.fill && !compact && seriesList.length === 1

  let yAxis: EChartsOption['yAxis']
  if (props.dualAxis && seriesList.length >= 2) {
    yAxis = seriesList.slice(0, 2).map((s, i) => {
      const b = axisBounds(s.values)
      return {
        type: 'value' as const,
        show: false,
        min: b.min,
        max: b.max,
        position: (i === 0 ? 'left' : 'right') as 'left' | 'right'
      }
    })
  } else if (props.independentScale && multi) {
    yAxis = seriesList.map((s) => {
      const b = axisBounds(s.values)
      return { type: 'value' as const, show: false, min: b.min, max: b.max }
    })
  } else {
    yAxis = [{ type: 'value' as const, show: false, scale: true }]
  }

  const origIndex = (id: string) => props.series.findIndex((s) => s.id === id)

  const chartSeries = seriesList.map((s) => {
    const i = origIndex(s.id)
    return {
      id: s.id,
      name: s.label,
      type: 'line' as const,
      yAxisIndex: props.dualAxis ? Math.min(i, 1) : props.independentScale ? i : 0,
      data: s.values,
      smooth: !compact && !multi && props.curve === 'linear' ? 0.22 : false,
      ...(props.curve === 'step' ? { step: 'end' as const } : {}),
      symbol: 'circle',
      symbolSize: compact ? 0 : 7,
      showSymbol: false,
      lineStyle: {
        width: compact ? 1.5 : multi ? 1.8 : 2.2,
        color: s.color
      },
      itemStyle: { color: s.color, borderWidth: 2, borderColor: '#fff' },
      emphasis: {
        focus: multi ? ('series' as const) : ('none' as const),
        scale: true,
        lineStyle: { width: multi ? 2.4 : 2.6 },
        itemStyle: { borderWidth: 2, borderColor: '#fff' }
      },
      areaStyle: showArea
        ? {
            color: {
              type: 'linear' as const,
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${s.color}28` },
                { offset: 1, color: `${s.color}04` }
              ]
            }
          }
        : undefined
    }
  })

  const labelCount = props.labels.length

  return {
    animation: !compact,
    animationDuration: 360,
    grid: compact
      ? { left: 0, right: 0, top: 2, bottom: 2 }
      : { left: 6, right: 6, top: 8, bottom: 20 },
    tooltip: compact
      ? { show: false }
      : {
          trigger: 'axis',
          confine: true,
          axisPointer: {
            type: 'line',
            lineStyle: { color: '#CBD5E1', width: 1, type: 'dashed' as const }
          },
          backgroundColor: '#1E293B',
          borderWidth: 0,
          padding: [8, 10],
          textStyle: { color: '#F8FAFC', fontSize: 11 },
          formatter(params: unknown) {
            const rows = (Array.isArray(params) ? params : [params]) as Array<{
              axisValue: string
              seriesName: string
              value: number
              color: string
              seriesId?: string
            }>
            if (!rows.length) return ''
            const head = `<div style="font-weight:700;margin-bottom:6px;color:#E2E8F0">${rows[0].axisValue}</div>`
            const body = rows
              .map((row) => {
                const src = props.series.find((s) => s.label === row.seriesName || s.id === row.seriesId)
                const val = props.formatValue(Number(row.value), src ?? props.series[0])
                return `<div style="display:flex;align-items:center;gap:6px;margin-top:3px">
                  <span style="width:8px;height:8px;border-radius:999px;background:${row.color}"></span>
                  <span style="flex:1;color:#CBD5E1">${row.seriesName}</span>
                  <strong style="color:#fff">${val}</strong>
                </div>`
              })
              .join('')
            return head + body
          }
        },
    legend: { show: false },
    xAxis: {
      type: 'category',
      data: props.labels,
      show: !compact,
      boundaryGap: props.curve === 'step',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: '#8A97AB',
        fontSize: 10,
        interval: (index: number) => xLabelInterval(index, labelCount),
        align: 'center'
      },
      splitLine: { show: false }
    },
    yAxis,
    series: chartSeries
  }
})
</script>

<template>
  <div class="line-chart nodrag" :class="{ compact }">
    <VChart
      class="chart"
      :option="chartOption"
      :style="{ height: `${height}px` }"
      autoresize
    />
    <div v-if="showExternalLegend" class="chart-legend">
      <button
        v-for="s in series"
        :key="s.id"
        type="button"
        class="leg-item nodrag"
        :class="{ off: hidden.has(s.id) }"
        :aria-pressed="!hidden.has(s.id)"
        @click.stop="toggleSeries(s.id)"
      >
        <i :style="{ background: s.color }" />
        {{ s.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.line-chart{width:100%;-webkit-app-region:no-drag;}
.line-chart.compact{width:100%;max-width:120px;}
.chart{width:100%;display:block;}

.chart-legend{
  display:flex;flex-wrap:wrap;justify-content:center;gap:8px 14px;
  margin-top:6px;padding-top:2px;
}
.leg-item{
  display:inline-flex;align-items:center;gap:5px;padding:0;border:none;
  background:transparent;font-size:11px;color:var(--sub);cursor:pointer;
  font-family:inherit;-webkit-app-region:no-drag;
  transition:opacity .15s;
}
.leg-item:hover{color:var(--text);}
.leg-item.off{opacity:.4;text-decoration:line-through;}
.leg-item i{width:8px;height:8px;border-radius:999px;flex:0 0 8px;}
</style>
