// Generated from src/services/satellite.ts.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ADDITIONAL_SATELLITE_MISSIONS = exports.HJ_CCD_SENSOR = void 0;
exports.isCommissioningObservation = isCommissioningObservation;
exports.observationNote = observationNote;
exports.isSupportedObservationPass = isSupportedObservationPass;
exports.normalizeObservationPass = normalizeObservationPass;
exports.HJ_CCD_SENSOR = 'CCD1–CCD4 (16 m，四相机拼接)';
exports.ADDITIONAL_SATELLITE_MISSIONS = [
    {
        name: 'Sentinel-3C', sensor: 'OLCI', resolution: '300 m', swath: '约 1270 km',
        status: '在轨调试中（2026-12-16核验）',
        launch: '2026-09-15 · Vega-C VV30 · 法属圭亚那库鲁，与 FLEX 同批发射',
        orbit: '太阳同步轨道 · 名义高度约814.5 km（任务摘要807 km）· 倾角98.65° · 周期约101 min · 27天回归 · 地方时约10:00（降交点）',
        platform: 'Thales Alenia Space Prima · 约1.2 t · 约2.2 × 2.2 × 3.7 m · 设计寿命7年（消耗品按12年）',
        note: '与3A/3B同型。本次接入OLCI水色观测模式；在轨调试中，仅供几何过境参考，暂不列入晴天外业推荐。幅宽向西偏置，预测采用1200 km保守内幅宽。',
        sourceUrl: 'https://database.eohandbook.com/database/missionsummary.aspx?missionID=579',
        statusUrl: 'https://space.oscar.wmo.int/satellites/view/sentinel_3c',
    },
    {
        name: 'PACE', sensor: 'OCI', resolution: '约 1.2 km（扫描中心）', swath: '约 2700 km',
        status: '在轨运行',
        launch: '2024-02-08 · NASA · Plankton, Aerosol, Cloud, ocean Ecosystem',
        orbit: '太阳同步轨道 · 约676.5 km · 倾角约98° · 地方时约13:00（升交点）· 全球覆盖约1～2天（任务指标2天）',
        platform: '主要观测海洋水色、气溶胶和云，也覆盖陆地与大气，覆盖范围包括河南。',
        note: '扫描边缘像元更粗；适合区域及较大水体，小水库需核查岸陆混合像元，不适合田块尺度。预测采用2660 km保守名义幅宽，未还原实际扫描和倾斜姿态；全球覆盖周期不等于河南固定重访时间。',
        sourceUrl: 'https://ntrs.nasa.gov/citations/20240011043',
        statusUrl: 'https://science.nasa.gov/mission/pace/',
    },
];
function isCommissioningObservation(pass) {
    return pass.mission_status === 'commissioning' || (pass.satellite === 'Sentinel-3C' && !pass.mission_status);
}
function observationNote(pass) {
    var _a;
    if (pass.observation_note)
        return pass.observation_note;
    const mission = exports.ADDITIONAL_SATELLITE_MISSIONS.find((item) => item.name === pass.satellite);
    return (_a = mission === null || mission === void 0 ? void 0 : mission.note) !== null && _a !== void 0 ? _a : '';
}
function isSupportedObservationPass(pass) {
    if (!/^HJ/i.test(pass.satellite))
        return true;
    return /^HJ-?2B$/i.test(pass.satellite) && /CCD[1-4]?/i.test(pass.sensor);
}
function normalizeObservationPass(pass) {
    // Legacy payload name for the same four 16 m CCD cameras, not a different sensor.
    if (pass.satellite === 'HJ-2B' && pass.sensor === '16m WVC-2 (4-camera composite)') {
        return { ...pass, sensor: exports.HJ_CCD_SENSOR };
    }
    return pass;
}
