const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

const CONFIG_COLLECTION = 'app_config'
const DATA_COLLECTION = 'data_store'

// 读 app_config（可选，没有也能跑）
async function readConfig() {
  try {
    const res = await db.collection(CONFIG_COLLECTION).limit(1).get()
    return (res.data && res.data[0]) || null
  } catch (e) {
    return null
  }
}

// 找一条数据：优先 assets 里映射的 _id，其次按 key 字段查
async function findDoc(key, docId) {
  if (docId) {
    try {
      const r = await db.collection(DATA_COLLECTION).doc(docId).get()
      if (r && r.data) return r.data
    } catch (e) {
      // 映射的 _id 不存在时继续按 key 查
    }
  }
  try {
    const q = await db.collection(DATA_COLLECTION).where({ key }).limit(1).get()
    return (q.data && q.data[0]) || null
  } catch (e) {
    return null
  }
}

// 每个 key 的更新时间（导入 data_store 时写入），供页面显示「数据更新时间」
async function allTimestamps() {
  const map = {}
  try {
    const all = await db.collection(DATA_COLLECTION).limit(100).get()
    ;(all.data || []).forEach((d) => {
      if (d && d.key && d.updatedAt) map[d.key] = d.updatedAt
    })
  } catch (e) {
    console.warn('[getRemoteData] 读取 timestamps 失败', e)
  }
  return map
}

// 没有 app_config 时，版本号取所有数据里最新的 updatedAt
async function latestUpdatedAt() {
  try {
    const q = await db.collection(DATA_COLLECTION).orderBy('updatedAt', 'desc').limit(1).get()
    const one = q.data && q.data[0]
    if (one && one.updatedAt) return one.updatedAt
  } catch (e) {}

  try {
    const all = await db.collection(DATA_COLLECTION).limit(100).get()
    return (all.data || []).reduce((m, d) => ((d.updatedAt || '') > m ? d.updatedAt : m), '')
  } catch (e) {
    return ''
  }
}

// 统一返回体：{ errCode, version, ... }，errCode 为 0 表示成功
exports.main = async (event = {}) => {
  // 兼容多种调用方式：直接传 key、包在 data 里、或小程序端透传的 type
  const raw = event.key || (event.data && event.data.key) || event.Key || event.type || ''
  // 控制台「测试」面板默认参数是 {}，没传 key 时直接返回 manifest，便于排查
  const key = String(raw || '').trim() || '__manifest__'

  console.log('[getRemoteData] event =', JSON.stringify(event), '→ key =', key)

  try {
    const config = await readConfig()
    const assets = (config && config.assets) || {}
    const configVersion = (config && config.version) || ''

    // 1. manifest：版本号 + 映射表
    if (key === '__manifest__') {
      const version = configVersion || (await latestUpdatedAt())
      if (!version) {
        return { errCode: 404, errMsg: '云端还没有数据，请先导入 data_store' }
      }
      return {
        errCode: 0,
        version,
        assets,
        timestamps: await allTimestamps(),
        // 发版信息：上传时在云配置里写 appVersion / notes，弹窗优先用这里
        appVersion: (config && config.appVersion) || '',
        notes: (config && config.notes) || [],
        source: configVersion ? 'app_config' : 'data_store',
      }
    }

    // 2. 具体数据
    const doc = await findDoc(key, assets[key])
    if (!doc) {
      return { errCode: 404, errMsg: `数据不存在: ${key}（data_store 里没有 key=${key} 的文档）` }
    }

    // 正常情况：业务数据放在 data 字段里
    // 兼容情况：整份 json 被直接当作文档导入（没有 data 字段），此时把文档本身当数据
    let payload = doc.data
    if (payload === undefined || payload === null) {
      payload = {}
      Object.keys(doc).forEach((k) => {
        if (k === '_id' || k === '_openid' || k === 'key' || k === 'updatedAt') return
        payload[k] = doc[k]
      })
      console.warn(`[getRemoteData] ${key} 的文档没有 data 字段，已按整份文档返回`)
    }

    if (!payload || Object.keys(payload).length === 0) {
      return { errCode: 404, errMsg: `文档里没有内容: ${key} (${doc._id || '?'})` }
    }

    return {
      errCode: 0,
      version: configVersion || doc.updatedAt || '',
      key,
      data: payload,
    }
  } catch (e) {
    console.error('[getRemoteData] error', key, e)
    return { errCode: 500, errMsg: (e && e.message) || '读取失败' }
  }
}
