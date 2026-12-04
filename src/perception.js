/* perception.js — 感知与模型模块
 * 契约：docs/perception-contract.md
 * 模式：rule（规则版，不依赖模型）/ model（Teachable Machine 导出的 TF.js 模型）/ fallback
 * 模型文件：data/perception/model/tm/{model.json, weights.bin, metadata.json}
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    tempWarn: 240,          // °C
    smokeWarn: 3.0,
    smokeDense: 5.0,
    flameSmallMaxCm: 10,
    flameMediumMaxCm: 20,
    flameLargeCm: 30,
    confMin: 0.50,
    confConfirm: 0.70,
    modelUrl: 'data/perception/model/tm/model.json',
    imageSize: 224
  };

  var state = {
    mode: 'rule',
    ready: false,
    opts: {},
    model: null,
    labels: [],
    modelError: null,
    lastResult: null
  };

  function nowMs() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }
  function log() { console.log.apply(console, ['[perception]'].concat([].slice.call(arguments))); }
  function emit(name, detail) {
    try { global.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {}
  }
  function num(v, dflt) { var n = Number(v); return isFinite(n) ? n : dflt; }
  function merge(a, b) {
    var o = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k];
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k];
    return o;
  }
  function result(label, confidence, source, reason) {
    return { label: label, confidence: confidence, source: source, reason: reason, latencyMs: 0 };
  }

  /* ---------- 生命周期 ---------- */

  function init(opts) {
    state.opts = merge(DEFAULTS, opts || {});
    state.ready = true;
    state.lastResult = null;
    log('init', 'mode=' + state.mode);
    emit('perception:ready', { mode: state.mode });
    return true;
  }

  function resetState() {
    state.lastResult = null;
    log('reset');
  }

  function setMode(mode) {
    if (mode !== 'model' && mode !== 'rule') return false;
    state.mode = mode;
    log('setMode', mode);
    emit('perception:mode', { mode: mode });
    return true;
  }
  function getMode() { return state.mode; }

  /* ---------- 模型加载 ---------- */

  function loadModel(url) {
    url = url || state.opts.modelUrl;
    if (!global.tf) {
      state.modelError = 'tfjs-not-loaded';
      emit('perception:degraded', { reason: state.modelError });
      return Promise.reject(new Error(state.modelError));
    }
    var base = url.replace(/model\.json$/, '');
    return Promise.all([
      global.tf.loadLayersModel(url),
      fetch(base + 'metadata.json').then(function (r) { return r.json(); })
    ]).then(function (res) {
      state.model = res[0];
      state.labels = (res[1] && res[1].labels) || [];
      state.modelError = null;
      log('model ready:', url, 'labels=', state.labels.join(','));
      emit('perception:model-ready', { url: url, labels: state.labels });
      return state.model;
    }).catch(function (e) {
      state.model = null;
      state.modelError = (e && e.message) ? e.message : String(e);
      log('model load failed:', state.modelError);
      emit('perception:degraded', { reason: state.modelError });
      throw e;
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

  /* ---------- 规则版 ---------- */

  function rulePredict(frame) {
    var s = (frame && frame.sensors) || {};
    var o = state.opts;
    var temp = num(s.temp, NaN);
    var smoke = num(s.smoke, NaN);
    var height = num(s.flame_height_cm, 0);

    if (!isFinite(temp) || !isFinite(smoke)) {
      return result('uncertain', 0.2, 'rule', 'sensors-missing');
    }
    if (height > 0) {
      if (height >= o.flameLargeCm) return result('flame_large', 0.95, 'rule', 'flame_height=' + height + 'cm');
      if (height >= o.flameMediumMaxCm) return result('flame_spreading', 0.88, 'rule', 'flame_height=' + height + 'cm');
      if (height >= o.flameSmallMaxCm) return result('flame_medium', 0.82, 'rule', 'flame_height=' + height + 'cm');
      return result('flame_small', 0.76, 'rule', 'flame_height=' + height + 'cm');
    }
    if (smoke >= o.smokeDense) return result('smoke_dense', 0.78, 'rule', 'smoke=' + smoke);
    if (smoke >= o.smokeWarn && temp >= o.tempWarn) return result('smoke_thin', 0.72, 'rule', 'smoke=' + smoke + ',temp=' + temp);
    if (smoke >= o.smokeWarn) return result('smoke_thin', 0.58, 'rule', 'smoke=' + smoke);
    return result('none', 0.85, 'rule', 'temp=' + temp + ',smoke=' + smoke);
  }

  /* ---------- 模型版 ---------- */

  function modelPredict(frame) {
    if (!frame || !frame.image) throw new Error('no-image');
    var o = state.opts;
    var size = o.imageSize;

    var out = global.tf.tidy(function () {
      var raw = global.tf.browser.fromPixels(frame.image);           // [h,w,3] int32
      raw = global.tf.image.resizeBilinear(raw, [size, size]);
      var input = raw.toFloat().div(127.5).sub(1).expandDims(0);      // [-1,1]
      var logits = state.model.predict(input);                        // [1,N]
      var probs = logits.dataSync();
      return { probs: Array.prototype.slice.call(probs), area: flameArea(raw) };
    });

    var labels = state.labels;
    var best = 0;
    for (var i = 1; i < out.probs.length; i++) if (out.probs[i] > out.probs[best]) best = i;

    var cls = labels[best] || 'none';
    var conf = out.probs[best];
    var label = cls;

    if (cls === 'flame') {
      label = flameLevel(out.area);
    } else if (cls === 'smoke') {
      // TODO(阶段3)：浓/薄需要单独的烟雾密度估计，当前统一按薄烟处理，
      // 只用于 WARNING，不影响状态机升级
      label = 'smoke_thin';
    } else if (cls === 'steam') {
      label = 'steam';
    } else {
      label = 'none';
    }

    if (conf < o.confMin) {
      return result('uncertain', conf, 'model', cls + ' 置信度 ' + (conf * 100).toFixed(0) + '%');
    }
    return result(label, conf, 'model', cls + ' ' + (conf * 100).toFixed(0) + '%' + (cls === 'flame' ? ' area=' + (out.area * 100).toFixed(0) + '%' : ''));
  }

  /* 火焰/烟雾占比：橙黄像素 / 画面 */
  function flameArea(t) {
    var data = t.dataSync();
    var n = data.length / 3;
    var hit = 0;
    for (var i = 0; i < data.length; i += 3) {
      var r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 200 && g > 80 && b < 110 && (r - b) > 80) hit++;
    }
    return hit / n;
  }

  function flameLevel(area) {
    if (area >= 0.30) return 'flame_large';
    if (area >= 0.20) return 'flame_spreading';
    if (area >= 0.10) return 'flame_medium';
    return 'flame_small';
  }

  global.Perception = {
    init: init,
    predict: predict,
    setMode: setMode,
    getMode: getMode,
    loadModel: loadModel,
    resetState: resetState,
    getLast: function () { return state.lastResult; },
    getLabels: function () { return state.labels.slice(); },
    _state: state
  };
})(window);
