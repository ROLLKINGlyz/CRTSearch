// 建设进度：工序阶段与折算权重
//
// 区间阶段（从低到高）：
//   前期围蔽及土建准备 → 明挖/暗挖/盾构/高架/桥梁施工 → 洞通 → 铺轨 → 轨通
//   → 机电 → 电通 → 冷滑 → 热滑 → 联调联试 → 试运行
// 车站阶段：前期围蔽及土建准备 → 主体结构施工 → 主体封顶 → 站后装修 → 已运营
//
// 进度 = 阶段起点 + 阶段内完成度 ×（阶段终点 − 阶段起点）

const SECTION_STAGES = [
  { key: '前期围蔽及土建准备', from: 0, to: 10 },
  { key: '土建施工', from: 10, to: 50 },
  { key: '洞通', from: 50, to: 50 },
  { key: '铺轨', from: 50, to: 68 },
  { key: '轨通', from: 68, to: 68 },
  { key: '机电', from: 68, to: 78 },
  { key: '电通', from: 78, to: 78 },
  { key: '冷滑', from: 78, to: 80 },
  { key: '热滑', from: 80, to: 82 },
  { key: '联调联试', from: 82, to: 90 },
  { key: '试运行', from: 90, to: 100 },
]

const DEPOT_STAGES = [
  { key: '前期', from: 0, to: 30 },
  { key: '土建', from: 30, to: 90 },
  { key: '已接车', from: 90, to: 100 },
]

const STATION_STAGES = [
  { key: '前期围蔽及土建准备', from: 0, to: 15 },
  { key: '主体结构施工', from: 15, to: 69 },
  { key: '主体封顶', from: 70, to: 70 },
  { key: '站后待进场', from: 70, to: 70 },
  { key: '站后装修', from: 70, to: 99 },
  { key: '已运营', from: 100, to: 100 },
]

// 原始 status 文案 → 阶段
const STATUS_STAGE = {
  前期围蔽及土建准备: '前期围蔽及土建准备',
  围护结构: '前期围蔽及土建准备',

  明挖: '土建施工',
  暗挖: '土建施工',
  盾构: '土建施工',
  高架: '土建施工',
  桥梁: '土建施工',
  桥梁建设: '土建施工',
  土建进行中: '土建施工',

  洞通: '洞通',

  铺轨: '铺轨',
  铺轨中: '铺轨',

  轨通: '轨通',
  机电: '机电',
  电通: '电通',
  冷滑: '冷滑',
  热滑: '热滑',
  联调联试: '联调联试',
  试运行: '试运行',

  主体建设: '主体结构施工',
  主体施工: '主体结构施工',
  主体结构: '主体结构施工',
  主体结构施工: '主体结构施工',
  主体封顶: '主体封顶',
  站后待进场: '站后待进场',
  停滞: '站后待进场',
  站后装修: '站后装修',
  土建: '土建',
  接车: '已接车',
  已接车: '已接车',
  已运营: '已运营',
}

// 这些阶段之后不再区分左右线
const NO_SIDE_STAGES = ['铺轨', '轨通', '机电', '电通', '冷滑', '热滑', '联调联试', '试运行']

function stageOf(status) {
  const s = String(status || '').trim()
  if (!s) return ''
  if (STATUS_STAGE[s]) return STATUS_STAGE[s]
  for (const key of Object.keys(STATUS_STAGE)) {
    if (s.indexOf(key) >= 0) return STATUS_STAGE[key]
  }
  return ''
}

function stagesFor(type) {
  if (type === 'depot') return DEPOT_STAGES
  return type === 'station' ? STATION_STAGES : SECTION_STAGES
}

function stageRange(stage, type) {
  return stagesFor(type).find((x) => x.key === stage) || null
}

// 返回完工总进度（0-100），无法判断时返回 null
function progressOf(status, stagePercent, type) {
  const stage = stageOf(status)
  if (!stage) return null

  const range = stageRange(stage, type)
  if (!range) return null
  if (range.from === range.to) return range.from

  let within = Number(stagePercent)
  if (!isFinite(within)) within = 0.5
  within = Math.max(0, Math.min(1, within > 1 ? within / 100 : within))

  return Math.round(range.from + within * (range.to - range.from))
}

// 是否显示左右线（铺轨及以后不显示）
function showSides(stage) {
  if (!stage) return true
  return NO_SIDE_STAGES.indexOf(stage) < 0
}

// 单侧（左线/右线）的完工总进度：
//   side.pct 表示「土建阶段内的完成度」，按 土建施工 10–50% 折算；
//   100% 即洞通，折算为 50%。也可直接给 side.stage + side.stagePercent。
function sideProgress(side) {
  if (!side) return null
  if (side.stage) {
    const v = progressOf(side.stage, side.stagePercent, 'section')
    if (v !== null) return v
  }
  const pct = Number(side.pct)
  if (!isFinite(pct)) return null
  const within = Math.max(0, Math.min(1, pct / 100))
  const range = stageRange('土建施工', 'section') || { from: 10, to: 50 }
  return Math.round(range.from + within * (range.to - range.from))
}

// 区间总进度：左右线各自折算后按长度加权（无长度则等权）；
// 只有一侧有数据就用该侧；两侧都没有就退回按 status 折算。
function overallProgressOf(item) {
  const stage = item.stage || stageOf(item.status)

  // 固定值节点（洞通/轨通/电通/主体封顶…）直接取节点值，不再看左右线
  const range = stageRange(stage, item.type)
  if (range && range.from === range.to) return range.from

  if (!showSides(stage)) {
    return progressOf(item.status, item.stagePercent, item.type)
  }

  const l = sideProgress(item.left)
  const r = sideProgress(item.right)
  if (l === null && r === null) {
    return progressOf(item.status, item.stagePercent, item.type)
  }
  if (l !== null && r === null) return l
  if (r !== null && l === null) return r

  const ll = Number(item.left && item.left.lengthKm)
  const rl = Number(item.right && item.right.lengthKm)
  if (isFinite(ll) && isFinite(rl) && ll + rl > 0) {
    return Math.round((l * ll + r * rl) / (ll + rl))
  }
  return Math.round((l + r) / 2)
}

module.exports = {
  SECTION_STAGES,
  STATION_STAGES,
  DEPOT_STAGES,
  STATUS_STAGE,
  stageOf,
  stageRange,
  progressOf,
  showSides,
  sideProgress,
  overallProgressOf,
}
