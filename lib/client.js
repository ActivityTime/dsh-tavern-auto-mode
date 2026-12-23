/**
 * dsh-tavern-auto-mode —— 浏览器侧（独立侧边栏配置页）
 *
 * 只做界面与本地输入监听：所有状态读写通过 tavernUi.callHost() 调宿主处理函数。
 * 通过 tavernUi.registerPanel() 注册为侧栏 Tab（DSHT 3.5+ 官方插件面板接口）。
 */

window.__ModuleLoader__.load({
  id: 'dsh-tavern-auto-mode',
  factory: require => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require('react')
    var h = React.createElement

    var PLUGIN = 'dsh-tavern-auto-mode'
    var CSS_ID = 'tam-style'

    var css = [
      '.tam-root{display:flex;flex-direction:column;gap:10px;padding:12px 12px 14px;font-size:13px;line-height:1.55;height:100%;max-height:100%;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;box-sizing:border-box;color:var(--dsh-tavern-accent-ink,var(--fork-ink,CanvasText));}',
      '.tam-root > *{flex:0 0 auto;}',
      '.tam-head{display:flex;flex-direction:column;gap:3px;}',
      '.tam-title-row{display:flex;align-items:center;gap:7px;}',
      '.tam-title{font-size:15px;font-weight:700;}',
      '.tam-dot{width:8px;height:8px;border-radius:999px;background:rgba(127,127,127,.45);flex:none;}',
      '.tam-dot.on{background:#2ea36b;box-shadow:0 0 0 3px rgba(46,163,107,.16);}',
      '.tam-dot.wait{background:#d69b2d;box-shadow:0 0 0 3px rgba(214,155,45,.16);}',
      '.tam-sub{font-size:11px;opacity:.72;}',
      '.tam-badges{display:flex;flex-wrap:wrap;gap:6px;}',
      '.tam-badge{padding:2px 8px;border-radius:999px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.3));background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));font-size:11px;}',
      '.tam-badge.on{border-color:var(--dsh-tavern-accent-active,currentColor);background:color-mix(in srgb,var(--dsh-tavern-accent-active,CanvasText) 12%,transparent);}',
      '.tam-panel{padding:9px 10px;border-radius:10px;background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));display:flex;flex-direction:column;gap:8px;}',
      '.tam-status{display:grid;grid-template-columns:1fr 1fr;gap:6px;}',
      '.tam-stat{border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.26));border-radius:9px;padding:6px 8px;display:flex;flex-direction:column;gap:1px;}',
      '.tam-stat-k{font-size:10.5px;opacity:.68;}',
      '.tam-stat-v{font-size:13px;font-weight:600;}',
      '.tam-btn{padding:6px 12px;border-radius:8px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.35));background:var(--dsh-tavern-accent-soft,rgba(127,127,127,.1));color:inherit;font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;}',
      '.tam-btn:hover:not(:disabled){filter:brightness(1.05);}',
      '.tam-btn:disabled{opacity:.45;cursor:default;}',
      '.tam-btn.primary{background:var(--dsh-tavern-accent-active,CanvasText);color:Canvas;border-color:transparent;font-weight:600;}',
      '.tam-btn.danger{border-color:var(--dsh-tavern-accent-error,#c64545);color:var(--dsh-tavern-accent-error,#c64545);}',
      '.tam-btn.big{width:100%;padding:9px 12px;font-size:13.5px;}',
      '.tam-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap;}',
      '.tam-row > .tam-grow{flex:1 1 8em;min-width:0;}',
      '.tam-label{font-size:11.5px;opacity:.78;min-width:5.2em;}',
      '.tam-input{width:5.5em;padding:5px 7px;border-radius:7px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:12.5px;box-sizing:border-box;}',
      '.tam-textarea{width:100%;min-height:70px;resize:vertical;padding:6px 8px;border-radius:8px;border:1px solid var(--dsh-tavern-accent-border,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:12px;line-height:1.5;box-sizing:border-box;}',
      '.tam-hint{font-size:10.5px;opacity:.66;}',
      '.tam-msg{font-size:12px;padding:6px 8px;border-radius:8px;background:var(--dsh-tavern-accent-cream,rgba(127,127,127,.08));}',
      '.tam-msg.ok{color:#2ea36b;}',
      '.tam-msg.err{color:var(--dsh-tavern-accent-error,#c64545);}',
      '.tam-actions{display:flex;flex-wrap:wrap;gap:6px;}',
      '.tam-note{font-size:11px;opacity:.72;white-space:pre-wrap;word-break:break-word;}',
      '.tam-error{font-size:11.5px;color:var(--dsh-tavern-accent-error,#c64545);white-space:pre-wrap;word-break:break-word;}',
      '.tam-empty{font-size:12px;opacity:.7;padding:8px 2px;}',
      '.tam-divider{height:1px;background:var(--dsh-tavern-accent-border,rgba(127,127,127,.25));margin:2px 0;}',
    ].join('\n')

    function ensureStyle() {
      if (typeof document === 'undefined') return
      var style = document.getElementById(CSS_ID)
      if (!style) {
        style = document.createElement('style')
        style.id = CSS_ID
        document.head.appendChild(style)
      }
      if (style.textContent !== css) style.textContent = css
    }

    var REASON_LABEL = {
      manual: '手动关闭',
      typing: '检测到输入框打字，已暂停',
      maxTurns: '达到连续轮数上限，已自动停止',
      error: '自动推进出错，已停止',
    }

    function reasonText(reason) {
      if (!reason) return ''
      return REASON_LABEL[reason] || reason
    }

    function isEditableTarget(el) {
      if (!el || !el.tagName) return false
      var tag = el.tagName.toUpperCase()
      if (tag === 'TEXTAREA') return true
      if (tag === 'INPUT') {
        var type = String(el.type || 'text').toLowerCase()
        return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit' && type !== 'file'
      }
      return el.isContentEditable === true || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === ''
    }

    function isTypingInComposer(el) {
      if (!isEditableTarget(el)) return false
      if (el.closest && el.closest('.tam-root')) return false
      if (el.closest && el.closest('[role="dialog"], [role="search"], aside, nav, header')) return false
      if (el.closest && el.closest('[class*="sidebar" i], [class*="Sidebar" i]')) return false
      return true
    }

    function Panel(props) {
      var ui = props.ui
      var gameId = String(props.gameId || '')
      var visible = props.visible !== false

      var snapState = React.useState(null)
      var snap = snapState[0], setSnap = snapState[1]
      var draftDelayState = React.useState('5')
      var draftDelay = draftDelayState[0], setDraftDelay = draftDelayState[1]
      var draftMaxState = React.useState('20')
      var draftMax = draftMaxState[0], setDraftMax = draftMaxState[1]
      var draftPromptState = React.useState('')
      var draftPrompt = draftPromptState[0], setDraftPrompt = draftPromptState[1]
      var msgState = React.useState({ kind: '', text: '' })
      var msg = msgState[0], setMsg = msgState[1]
      var busyState = React.useState(false)
      var busy = busyState[0], setBusy = busyState[1]
      var tickState = React.useState(Date.now())
      var tick = tickState[0], setTick = tickState[1]

      var enabledRef = React.useRef(false)
      var typingStopRef = React.useRef(false)
      var dirtyRef = React.useRef(false)
      var loadedRef = React.useRef('')

      enabledRef.current = !!(snap && snap.enabled)

      function call(name, args) {
        return ui.callHost(PLUGIN + '.' + name, args || {})
      }

      function applySnapshot(result) {
        if (result && result.state) setSnap(result.state)
      }

      function syncDrafts(state) {
        if (!state) return
        setDraftDelay(String(state.delaySec))
        setDraftMax(String(state.maxTurns))
        setDraftPrompt(String(state.prompt || ''))
      }

      function refresh(options) {
        if (!gameId) return Promise.resolve(null)
        var opts = options || {}
        return call('state', { gameId: gameId }).then(function (result) {
          applySnapshot(result)
          if (opts.sync !== false && loadedRef.current !== gameId) {
            loadedRef.current = gameId
            dirtyRef.current = false
            syncDrafts(result && result.state)
          }
          return result
        }).catch(function (error) {
          setMsg({ kind: 'err', text: String(error && error.message || error) })
          return null
        })
      }

      React.useEffect(function () {
        ensureStyle()
      }, [])

      React.useEffect(function () {
        loadedRef.current = ''
        dirtyRef.current = false
        setSnap(null)
        setMsg({ kind: '', text: '' })
        if (!gameId) return
        refresh({ sync: true })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [gameId])

      React.useEffect(function () {
        if (!visible || !gameId) return undefined
        var timer = setInterval(function () {
          refresh({ sync: false })
        }, 2000)
        return function () { clearInterval(timer) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [visible, gameId])

      React.useEffect(function () {
        if (!snap || !snap.enabled || !snap.nextAt) return undefined
        var timer = setInterval(function () { setTick(Date.now()) }, 250)
        return function () { clearInterval(timer) }
      }, [snap && snap.enabled, snap && snap.nextAt])

      React.useEffect(function () {
        if (typeof document === 'undefined') return undefined

        function pauseByTyping() {
          if (!enabledRef.current || !gameId || typingStopRef.current) return
          typingStopRef.current = true
          call('stop', { gameId: gameId, reason: 'typing' }).then(function (result) {
            applySnapshot(result)
            setMsg({ kind: 'ok', text: '检测到输入框打字，已暂停自动模式（当前已开始的一轮不会中断）。' })
          }).catch(function () { /* 下次输入可重试 */ }).then(function () {
            typingStopRef.current = false
          })
        }

        function onInput(event) {
          if (!enabledRef.current) return
          var target = event && event.target
          if (!isTypingInComposer(target)) return
          var text = ''
          if ('value' in target && typeof target.value === 'string') text = target.value
          else if (typeof target.innerText === 'string') text = target.innerText
          else if (typeof target.textContent === 'string') text = target.textContent
          if (text.trim()) pauseByTyping()
        }

        function onKeyDown(event) {
          if (!enabledRef.current) return
          if (event && (event.ctrlKey || event.metaKey || event.altKey)) return
          var key = event && event.key
          if (!key || key.length !== 1) return
          var target = event.target
          if (!isTypingInComposer(target)) return
          pauseByTyping()
        }

        document.addEventListener('input', onInput, true)
        document.addEventListener('compositionend', onInput, true)
        document.addEventListener('keydown', onKeyDown, true)
        return function () {
          document.removeEventListener('input', onInput, true)
          document.removeEventListener('compositionend', onInput, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [gameId])

      function readConfig() {
        var delay = Math.trunc(Number(draftDelay))
        var maxT = Math.trunc(Number(draftMax))
        if (!Number.isFinite(delay) || delay < 1 || delay > 600) {
          setMsg({ kind: 'err', text: '间隔需为 1–600 的整数秒。' })
          return null
        }
        if (!Number.isFinite(maxT) || maxT < 0 || maxT > 999) {
          setMsg({ kind: 'err', text: '轮数上限需为 0–999 的整数（0 = 不限）。' })
          return null
        }
        var prompt = String(draftPrompt || '').trim()
        if (!prompt) {
          setMsg({ kind: 'err', text: '自动推进指令不能为空。' })
          return null
        }
        return { delaySec: delay, maxTurns: maxT, prompt: prompt }
      }

      function saveConfig(showMessage) {
        if (!gameId) return Promise.resolve(null)
        var config = readConfig()
        if (!config) return Promise.resolve(null)
        setBusy(true)
        return call('save', { gameId: gameId, delaySec: config.delaySec, maxTurns: config.maxTurns, prompt: config.prompt })
          .then(function (result) {
            applySnapshot(result)
            dirtyRef.current = false
            if (showMessage !== false) setMsg({ kind: 'ok', text: '设置已保存。' })
            return result
          })
          .catch(function (error) {
            setMsg({ kind: 'err', text: String(error && error.message || error) })
            return null
          })
          .then(function (result) { setBusy(false); return result })
      }

      function toggle() {
        if (!gameId || busy) return
        var opened = !(snap && snap.enabled)
        setBusy(true)
        if (opened) {
          var config = readConfig()
          if (!config) { setBusy(false); return }
          call('start', { gameId: gameId, delaySec: config.delaySec, maxTurns: config.maxTurns, prompt: config.prompt })
            .then(function (result) {
              applySnapshot(result)
              dirtyRef.current = false
              setMsg({ kind: 'ok', text: '已开启：将在 ' + config.delaySec + ' 秒后自动推进下一轮。' })
            })
            .catch(function (error) { setMsg({ kind: 'err', text: String(error && error.message || error) }) })
            .then(function () { setBusy(false) })
        } else {
          call('stop', { gameId: gameId, reason: 'manual' })
            .then(function (result) {
              applySnapshot(result)
              setMsg({ kind: 'ok', text: '已停止自动模式。' })
            })
            .catch(function (error) { setMsg({ kind: 'err', text: String(error && error.message || error) }) })
            .then(function () { setBusy(false) })
        }
      }

      function resumeQueue() {
        if (!gameId || busy) return
        setBusy(true)
        call('resume', { gameId: gameId })
          .then(function (result) {
            applySnapshot(result)
            setMsg({ kind: 'ok', text: '已重新排入下一轮自动推进。' })
          })
          .catch(function (error) { setMsg({ kind: 'err', text: String(error && error.message || error) }) })
          .then(function () { setBusy(false) })
      }

      function resetDefaults() {
        if (!gameId || busy) return
        setBusy(true)
        call('reset', { gameId: gameId })
          .then(function (result) {
            applySnapshot(result)
            syncDrafts(result && result.state)
            dirtyRef.current = false
            setMsg({ kind: 'ok', text: '已恢复默认设置并关闭自动模式。' })
          })
          .catch(function (error) { setMsg({ kind: 'err', text: String(error && error.message || error) }) })
          .then(function () { setBusy(false) })
      }

      if (!visible) return null

      if (!gameId) {
        return h('div', { className: 'tam-root' },
          h('div', { className: 'tam-head' },
            h('div', { className: 'tam-title' }, '全自动模式'),
            h('div', { className: 'tam-sub' }, '进入一局酒馆对话后可用。')),
          h('div', { className: 'tam-empty' }, '当前没有绑定会话。请先打开或创建一个游玩对话，再回到此面板。'))
      }

      if (!snap) {
        return h('div', { className: 'tam-root' },
          h('div', { className: 'tam-head' },
            h('div', { className: 'tam-title' }, '全自动模式'),
            h('div', { className: 'tam-sub' }, '读取本局状态中…')),
          h('div', { className: 'tam-empty' }, '正在加载设置…'))
      }

      var enabled = snap.enabled === true
      var turnInfo = snap.turnInfo || {}
      var isBusy = turnInfo.busy === true || snap.sending === true
      var remaining = 0
      if (enabled && snap.nextAt > 0) remaining = Math.max(0, Math.ceil((snap.nextAt - tick) / 1000))
      var statusText = enabled ? (isBusy ? '正在写正文…' : (snap.nextAt > 0 ? remaining + ' 秒后推进' : '已开启（等待排程）')) : '已停止'
      var maxLabel = snap.maxTurns === 0 ? '不限' : String(snap.maxTurns)
      var countLabel = snap.runCount + ' / ' + maxLabel
      var dotClass = 'tam-dot' + (enabled ? (isBusy || snap.nextAt > 0 ? ' on' : ' wait') : '')

      return h('div', { className: 'tam-root' },
        h('div', { className: 'tam-head' },
          h('div', { className: 'tam-title-row' },
            h('span', { className: dotClass }),
            h('span', { className: 'tam-title' }, '全自动模式')),
          h('div', { className: 'tam-sub' }, '移植自 SillyTavern 群聊 Auto Mode：每轮写完后自动续写；输入框一打字就暂停。')),
        h('div', { className: 'tam-badges' },
          h('span', { className: 'tam-badge' + (enabled ? ' on' : '') }, enabled ? '自动中' : '未开启'),
          h('span', { className: 'tam-badge' }, '间隔 ' + snap.delaySec + ' 秒'),
          h('span', { className: 'tam-badge' }, '连续 ' + countLabel + ' 轮')),

        h('div', { className: 'tam-panel' },
          h('div', { className: 'tam-status' },
            h('div', { className: 'tam-stat' },
              h('span', { className: 'tam-stat-k' }, '运行状态'),
              h('span', { className: 'tam-stat-v' }, statusText)),
            h('div', { className: 'tam-stat' },
              h('span', { className: 'tam-stat-k' }, '当前回合'),
              h('span', { className: 'tam-stat-v' }, turnInfo.turn ? '第 ' + turnInfo.turn + ' 轮' + (isBusy ? '（处理中）' : '') : '暂无'))),
          h('button', {
            className: 'tam-btn big ' + (enabled ? 'danger' : 'primary'),
            disabled: busy || !gameId,
            onClick: toggle,
          }, busy ? '处理中…' : (enabled ? '停止全自动模式' : '开启全自动模式')),
          enabled && !snap.nextAt && !snap.sending && !isBusy
            ? h('button', { className: 'tam-btn', disabled: busy, onClick: resumeQueue }, '重新排入下一轮')
            : null,
          h('div', { className: 'tam-note' }, '开启后无需输入，插件会每隔设定秒数自动提交一条「自动推进指令」来触发下一轮正文。若你开始在对话输入框里打字，会自动暂停且不打断已开始的那一轮。')),

        h('div', { className: 'tam-panel' },
          h('div', { className: 'tam-row' },
            h('span', { className: 'tam-label' }, '间隔（秒）'),
            h('input', {
              className: 'tam-input', type: 'number', min: 1, max: 600, step: 1,
              value: draftDelay, disabled: busy,
              onChange: function (e) { dirtyRef.current = true; setDraftDelay(e.target.value) },
            }),
            h('span', { className: 'tam-label', style: { minWidth: '4em' } }, '轮数上限'),
            h('input', {
              className: 'tam-input', type: 'number', min: 0, max: 999, step: 1,
              value: draftMax, disabled: busy,
              onChange: function (e) { dirtyRef.current = true; setDraftMax(e.target.value) },
            })),
          h('div', { className: 'tam-hint' }, '轮数上限 0 = 不限；默认 20 轮，避免不知不觉消耗大量 API。保存设置不会改变开关状态。'),
          h('div', { className: 'tam-row' },
            h('span', { className: 'tam-label' }, '自动推进指令'),
            h('span', { className: 'tam-hint' }, '作为玩家消息提交，建议简短')),
          h('textarea', {
            className: 'tam-textarea', rows: 3, maxLength: 500,
            value: draftPrompt, disabled: busy,
            onChange: function (e) { dirtyRef.current = true; setDraftPrompt(e.target.value) },
          }),
          h('div', { className: 'tam-hint' }, '当前 ' + String(draftPrompt || '').length + ' / 500 字'),
          h('div', { className: 'tam-actions' },
            h('button', { className: 'tam-btn primary', disabled: busy, onClick: function () { saveConfig(true) } }, '保存设置'),
            h('button', { className: 'tam-btn', disabled: busy, onClick: function () { syncDrafts(snap); dirtyRef.current = false; setMsg({ kind: 'ok', text: '已还原为当前生效设置。' }) } }, '还原未保存改动'),
            h('button', { className: 'tam-btn', disabled: busy, onClick: resetDefaults }, '恢复默认并关闭'))),

        snap.stopReason ? h('div', { className: 'tam-note' }, '上次停止原因：' + reasonText(snap.stopReason)) : null,
        snap.lastError ? h('div', { className: 'tam-error' }, '上次错误：' + snap.lastError) : null,
        msg.text ? h('div', { className: 'tam-msg ' + msg.kind }, msg.text) : null,
        h('div', { className: 'tam-divider' }),
        h('div', { className: 'tam-note' }, '与原版差异：SillyTavern 的 Auto Mode 用于群聊多角色轮流发言；DSHT 没有群成员回复顺序模型，因此本插件把它实现为「按间隔自动续写」。另外 DSHT 插件 API 要求玩家输入非空，所以每轮会留下一条可自定义的自动推进指令。'))
    }

    exports.apply = function (ctx) {
      ctx.effect(function () {
        var ui = ctx.tavernUi
        if (!ui || typeof ui.registerPanel !== 'function') return
        return ui.registerPanel({
          id: 'auto-mode',
          title: '全自动模式',
          render: function (props) { return h(Panel, { ui: ui, gameId: props.gameId, visible: props.visible }) },
        })
      }, 'dsh-tavern-auto-mode.panel')
    }

    module.exports.inject = ['tavernUi']

    return module.exports
  },
})