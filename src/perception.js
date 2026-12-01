/* perception.js — 感知与模型模块（阶段 1 stub）
 * 契约：docs/perception-contract.md
 * 阶段 1 目标：不接模型也能返回合法 PerceptionResult；rule / model / fallback 三模式可切换。
 * 模型（TensorFlow.js）留到阶段 3 接入，这里只把接口和降级路径定好。
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    tempWarn: 240,          // °C，油温报警线
    smokeWarn: 3.0,         // 烟雾传感器报警线
    smokeDense: 5.0,        // 浓烟线
    flameSmallMaxCm: 10,    // 以下按火焰高度分 4 档
    flameMediumMaxCm: 20,
    flameLargeCm: 30,       // 撤离线
    confMin: 0.50,          // 低于此值 → uncertain
    confConfirm: 0.70       // 进 CONFIRM / EVAC 的门槛（由 state.js 使用）
  };

  var state = {
    mode: 'rule',           // 'rule' | 'model'
    ready: false,
    opts: {},
    model: null,
    modelError: null,
    lastResult: null
  };

  function nowMs() {
    return (global.performance && global.performance.now)
      ? global.performance.now()
      : Date.now();
  }

  function log() {
    console.log.apply(console, ['[perception]'].concat([].slice.call(arguments)));
  }

  function emit(name, detail) {
    try {
      global.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (e) { /* 老浏览器忽略 */ }
  }

  function num(v, dflt) {
    var n = Number(v);
    return isFinite(n) ? n : dflt;
  }

  function merge(base, extra) {
    var out = {}, k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    return out;
  }

  function result(label, confidence, source, reason) {
    return {
      label: label,
      confidence: confidence,
      source: source,
      reason: reason,
      latencyMs: 0
    };
  }

  /* ---------- 生命周期 ---------- */

  function init(opts) {
    state.opts = merge(DEFAULTS, opts || {});
    state.ready = true;
    state.lastResult = null;
    log('init', 'mode=' + state.mode, state.opts);
    emit('perception:ready', { mode: state.mode });
    return true;
  }

  function resetState() {
    state.lastResult = null;
    log('reset');
  }

  /* ---------- 模式 ---------- */

  function setMode(mode) {
    if (mode !== 'model' && mode !== 'rule') return false;
    state.mode = mode;
    log('setMode', mode);
    emit('perception:mode', { mode: mode });
    return true;
  }

  function getMode() {
    return state.mode;
  }

  /* ---------- 模型加载（阶段 3 用） ---------- */

  function loadModel(url) {
    return new Promise(function (resolve, reject) {
      if (!global.tf) {
        state.modelError = 'tfjs-not-loaded';
        emit('perception:degraded', { reason: state.modelError });
        reject(new Error(state.modelError));
        return;
      }
      global.tf.loadLayersModel(url).then(function (m) {
        state.model = m;
        state.modelError = null;
        log('model ready:', url);
        emit('perception:model-ready', { url: url });
        resolve(m);
      }).catch(function (e) {
        state.model = null;
        state.modelError = (e && e.message) ? e.message : String(e);
        log('model load failed:', state.modelError);
        emit('perception:degraded', { reason: state.modelError });
        reject(e);
      });
    });
  }

  /* ---------- 推理 ---------- */

  function predict(frame) {
    if (!state.ready) init();

    var t0 = nowMs();
    var res;

    if (state.mode === 'model') {
      if (!state.model) {
        res = rulePredict(frame);
        res.source = 'fallback';
        res.reason = 'model-not-loaded | ' + res.reason;
      } else {
        try {
          res = modelPredict(frame);
        } catch (e) {
          res = rulePredict(frame);
          res.source = 'fallback';
          res.reason = 'model-error: ' + ((e && e.message) || e) + ' | ' + res.reason;
        }
      }
    } else {
      res = rulePredict(frame);
      res.source = 'rule';
    }

    res.latencyMs = Math.round((nowMs() - t0) * 100) / 100;
    state.lastResult = res;
    emit('perception:result', res);
    return res;
  }

  function rulePredict(frame) {
    var s = (frame && frame.sensors) || {};
    var o = state.opts;

    var temp = num(s.temp, NaN);
    var smoke = num(s.smoke, NaN);
    var height = num(s.flame_height_cm, 0);

    // 传感器缺数据：明确说不确定，不要假装正常
    if (!isFinite(temp) || !isFinite(smoke)) {
      return result('uncertain', 0.2, 'rule', 'sensors-missing');
    }

    if (height > 0) {
      if (height >= o.flameLargeCm) {
        return result('flame_large', 0.95, 'rule', 'flame_height=' + height + 'cm');
      }
      if (height >= o.flameMediumMaxCm) {
        return result('flame_spreading', 0.88, 'rule', 'flame_height=' + height + 'cm');
      }
      if (height >= o.flameSmallMaxCm) {
        return result('flame_medium', 0.82, 'rule', 'flame_height=' + height + 'cm');
      }
      return result('flame_small', 0.76, 'rule', 'flame_height=' + height + 'cm');
    }

    if (smoke >= o.smokeDense) {
      return result('smoke_dense', 0.78, 'rule', 'smoke=' + smoke);
    }
    if (smoke >= o.smokeWarn && temp >= o.tempWarn) {
      return result('smoke_thin', 0.72, 'rule', 'smoke=' + smoke + ',temp=' + temp);
    }
    if (smoke >= o.smokeWarn) {
      return result('smoke_thin', 0.58, 'rule', 'smoke=' + smoke);
    }

    return result('none', 0.85, 'rule', 'temp=' + temp + ',smoke=' + smoke);
  }

  function modelPredict(frame) {
    if (!frame || !frame.image) throw new Error('no-image');
    // TODO(阶段 3)：tf 模型推理 → 4 类（none/smoke/steam/flame）
    //               再用火焰像素面积合成 flame_small/large，见契约第 6.3 节
    throw new Error('model-predict-not-implemented');
  }

  global.Perception = {
    init: init,
    predict: predict,
    setMode: setMode,
    getMode: getMode,
    loadModel: loadModel,
    resetState: resetState,
    getLast: function () { return state.lastResult; },
    _state: state
  };
})(window);
