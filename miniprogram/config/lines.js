// 线路注册表：全项目唯一的线路名称 / 颜色 / 官方色号来源
//
// 颜色来源：《重庆轨道交通运营服务标志标准》DBJ50/T-274-2024 表 3.4.2「线路识别色」
//   已有线路沿用原 network_data.js 中的色值（与标准 PANTONE 一致），
//   线网图里没有的线路（11、14、22 号线等）按标准色号换算补齐。
//
// 改这里 = 线网图、建设动态、远期线路、站点卡片、线路车型同时生效，
// 各板块不要再单独写死颜色。

const LINES = [
  { id: 'loop', name: '环线', short: '环', color: '#F2A900', pantone: 'PT 130C', order: 0 },
  { id: 'cq1', name: '1号线', short: '1', color: '#E4002B', pantone: 'PT 185C', order: 1 },
  { id: 'cq2', name: '2号线', short: '2', color: '#007033', pantone: 'PT 356C', order: 2 },
  { id: 'cq3', name: '3号线', short: '3', color: '#003DA5', pantone: 'PT 293C', order: 3 },
  { id: 'cq4', name: '4号线', short: '4', color: '#DC8633', pantone: 'PT 7413C', order: 4 },
  { id: 'cq5', name: '5号线', short: '5', color: '#00A3E0', pantone: 'PT 299C', order: 5 },
  { id: 'cq6', name: '6号线', short: '6', color: '#F5769A', pantone: 'PT 190C', order: 6 },
  { id: 'cq7', name: '7号线', short: '7', color: '#008E97', pantone: 'PT 321C', order: 7 },
  { id: 'cq8', name: '8号线', short: '8', color: '#789904', pantone: 'PT 377C', order: 8 },
  { id: 'cq9', name: '9号线', short: '9', color: '#861F41', pantone: 'PT 208C', order: 9 },
  { id: 'cq10', name: '10号线', short: '10', color: '#5F259F', pantone: 'PT 267C', order: 10 },
  { id: 'cq11', name: '11号线', short: '11', color: '#D986BA', pantone: 'PT 673C', order: 11 },
  { id: 'cq12', name: '12号线', short: '12', color: '#D2D859', pantone: 'PT 584C', order: 12 },
  { id: 'cq13', name: '13号线', short: '13', color: '#B89E1F', pantone: 'PT 457C', order: 13 },
  { id: 'cq14', name: '14号线', short: '14', color: '#B94700', pantone: 'PT 1525C', order: 14 },
  { id: 'cq15', name: '15号线', short: '15', color: '#0057B6', pantone: 'PT 2935C', order: 15 },
  { id: 'cq16', name: '16号线', short: '16', color: '#B04B5B', pantone: 'PT 7419C', order: 16 },
  { id: 'cq17', name: '17号线', short: '17', color: '#9D5CC0', pantone: 'PT 7441C', order: 17 },
  { id: 'cq18', name: '18号线', short: '18', color: '#2AD2C9', pantone: 'PT 3255C', order: 18 },
  { id: 'cq19', name: '19号线', short: '19', color: '#0057B6', pantone: 'PT 2935C', order: 19 },
  { id: 'cq20', name: '20号线', short: '20', color: '#0057B6', pantone: 'PT 2935C', order: 20 },
  { id: 'cq21', name: '21号线', short: '21', color: '#309C45', pantone: 'PT 7739C', order: 21 },
  { id: 'cq22', name: '22号线', short: '22', color: '#2F6F7A', pantone: 'PT 2214C', order: 22 },
  { id: 'cq23', name: '23号线', short: '23', color: '#92C913', pantone: 'PT 2292C', order: 23 },
  { id: 'cq24', name: '24号线', short: '24', color: '#D4A149', pantone: 'PT 4025C', order: 24 },
  { id: 'cq25', name: '25号线', short: '25', color: '#8974D0', pantone: 'PT 2101C', order: 25 },
  { id: 'cq26', name: '26号线', short: '26', color: '#0057B6', pantone: 'PT 2935C', order: 26 },
  { id: 'cq27', name: '27号线', short: '27', color: '#0057B6', pantone: 'PT 2935C', order: 27 },
  { id: 'cq28', name: '28号线', short: '28', color: '#0057B6', pantone: 'PT 2935C', order: 28 },
  { id: 'cq29', name: '29号线', short: '29', color: '#FF5A5E', pantone: 'PT 178C', order: 29 },
  { id: 'jiangtiao', name: '江跳线', short: '江跳', color: '#0057B8', pantone: 'PT 2935C', order: 31 },
  { id: 'bitong', name: '璧铜线', short: '璧铜', color: '#0057B6', pantone: 'PT 2935C', order: 32 },
  { id: 'yongchuan', name: '永川线', short: '永川', color: '#0057B6', pantone: 'PT 2935C', order: 33 },
  { id: 'dazu', name: '大足线', short: '大足', color: '#0057B6', pantone: 'PT 2935C', order: 34 },
  { id: 'nanchuan', name: '南川线', short: '南川', color: '#0057B6', pantone: 'PT 2935C', order: 35 },
  { id: 'qiwan', name: '綦万线', short: '綦万', color: '#0057B6', pantone: 'PT 2935C', order: 36 },
]

// 线网图 / 数据里的别名：底层 ID 带后缀的归到主线
const ID_ALIASES = {
  cq0: 'loop',
  cq3_k: 'cq3',
  cq3_b: 'cq3',
  cq6_e: 'cq6',
  cq12_b: 'cq12',
  cq21_b: 'cq21',
  cq28_b: 'cq28',
  // 国博线：对外统一显示为 21 号线，但内核保留它自己的编号，
  // 以后数据若把国博单独拆成一条线，这里仍然认得出、拿得到颜色和车型。
  guobo: 'cq21',
  guobo_line: 'cq21',
  cq21_guobo: 'cq21',
}

// 名称别名（远期线网图里 21 号线即远期国博线）
const NAME_ALIASES = {
  国博线: 'cq21',
  国博: 'cq21',
  国博支线: 'cq21',
  轨道交通环线: 'loop',
}

const BY_ID = {}
const BY_NAME = {}
LINES.forEach((l) => {
  BY_ID[l.id] = l
  BY_NAME[l.name] = l
  if (l.short) BY_NAME[l.short] = l
})

function normalizeId(idOrName) {
  if (!idOrName) return ''
  const raw = String(idOrName).trim()
  if (BY_ID[raw]) return raw
  if (ID_ALIASES[raw]) return ID_ALIASES[raw]
  if (NAME_ALIASES[raw]) return NAME_ALIASES[raw]
  if (BY_NAME[raw]) return BY_NAME[raw].id

  // 去掉“轨道交通”“地铁”等前缀再试
  const stripped = raw.replace(/^重庆市?轨道交通|^轨道交通|^地铁/, '').trim()
  if (BY_NAME[stripped]) return BY_NAME[stripped].id
  if (ID_ALIASES[stripped]) return ID_ALIASES[stripped]

  // 带支线/段等后缀的地铁 ID，递归归并到主线
  const m = raw.match(/^(cq\d+)(_[a-z]+)?$/)
  if (m && BY_ID[m[1]]) return m[1]

  return ''
}

function get(idOrName) {
  const id = normalizeId(idOrName)
  return id ? BY_ID[id] || null : null
}

function colorOf(idOrName, fallback) {
  const line = get(idOrName)
  return (line && line.color) || fallback || '#8A919F'
}

function nameOf(idOrName, fallback) {
  const line = get(idOrName)
  return (line && line.name) || fallback || (idOrName ? String(idOrName) : '')
}

function pantoneOf(idOrName) {
  const line = get(idOrName)
  return (line && line.pantone) || ''
}

// 全部线路（按 order 排序）
function list() {
  return LINES.slice().sort((a, b) => a.order - b.order)
}

// 只取线网图里实际画出来的线路（有 path 的），用于线网图筛选条
function listForNetwork(networkLines) {
  const seen = new Set()
  const out = []
  ;(networkLines || []).forEach((l) => {
    const line = get(l.id)
    if (!line || seen.has(line.id)) return
    seen.add(line.id)
    out.push(line)
  })
  return out.sort((a, b) => a.order - b.order)
}

module.exports = {
  LINES,
  ID_ALIASES,
  normalizeId,
  get,
  colorOf,
  nameOf,
  pantoneOf,
  list,
  listForNetwork,
}
