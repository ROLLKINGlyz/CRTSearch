// core/distance.js
let graph = {}
let edgeCount = 0
let stationNames = []
let stationLinesMap = {} // 站名 -> Set(线路ID)

function init({ edges = [] } = {}) {
  graph = {}
  edgeCount = 0
  stationLinesMap = {}
  const names = new Set()

  edges.forEach((e) => {
    const km = Number(e.km)
    const from = (e.from || '').trim()
    const to = (e.to || '').trim()
    if (!from || !to || !(km > 0)) return

    names.add(from)
    names.add(to)

    // 记录站点所属线路
    if (e.line) {
      if (!stationLinesMap[from]) stationLinesMap[from] = new Set()
      if (!stationLinesMap[to]) stationLinesMap[to] = new Set()
      stationLinesMap[from].add(e.line)
      stationLinesMap[to].add(e.line)
    }

    if (!graph[from]) graph[from] = []
    if (!graph[to]) graph[to] = []
    graph[from].push({ to, km, line: e.line })
    graph[to].push({ to: from, km, line: e.line })
    edgeCount++
  })

  stationNames = Array.from(names).sort((a, b) => a.localeCompare(b, 'zh'))
  console.log('[distance] 初始化完成，站点', stationNames.length, '个，边', edgeCount, '条')
}

// 最短路径（含每一段的线路），用于展示计费路径
function findPath(start, end) {
  if (start === end) return { km: 0, steps: [] }
  if (!graph[start] || !graph[end]) return null

  const dist = { [start]: 0 }
  const prev = {}
  const queue = [[0, start]]
  const visited = new Set()
  let found = false

  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0])
    const [curTotal, cur] = queue.shift()
    if (visited.has(cur)) continue
    visited.add(cur)
    if (cur === end) { found = true; break }

    for (const edge of graph[cur]) {
      const nextTotal = curTotal + edge.km
      if (dist[edge.to] === undefined || nextTotal < dist[edge.to]) {
        dist[edge.to] = nextTotal
        prev[edge.to] = { from: cur, km: edge.km, line: edge.line }
        queue.push([nextTotal, edge.to])
      }
    }
  }

  if (!found && !prev[end]) return null

  const steps = []
  let cur = end
  while (prev[cur]) {
    const p = prev[cur]
    steps.unshift({ from: p.from, to: cur, km: p.km, line: p.line })
    cur = p.from
  }
  return { km: round3(dist[end]), steps }
}

function shortestKm(start, end) {
  if (start === end) return 0
  if (!graph[start] || !graph[end]) return null

  const total = { [start]: 0 }
  const queue = [[0, start]]
  const visited = new Set()

  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0])
    const [curTotal, cur] = queue.shift()
    if (visited.has(cur)) continue
    visited.add(cur)
    if (cur === end) return round3(curTotal)

    for (const edge of graph[cur]) {
      const nextTotal = curTotal + edge.km
      if (total[edge.to] === undefined || nextTotal < total[edge.to]) {
        total[edge.to] = nextTotal
        queue.push([nextTotal, edge.to])
      }
    }
  }
  return null
}

function getKm(from, to) {
  const f = (from || '').trim()
  const t = (to || '').trim()
  if (!f || !t) return { km: null, source: 'invalid', reason: '站名为空' }
  if (f === t) return { km: 0, source: 'same' }

  const km = shortestKm(f, t)
  if (km == null) {
    return { km: null, source: 'unknown', reason: '两站之间不连通' }
  }
  return { km, source: 'official' }
}

function listStations() {
  return stationNames.slice()
}

function getMeta() {
  return { hasOfficial: edgeCount > 0, edgeCount, stationCount: stationNames.length }
}

function getConnectivity() {
  const unvisited = new Set(Object.keys(graph))
  const components = []
  while (unvisited.size) {
    const start = unvisited.values().next().value
    const comp = []
    const queue = [start]
    unvisited.delete(start)
    while (queue.length) {
      const cur = queue.shift()
      comp.push(cur)
      for (const e of graph[cur] || []) {
        if (unvisited.has(e.to)) {
          unvisited.delete(e.to)
          queue.push(e.to)
        }
      }
    }
    components.push(comp)
  }
  components.sort((a, b) => b.length - a.length)
  return {
    componentCount: components.length,
    largest: components[0] ? components[0].length : 0,
    isolated: components.filter((c) => c.length < 5).map((c) => c),
  }
}

function getStationLines(stationName) {
  const name = (stationName || '').trim()
  return Array.from(stationLinesMap[name] || [])
}

function round3(v) {
  return Math.round(v * 1000) / 1000
}

module.exports = { init, getKm, findPath, listStations, getMeta, getConnectivity, getStationLines }
