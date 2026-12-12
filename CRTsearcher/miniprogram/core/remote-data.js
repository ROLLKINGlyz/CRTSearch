const CACHE_PREFIX = 'remote_asset_'
const MANIFEST_KEY = 'remote_manifest'
const LAST_SYNC_KEY = 'remote_last_sync'
const FAIL_COUNT_KEY = 'remote_fail_count'
// manifest 检查的最小间隔：只发一次轻量的云函数调用，10 分钟一次足够
// （真正的数据下载只在版本号变化时发生）
const CHECK_INTERVAL = 10 * 60 * 1000

// 需要云端热更新的数据键（云端 app_config.assets 里的 key 要一一对应）
const KEYS = ['network', 'history', 'construction', 'constructionOverall', 'futurePlans', 'busTransfer', 'lineInfo']

// 包内兜底（必须与云端数据结构一致）
const FALLBACK = {
  network: require('../data/network_data'),
  history: require('../data/history'),
  construction: require('../data/construction-stations'),
  constructionOverall: require('../data/construction-overall'),
  futurePlans: require('../data/future-plans'),
  busTransfer: require('../data/bus-transfer'),
  lineInfo: require('../data/line-info'),
}

let _localManifest = wx.getStorageSync(MANIFEST_KEY) || null

function getCurrentInterval() {
  const failCount = wx.getStorageSync(FAIL_COUNT_KEY) || 0
  return Math.min(CHECK_INTERVAL * Math.pow(2, failCount), 6 * 60 * 60 * 1000)
}

function shouldCheck() {
  const lastSync = wx.getStorageSync(LAST_SYNC_KEY) || 0
  return Date.now() - lastSync > getCurrentInterval()
}

// 页面调用：优先缓存 → 兜底
function getAsset(key) {
  const cached = wx.getStorageSync(CACHE_PREFIX + key)
  if (cached) {
    try { return typeof cached === 'string' ? JSON.parse(cached) : cached } catch (e) {}
  }
  return FALLBACK[key]
}

// 数据更新时间：优先云端 manifest 里该 key 的 updatedAt，其次整体版本号
function getAssetMeta(key) {
  const m = _localManifest || wx.getStorageSync(MANIFEST_KEY) || null
  const ts =
    (m && m.timestamps && m.timestamps[key]) || (m && m.version) || ''
  return { updatedAt: ts, fromCloud: !!ts }
}

// 最近一次同步的 manifest（version / timestamps / appVersion / notes）
function getManifest() {
  return _localManifest || wx.getStorageSync(MANIFEST_KEY) || null
}

// 只显示到日：2026-12-10
function formatDate(ts) {
  if (!ts) return ''
  const s = String(ts)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return m[1] + '-' + m[2] + '-' + m[3]
  const d = new Date(s.replace(' ', 'T'))
  if (isNaN(d.getTime())) return s
  const p = (n) => (n < 10 ? '0' + n : '' + n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

// 后台静默同步
async function syncAll(force = false) {
  if (!force && !shouldCheck()) return false

  try {
    // 1. 检查版本（调用云函数获取最新的 version 和 assets）
    const manifestRes = await wx.cloud.callFunction({
      name: 'getRemoteData',
      data: { key: '__manifest__' }, // 特殊 key，只返回版本信息
    })
    const remote = manifestRes.result
    if (!remote || remote.errCode !== 0) {
      throw new Error('manifest 获取失败：' + ((remote && remote.errMsg) || '未知'))
    }

    const localVersion = (_localManifest && _localManifest.version) || '(无缓存)'
    console.log('[remote-data] 远端版本', remote.version, '／本地版本', localVersion)

    const sameVersion = !!(_localManifest && remote.version === _localManifest.version)
    // force = 手动强制同步：即使版本号一样也重新拉一遍
    if (sameVersion && !force) {
      markSuccess()
      return false
    }

    // 2. 版本变化，逐个拉取数据
    const failed = []
    for (const key of KEYS) {
      try {
        const res = await wx.cloud.callFunction({
          name: 'getRemoteData',
          data: { key },
        })
        const r = res.result || {}
        if (r.errCode === 0 && r.data !== undefined && r.data !== null) {
          wx.setStorageSync(CACHE_PREFIX + key, JSON.stringify(r.data))
        } else {
          failed.push(key + '(' + (r.errMsg || 'errCode≠0') + ')')
        }
      } catch (e) {
        failed.push(key + '(异常)')
        console.warn(`[remote-data] 拉取 ${key} 失败`, e)
      }
    }

    // 有任何一个 key 没拉到，就先不写 manifest，下次启动继续重试
    if (failed.length) {
      console.warn('[remote-data] 部分数据未更新，下次启动重试：', failed.join('、'))
      markFailure()
      return false
    }

    _localManifest = remote
    wx.setStorageSync(MANIFEST_KEY, remote)
    markSuccess()
    return true
  } catch (e) {
    markFailure()
    console.warn('[remote-data] syncAll 失败，使用本地缓存/兜底', e)
    return false
  }
}

function markSuccess() {
  wx.setStorageSync(LAST_SYNC_KEY, Date.now())
  wx.setStorageSync(FAIL_COUNT_KEY, 0)
}

function markFailure() {
  wx.setStorageSync(LAST_SYNC_KEY, Date.now())
  const count = (wx.getStorageSync(FAIL_COUNT_KEY) || 0) + 1
  wx.setStorageSync(FAIL_COUNT_KEY, Math.min(count, 10))
}

module.exports = { getAsset, getAssetMeta, getManifest, formatDate, syncAll, KEYS }
