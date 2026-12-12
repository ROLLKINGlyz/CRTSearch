// 线路车型数据：免费板块「线路车型」与建设动态 / 远期线路的车型标签共用
//
// 维护说明：
//   model     车型 / 制式（As型地铁、跨座式单轨、市域D型车…）
//   formation 编组写法统一为「X编车」：6编车、6/8编车、6编车 / 3编车
//   speed     最高运行速度（数字，单位 km/h，留空表示暂未公布）
//   status    运营中 / 在建 / 规划中
//   maker     车辆制造商（不确定可留空）
//   note      补充说明
//
// 制式口径（2026-11 校正）：
//   · 7、17 号线与 24 号线同为 As 型地铁 + GoA4 全自动
//   · 线路识别色为 PT 2935C 的快线（15/19/20/26/27/28/璧铜/永川/大足/南川/綦万）
//     统一为市域 D 型车 + 全自动；唯一例外是江跳线（双流制 As 型）
//   · 29 号线为市域 D 型车 + 全自动
//   · 13 号线为跨座式单轨
//   · 8、22、25 号线车型待定

const MODELS = {
  loop: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '车体宽 3m，与 4/5/9/10 号线同为互联互通 As 型车',
  },
  cq1: {
    model: 'B型地铁',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '车体宽 2.8m，重庆首条钢轮钢轨线路',
  },
  cq2: {
    model: '跨座式单轨（胶轮）',
    formation: '6/8编车',
    speed: '80',
    status: '运营中',
    maker: '日立技术 / 中车长客',
    note: '初期 4 编车，现以 6 编车、8 编车为主',
  },
  cq3: {
    model: '跨座式单轨（胶轮）',
    formation: '6/8编车',
    speed: '80',
    status: '运营中',
    maker: '中车长客',
    note: '8 编车，世界首例 8 编车跨座式单轨',
  },
  cq4: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '西延后段在建，As 型车适应大坡道与小曲线',
  },
  cq5: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '近期仅 6 编车运营；5 号线北延伸段 4 编车调试中',
  },
  cq6: {
    model: 'B型地铁',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '含国博线（6 号线支线）',
  },
  cq7: {
    model: 'As型地铁（全自动）',
    formation: '6编车',
    speed: '100',
    status: '在建',
    maker: '中车长客',
    note: '一期科学城至金凤在建，GoA4 全自动',
  },
  cq8: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq9: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '剩余段高滩岩至新桥在建',
  },
  cq10: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '与 4/5/9 号线互联互通',
  },
  cq11: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq12: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq13: {
    model: '跨座式单轨（规划）',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '单轨制式',
  },
  cq14: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq15: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '6编车',
    speed: '140',
    status: '运营中',
    maker: '中车长客',
    note: '后通段井口至曾家在建；全国首批 6 编车城轨快线',
  },
  cq16: {
    model: 'As型地铁（全自动）',
    formation: '4编车',
    speed: '100',
    status: '规划中',
    maker: '',
    note: '4 编车，GoA4 全自动',
  },
  cq17: {
    model: 'As型地铁（全自动）',
    formation: '4/6编车',
    speed: '100',
    status: '在建',
    maker: '中车长客',
    note: '一期大学城至石家院子在建，GoA4 全自动',
  },
  cq18: {
    model: 'As型地铁（山地As型）',
    formation: '6编车',
    speed: '',
    status: '运营中',
    maker: '中车长客',
    note: '市域快线标准建设，采用 As 型车；北延段富华路至小什字在建',
  },
  cq19: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '快线制式，市域 D 型车全自动',
  },
  cq20: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '快线制式，市域 D 型车全自动',
  },
  cq21: {
    model: 'B型地铁',
    formation: '6编车',
    speed: '100',
    status: '运营中',
    maker: '中车长客',
    note: '现为国博线（6 号线支线），远期独立为 21 号线',
  },
  cq22: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq23: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq24: {
    model: 'As型地铁（全自动）',
    formation: '6编车 / 3编车',
    speed: '100',
    status: '在建',
    maker: '中车长客',
    note: 'GoA4 全自动运行，6 编车与 3 编车灵活配置',
  },
  cq25: { model: '待定', formation: '', speed: '', status: '规划中', maker: '', note: '远期规划线路' },
  cq26: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '快线制式；江北机场站由 15 号线代建站台',
  },
  cq27: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '6编车',
    speed: '140',
    status: '在建',
    maker: '',
    note: '车体宽 3.3m，GoA4 全自动，最大爬坡 50‰',
  },
  cq28: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '快线制式，市域 D 型车全自动',
  },
  cq29: {
    model: '市域D型车（全自动）',
    serviceType: '普线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '市域 D 型车全自动',
  },
  jiangtiao: {
    model: '双流制As型地铁',
    serviceType: '快线',
    formation: '6编车',
    speed: '120',
    status: '运营中',
    maker: '中车长客',
    note: '双流制受电，可与 5 号线贯通运营；快线中唯一非 D 型车',
  },
  bitong: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '4编车',
    speed: '140',
    status: '运营中',
    maker: '',
    note: '已开通；重庆首次采用市域 D 型车，4 编车',
  },
  yongchuan: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '4编车',
    speed: '140',
    status: '在建',
    maker: '',
    note: '一期重庆西站至金凤西站已全面开工',
  },
  dazu: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '市郊铁路，市域 D 型车全自动',
  },
  nanchuan: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '市郊铁路，市域 D 型车全自动',
  },
  qiwan: {
    model: '市域D型车（全自动）',
    serviceType: '快线',
    formation: '',
    speed: '',
    status: '规划中',
    maker: '',
    note: '市郊铁路，市域 D 型车全自动',
  },
}

const { normalizeId } = require('./lines')

const EMPTY = { model: '', formation: '', speed: '', status: '规划中', maker: '', note: '' }

function getModel(idOrName) {
  const id = normalizeId(idOrName)
  return (id && MODELS[id]) || EMPTY
}

// 卡片用的一行短标签，如「As型地铁 · 6编车」
function modelBadge(idOrName) {
  const m = getModel(idOrName)
  if (!m.model || m.model === '待定') return '车型待定'
  return m.formation ? `${m.model} · ${m.formation}` : m.model
}

// 是否已有确定车型（用于决定标签样式）
function hasModel(idOrName) {
  const m = getModel(idOrName)
  return !!(m.model && m.model !== '待定')
}

module.exports = { MODELS, getModel, modelBadge, hasModel }
