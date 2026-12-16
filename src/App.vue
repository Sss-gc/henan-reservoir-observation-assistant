<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useStorage } from '@vueuse/core'
import * as L from 'leaflet'
import type { GeoJsonObject } from 'geojson'
import {
  CalendarCheck, ChevronLeft, ChevronRight, CircleAlert, CloudSun,
  DatabaseZap, ExternalLink, FileDown, LocateFixed, MapPinned, Menu, RefreshCw, Search,
  LogOut, Moon, Satellite, Sun, X,
} from 'lucide-vue-next'
import type {
  OrbitPassPayload, ReservoirCollection, ReservoirFeature, WeatherResult,
} from './types'
import { fetchAllWeather, fetchWeather, weatherSymbol } from './services/weather'
import { ADDITIONAL_SATELLITE_MISSIONS, isCommissioningObservation, isSupportedObservationPass, normalizeObservationPass } from './services/satellite'
import { buildExperimentRecommendation } from './services/recommendation'
import { reservoirBasin } from './services/sampling'

const SamplingDesigner = defineAsyncComponent(() => import('./components/SamplingDesigner.vue'))

const theme = useStorage('hroa-theme', 'light')
const isDark = computed(() => theme.value === 'dark')
watchEffect(() => {
  document.documentElement.dataset.theme = isDark.value ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark.value ? '#0b1220' : '#f5f7fb')
})

function toggleTheme() {
  theme.value = isDark.value ? 'light' : 'dark'
}

const mapElement = ref<HTMLDivElement | null>(null)
const reservoirs = ref<ReservoirFeature[]>([])
const selected = ref<ReservoirFeature | null>(null)
const orbitPayload = ref<OrbitPassPayload | null>(null)
const weather = ref<WeatherResult | null>(null)
const weatherByReservoir = ref<Record<string, WeatherResult>>({})
const loading = ref(true)
const weatherLoading = ref(false)
const loadError = ref('')
const appUpdateAvailable = ref(false)
const weatherError = ref('')
const basemapStatus = ref<'loading' | 'tianditu' | 'unavailable'>('loading')
const searchQuery = ref('')
const selectedBasin = ref('')
const samplingOpen = ref(false)
let samplingTrigger: HTMLElement | null = null
const selectedSatellite = ref('全部卫星')
const listOpenOnMobile = ref(false)
const weatherStrip = ref<HTMLDivElement | null>(null)
const satelliteFilterStrip = ref<HTMLDivElement | null>(null)
const orbitFilterStrip = ref<HTMLDivElement | null>(null)
const documentDownloading = ref(false)
const documentError = ref('')
const allReportDownloading = ref(false)
const allReportError = ref('')
const loggingOut = ref(false)
let weatherRequest = 0
let map: L.Map | null = null
let reservoirLayer: L.GeoJSON | null = null
const featureLayers = new Map<string, L.Layer>()
const tiandituKey = import.meta.env.VITE_TIANDITU_KEY?.trim() ?? ''
const basinColors: Record<string, string> = {
  黄河流域: '#f59e0b', 淮河流域: '#0ea5e9', 长江流域: '#10b981', 海河流域: '#8b5cf6',
}
const basinOptions = computed(() => Object.keys(basinColors).map((name) => ({
  name, count: reservoirs.value.filter((feature) => feature.properties.basin === name).length,
})))

const filteredReservoirs = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  return reservoirs.value.filter(({ properties }) =>
    (!selectedBasin.value || properties.basin === selectedBasin.value) &&
    [properties.name_cn, properties.city, properties.code, properties.basin].some((value) =>
      String(value).toLowerCase().includes(keyword),
    ),
  )
})

function openSampling(event: MouseEvent) {
  samplingTrigger = event.currentTarget as HTMLElement
  samplingOpen.value = true
}

async function closeSampling() {
  samplingOpen.value = false
  await nextTick()
  map?.invalidateSize()
  samplingTrigger?.focus()
}

function showReservoirOverview(basin = '') {
  selectedBasin.value = basin
  const bounds = L.latLngBounds([])
  for (const feature of reservoirs.value) {
    if (basin && feature.properties.basin !== basin) continue
    const layer = featureLayers.get(feature.properties.id)
    if (layer && 'getBounds' in layer) bounds.extend((layer as L.Polygon).getBounds())
  }
  if (bounds.isValid()) map?.fitBounds(bounds, { padding: [32, 32] })
}

function focusCurrentReservoir() {
  const layer = selected.value && featureLayers.get(selected.value.properties.id)
  if (layer && 'getBounds' in layer) map?.fitBounds((layer as L.Polygon).getBounds(), { padding: [42, 42], maxZoom: 14 })
}

function changeMapZoom(delta: number) {
  map?.setZoom((map.getZoom() ?? 7) + delta)
}

const selectedPasses = computed(() => {
  const id = selected.value?.properties.id
  if (!id || !orbitPayload.value) return []
  return orbitPayload.value.items.filter((item) =>
    item.reservoir_id === id &&
    (selectedSatellite.value === '全部卫星' || item.satellite === selectedSatellite.value),
  )
})

const satelliteOptions = computed(() => {
  const reservoirId = selected.value?.properties.id
  const passes = (orbitPayload.value?.items ?? []).filter((item) => item.reservoir_id === reservoirId)
  const order = (name: string) => name.startsWith('Sentinel') ? 0 : name.startsWith('HJ') ? 1 : name.startsWith('Landsat') ? 2 : name === 'PACE' ? 4 : 3
  return ['全部卫星', ...[...new Set(passes.map((item) => item.satellite))]
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b, 'zh-CN', { numeric: true }))]
})
const selectedMissionNote = computed(() => ADDITIONAL_SATELLITE_MISSIONS.find((mission) => mission.name === selectedSatellite.value)?.note ?? '')

const recommendations = computed(() => selectedPasses.value.map((item) => buildExperimentRecommendation(item, weather.value)))
const sunnyRecommendations = computed(() => recommendations.value.filter((item) => item.level === '推荐'))
const rankedRecommendations = computed(() => [...recommendations.value].sort((a, b) => {
  if (a.score === null && b.score === null) return a.satellitePass.date.localeCompare(b.satellitePass.date)
  if (a.score === null) return 1
  if (b.score === null) return -1
  return b.score - a.score || a.satellitePass.date.localeCompare(b.satellitePass.date)
}))
const bestRecommendations = computed(() => rankedRecommendations.value.filter((item) => item.level === '推荐').slice(0, 4))
const unavailableWeatherSummary = computed(() => {
  if (!weather.value) return '天气数据尚未获取，暂不能判定晴天实验窗口。'
  const forecastDates = new Set(weather.value.days.map((day) => day.date))
  const forecastPasses = selectedPasses.value.filter((pass) => forecastDates.has(pass.date))
  if (!forecastPasses.length) return '未来7天无完整覆盖过境窗口。'
  const operationalPasses = forecastPasses.filter((pass) => !isCommissioningObservation(pass))
  if (!operationalPasses.length) return '预报期内仅有在轨调试卫星窗口，暂不列入晴天外业推荐。'
  const conditions = [...new Set(operationalPasses.map((pass) => weather.value!.days.find((day) => day.date === pass.date)!.dayCondition))]
  return `未来7天有 ${operationalPasses.length} 个业务卫星完整覆盖窗口，但白天天气为${conditions.join('、')}，不符合晴天出差条件。`
})

function formatDate(date: string, includeYear = false) {
  const value = new Date(`${date}T00:00:00+08:00`)
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', weekday: 'short', ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'Asia/Shanghai',
  }).format(value)
}

function formatTimestamp(value?: string | null) {
  if (!value) return '暂无'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    timeZone: 'Asia/Shanghai',
  }).format(new Date(value))
}

function glintLabel(risk: 'high' | 'medium' | 'low' | 'minimal') {
  return { high: '高', medium: '中', low: '低', minimal: '极低' }[risk]
}

function scrollWeather(direction: number) {
  weatherStrip.value?.scrollBy({ left: direction * 360, behavior: 'smooth' })
}

function scrollSatelliteFilters(direction: number) {
  satelliteFilterStrip.value?.scrollBy({ left: direction * 240, behavior: 'smooth' })
}

function scrollOrbitFilters(direction: number) {
  orbitFilterStrip.value?.scrollBy({ left: direction * 240, behavior: 'smooth' })
}

function scrollFiltersWithWheel(event: WheelEvent) {
  const strip = event.currentTarget as HTMLDivElement | null
  if (!strip || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
  const atStart = strip.scrollLeft <= 0
  const atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1
  if ((event.deltaY < 0 && atStart) || (event.deltaY > 0 && atEnd)) return
  event.preventDefault()
  strip.scrollBy({ left: event.deltaY, behavior: 'auto' })
}

async function logout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await fetch('/logout', { method: 'POST', credentials: 'same-origin' })
  } finally {
    window.location.assign('/login')
  }
}

async function downloadPlanDocument() {
  if (!selected.value || documentDownloading.value) return
  documentDownloading.value = true
  documentError.value = ''
  try {
    const { downloadObservationPlan } = await import('./services/document')
    const reservoirRecommendations = (orbitPayload.value?.items ?? [])
      .filter((item) => item.reservoir_id === selected.value!.properties.id)
      .map((item) => buildExperimentRecommendation(item, weather.value))
    await downloadObservationPlan({
      reservoir: selected.value.properties,
      recommendations: reservoirRecommendations,
      bestRecommendations: bestRecommendations.value,
      satelliteFilter: selectedSatellite.value,
      orbitPayload: orbitPayload.value,
      weather: weather.value,
    })
  } catch (error) {
    documentError.value = error instanceof Error ? error.message : '文档生成失败，请稍后重试'
  } finally {
    documentDownloading.value = false
  }
}

async function downloadAllPlans() {
  if (!orbitPayload.value || allReportDownloading.value) return
  allReportDownloading.value = true
  allReportError.value = ''
  try {
    const reportModule = import('./services/all-reservoir-report')
    const [report, weatherByReservoir] = await Promise.all([
      reportModule,
      fetchAllWeather().catch(() => ({} as Record<string, WeatherResult>)),
    ])
    const failedReservoirIds = reservoirs.value.map((feature) => feature.properties.id)
      .filter((id) => !weatherByReservoir[id])
    await report.downloadAllReservoirReport({
      reservoirs: reservoirs.value.map((feature) => feature.properties),
      orbitPayload: orbitPayload.value,
      weatherByReservoir,
      failedReservoirIds,
    })
  } catch (error) {
    allReportError.value = error instanceof Error ? error.message : '全部水库简报生成失败，请稍后重试'
  } finally {
    allReportDownloading.value = false
  }
}

function reservoirStyle(feature?: ReservoirFeature) {
  const active = feature?.properties.id === selected.value?.properties.id
  const basinColor = basinColors[feature?.properties.basin ?? ''] ?? '#2563eb'
  return {
    color: active ? '#1d4ed8' : basinColor, weight: active ? 3 : 1.2,
    fillColor: active ? '#3b82f6' : basinColor, fillOpacity: active ? 0.58 : 0.34,
  }
}

function refreshLayerStyles() {
  reservoirLayer?.setStyle((feature) => reservoirStyle(feature as ReservoirFeature))
}

function addConfiguredBasemap(targetMap: L.Map) {
  if (!tiandituKey) {
    basemapStatus.value = 'unavailable'
    return
  }
  const key = encodeURIComponent(tiandituKey)
  let loaded = false
  let errorCount = 0
  const vector = L.tileLayer(`https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${key}`, {
    subdomains: '01234567', maxZoom: 18, attribution: '&copy; 天地图',
  })
  const labels = L.tileLayer(`https://t{s}.tianditu.gov.cn/cva_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cva&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${key}`, {
    subdomains: '01234567', maxZoom: 18,
  })
  vector.on('tileload', () => {
    loaded = true
    basemapStatus.value = 'tianditu'
  })
  vector.on('tileerror', () => {
    errorCount += 1
    if (!loaded && errorCount >= 4) basemapStatus.value = 'unavailable'
  })
  vector.addTo(targetMap)
  labels.addTo(targetMap)
}

async function loadSelectedWeather() {
  const feature = selected.value
  if (!feature) return
  const requestId = ++weatherRequest
  weatherLoading.value = true
  weatherError.value = ''
  weather.value = null
  try {
    const cached = weatherByReservoir.value[feature.properties.id]
    const batch = cached ? weatherByReservoir.value : await fetchAllWeather().catch(() => null)
    const result = batch?.[feature.properties.id] ?? await fetchWeather(feature.properties.id)
    weatherByReservoir.value = { ...weatherByReservoir.value, ...(batch ?? {}), [feature.properties.id]: result }
    if (requestId === weatherRequest) weather.value = result
  } catch (error) {
    if (requestId === weatherRequest) {
      weatherError.value = error instanceof Error ? error.message : '天气数据暂不可用'
    }
  } finally {
    if (requestId === weatherRequest) weatherLoading.value = false
  }
}

function selectReservoir(feature: ReservoirFeature, focus = true) {
  selected.value = feature
  selectedSatellite.value = '全部卫星'
  listOpenOnMobile.value = false
  refreshLayerStyles()
  const layer = featureLayers.get(feature.properties.id)
  if (focus && layer && map && 'getBounds' in layer) map.fitBounds((layer as L.Polygon).getBounds(), { padding: [42, 42], maxZoom: 12 })
  void loadSelectedWeather()
}

function initializeMap(collection: ReservoirCollection) {
  if (!mapElement.value) return
  map = L.map(mapElement.value, { zoomControl: false }).setView([34.2, 113.6], 7)
  map.attributionControl.setPrefix(false)
  addConfiguredBasemap(map)
  reservoirLayer = L.geoJSON(collection as GeoJsonObject, {
    style: (feature) => reservoirStyle(feature as ReservoirFeature),
    onEachFeature: (rawFeature, layer) => {
      const feature = rawFeature as ReservoirFeature
      featureLayers.set(feature.properties.id, layer)
      layer.bindTooltip(`${feature.properties.name_cn} · ${feature.properties.basin}`, { className: 'reservoir-tooltip', sticky: true })
      layer.on('click', () => selectReservoir(feature, true))
    },
  }).addTo(map)
  map.fitBounds(reservoirLayer.getBounds(), { padding: [24, 24] })
}

async function loadApplication() {
  loading.value = true
  loadError.value = ''
  try {
    const [reservoirResponse, orbitResponse] = await Promise.all([
      fetch('/data/reservoirs.geojson'), fetch('/data/orbit-passes.json'),
    ])
    if (!reservoirResponse.ok || !orbitResponse.ok) throw new Error('静态观测数据加载失败')
    const collection = await reservoirResponse.json() as ReservoirCollection
    collection.features.forEach((feature) => {
      feature.properties.basin ||= reservoirBasin(feature.properties.id)
    })
    orbitPayload.value = await orbitResponse.json() as OrbitPassPayload
    orbitPayload.value.items = orbitPayload.value.items.map(normalizeObservationPass).filter(isSupportedObservationPass)
    reservoirs.value = collection.features
    loading.value = false
    await nextTick()
    initializeMap(collection)
    if (reservoirs.value.length) selectReservoir(reservoirs.value[0], false)
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '应用加载失败'
    loading.value = false
  }
}

function handlePreloadError() {
  appUpdateAvailable.value = true
}

function refreshApplication() {
  window.location.reload()
}

onMounted(() => {
  window.addEventListener('vite:preloadError', handlePreloadError)
  void loadApplication()
})
onBeforeUnmount(() => {
  window.removeEventListener('vite:preloadError', handlePreloadError)
  map?.remove()
  map = null
})
</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <div class="brand-lockup">
        <button class="mobile-menu" aria-label="打开水库列表" @click="listOpenOnMobile = true"><Menu :size="20" /></button>
        <div class="brand-mark"><Satellite :size="23" /></div>
        <div><p class="eyebrow">HENAN RESERVOIR FIELD LAB</p><h1>星地同步实验助手</h1></div>
      </div>
      <div class="topbar-status">
        <span><CloudSun :size="14" />未来7天天气</span>
        <span><Satellite :size="14" />未来30天轨道</span>
        <span class="live-dot">私有访问版</span>
        <button class="logout-button" :disabled="loggingOut" @click="logout"><LogOut :size="14" />{{ loggingOut ? '正在退出' : '退出登录' }}</button>
      </div>
    </header>

    <div v-if="appUpdateAvailable" class="app-update-notice" role="alert">
      <span>功能资源加载失败，可能有新版本发布或网络暂时不可用。请刷新后重试。</span>
      <button type="button" @click="refreshApplication">刷新页面</button>
    </div>

    <div v-if="loading" class="full-state"><RefreshCw class="spin" :size="28" /><strong>正在加载观测计划数据</strong></div>
    <div v-else-if="loadError" class="full-state error"><CircleAlert :size="30" /><strong>{{ loadError }}</strong><button @click="loadApplication">重新加载</button></div>

    <div v-else class="workspace">
      <aside class="reservoir-sidebar" :class="{ mobileOpen: listOpenOnMobile }">
        <div class="sidebar-title">
          <div><p class="eyebrow">{{ reservoirs.length }} RESERVOIRS</p><h2>选择实验水库</h2></div>
          <div class="sidebar-title-actions">
            <button type="button" class="theme-toggle" :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'" :title="isDark ? '切换到浅色模式' : '切换到深色模式'" :aria-pressed="isDark" @click="toggleTheme">
              <Sun v-if="isDark" :size="14" /><Moon v-else :size="14" /><span>{{ isDark ? '浅色' : '深色' }}</span>
            </button>
            <button class="mobile-close" aria-label="关闭水库列表" @click="listOpenOnMobile = false"><X :size="20" /></button>
          </div>
        </div>
        <label class="search-box"><Search :size="16" /><input v-model="searchQuery" aria-label="搜索水库" placeholder="搜索名称、流域、城市或编号" /><button v-if="searchQuery" aria-label="清空搜索" @click="searchQuery = ''"><X :size="14" /></button></label>
        <div class="basin-filters" aria-label="按流域筛选水库">
          <button :class="{ active: !selectedBasin }" :aria-pressed="!selectedBasin" @click="showReservoirOverview()">全部 {{ reservoirs.length }}</button>
          <button v-for="basin in basinOptions" :key="basin.name" :class="{ active: selectedBasin === basin.name }" :aria-pressed="selectedBasin === basin.name" @click="showReservoirOverview(basin.name)"><i :style="{ background: basinColors[basin.name] }"></i>{{ basin.name }} {{ basin.count }}</button>
        </div>
        <div class="reservoir-list">
          <button v-for="feature in filteredReservoirs" :key="feature.properties.id" class="reservoir-item" :class="{ active: selected?.properties.id === feature.properties.id }" @click="selectReservoir(feature)">
            <span class="reservoir-dot" :style="{ background: basinColors[feature.properties.basin ?? ''] }"></span><span><strong>{{ feature.properties.name_cn }}</strong><small>{{ feature.properties.basin }} · {{ feature.properties.city }}</small></span><b>{{ feature.properties.area_km2.toFixed(1) }} km²</b>
          </button>
          <p v-if="!filteredReservoirs.length" class="section-note">没有找到匹配的水库</p>
        </div>
        <div class="sidebar-source"><DatabaseZap :size="15" /><span>轨道数据每日自动更新<br />仅保留完整覆盖窗口</span></div>
      </aside>
      <button v-if="listOpenOnMobile" class="sidebar-backdrop" aria-label="关闭列表" @click="listOpenOnMobile = false"></button>

      <section class="map-panel">
        <div class="map-viewport">
          <div ref="mapElement" class="map"></div>
          <div v-if="selected" class="map-selection"><LocateFixed :size="15" /><strong>{{ selected.properties.name_cn }}</strong><span>{{ selected.properties.lon.toFixed(4) }}, {{ selected.properties.lat.toFixed(4) }}</span></div>
          <div v-if="basemapStatus === 'unavailable'" class="map-basemap-status unavailable">天地图底图暂不可用</div>
          <div class="map-legend"><span><i></i>水库边界</span><span><i class="selected"></i>当前水库</span></div>
        </div>
        <div class="map-design-actions" aria-label="地图操作">
          <div class="map-zoom-actions"><button aria-label="放大水库地图" @click="changeMapZoom(1)">＋</button><button aria-label="缩小水库地图" @click="changeMapZoom(-1)">−</button></div>
          <button @click="showReservoirOverview()"><MapPinned :size="14" />全部水库</button>
          <button @click="focusCurrentReservoir"><LocateFixed :size="14" />定位当前</button>
          <button v-if="selected" class="sampling-entry" @click="openSampling"><MapPinned :size="15" />点位设计</button>
        </div>
      </section>

      <aside v-if="selected" class="detail-panel">
        <section class="detail-hero">
          <p class="eyebrow">FIELD OBSERVATION PLANNER</p>
          <div class="detail-title"><div><h2>{{ selected.properties.name_cn }}</h2><p><MapPinned :size="14" />{{ selected.properties.city }} · {{ selected.properties.area_km2.toFixed(2) }} km²</p><p class="detail-basin">{{ selected.properties.basin }}</p></div><button class="sampling-entry" @click="openSampling"><MapPinned :size="15" />点位设计</button></div>
          <div class="data-freshness"><span>轨道生成 {{ formatTimestamp(orbitPayload?.generated_at) }}</span><span>轨道历元 {{ formatTimestamp(orbitPayload?.element_epoch_latest) }}</span></div>
        </section>

        <section class="all-report-card">
          <div><p class="eyebrow">SUNNY RESERVOIRS · 7 DAYS</p><h3>7天内满足条件的水库方案</h3><span>仅保留白天晴 · 按卫星系列分组</span></div>
          <button class="all-report-download" :disabled="allReportDownloading" @click="downloadAllPlans">
            <RefreshCw v-if="allReportDownloading" class="spin" :size="15" /><FileDown v-else :size="15" />
            {{ allReportDownloading ? '正在汇总' : '一键下载' }}
          </button>
        </section>
        <p v-if="allReportError" class="all-report-error"><CircleAlert :size="14" />{{ allReportError }}</p>

        <section class="panel-section recommendation-section">
          <div class="section-heading"><div><p class="eyebrow">BEST WINDOWS</p><h3>推荐实验日期</h3></div><div class="recommendation-actions"><span>{{ bestRecommendations.length }}个推荐</span><button class="document-download" :disabled="documentDownloading" @click="downloadPlanDocument"><RefreshCw v-if="documentDownloading" class="spin" :size="14" /><FileDown v-else :size="14" />{{ documentDownloading ? '正在生成' : '下载实验计划' }}</button></div></div>
          <p v-if="documentError" class="document-error"><CircleAlert :size="14" />{{ documentError }}</p>
          <div class="satellite-filters recommendation-satellite-filters" aria-label="筛选推荐卫星" @wheel="scrollFiltersWithWheel">
            <button v-for="name in satelliteOptions" :key="name" :class="{ active: selectedSatellite === name }" :aria-pressed="selectedSatellite === name" @click="selectedSatellite = name">{{ name }}</button>
          </div>
          <div v-if="weatherLoading" class="inline-state"><RefreshCw class="spin" :size="17" />正在读取天气缓存</div>
          <div v-else-if="weatherError" class="inline-state error"><CircleAlert :size="17" />{{ weatherError }}<button @click="loadSelectedWeather">重试</button></div>
          <div v-else-if="bestRecommendations.length" class="recommendation-grid">
            <article v-for="item in bestRecommendations" :key="item.satellitePass.id" class="recommendation-card">
              <div class="recommendation-date"><strong>{{ formatDate(item.satellitePass.date) }}</strong><span>{{ item.satellitePass.time }} 北京时间</span></div>
              <b class="score">{{ item.score }}</b>
              <div class="recommendation-satellite"><Satellite :size="15" />{{ item.satellitePass.satellite }}<span class="coverage-badge">完整覆盖</span><span class="glint-badge" :class="`glint-${item.satellitePass.glint_risk}`">耀光{{ glintLabel(item.satellitePass.glint_risk) }}</span></div>
              <p>{{ item.reasons.join(' · ') }}</p>
            </article>
          </div>
          <div v-else-if="weather" class="empty-recommendation">{{ unavailableWeatherSummary }}</div>
        </section>

        <section class="panel-section weather-section">
          <div class="section-heading"><div><p class="eyebrow">NMC · 7 DAYS</p><h3>中央气象台逐日天气</h3></div><div class="scroll-buttons"><button aria-label="向左查看天气" @click="scrollWeather(-1)"><ChevronLeft :size="16" /></button><button aria-label="向右查看天气" @click="scrollWeather(1)"><ChevronRight :size="16" /></button></div></div>
          <div v-if="weather" ref="weatherStrip" class="weather-strip">
            <article v-for="day in weather.days" :key="day.date" class="weather-card">
              <span>{{ formatDate(day.date) }}</span><b>{{ weatherSymbol(day.dayCondition) }}</b><strong>{{ day.dayCondition }}</strong><small>夜间 {{ day.nightCondition }}</small>
            </article>
          </div>
          <small v-if="weather" class="source-line">
            <span>{{ weather.source }} · {{ weather.stationName }}站 · 发布 {{ formatTimestamp(weather.publishedAt) }} · 缓存 {{ formatTimestamp(weather.fetchedAt) }}</span>
            <a :href="weather.sourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="`打开中央气象台${weather.stationName}站官方预报`">
              查看{{ weather.stationName }}站官方预报<ExternalLink :size="11" />
            </a>
          </small>
        </section>

        <section class="panel-section windows-section">
          <div class="section-heading"><div><p class="eyebrow">SUNNY WEATHER × ORBIT</p><h3>晴天完整覆盖窗口</h3></div><div class="section-heading-actions"><span>{{ sunnyRecommendations.length }}个窗口</span><div class="scroll-buttons"><button aria-label="向左查看卫星" @click="scrollSatelliteFilters(-1)"><ChevronLeft :size="16" /></button><button aria-label="向右查看卫星" @click="scrollSatelliteFilters(1)"><ChevronRight :size="16" /></button></div></div></div>
          <div ref="satelliteFilterStrip" class="satellite-filters" @wheel="scrollFiltersWithWheel">
            <button v-for="name in satelliteOptions" :key="name" :class="{ active: selectedSatellite === name }" :aria-pressed="selectedSatellite === name" @click="selectedSatellite = name">{{ name }}</button>
          </div>
          <div class="window-list">
            <article v-for="item in sunnyRecommendations" :key="item.satellitePass.id" class="window-row">
              <div class="window-date"><strong>{{ formatDate(item.satellitePass.date) }}</strong><span>{{ item.satellitePass.time }}</span></div>
              <div class="window-main"><strong>{{ item.satellitePass.satellite }} <em class="glint-inline" :class="`glint-${item.satellitePass.glint_risk}`">耀光{{ glintLabel(item.satellitePass.glint_risk) }} {{ item.satellitePass.glint_angle_deg.toFixed(1) }}°</em></strong><span>白天晴 · 完整覆盖</span></div>
              <div class="window-score" :class="item.level"><b>{{ item.score ?? '—' }}</b><span>{{ item.level }}</span></div>
            </article>
            <div v-if="!sunnyRecommendations.length && weather" class="empty-recommendation">{{ unavailableWeatherSummary }}</div>
          </div>
        </section>

        <section class="panel-section overpass-section">
          <div class="section-heading"><div><p class="eyebrow">SATELLITE OVERPASS</p><h3>卫星过境时间</h3></div><div class="section-heading-actions"><span>{{ selectedPasses.length }}个窗口</span><div class="scroll-buttons"><button aria-label="向左查看过境卫星" @click="scrollOrbitFilters(-1)"><ChevronLeft :size="16" /></button><button aria-label="向右查看过境卫星" @click="scrollOrbitFilters(1)"><ChevronRight :size="16" /></button></div></div></div>
          <p class="section-note">显示未来30天所有完整覆盖过境，不受天气条件筛选。</p>
          <p class="section-note">{{ selectedMissionNote || 'Sentinel-3C在轨调试中，仅供过境参考；PACE/OCI约1.2 km，小水库需核查混合像元。载荷和轨道资料见下方说明。' }}</p>
          <div ref="orbitFilterStrip" class="satellite-filters" aria-label="筛选过境卫星" @wheel="scrollFiltersWithWheel">
            <button v-for="name in satelliteOptions" :key="name" :class="{ active: selectedSatellite === name }" :aria-pressed="selectedSatellite === name" @click="selectedSatellite = name">{{ name }}</button>
          </div>
          <div class="window-list">
            <article v-for="pass in selectedPasses" :key="`overpass-${pass.id}`" class="window-row">
              <div class="window-date"><strong>{{ formatDate(pass.date) }}</strong><span>{{ pass.time }}</span></div>
              <div class="window-main"><strong>{{ pass.satellite }} <em class="glint-inline" :class="`glint-${pass.glint_risk}`">耀光{{ glintLabel(pass.glint_risk) }} {{ pass.glint_angle_deg.toFixed(1) }}°</em></strong><span>北京时间 · {{ pass.sensor }} · {{ pass.resolution_m }} m{{ isCommissioningObservation(pass) ? ' · 在轨调试' : '' }}</span></div>
              <div class="overpass-coverage">完整覆盖</div>
            </article>
            <div v-if="!selectedPasses.length" class="empty-recommendation">当前筛选下暂无完整覆盖过境时间。</div>
          </div>
        </section>

        <section class="panel-section satellite-missions">
          <div class="section-heading"><h3>新增卫星说明</h3></div>
          <details v-for="mission in ADDITIONAL_SATELLITE_MISSIONS" :key="mission.name">
            <summary>{{ mission.name }} · {{ mission.sensor }} · {{ mission.resolution }}</summary>
            <p>{{ mission.status }} · 幅宽{{ mission.swath }}</p>
            <p>{{ mission.launch }}</p><p>{{ mission.orbit }}</p><p>{{ mission.platform }}</p>
            <p>{{ mission.note }}</p>
            <p><a :href="mission.sourceUrl" target="_blank" rel="noopener noreferrer">任务及载荷资料</a> · <a :href="mission.statusUrl" target="_blank" rel="noopener noreferrer">任务状态来源</a></p>
          </details>
        </section>
        <footer><CalendarCheck :size="14" />天气为中央气象台未来7天文字预报 · 每天09:00更新缓存 · 耀光角越小风险越高 · 所有时间均为北京时间</footer>
        <section class="notice"><CircleAlert :size="16" /><p>推荐日期先按卫星完整覆盖过境窗口匹配中央气象台当天预报，仅保留白天天气严格为“晴”的窗口。耀光风险继续作为现场参考，不再改变晴天筛选结果；卫星实际成像仍需出发前核验。</p></section>
      </aside>
    </div>
    <SamplingDesigner v-if="samplingOpen && selected" :reservoirs="reservoirs" :selected="selected" @select="selectReservoir" @close="closeSampling" />
  </main>
</template>

<style scoped>
.satellite-missions details{padding:10px 0;border-bottom:1px solid var(--line);font-size:12px;line-height:1.7;color:var(--muted)}
.satellite-missions summary{cursor:pointer;color:var(--text);font-weight:600}
.satellite-missions p{margin:8px 0;overflow-wrap:anywhere}
.satellite-missions a{color:var(--accent-ink)}
.app-update-notice{position:fixed;z-index:2000;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100% - 24px);padding:12px 16px;border:1px solid var(--accent-border);border-radius:8px;background:var(--panel);color:var(--text);box-shadow:0 4px 20px rgba(15,23,42,.15);font-size:13px}
.app-update-notice button{flex:none;padding:7px 10px;border:0;border-radius:6px;background:var(--primary);color:#fff;cursor:pointer}
.basin-filters{display:flex;flex-wrap:wrap;gap:6px;margin:0 3px 12px}
.basin-filters button{display:flex;align-items:center;gap:5px;padding:6px 8px;border:1px solid var(--line-strong);border-radius:6px;background:var(--surface);color:var(--muted);font-size:10px;cursor:pointer}
.basin-filters button:hover{border-color:var(--accent-border);color:var(--accent-ink);background:var(--panel)}
.basin-filters button.active{border-color:var(--teal);color:var(--accent-ink);background:var(--teal-soft);font-weight:600}
.basin-filters i{width:6px;height:6px;border-radius:50%}
.map-panel{display:flex;flex-direction:column}
.map-viewport{position:relative;flex:1;min-height:0}
.map-design-actions{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px;background:var(--panel);border-top:1px solid var(--line);flex:none;box-shadow:0 -8px 24px rgba(15,23,42,.035)}
.map-design-actions button{flex:1}
.map-zoom-actions{display:flex;gap:4px}.map-zoom-actions button{min-width:30px;padding-left:7px;padding-right:7px}
.map-design-actions button,.sampling-entry{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line-strong);border-radius:6px;background:var(--surface);color:var(--text-strong);padding:9px 11px;font-size:11px;cursor:pointer;white-space:nowrap}
.map-design-actions button:hover{border-color:var(--accent-border);background:var(--teal-soft);color:var(--accent-ink)}
.map-design-actions .sampling-entry,.sampling-entry{border-color:var(--primary);background:var(--primary);color:#fff;font-weight:600}
.sampling-entry:hover{background:var(--primary-hover)}
.detail-title .sampling-entry{flex-shrink:0}
.detail-title p.detail-basin{width:max-content;margin-top:7px;padding:3px 7px;border-radius:4px;background:var(--teal-soft);color:var(--accent-ink);font-size:10px;font-weight:600}
@media(max-width:480px){.map-design-actions{gap:6px;padding:9px}.map-design-actions button{padding:10px 6px}.map-selection{left:12px;max-width:calc(100% - 24px)}.map-selection span{display:none}}
</style>
