# Sentinel-3C 与 PACE 接入核验

核验日期：2026-12-16（北京时间）。本次只新增这两颗卫星，不扩展至Sentinel-3A/3B或FLEX。

| 卫星 | NORAD / 国际标识 | 本次观测模式 | 名义分辨率 | 名义幅宽 | 预测使用 |
| --- | --- | --- | --- | --- | --- |
| Sentinel-3C | 100690 / 2026-209B | OLCI水色 | 300 m（全分辨率） | 约1270 km | 向轨迹右侧偏置300 km的1200 km保守内幅宽 |
| PACE | 58928 / 2024-025A | OCI | 扫描中心约1200 m，边缘更粗 | 约2700 km | 2660 km保守名义幅宽 |

## 轨道与载荷来源

- [CEOS Sentinel-3C任务摘要](https://database.eohandbook.com/database/missionsummary.aspx?missionID=579)：编目编号、807 km轨道高度、98.65°倾角、约101分钟周期、27天回归和10:00地方时。814.5 km为系列名义高度，实际几何预测使用实时OMM，不以这些平均参数虚构轨道相位。
- [CelesTrak活动卫星目录](https://celestrak.org/Norad/elements/table.php?FORMAT=json&GROUP=active&OLDEST=&SHOW-OPS=)：Sentinel-3C为100690 / 2026-209B；同批FLEX为100689 / 2026-209A，不能混用。
- [WMO OSCAR Sentinel-3C](https://space.oscar.wmo.int/satellites/view/sentinel_3c)：仍列Commissioning；状态最近更新时间2026-10-27。2026-12-16查询时按在轨调试处理，不自动根据预计业务日期切换。
- [欧盟发射通报](https://eu-space.europa.eu/components/earth-observation-copernicus/image-of-the-day/successful-launch-copernicus-sentinel-3c)：2026-09-15从库鲁由Vega-C发射。
- [ESA Sentinel-3任务技术资料](https://sentinels.copernicus.eu/documents/247904/351187/S3_SP-1322_3.pdf)：OLCI幅宽向西偏置12.6°，约1270 km、300 m，不能当作星下点两侧各635 km。
- [NASA OCI在轨性能报告](https://ntrs.nasa.gov/citations/20240011043)：OCI约20°沿轨倾斜，使扫描中心有效像元约1.2 km，扫描边缘更粗，宽幅覆盖全球。
- [NASA OCI空间性能资料](https://ntrs.nasa.gov/citations/20230016170)：约2700 km地面幅宽。
- [IOCCG OCI资料](https://ioccg.org/sensor/pace-oci/)：2663 km幅宽和1200 m分辨率；采用2660 km作为较保守近似。
- [NASA PACE任务](https://science.nasa.gov/mission/pace/)：任务目的、2024-02-08发射和全球海洋、气溶胶与云观测。

## 展示及推荐约定

- 两端继续按水库真实边界计算白昼完整覆盖窗口，太阳高度须高于10°，覆盖率须至少99.9%。这是名义观测带近似，不是影像产品足迹或已确认成像计划。
- OLCI采用轨迹右偏300 km、左右各600 km的内观测带，即相对地面轨迹约左300 km、右900 km。在白昼降轨段右侧为西，避免居中1270 km模型在东侧错误判定覆盖。实际姿态、轨道机动、扫描边缘和逐像元地理定位均未重建。
- PACE采用2660 km名义观测带；未还原约20°倾斜及实时姿态，过境时刻为该近似模型的最近经过时刻。全球1～2天覆盖不能解释为河南固定重访，更不等于有效无云数据周期。
- Sentinel-3C保留过境列表和备选状态，晴天外业推荐、复制方案及Word均排除调试期窗口。结束调试后须核验再更新状态及说明。
- PACE按原有“白天天气严格为晴”规则参与推荐，在Word/复制方案/详情中说明约1.2 km和岸陆混合像元限制。几何覆盖不证明小水库存在可用纯水像元。
- PACE在Word与复制方案中单列，顺序为Sentinel、HJ、Landsat、GF、PACE，不落入GF分组。
- 小程序独立任务与网站复用算法源码但分别下载OMM和计算数据，未改用网站JSON。
