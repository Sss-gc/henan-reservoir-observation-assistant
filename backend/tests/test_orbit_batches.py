from datetime import datetime, timedelta, timezone

import numpy as np
from skyfield.api import EarthSatellite, load, wgs84

from backend.app.services.orbit import _imaging_track_coordinates, _subpoint_coordinates


def test_batched_track_matches_unbatched_sgp4_across_boundaries() -> None:
    # Frozen public TLE from Skyfield's own satellite regression fixtures.
    ts = load.timescale(builtin=True)
    satellite = EarthSatellite(
        '1 25544U 98067A   18184.80969102  .00001614  00000-0  31745-4 0  9993',
        '2 25544  51.6414 295.8524 0003435 262.6267 204.2868 15.54005638121106',
        'ISS test fixture', ts,
    )
    start = datetime(2018, 7, 3, tzinfo=timezone.utc)
    times = ts.from_datetimes([start + timedelta(seconds=30 * i) for i in range(1445)])
    expected = wgs84.subpoint_of(satellite.at(times))
    calls = []

    class MeasuredSatellite:
        def at(self, batch):
            calls.append(len(batch))
            return satellite.at(batch)

    lats, lons = _subpoint_coordinates(MeasuredSatellite(), times)
    assert calls == [720, 720, 5]
    np.testing.assert_allclose(lats, expected.latitude.degrees, rtol=0, atol=1e-10)
    np.testing.assert_allclose(lons, expected.longitude.degrees, rtol=0, atol=1e-10)


def test_olci_offset_is_west_on_daylight_descending_track() -> None:
    lats, lons = np.array([37., 36., 35.]), np.array([114., 114., 114.])
    shifted_lats, shifted_lons = _imaging_track_coordinates(lats, lons, 300)
    assert np.all(shifted_lons < lons)
    from pyproj import Geod
    _, _, distances = Geod(ellps="WGS84").inv(lons, lats, shifted_lons, shifted_lats)
    np.testing.assert_allclose(distances, 300000, atol=1e-6)
    unchanged = _imaging_track_coordinates(lats, lons, 0)
    np.testing.assert_array_equal(unchanged[0], lats)
    np.testing.assert_array_equal(unchanged[1], lons)


def test_export_time_grid_and_omm_epochs_are_independent_of_local_timezone():
    from backend.app.services.orbit import _parse_epoch, _sampling_start

    expected = datetime(2026, 12, 27, 22, 5, 55, 146624)
    assert _parse_epoch("2026-12-27T22:05:55.146624") == expected
    assert _parse_epoch("2026-12-28T06:05:55.146624+08:00") == expected
    assert _sampling_start(expected, 30) == expected.replace(second=30, microsecond=0)
    assert _sampling_start(expected.replace(second=17), 30) == expected.replace(second=0, microsecond=0)
