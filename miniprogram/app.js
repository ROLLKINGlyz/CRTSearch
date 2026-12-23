// 所有 require 都包在 try/catch 里，任何一个模块加载失败都不会阻断 App 注册
let distance = null
let tier = null
let pay = null
let rawNetwork = null
let remoteData = null

try { distance = require('./core/distance') } catch (e) { console.error('[app] core/distance 加载失败', e) }
try { tier = require('./core/tier') } catch (e) { console.error('[app] core/tier 加载失败', e) }
try { pay = require('./core/pay') } catch (e) { console.error('[app] core/pay 加载失败', e) }
try { remoteData = require('./core/remote-data') } catch (e) { console.error('[app] core/remote-data 加载失败', e) }

// 本地包内线网数据（作为远程加载失败时的兜底）
try { rawNetwork = require('./data/network_data') } catch (e) { console.error('[app] data/network_data 加载失败', e) }

App({
  globalData: {
    // 先在 onLaunch 里用 remoteData.getAsset('network') 覆盖：优先远程缓存 → 包内兜底
    network: rawNetwork,
    ready: Promise.resolve(false),
    // 新版本是否已下载完成、等待重启
    pendingUpdate: false,
  },

  onLaunch() {
    console.log('[app] onLaunch 开始')

    // 0. 新版本就绪检测（D4）
    this.setupUpdateManager()

    // 1. 线网数据：优先远程缓存 → 包内兜底，并输出节点数便于排查
    try {
      if (remoteData && typeof remoteData.getAsset === 'function') {
        const net = remoteData.getAsset('network')
        if (net) this.globalData.network = net
      }
    } catch (e) {
      console.error('[app] getAsset(network) 失败，使用包内数据', e)
    }

    const network = this.globalData.network
    if (network) {
      let count = 0
      if (network.stations) {
        count = Object.keys(network.stations).length
      } else if (network.graph && network.graph.nodes) {
        count = network.graph.nodes.length
      }
      console.log('[app] 线网节点数量:', count)
    }

    // 2. 云开发初始化：数据热更新与档位查询都走云函数
    try {
      if (!wx.cloud) {
        console.warn('[app] 当前基础库不支持 wx.cloud，远程数据更新不可用')
      } else {
        const env = pay && pay.CLOUD_ENV
        // 'your-env-id' 这类占位符传给 init 会初始化失败，改为使用默认环境
        const isPlaceholder = !env || /^your[-_]/i.test(env)
        wx.cloud.init(isPlaceholder ? { traceUser: true } : { env, traceUser: true })
        console.log('[app] wx.cloud.init 完成，env:', isPlaceholder ? '(默认环境)' : env)
      }
    } catch (e) {
      console.error('[app] wx.cloud.init 失败', e)
    }

    // 3. 站距初始化（纯加法版：只传 edges，不传 nodes、不传 kmPerUnit）
    try {
      if (distance && typeof distance.init === 'function') {
        let edges = []
        try {
          const distData = require('./data/station-distances')
          edges = distData.edges || []
        } catch (e) {
          console.error('[app] station-distances 加载失败', e)
          edges = []
        }

        console.log('[app] edges 长度:', edges.length)
        distance.init({ edges })

        // 打印诊断信息
        try {
          const meta = distance.getMeta()
          console.log('[app] distance.getMeta():', meta)
          const names = distance.listStations()
          console.log('[app] 站点列表长度:', names.length)
          
          if (typeof distance.getConnectivity === 'function') {
            const conn = distance.getConnectivity()
            console.log('[app] 连通分量数:', conn.componentCount, '最大分量:', conn.largest)
          }
        } catch (e) {
          console.error('[app] distance 诊断日志失败', e)
        }
      }
    } catch (e) {
      console.error('[app] distance.init 失败', e)
    }

    // 4. 后台同步用户档位（不阻塞渲染）
    try {
      if (tier && typeof tier.syncFromServer === 'function') {
        this.globalData.ready = tier.syncFromServer().catch(() => false)
      }
    } catch (e) {
      console.error('[app] syncFromServer 失败', e)
    }

    // 5. 后台静默同步远程数据（云更新模块）
    try {
      if (remoteData && typeof remoteData.syncAll === 'function') {
        // 不阻塞首屏，静默执行
        remoteData.syncAll().then(updated => {
          if (updated) {
            console.log('[app] 远程数据已在后台更新完毕，下次打开生效')
          } else {
            console.log('[app] 远程数据检查完成，当前已是最新或无需更新')
          }
        }).catch(e => {
          console.warn('[app] remoteData.syncAll 异常', e)
        })
      }
    } catch (e) {
      console.error('[app] remoteData.syncAll 调用失败', e)
    }

    console.log('[app] onLaunch 结束')
  },

  // 新版本下载完成后标记，由首页弹窗提示重启
  setupUpdateManager() {
    try {
      const um = wx.getUpdateManager()
      if (!um) return
      this._updateManager = um
      um.onUpdateReady(() => {
        this.globalData.pendingUpdate = true
        console.log('[app] 新版本已下载完成，等待用户重启')
      })
      um.onUpdateFailed(() => {
        console.warn('[app] 新版本下载失败，下次启动会重试')
      })
    } catch (e) {
      console.warn('[app] 更新管理器不可用', e)
    }
  },

  applyUpdate() {
    try {
      if (this._updateManager) {
        this._updateManager.applyUpdate()
      } else {
        wx.showToast({ title: '请手动关闭小程序后重新打开', icon: 'none' })
      }
    } catch (e) {
      console.error('[app] applyUpdate 失败', e)
    }
  },

  onError(err) {
    console.error('[AppError]', err)
  },

  onPageNotFound(res) {
    console.error('[PageNotFound]', res)
    wx.reLaunch({ url: '/pages/index/index' })
  },
})