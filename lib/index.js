/**
 * dsh-tavern-auto-mode —— DSH-Tavern「全自动模式」插件（服务端）
 *
 * 移植 SillyTavern 群聊 Auto Mode 的核心体验到 DSHT：
 *   · 开启后，在每轮正文结算完成（onTurnSettled）后等待 N 秒（默认 5s）自动推进下一轮；
 *   · 默认连续轮数上限 20（0 = 不限），方便控制 API 消耗；
 *   · 关闭 / 打字即停：停止后只取消后续排队，已经在写的那一轮不打断；
 *   · 配置按会话存于本局数据（tavern.saveGameData），与回退 / 分叉随行。
 *
 * 触发通道使用官方 API tavern.sendPlayerInput（要求非空文本）。DSHT 没有群聊
 * 多成员轮流发言的模型，因此自动推进时提交一条可配置的「自动推进指令」。
 */

const PLUGIN = 'dsh-tavern-auto-mode'

export const name = PLUGIN

const DEFAULT_PROMPT = '【自动模式】请继续推进当前剧情，让角色自然发言与行动，不要等待玩家输入。'

const DEFAULTS = Object.freeze({
  enabled: false,
  delaySec: 5,
  maxTurns: 20,
  prompt: DEFAULT_PROMPT,
  runCount: 0,
  stopReason: '',
  lastError: '',
  updatedAt: 0,
})

const LIMITS = Object.freeze({
  delaySec: { min: 1, max: 600 },
  maxTurns: { min: 0, max: 999 },
  promptMax: 500,
})

function intInRange(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

function cleanText(value, fallback, maxLen) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return fallback
  return text.length > maxLen ? text.slice(0, maxLen) : text
}

function shortError(error) {
  return String(error && error.message ? error.message : error || '未知错误').slice(0, 300)
}

function assertGameId(gameId) {
  if (typeof gameId !== 'string' || !gameId.trim()) throw new Error('缺少 gameId')
  return gameId.trim()
}

/** 把任意输入/旧存档归一化为完整状态对象。 */
export function normalizeState(raw, patch) {
  const base = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const input = patch && typeof patch === 'object' && !Array.isArray(patch) ? { ...base, ...patch } : base
  const runCount = intInRange(input.runCount, 0, 0, 1_000_000)
  return {
    enabled: input.enabled === true,
    delaySec: intInRange(input.delaySec, DEFAULTS.delaySec, LIMITS.delaySec.min, LIMITS.delaySec.max),
    maxTurns: intInRange(input.maxTurns, DEFAULTS.maxTurns, LIMITS.maxTurns.min, LIMITS.maxTurns.max),
    prompt: cleanText(input.prompt, DEFAULT_PROMPT, LIMITS.promptMax),
    runCount,
    stopReason: cleanText(input.stopReason, '', 80),
    lastError: cleanText(input.lastError, '', 300),
    updatedAt: Number.isFinite(Number(input.updatedAt)) ? Math.max(0, Math.trunc(Number(input.updatedAt))) : 0,
  }
}

/**
 * 可控时钟与持久化层之外的核心编排器。
 * @param tavern DSH-Tavern 插件 API 子集
 * @param options.timers 可注入定时器（测试用）
 * @param options.now 可注入时钟
 * @param options.logger 日志器
 */
export function createAutoModeController(tavern, options = {}) {
  const timers = options.timers || { setTimeout, clearTimeout }
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const logger = options.logger || console
  const runtimes = new Map()

  function runtimeOf(gameId) {
    let rt = runtimes.get(gameId)
    if (!rt) {
      rt = { timer: null, nextAt: 0, sending: false }
      runtimes.set(gameId, rt)
    }
    return rt
  }

  function clearTimer(gameId) {
    const rt = runtimes.get(gameId)
    if (!rt) return
    if (rt.timer !== null) {
      try { timers.clearTimeout(rt.timer) } catch { /* 定时器已失效 */ }
      rt.timer = null
    }
    rt.nextAt = 0
  }

  async function readState(gameId) {
    let saved = null
    try { saved = await tavern.readGameData({ gameId }) } catch { saved = null }
    return normalizeState(saved)
  }

  async function publishState(gameId, state) {
    if (typeof tavern.publishState !== 'function') return
    const rt = runtimes.get(gameId)
    try {
      await tavern.publishState({
        gameId,
        name: 'auto-mode',
        data: {
          enabled: state.enabled,
          delaySec: state.delaySec,
          maxTurns: state.maxTurns,
          runCount: state.runCount,
          nextAt: rt ? rt.nextAt : 0,
          stopReason: state.stopReason,
        },
      })
    } catch { /* 发布状态仅作展示，失败不影响运行 */ }
  }

  async function writeState(gameId, state, options = {}) {
    const next = normalizeState(state)
    await tavern.saveGameData({ gameId, data: next })
    if (options.publish !== false) await publishState(gameId, next)
    return next
  }

  function schedule(gameId, delayMs) {
    clearTimer(gameId)
    const rt = runtimeOf(gameId)
    const wait = Math.max(0, Math.round(Number(delayMs) || 0))
    rt.nextAt = now() + wait
    rt.timer = timers.setTimeout(() => {
      const current = runtimes.get(gameId)
      if (!current) return
      current.timer = null
      current.nextAt = 0
      void fireAuto(gameId)
    }, wait)
    if (rt.timer && typeof rt.timer.unref === 'function') rt.timer.unref()
  }

  async function finish(gameId, reason, errorMessage) {
    clearTimer(gameId)
    const current = await readState(gameId)
    const next = normalizeState({
      ...current,
      enabled: false,
      stopReason: reason,
      lastError: errorMessage || (reason === 'error' ? current.lastError : ''),
      updatedAt: now(),
    })
    await writeState(gameId, next)
    return next
  }

  async function fireAuto(gameId) {
    const rt = runtimeOf(gameId)
    if (rt.sending) return
    rt.sending = true
    try {
      const state = await readState(gameId)
      if (!state.enabled) return
      if (state.maxTurns > 0 && state.runCount >= state.maxTurns) {
        await finish(gameId, 'maxTurns')
        return
      }

      let turnInfo = null
      try { turnInfo = await tavern.getTurnState({ gameId }) } catch (error) {
        await finish(gameId, 'error', shortError(error))
        return
      }
      if (turnInfo && turnInfo.busy) {
        // 正文仍在生成/结算：稍后再试，而不是跳过。
        schedule(gameId, Math.min(2000, Math.max(500, state.delaySec * 1000)))
        return
      }

      try {
        await tavern.sendPlayerInput({ gameId, text: state.prompt })
      } catch (error) {
        if (error && error.code === 'TAVERN_PLUGIN_BUSY') {
          schedule(gameId, 1500)
          return
        }
        await finish(gameId, 'error', shortError(error))
        return
      }

      // 输入已提交。若提交期间用户点了停止，就不要再排下一轮。
      const latest = await readState(gameId)
      if (!latest.enabled) return
      const next = normalizeState({
        ...latest,
        runCount: latest.runCount + 1,
        lastError: '',
        stopReason: '',
        updatedAt: now(),
      })
      await writeState(gameId, next)
    } catch (error) {
      logger.warn?.(`[${PLUGIN}] 自动推进异常：`, shortError(error))
      try { await finish(gameId, 'error', shortError(error)) } catch { /* 持久化也失败时仅放弃本轮 */ }
    } finally {
      rt.sending = false
    }
  }

  async function buildView(gameId) {
    const state = await readState(gameId)
    const rt = runtimes.get(gameId)
    let turnInfo = null
    try {
      const ts = await tavern.getTurnState({ gameId })
      turnInfo = {
        busy: ts?.busy === true,
        generating: ts?.generating === true,
        settling: ts?.settling === true,
        settled: ts?.settled === true,
        turn: Number.isFinite(Number(ts?.turn)) ? Number(ts.turn) : 0,
      }
    } catch { turnInfo = null }
    return {
      ...state,
      gameId,
      nextAt: rt ? rt.nextAt : 0,
      sending: rt ? rt.sending : false,
      turnInfo,
      limits: { ...LIMITS, defaults: { ...DEFAULTS } },
    }
  }

  return {
    async state({ gameId } = {}) {
      const id = assertGameId(gameId)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async start({ gameId, delaySec, maxTurns, prompt } = {}) {
      const id = assertGameId(gameId)
      const current = await readState(id)
      const next = normalizeState(current, {
        ...(delaySec !== undefined ? { delaySec } : {}),
        ...(maxTurns !== undefined ? { maxTurns } : {}),
        ...(prompt !== undefined ? { prompt } : {}),
        enabled: true,
        runCount: 0,
        stopReason: '',
        lastError: '',
        updatedAt: now(),
      })
      await writeState(id, next)
      schedule(id, next.delaySec * 1000)
      await publishState(id, next)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async stop({ gameId, reason } = {}) {
      const id = assertGameId(gameId)
      clearTimer(id)
      const current = await readState(id)
      const stopReason = cleanText(reason, 'manual', 80)
      const next = normalizeState({ ...current, enabled: false, stopReason, updatedAt: now() })
      await writeState(id, next)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async save({ gameId, delaySec, maxTurns, prompt } = {}) {
      const id = assertGameId(gameId)
      const current = await readState(id)
      const next = normalizeState(current, {
        ...(delaySec !== undefined ? { delaySec } : {}),
        ...(maxTurns !== undefined ? { maxTurns } : {}),
        ...(prompt !== undefined ? { prompt } : {}),
        updatedAt: now(),
      })
      await writeState(id, next)
      if (next.enabled) schedule(id, next.delaySec * 1000)
      await publishState(id, next)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async resume({ gameId } = {}) {
      const id = assertGameId(gameId)
      const current = await readState(id)
      if (!current.enabled) return { ok: true, gameId: id, state: await buildView(id) }
      if (current.maxTurns > 0 && current.runCount >= current.maxTurns) {
        await finish(id, 'maxTurns')
        return { ok: true, gameId: id, state: await buildView(id) }
      }
      schedule(id, current.delaySec * 1000)
      await publishState(id, current)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async reset({ gameId } = {}) {
      const id = assertGameId(gameId)
      clearTimer(id)
      const next = normalizeState({ ...DEFAULTS, updatedAt: now() })
      await writeState(id, next)
      return { ok: true, gameId: id, state: await buildView(id) }
    },

    async onTurnSettled(event = {}) {
      const id = String(event.gameId || event.sessionId || '').trim()
      if (!id) return
      const state = await readState(id)
      if (!state.enabled) return
      if (state.maxTurns > 0 && state.runCount >= state.maxTurns) {
        await finish(id, 'maxTurns')
        return
      }
      schedule(id, state.delaySec * 1000)
      await publishState(id, state)
    },

    dispose() {
      for (const gameId of Array.from(runtimes.keys())) clearTimer(gameId)
      runtimes.clear()
    },

    /** 仅供测试/诊断 */
    _runtime(gameId) {
      return runtimes.get(gameId) || null
    },
  }
}

/** Cordis 插件入口。 */
export function apply(ctx) {
  ctx.effect(() => {
    const tavern = ctx.tavern || (typeof ctx.get === 'function' ? ctx.get('tavern') : null)
    if (!tavern || typeof tavern.handle !== 'function') {
      console.warn(`[${PLUGIN}] 未取得 tavern 服务，插件未生效`)
      return
    }
    const controller = createAutoModeController(tavern)
    const disposers = [
      tavern.handle(`${PLUGIN}.state`, input => controller.state(input || {})),
      tavern.handle(`${PLUGIN}.start`, input => controller.start(input || {})),
      tavern.handle(`${PLUGIN}.stop`, input => controller.stop(input || {})),
      tavern.handle(`${PLUGIN}.save`, input => controller.save(input || {})),
      tavern.handle(`${PLUGIN}.resume`, input => controller.resume(input || {})),
      tavern.handle(`${PLUGIN}.reset`, input => controller.reset(input || {})),
    ]
    if (typeof tavern.onTurnSettled === 'function') {
      disposers.push(tavern.onTurnSettled(event => controller.onTurnSettled(event || {})))
    }
    return () => {
      controller.dispose()
      for (const dispose of disposers) {
        try { if (typeof dispose === 'function') dispose() } catch { /* 已卸载 */ }
      }
    }
  }, `${PLUGIN}.register`)
}