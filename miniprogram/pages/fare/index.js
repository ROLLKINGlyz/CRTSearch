const distance = require('../../core/distance')
const { fareBetween } = require('../../core/fare')

Page({
  data: {
    stationNames: [],       // 所有站点名（用于匹配）
    
    fromName: '',           // 选中的起点
    toName: '',             // 选中的终点
    
    fromInput: '',          // 输入框显示的值
    toInput: '',            // 输入框显示的值
    
    fromMatches: [],        // 起点匹配结果
    toMatches: [],          // 终点匹配结果
    
    showFromDropdown: false,// 是否显示起点下拉
    showToDropdown: false,  // 是否显示终点下拉
    
    result: null,
  },

  onLoad() {
    let names = []
    try {
      names = distance.listStations()
    } catch (e) {
      console.error('[fare] 获取站点失败', e)
    }
    
    console.log('[fare] 站点列表长度:', names.length)

    if (!names.length) {
      wx.showModal({
        title: '站点数据为空',
        content: 'station-distances 未加载成功，请检查 Console 里 [app] edges 长度',
        showCancel: false,
      })
      return
    }

    this.setData({ stationNames: names })
  },

  // ---------------- 起点输入与选择 ----------------
  onFromInput(e) {
    const val = e.detail.value
    const matches = val ? this.data.stationNames.filter(name => name.includes(val)) : this.data.stationNames
    
    this.setData({
      fromInput: val,
      fromMatches: matches,
      showFromDropdown: true,
      result: null // 重置结果
    })
  },

  onFromFocus() {
    this.setData({
      fromMatches: this.data.fromInput ? this.data.stationNames.filter(name => name.includes(this.data.fromInput)) : this.data.stationNames,
      showFromDropdown: true,
      showToDropdown: false // 互斥
    })
  },

  onSelectFrom(e) {
    const name = e.currentTarget.dataset.name
    this.setData({
      fromName: name,
      fromInput: name,
      showFromDropdown: false,
      result: null
    })
  },

  // ---------------- 终点输入与选择 ----------------
  onToInput(e) {
    const val = e.detail.value
    const matches = val ? this.data.stationNames.filter(name => name.includes(val)) : this.data.stationNames
    
    this.setData({
      toInput: val,
      toMatches: matches,
      showToDropdown: true,
      result: null
    })
  },

  onToFocus() {
    this.setData({
      toMatches: this.data.toInput ? this.data.stationNames.filter(name => name.includes(this.data.toInput)) : this.data.stationNames,
      showToDropdown: true,
      showFromDropdown: false // 互斥
    })
  },

  onSelectTo(e) {
    const name = e.currentTarget.dataset.name
    this.setData({
      toName: name,
      toInput: name,
      showToDropdown: false,
      result: null
    })
  },

  // ---------------- 交互 ----------------
  swap() {
    const { fromName, toName, fromInput, toInput } = this.data
    this.setData({
      fromName: toName,
      toName: fromName,
      fromInput: toInput,
      toInput: fromInput,
      showFromDropdown: false,
      showToDropdown: false,
      result: null
    })
  },

  // 点击遮罩或输入框外，关闭下拉
  closeDropdown() {
    this.setData({
      showFromDropdown: false,
      showToDropdown: false
    })
  },

  query() {
    const { fromName, toName } = this.data
    
    if (!fromName || !toName) {
      wx.showToast({ title: '请从下拉列表中选择起终点', icon: 'none' })
      return
    }
    if (fromName === toName) {
      wx.showToast({ title: '起终点不能相同', icon: 'none' })
      return
    }
    
    const r = fareBetween(fromName, toName)
    if (!r.ok) {
      wx.showModal({ title: '无法计算', content: r.reason, showCancel: false })
      return
    }
    
    this.setData({ result: r })
  },
})