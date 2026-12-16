const { meta } = require('../../utils/data')
const data = require('../../utils/data')
const { showTab, prepareTabPage } = require('../../utils/tab-page')
const { ADDITIONAL_SATELLITE_MISSIONS } = require('../../utils/satellite')

Page({
  data: { meta, satelliteMissions: ADDITIONAL_SATELLITE_MISSIONS },
  onLoad() { prepareTabPage() },
  onShow() { showTab(this, 2); this.setData({ meta: { ...data.meta } }) },
})
