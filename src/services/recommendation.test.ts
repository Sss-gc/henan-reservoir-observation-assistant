import { describe, expect, it } from 'vitest'
import type { SatellitePass, WeatherResult } from '../types'
import { buildExperimentRecommendation } from './recommendation'

const satellitePass: SatellitePass = {
  id: 'pass-1', reservoir_id: 'HN_RSV_001', date: '2026-09-01', time: '10:25',
  timezone: 'Asia/Shanghai', time_utc: '2026-09-01T02:25:00Z', satellite: 'Sentinel-2A',
  sensor: 'MSI', resolution_m: 10, swath_km: 290, confidence: 'B', coverage: 100,
  min_distance_km: 2, coverage_method: 'polygon-intersection', element_epoch: '2026-08-28T00:00:00Z',
  solar_elevation_deg: 55, solar_azimuth_deg: 150, satellite_elevation_deg: 80,
  satellite_azimuth_deg: 350, glint_angle_deg: 55, glint_risk: 'minimal',
  is_imaging_confirmed: false,
}

function weather(condition: string): WeatherResult {
  return {
    source: '中央气象台', sourceUrl: 'https://www.nmc.cn/example', stationName: '安阳',
    publishedAt: '2026-09-01T08:00:00+08:00', fetchedAt: '2026-09-01T01:00:00Z', cacheStatus: 'test',
    days: [{ date: '2026-09-01', dayCondition: condition, nightCondition: '多云' }],
  }
}

describe('experiment recommendation', () => {
  it('keeps commissioning windows visible as alternatives even on sunny days', () => {
    const pass = { ...satellitePass, satellite: 'Sentinel-3C', sensor: 'OLCI', resolution_m: 300 }
    for (const forecast of [weather('晴'), null]) {
      const result = buildExperimentRecommendation(pass, forecast)
      expect(result.level).toBe('备选')
      expect(result.score).toBeNull()
      expect(result.reasons.join(' ')).toContain('在轨调试')
    }
  })

  it('includes PACE in sunny recommendations with the coarse-pixel limitation', () => {
    const result = buildExperimentRecommendation({ ...satellitePass, satellite: 'PACE', sensor: 'OCI', resolution_m: 1200 }, weather('晴'))
    expect(result.level).toBe('推荐')
    expect(result.reasons.join(' ')).toContain('混合像元')
  })

  it('recommends a clear day with low sunglint risk', () => {
    const result = buildExperimentRecommendation(satellitePass, weather('晴'))
    expect(result.level).toBe('推荐')
    expect(result.score).toBeGreaterThanOrEqual(75)
  })

  it('marks windows beyond the seven-day forecast as pending', () => {
    const result = buildExperimentRecommendation({ ...satellitePass, date: '2026-10-01' }, weather('晴'))
    expect(result.level).toBe('待预报')
    expect(result.score).toBeNull()
  })

  it('rejects rainy weather', () => {
    expect(buildExperimentRecommendation(satellitePass, weather('中雨')).level).toBe('不推荐')
  })

  it('keeps a sunny window recommended while retaining the sunglint warning', () => {
    const result = buildExperimentRecommendation({ ...satellitePass, glint_angle_deg: 6, glint_risk: 'high' }, weather('晴'))
    expect(result.level).toBe('推荐')
    expect(result.reasons.at(-1)).toContain('耀光高风险')
  })

  it('requires the daytime condition to be exactly sunny', () => {
    const result = buildExperimentRecommendation(satellitePass, weather('晴转多云'))
    expect(result.level).toBe('不推荐')
    expect(result.reasons[0]).toContain('不符合晴天出差条件')
  })
})
