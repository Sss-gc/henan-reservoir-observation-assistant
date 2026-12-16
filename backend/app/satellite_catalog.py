from __future__ import annotations


CELESTRAK_RESOURCE_TABLE = "https://celestrak.org/norad/elements/table.php?FORMAT=tle&GROUP=resource"

# Only missions with an unambiguous, documented imaging swath are enabled for
# geometric prediction. Registered missions remain visible in the API, but do
# not produce misleading coverage figures until a sensor mode is selected.
SATELLITE_CATALOG = [
    {
        "id": "sentinel-2a", "name": "Sentinel-2A", "norad_cat_id": 40697,
        "intl_designator": "2015-028A", "sensor": "MSI", "swath_km": 290.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
    {
        "id": "sentinel-2b", "name": "Sentinel-2B", "norad_cat_id": 42063,
        "intl_designator": "2017-013A", "sensor": "MSI", "swath_km": 290.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
    {
        "id": "sentinel-2c", "name": "Sentinel-2C", "norad_cat_id": 60989,
        "intl_designator": "2024-157A", "sensor": "MSI", "swath_km": 290.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
    {
        "id": "landsat-8", "name": "Landsat 8", "norad_cat_id": 39084,
        "intl_designator": "2013-008A", "sensor": "OLI/TIRS", "swath_km": 185.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
    {
        "id": "landsat-9", "name": "Landsat 9", "norad_cat_id": 49260,
        "intl_designator": "2021-088A", "sensor": "OLI-2/TIRS-2", "swath_km": 185.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
    {
        "id": "hj-2b", "name": "HJ-2B", "norad_cat_id": 46479,
        "intl_designator": "2020-067B", "sensor": "CCD1–CCD4 (16 m，四相机拼接)", "swath_km": 800.0,
        "prediction_enabled": True, "catalog_status": "orbit-trackable-wide-view",
    },
    {
        "id": "gaofen-1", "name": "Gaofen-1", "norad_cat_id": 39150,
        "intl_designator": "2013-018A", "sensor": "16m WFV (4-camera composite)", "swath_km": 800.0,
        "prediction_enabled": True, "catalog_status": "orbit-trackable-wide-view",
    },
    {
        "id": "sentinel-3c", "name": "Sentinel-3C", "norad_cat_id": 100690,
        "intl_designator": "2026-209B", "sensor": "OLCI", "swath_km": 1270.0,
        "prediction_enabled": True, "catalog_status": "commissioning",
    },
    {
        "id": "pace", "name": "PACE", "norad_cat_id": 58928,
        "intl_designator": "2024-025A", "sensor": "OCI", "swath_km": 2700.0,
        "prediction_enabled": True, "catalog_status": "active",
    },
]

# Nominal inner corridors, not pixel geolocation or confirmed acquisition plans.
# OLCI's 68.6-degree FOV is tilted 12.6 degrees to the right (west on
# the daylight descending leg). At ~807 km it spans about 320 km left and
# 950 km right. The inner [-300, +900] km corridor avoids symmetric-swath
# false positives. OCI uses the lower published ~2660 km swath estimate.
ADDITIONAL_MISSION_METADATA = {
    "sentinel-3c": {
        "resolution_m": 300.0, "prediction_swath_km": 1200.0,
        "track_offset_right_km": 300.0,
        "mission_status": "commissioning", "status_checked_on": "2026-12-16",
        "observation_note": "在轨调试中，仅供几何过境参考，暂不列入晴天外业推荐。OLCI约300 m；采用向西偏置的1200 km保守内幅宽，非实际像元足迹。",
    },
    "pace": {
        "resolution_m": 1200.0, "prediction_swath_km": 2660.0,
        "track_offset_right_km": 0.0,
        "mission_status": "active", "status_checked_on": "2026-12-16",
        "observation_note": "OCI扫描中心约1.2 km，边缘更粗；适合区域及较大水体，小水库可能存在岸陆混合像元。采用2660 km保守名义幅宽近似，未还原实际扫描和倾斜姿态。",
    },
}


DOMESTIC_MISSION_METADATA = {
    "hj-2b": {
        "prediction_mode": "16m CCD1-CCD4 four-camera composite",
        "resolution_m": 16.0,
        "swath_basis": "official measured swath >800km; 800km used conservatively",
        "documentation_url": "https://www.cnsa.gov.cn/n6758823/n6758838/c6810270/content.html",
        "product_catalog_url": "https://www.cpeos.org.cn/dataSearch3D/#/",
        "product_provider": "国家遥感数据与应用服务平台 / 中国资源卫星应用中心",
        "product_api_status": "account-portal-no-documented-anonymous-api",
        "actual_products_integrated": False,
    },
    "gaofen-1": {
        "prediction_mode": "16m WFV four-camera composite",
        "resolution_m": 16.0,
        "swath_basis": "official WFV swath 800km",
        "documentation_url": "https://www.cnsa.gov.cn/n6758824/n6759009/n6759041/n6759072/c6809687/content.html",
        "product_catalog_url": "https://www.cpeos.org.cn/dataSearch3D/#/",
        "product_provider": "国家遥感数据与应用服务平台 / 中国资源卫星应用中心",
        "product_api_status": "account-portal-no-documented-anonymous-api",
        "actual_products_integrated": False,
    },
}
