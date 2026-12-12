const { getAsset, getAssetMeta, formatDate } = require('../../core/remote-data')
const { colorOf } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')
const { stageOf, stageRange, progressOf, showSides, sideProgress, overallProgressOf } = require('../../config/progress')

const STATUS_COLOR = [
  ['土建进行中', '#ff9500'],
  ['围护结构', '#ff9500'],
  ['主体建设', '#ff9500'],
  ['盾构', '#ff6b00'],
  ['暗挖', '#ff6b00'],
  ['洞通', '#00a3e0'],
  ['主体封顶', '#00a3e0'],
  ['铺轨', '#8a75d1'],
  ['轨通', '#8a75d1'],
  ['机电', '#00bcd4'],
  ['冷滑', '#00bcd4'],
  ['电通', '#00bcd4'],
  ['热滑', '#00bcd4'],
  ['换乘通道建设', '#00bcd4'],
  ['换乘通道完成', '#0a7f3f'],
  ['联调联试', '#0a7f3f'],
  ['站后装修', '#0a7f3f'],
  ['试运行', '#0a7a3f'],
  ['已运营', '#0a7f3f'],
]


// 土建阶段的方法（盾构/暗挖/高架/桥梁/明挖）从状态或左右线字段里取
function methodOf(status, side) {
  if (side && side.method) return side.method
  const s = String(status || '')
  const keys = ['盾构', '暗挖', '高架', '桥梁', '明挖', '路基']
  for (const k of keys) if (s.indexOf(k) >= 0) return k
  return ''
}

// 左右线：100% 显示洞通，其余显示百分比
function sideInfo(side, fallbackMethod) {
  if (!side) return null
  const pct = Math.max(0, Math.min(100, Number(side.pct) || 0))
  return {
    pct,
    method: side.method || fallbackMethod || '',
    done: pct >= 100,
    label: pct >= 100 ? '洞通' : pct + '%',
  }
}

function statusColor(status) {
  if (!status) return '#8a919f'
  for (const [key, color] of STATUS_COLOR) {
    if (status.includes(key)) return color
  }
  return '#8a919f'
}

// 剩余工程：换乘通道类工点，或状态里写明“换乘通道”的条目
function isExistingItem(it) {
  if (!it) return false
  if (it.type === 'channel') return true
  return !!(it.status && it.status.indexOf('换乘通道') >= 0)
}

function sumItems(groups) {
  return groups.reduce((n, g) => n + g.items.length, 0)
}

Page({
  data: {
    tab: 'stations',
    lines: [{ id: 'all', name: '全部线路', color: '#333' }],
    currentLineId: 'all',
    newGroups: [],
    existingGroups: [],
    depotCards: [],
    overallGroups: [],
    newCount: 0,
    existingCount: 0,
    updatedAt: '',
    dataSource: '',
    keyword: '',
  },

  onLoad() {
    this.bootstrap()
  },

  // 云端数据同步完成后回到本页也能刷新
  onShow() {
    this.bootstrap()
  },

  readData() {
    let stationsData = {}
    let overallData = {}
    let dataSource = '云端'

    // 建设动态一律读云端（getAsset 会优先用远端缓存，失败再回落包内数据）
    if (!stationsData || !stationsData.lines) {
      try {
        stationsData = getAsset('construction') || {}
        dataSource = '云端'
      } catch (e) {
        console.error('[construction] 读取在建站点数据失败', e)
      }
    }
    try {
      overallData = getAsset('constructionOverall') || {}
    } catch (e) {
      console.error('[construction] 读取整体进度数据失败', e)
    }
    this.stationsData = stationsData
    this.overallData = overallData
    this.setData({ dataSource })
  },

  bootstrap() {
    try {
      this.readData()
      this.buildLines()
      this.applyFilter()
    } catch (e) {
      console.error('[construction] 初始化失败', e)
      wx.showToast({ title: '数据加载失败', icon: 'none' })
    }
  },

  buildLines() {
    const map = new Map()
    const add = (l) => {
      if (!l || !l.id) return
      if (!map.has(l.id)) {
        map.set(l.id, {
          id: l.id,
          name: l.name || l.id,
          color: colorOf(l.id, l.color || '#666'),
        })
      }
    }

    const sLines = (this.stationsData && this.stationsData.lines) || []
    const oLines = (this.overallData && this.overallData.lines) || []

    sLines.forEach(add)
    oLines.forEach(add)

    this.setData({
      lines: [{ id: 'all', name: '全部线路', color: '#333' }, ...map.values()],
    })
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value })
    this.applyFilter()
  },

  clearKeyword() {
    this.setData({ keyword: '' })
    this.applyFilter()
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab !== 'stations' && tab !== 'overall') return
    this.setData({ tab })
    this.applyFilter()
  },

  selectLine(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ currentLineId: id })
    this.applyFilter()
  },

  pickLines(src) {
    const list = (src && src.lines) || []
    const { currentLineId } = this.data
    return currentLineId === 'all' ? list : list.filter((l) => l.id === currentLineId)
  },

  applyFilter() {
    const { tab } = this.data

    if (tab === 'stations') {
      const { newGroups, existingGroups, depotCards } = this.buildStationGroups(this.pickLines(this.stationsData))
      this.setData({
        newGroups,
        existingGroups,
        depotCards,
        newCount: sumItems(newGroups),
        existingCount: sumItems(existingGroups),
        overallGroups: [],
        updatedAt: formatDate(getAssetMeta('construction').updatedAt) || (this.stationsData && this.stationsData.updatedAt) || '',
      })
      return
    }

    const overallGroups = this.buildOverallGroups(this.pickLines(this.overallData))
    this.setData({
      newGroups: [],
      existingGroups: [],
      newCount: 0,
      existingCount: 0,
      overallGroups,
      updatedAt: formatDate(getAssetMeta('constructionOverall').updatedAt) || (this.overallData && this.overallData.updatedAt) || '',
    })
  },

  // 新建线路 / 剩余工程 两类卡片
  buildStationGroups(list) {
    const news = []
    const existing = []
    const depots = []

    list.forEach((l) => {
      const kw = String(this.data.keyword || '').trim()
      const rawItems = (l.items || []).filter((it) => {
        if (!kw) return true
        const hay = [it.no, it.name, it.from, it.to, it.status, it.stage, it.remark]
          .filter(Boolean)
          .join(' ')
        return hay.indexOf(kw) >= 0
      })

      const items = rawItems.map((it, idx) => {
        const stage = it.stage || stageOf(it.status)
        // 有阶段就按阶段权重折算；没有阶段就退回原始 progress
        const computed = progressOf(it.status, it.stagePercent, it.type)
        const raw =
          it.progress === null || it.progress === undefined || it.progress === ''
            ? null
            : Number(it.progress)
        const value = computed !== null ? computed : raw

        const stationList =
          it.stations && it.stations.length
            ? it.stations.slice()
            : it.station
              ? [it.station]
              : []

        const accessLineList =
          it.accessLines && it.accessLines.length
            ? it.accessLines.slice()
            : it.accessLine
              ? [it.accessLine]
              : []

        const fallbackMethod = methodOf(it.status, null)
        const leftInfo = sideInfo(it.left, fallbackMethod)
        const rightInfo = sideInfo(it.right, fallbackMethod)

        // 总进度：左右线各自按阶段折算，再按长度/等权合并
        const overall = overallProgressOf({ ...it, stage })
        const merged = overall !== null && overall !== undefined ? overall : value
        const noProgress = merged === null || !isFinite(merged)
        const pct = noProgress ? 0 : Math.max(0, Math.min(100, merged))
        // 土建阶段：右上角大标签只写「土建」，具体方法挪到左右线旁
        const statusLabel =
          stage === '土建施工' && (leftInfo || rightInfo || it.status) ? '土建' : it.status
        let typeLabel = '区间'
        if (it.type === 'station') typeLabel = '车站'
        else if (it.type === 'channel') typeLabel = '通道'
        else if (it.type === 'depot') typeLabel = '车辆段'
        else if (l.id === 'link') typeLabel = '联络线'
        else if (String(it.no || '').indexOf('联络线') >= 0 || String(it.name || '').indexOf('联络线') >= 0) typeLabel = '联络线'

        return {
          ...it,
          typeLabel,
          stage,
          _key: `${l.id}-${it.no || idx}-${it.type || 'x'}`,
          statusColor: statusColor(it.status),
          statusLabel,
          pct,
          noProgress,
          stationText: stationList.join('、'),
          accessLineList,
          sidesVisible: showSides(stage),
          // 当前阶段内的完成度（车站用；没写 stagePercent 时按 50%）
          stagePct: (() => {
            const v = Number(it.stagePercent)
            if (isFinite(v)) return Math.round(v > 1 ? v : v * 100)
            // 固定值节点（主体封顶/洞通/轨通/电通…）没填百分比时视为已完成
            const range = stageRange(it.stage || stageOf(it.status), it.type)
            if (range && range.from === range.to) return 100
            return 50
          })(),
          // 左右线原始百分比的平均（仅区间用）
          avgPct:
            leftInfo && rightInfo
              ? Math.round((leftInfo.pct + rightInfo.pct) / 2)
              : null,
          leftInfo,
          rightInfo,
          // 停滞（站后待进场）：列表标黄
          stalled: stage === '站后待进场' || it.status === '停滞',
        }
      })

      const base = {
        lineId: l.id,
        lineName: l.name || l.id,
        color: colorOf(l.id, l.color),
        model: modelBadge(l.modelLine || l.id),
        modelPending: !hasModel(l.id),
      }

      const newItems = items.filter((it) => !isExistingItem(it))
      const oldItems = items.filter((it) => isExistingItem(it))

      if (newItems.length) {
        news.push({ ...base, items: newItems })
      }
      if (oldItems.length) existing.push({ ...base, items: oldItems })

      items
        .filter((it) => it.type === 'depot')
        .forEach((it) => {
          depots.push({
            lineId: l.id,
            lineName: l.name || l.id,
            color: colorOf(l.id, l.color),
            name: it.name,
            station: it.stationText || '',
            accessLineList: it.accessLineList || [],
            status: it.status,
            statusColor: it.statusColor,
            pct: it.pct,
            stagePct: it.stagePct,
            remark: it.remark || '',
          })
        })
      // 搜索时没有命中的线路整组隐藏
      if (kw && !newItems.length && !oldItems.length) return
    })

    return { newGroups: news, existingGroups: existing, depotCards: depots }
  },

  buildOverallGroups(list) {
    const kw = String(this.data.keyword || '').trim()
    return list.map((l) => ({
      lineId: l.id,
      lineName: l.name || l.id,
      color: colorOf(l.id, l.color),
      model: modelBadge(l.modelLine || l.id),
      modelPending: !hasModel(l.id),
      phases: (l.phases || [])
        .filter((p) => {
          if (!kw) return true
          const hay = [p.phase, p.scope, p.status, p.expected].filter(Boolean).join(' ')
          return hay.indexOf(kw) >= 0
        })
        .map((p, idx) => ({
        ...p,
        _key: `${l.id}-${p.phase || ''}-${idx}`,
        statusColor: statusColor(p.status),
      })),
    })).filter((g) => !kw || g.phases.length > 0)
  },
})
