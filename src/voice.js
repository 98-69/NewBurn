/* voice.js — 指令与语音模块（阶段 1 stub）
 * 契约：docs/contracts.md
 * 阶段 1 目标：五个方法可调用、行为可观察；音频先用日志模拟。
 */
(function (global) {
  'use strict';

  var state = {
    prompts: {},
    order: [],
    current: null,
    lastPlayedAt: {},
    firstTriggeredAt: {},
    unlocked: false
  };

  function nowSec() { return Date.now() / 1000; }
  function log() {
    console.log.apply(console, ['[voice]'].concat(Array.prototype.slice.call(arguments)));
  }
  function emit(name, detail) {
    try { global.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }

  function init(prompts) {
    state.prompts = {};
    state.order = [];
    (prompts || []).forEach(function (p) {
      if (!p || !p.id) return;
      state.prompts[p.id] = p;
      state.order.push(p.id);
    });
    log('init', state.order.length, 'prompts');
    return state.order.length;
  }

  function preload(callback) {
    // TODO(阶段4): 预加载 assets/audio/*.mp3，缓存 HTMLAudioElement
    log('preload: stub，跳过真实音频加载');
    if (typeof callback === 'function') callback();
    return Promise.resolve();
  }

  function unlock() {
    // TODO(阶段4): 播放一段静音，解锁浏览器自动播放策略
    state.unlocked = true;
    log('unlock: 已标记音频可播');
    return true;
  }

  function stop(reason) {
    if (!state.current) return;
    log('stop:', state.current.id, reason || '');
    // TODO(阶段4): state.current.el.pause(); currentTime = 0
    state.current = null;
    emit('voice:stop', { reason: reason || '' });
  }

  function speak(promptId, opts) {
    opts = opts || {};
    var p = state.prompts[promptId];
    if (!p) {
      console.warn('[voice] 未知 promptId:', promptId);
      emit('voice:degraded', { promptId: promptId, reason: 'unknown-prompt' });
      return false;
    }

    var t = nowSec();

    if (!opts.force) {
      var last = state.lastPlayedAt[promptId] || 0;
      if (last && (t - last) < (p.repeatSec || 0)) {
        log('skip 重复:', promptId);
        return false;
      }
      var first = state.firstTriggeredAt[promptId] || 0;
      if (first && p.expireSec && (t - first) > p.expireSec) {
        log('skip 过期:', promptId);
        return false;
      }
      if (state.current && state.current.priority >= (p.priority || 0)) {
        log('skip 被更高优先级占用:', state.current.id);
        return false;
      }
    }

    stop('new-prompt');

    if (!state.firstTriggeredAt[promptId]) state.firstTriggeredAt[promptId] = t;
    state.lastPlayedAt[promptId] = t;
    state.current = { id: promptId, priority: p.priority || 0, text: p.text || '' };

    log('speak:', promptId, '|', p.text, '| priority', p.priority);
    emit('voice:play', { promptId: promptId, priority: p.priority, text: p.text });

    // TODO(阶段4): 真实播放；失败时 emit('voice:degraded') 让前端退字幕+闪烁
    var durationMs = Math.min(6000, 400 + (p.text || '').length * 220);
    setTimeout(function () {
      if (state.current && state.current.id === promptId) {
        state.current = null;
        emit('voice:end', { promptId: promptId });
      }
    }, durationMs);

    return true;
  }

  function resetState() {
    state.current = null;
    state.lastPlayedAt = {};
    state.firstTriggeredAt = {};
    log('reset');
  }

  global.VoicePrompt = {
    init: init,
    preload: preload,
    unlock: unlock,
    speak: speak,
    stop: stop,
    resetState: resetState,
    _state: state
  };
})(window);