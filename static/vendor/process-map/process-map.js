var Xa = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function Pg(e) {
  return e && e.__esModule && Object.prototype.hasOwnProperty.call(e, "default") ? e.default : e;
}
var Ic = { exports: {} }, Ye = {};
/**
 * @license React
 * react.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var q0;
function sj() {
  if (q0) return Ye;
  q0 = 1;
  var e = Symbol.for("react.element"), n = Symbol.for("react.portal"), i = Symbol.for("react.fragment"), o = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), u = Symbol.for("react.provider"), l = Symbol.for("react.context"), c = Symbol.for("react.forward_ref"), d = Symbol.for("react.suspense"), h = Symbol.for("react.memo"), p = Symbol.for("react.lazy"), m = Symbol.iterator;
  function g(P) {
    return P === null || typeof P != "object" ? null : (P = m && P[m] || P["@@iterator"], typeof P == "function" ? P : null);
  }
  var y = { isMounted: function() {
    return !1;
  }, enqueueForceUpdate: function() {
  }, enqueueReplaceState: function() {
  }, enqueueSetState: function() {
  } }, w = Object.assign, C = {};
  function b(P, U, fe) {
    this.props = P, this.context = U, this.refs = C, this.updater = fe || y;
  }
  b.prototype.isReactComponent = {}, b.prototype.setState = function(P, U) {
    if (typeof P != "object" && typeof P != "function" && P != null) throw Error("setState(...): takes an object of state variables to update or a function which returns an object of state variables.");
    this.updater.enqueueSetState(this, P, U, "setState");
  }, b.prototype.forceUpdate = function(P) {
    this.updater.enqueueForceUpdate(this, P, "forceUpdate");
  };
  function S() {
  }
  S.prototype = b.prototype;
  function N(P, U, fe) {
    this.props = P, this.context = U, this.refs = C, this.updater = fe || y;
  }
  var E = N.prototype = new S();
  E.constructor = N, w(E, b.prototype), E.isPureReactComponent = !0;
  var k = Array.isArray, R = Object.prototype.hasOwnProperty, M = { current: null }, I = { key: !0, ref: !0, __self: !0, __source: !0 };
  function q(P, U, fe) {
    var $, Z = {}, te = null, se = null;
    if (U != null) for ($ in U.ref !== void 0 && (se = U.ref), U.key !== void 0 && (te = "" + U.key), U) R.call(U, $) && !I.hasOwnProperty($) && (Z[$] = U[$]);
    var Y = arguments.length - 2;
    if (Y === 1) Z.children = fe;
    else if (1 < Y) {
      for (var le = Array(Y), ne = 0; ne < Y; ne++) le[ne] = arguments[ne + 2];
      Z.children = le;
    }
    if (P && P.defaultProps) for ($ in Y = P.defaultProps, Y) Z[$] === void 0 && (Z[$] = Y[$]);
    return { $$typeof: e, type: P, key: te, ref: se, props: Z, _owner: M.current };
  }
  function A(P, U) {
    return { $$typeof: e, type: P.type, key: U, ref: P.ref, props: P.props, _owner: P._owner };
  }
  function G(P) {
    return typeof P == "object" && P !== null && P.$$typeof === e;
  }
  function z(P) {
    var U = { "=": "=0", ":": "=2" };
    return "$" + P.replace(/[=:]/g, function(fe) {
      return U[fe];
    });
  }
  var ee = /\/+/g;
  function B(P, U) {
    return typeof P == "object" && P !== null && P.key != null ? z("" + P.key) : U.toString(36);
  }
  function T(P, U, fe, $, Z) {
    var te = typeof P;
    (te === "undefined" || te === "boolean") && (P = null);
    var se = !1;
    if (P === null) se = !0;
    else switch (te) {
      case "string":
      case "number":
        se = !0;
        break;
      case "object":
        switch (P.$$typeof) {
          case e:
          case n:
            se = !0;
        }
    }
    if (se) return se = P, Z = Z(se), P = $ === "" ? "." + B(se, 0) : $, k(Z) ? (fe = "", P != null && (fe = P.replace(ee, "$&/") + "/"), T(Z, U, fe, "", function(ne) {
      return ne;
    })) : Z != null && (G(Z) && (Z = A(Z, fe + (!Z.key || se && se.key === Z.key ? "" : ("" + Z.key).replace(ee, "$&/") + "/") + P)), U.push(Z)), 1;
    if (se = 0, $ = $ === "" ? "." : $ + ":", k(P)) for (var Y = 0; Y < P.length; Y++) {
      te = P[Y];
      var le = $ + B(te, Y);
      se += T(te, U, fe, le, Z);
    }
    else if (le = g(P), typeof le == "function") for (P = le.call(P), Y = 0; !(te = P.next()).done; ) te = te.value, le = $ + B(te, Y++), se += T(te, U, fe, le, Z);
    else if (te === "object") throw U = String(P), Error("Objects are not valid as a React child (found: " + (U === "[object Object]" ? "object with keys {" + Object.keys(P).join(", ") + "}" : U) + "). If you meant to render a collection of children, use an array instead.");
    return se;
  }
  function H(P, U, fe) {
    if (P == null) return P;
    var $ = [], Z = 0;
    return T(P, $, "", "", function(te) {
      return U.call(fe, te, Z++);
    }), $;
  }
  function W(P) {
    if (P._status === -1) {
      var U = P._result;
      U = U(), U.then(function(fe) {
        (P._status === 0 || P._status === -1) && (P._status = 1, P._result = fe);
      }, function(fe) {
        (P._status === 0 || P._status === -1) && (P._status = 2, P._result = fe);
      }), P._status === -1 && (P._status = 0, P._result = U);
    }
    if (P._status === 1) return P._result.default;
    throw P._result;
  }
  var J = { current: null }, D = { transition: null }, F = { ReactCurrentDispatcher: J, ReactCurrentBatchConfig: D, ReactCurrentOwner: M };
  function X() {
    throw Error("act(...) is not supported in production builds of React.");
  }
  return Ye.Children = { map: H, forEach: function(P, U, fe) {
    H(P, function() {
      U.apply(this, arguments);
    }, fe);
  }, count: function(P) {
    var U = 0;
    return H(P, function() {
      U++;
    }), U;
  }, toArray: function(P) {
    return H(P, function(U) {
      return U;
    }) || [];
  }, only: function(P) {
    if (!G(P)) throw Error("React.Children.only expected to receive a single React element child.");
    return P;
  } }, Ye.Component = b, Ye.Fragment = i, Ye.Profiler = s, Ye.PureComponent = N, Ye.StrictMode = o, Ye.Suspense = d, Ye.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = F, Ye.act = X, Ye.cloneElement = function(P, U, fe) {
    if (P == null) throw Error("React.cloneElement(...): The argument must be a React element, but you passed " + P + ".");
    var $ = w({}, P.props), Z = P.key, te = P.ref, se = P._owner;
    if (U != null) {
      if (U.ref !== void 0 && (te = U.ref, se = M.current), U.key !== void 0 && (Z = "" + U.key), P.type && P.type.defaultProps) var Y = P.type.defaultProps;
      for (le in U) R.call(U, le) && !I.hasOwnProperty(le) && ($[le] = U[le] === void 0 && Y !== void 0 ? Y[le] : U[le]);
    }
    var le = arguments.length - 2;
    if (le === 1) $.children = fe;
    else if (1 < le) {
      Y = Array(le);
      for (var ne = 0; ne < le; ne++) Y[ne] = arguments[ne + 2];
      $.children = Y;
    }
    return { $$typeof: e, type: P.type, key: Z, ref: te, props: $, _owner: se };
  }, Ye.createContext = function(P) {
    return P = { $$typeof: l, _currentValue: P, _currentValue2: P, _threadCount: 0, Provider: null, Consumer: null, _defaultValue: null, _globalName: null }, P.Provider = { $$typeof: u, _context: P }, P.Consumer = P;
  }, Ye.createElement = q, Ye.createFactory = function(P) {
    var U = q.bind(null, P);
    return U.type = P, U;
  }, Ye.createRef = function() {
    return { current: null };
  }, Ye.forwardRef = function(P) {
    return { $$typeof: c, render: P };
  }, Ye.isValidElement = G, Ye.lazy = function(P) {
    return { $$typeof: p, _payload: { _status: -1, _result: P }, _init: W };
  }, Ye.memo = function(P, U) {
    return { $$typeof: h, type: P, compare: U === void 0 ? null : U };
  }, Ye.startTransition = function(P) {
    var U = D.transition;
    D.transition = {};
    try {
      P();
    } finally {
      D.transition = U;
    }
  }, Ye.unstable_act = X, Ye.useCallback = function(P, U) {
    return J.current.useCallback(P, U);
  }, Ye.useContext = function(P) {
    return J.current.useContext(P);
  }, Ye.useDebugValue = function() {
  }, Ye.useDeferredValue = function(P) {
    return J.current.useDeferredValue(P);
  }, Ye.useEffect = function(P, U) {
    return J.current.useEffect(P, U);
  }, Ye.useId = function() {
    return J.current.useId();
  }, Ye.useImperativeHandle = function(P, U, fe) {
    return J.current.useImperativeHandle(P, U, fe);
  }, Ye.useInsertionEffect = function(P, U) {
    return J.current.useInsertionEffect(P, U);
  }, Ye.useLayoutEffect = function(P, U) {
    return J.current.useLayoutEffect(P, U);
  }, Ye.useMemo = function(P, U) {
    return J.current.useMemo(P, U);
  }, Ye.useReducer = function(P, U, fe) {
    return J.current.useReducer(P, U, fe);
  }, Ye.useRef = function(P) {
    return J.current.useRef(P);
  }, Ye.useState = function(P) {
    return J.current.useState(P);
  }, Ye.useSyncExternalStore = function(P, U, fe) {
    return J.current.useSyncExternalStore(P, U, fe);
  }, Ye.useTransition = function() {
    return J.current.useTransition();
  }, Ye.version = "18.3.1", Ye;
}
var O0;
function Os() {
  return O0 || (O0 = 1, Ic.exports = sj()), Ic.exports;
}
var K = Os();
const RE = /* @__PURE__ */ Pg(K);
var Ka = {}, Pc = { exports: {} }, Cn = {}, Ac = { exports: {} }, Lc = {};
/**
 * @license React
 * scheduler.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var $0;
function aj() {
  return $0 || ($0 = 1, (function(e) {
    function n(D, F) {
      var X = D.length;
      D.push(F);
      e: for (; 0 < X; ) {
        var P = X - 1 >>> 1, U = D[P];
        if (0 < s(U, F)) D[P] = F, D[X] = U, X = P;
        else break e;
      }
    }
    function i(D) {
      return D.length === 0 ? null : D[0];
    }
    function o(D) {
      if (D.length === 0) return null;
      var F = D[0], X = D.pop();
      if (X !== F) {
        D[0] = X;
        e: for (var P = 0, U = D.length, fe = U >>> 1; P < fe; ) {
          var $ = 2 * (P + 1) - 1, Z = D[$], te = $ + 1, se = D[te];
          if (0 > s(Z, X)) te < U && 0 > s(se, Z) ? (D[P] = se, D[te] = X, P = te) : (D[P] = Z, D[$] = X, P = $);
          else if (te < U && 0 > s(se, X)) D[P] = se, D[te] = X, P = te;
          else break e;
        }
      }
      return F;
    }
    function s(D, F) {
      var X = D.sortIndex - F.sortIndex;
      return X !== 0 ? X : D.id - F.id;
    }
    if (typeof performance == "object" && typeof performance.now == "function") {
      var u = performance;
      e.unstable_now = function() {
        return u.now();
      };
    } else {
      var l = Date, c = l.now();
      e.unstable_now = function() {
        return l.now() - c;
      };
    }
    var d = [], h = [], p = 1, m = null, g = 3, y = !1, w = !1, C = !1, b = typeof setTimeout == "function" ? setTimeout : null, S = typeof clearTimeout == "function" ? clearTimeout : null, N = typeof setImmediate < "u" ? setImmediate : null;
    typeof navigator < "u" && navigator.scheduling !== void 0 && navigator.scheduling.isInputPending !== void 0 && navigator.scheduling.isInputPending.bind(navigator.scheduling);
    function E(D) {
      for (var F = i(h); F !== null; ) {
        if (F.callback === null) o(h);
        else if (F.startTime <= D) o(h), F.sortIndex = F.expirationTime, n(d, F);
        else break;
        F = i(h);
      }
    }
    function k(D) {
      if (C = !1, E(D), !w) if (i(d) !== null) w = !0, W(R);
      else {
        var F = i(h);
        F !== null && J(k, F.startTime - D);
      }
    }
    function R(D, F) {
      w = !1, C && (C = !1, S(q), q = -1), y = !0;
      var X = g;
      try {
        for (E(F), m = i(d); m !== null && (!(m.expirationTime > F) || D && !z()); ) {
          var P = m.callback;
          if (typeof P == "function") {
            m.callback = null, g = m.priorityLevel;
            var U = P(m.expirationTime <= F);
            F = e.unstable_now(), typeof U == "function" ? m.callback = U : m === i(d) && o(d), E(F);
          } else o(d);
          m = i(d);
        }
        if (m !== null) var fe = !0;
        else {
          var $ = i(h);
          $ !== null && J(k, $.startTime - F), fe = !1;
        }
        return fe;
      } finally {
        m = null, g = X, y = !1;
      }
    }
    var M = !1, I = null, q = -1, A = 5, G = -1;
    function z() {
      return !(e.unstable_now() - G < A);
    }
    function ee() {
      if (I !== null) {
        var D = e.unstable_now();
        G = D;
        var F = !0;
        try {
          F = I(!0, D);
        } finally {
          F ? B() : (M = !1, I = null);
        }
      } else M = !1;
    }
    var B;
    if (typeof N == "function") B = function() {
      N(ee);
    };
    else if (typeof MessageChannel < "u") {
      var T = new MessageChannel(), H = T.port2;
      T.port1.onmessage = ee, B = function() {
        H.postMessage(null);
      };
    } else B = function() {
      b(ee, 0);
    };
    function W(D) {
      I = D, M || (M = !0, B());
    }
    function J(D, F) {
      q = b(function() {
        D(e.unstable_now());
      }, F);
    }
    e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(D) {
      D.callback = null;
    }, e.unstable_continueExecution = function() {
      w || y || (w = !0, W(R));
    }, e.unstable_forceFrameRate = function(D) {
      0 > D || 125 < D ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported") : A = 0 < D ? Math.floor(1e3 / D) : 5;
    }, e.unstable_getCurrentPriorityLevel = function() {
      return g;
    }, e.unstable_getFirstCallbackNode = function() {
      return i(d);
    }, e.unstable_next = function(D) {
      switch (g) {
        case 1:
        case 2:
        case 3:
          var F = 3;
          break;
        default:
          F = g;
      }
      var X = g;
      g = F;
      try {
        return D();
      } finally {
        g = X;
      }
    }, e.unstable_pauseExecution = function() {
    }, e.unstable_requestPaint = function() {
    }, e.unstable_runWithPriority = function(D, F) {
      switch (D) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          D = 3;
      }
      var X = g;
      g = D;
      try {
        return F();
      } finally {
        g = X;
      }
    }, e.unstable_scheduleCallback = function(D, F, X) {
      var P = e.unstable_now();
      switch (typeof X == "object" && X !== null ? (X = X.delay, X = typeof X == "number" && 0 < X ? P + X : P) : X = P, D) {
        case 1:
          var U = -1;
          break;
        case 2:
          U = 250;
          break;
        case 5:
          U = 1073741823;
          break;
        case 4:
          U = 1e4;
          break;
        default:
          U = 5e3;
      }
      return U = X + U, D = { id: p++, callback: F, priorityLevel: D, startTime: X, expirationTime: U, sortIndex: -1 }, X > P ? (D.sortIndex = X, n(h, D), i(d) === null && D === i(h) && (C ? (S(q), q = -1) : C = !0, J(k, X - P))) : (D.sortIndex = U, n(d, D), w || y || (w = !0, W(R))), D;
    }, e.unstable_shouldYield = z, e.unstable_wrapCallback = function(D) {
      var F = g;
      return function() {
        var X = g;
        g = F;
        try {
          return D.apply(this, arguments);
        } finally {
          g = X;
        }
      };
    };
  })(Lc)), Lc;
}
var D0;
function uj() {
  return D0 || (D0 = 1, Ac.exports = aj()), Ac.exports;
}
/**
 * @license React
 * react-dom.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var z0;
function lj() {
  if (z0) return Cn;
  z0 = 1;
  var e = Os(), n = uj();
  function i(t) {
    for (var r = "https://reactjs.org/docs/error-decoder.html?invariant=" + t, a = 1; a < arguments.length; a++) r += "&args[]=" + encodeURIComponent(arguments[a]);
    return "Minified React error #" + t + "; visit " + r + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  var o = /* @__PURE__ */ new Set(), s = {};
  function u(t, r) {
    l(t, r), l(t + "Capture", r);
  }
  function l(t, r) {
    for (s[t] = r, t = 0; t < r.length; t++) o.add(r[t]);
  }
  var c = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), d = Object.prototype.hasOwnProperty, h = /^[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD][:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\-.0-9\u00B7\u0300-\u036F\u203F-\u2040]*$/, p = {}, m = {};
  function g(t) {
    return d.call(m, t) ? !0 : d.call(p, t) ? !1 : h.test(t) ? m[t] = !0 : (p[t] = !0, !1);
  }
  function y(t, r, a, f) {
    if (a !== null && a.type === 0) return !1;
    switch (typeof r) {
      case "function":
      case "symbol":
        return !0;
      case "boolean":
        return f ? !1 : a !== null ? !a.acceptsBooleans : (t = t.toLowerCase().slice(0, 5), t !== "data-" && t !== "aria-");
      default:
        return !1;
    }
  }
  function w(t, r, a, f) {
    if (r === null || typeof r > "u" || y(t, r, a, f)) return !0;
    if (f) return !1;
    if (a !== null) switch (a.type) {
      case 3:
        return !r;
      case 4:
        return r === !1;
      case 5:
        return isNaN(r);
      case 6:
        return isNaN(r) || 1 > r;
    }
    return !1;
  }
  function C(t, r, a, f, v, x, j) {
    this.acceptsBooleans = r === 2 || r === 3 || r === 4, this.attributeName = f, this.attributeNamespace = v, this.mustUseProperty = a, this.propertyName = t, this.type = r, this.sanitizeURL = x, this.removeEmptyString = j;
  }
  var b = {};
  "children dangerouslySetInnerHTML defaultValue defaultChecked innerHTML suppressContentEditableWarning suppressHydrationWarning style".split(" ").forEach(function(t) {
    b[t] = new C(t, 0, !1, t, null, !1, !1);
  }), [["acceptCharset", "accept-charset"], ["className", "class"], ["htmlFor", "for"], ["httpEquiv", "http-equiv"]].forEach(function(t) {
    var r = t[0];
    b[r] = new C(r, 1, !1, t[1], null, !1, !1);
  }), ["contentEditable", "draggable", "spellCheck", "value"].forEach(function(t) {
    b[t] = new C(t, 2, !1, t.toLowerCase(), null, !1, !1);
  }), ["autoReverse", "externalResourcesRequired", "focusable", "preserveAlpha"].forEach(function(t) {
    b[t] = new C(t, 2, !1, t, null, !1, !1);
  }), "allowFullScreen async autoFocus autoPlay controls default defer disabled disablePictureInPicture disableRemotePlayback formNoValidate hidden loop noModule noValidate open playsInline readOnly required reversed scoped seamless itemScope".split(" ").forEach(function(t) {
    b[t] = new C(t, 3, !1, t.toLowerCase(), null, !1, !1);
  }), ["checked", "multiple", "muted", "selected"].forEach(function(t) {
    b[t] = new C(t, 3, !0, t, null, !1, !1);
  }), ["capture", "download"].forEach(function(t) {
    b[t] = new C(t, 4, !1, t, null, !1, !1);
  }), ["cols", "rows", "size", "span"].forEach(function(t) {
    b[t] = new C(t, 6, !1, t, null, !1, !1);
  }), ["rowSpan", "start"].forEach(function(t) {
    b[t] = new C(t, 5, !1, t.toLowerCase(), null, !1, !1);
  });
  var S = /[\-:]([a-z])/g;
  function N(t) {
    return t[1].toUpperCase();
  }
  "accent-height alignment-baseline arabic-form baseline-shift cap-height clip-path clip-rule color-interpolation color-interpolation-filters color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule flood-color flood-opacity font-family font-size font-size-adjust font-stretch font-style font-variant font-weight glyph-name glyph-orientation-horizontal glyph-orientation-vertical horiz-adv-x horiz-origin-x image-rendering letter-spacing lighting-color marker-end marker-mid marker-start overline-position overline-thickness paint-order panose-1 pointer-events rendering-intent shape-rendering stop-color stop-opacity strikethrough-position strikethrough-thickness stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering underline-position underline-thickness unicode-bidi unicode-range units-per-em v-alphabetic v-hanging v-ideographic v-mathematical vector-effect vert-adv-y vert-origin-x vert-origin-y word-spacing writing-mode xmlns:xlink x-height".split(" ").forEach(function(t) {
    var r = t.replace(
      S,
      N
    );
    b[r] = new C(r, 1, !1, t, null, !1, !1);
  }), "xlink:actuate xlink:arcrole xlink:role xlink:show xlink:title xlink:type".split(" ").forEach(function(t) {
    var r = t.replace(S, N);
    b[r] = new C(r, 1, !1, t, "http://www.w3.org/1999/xlink", !1, !1);
  }), ["xml:base", "xml:lang", "xml:space"].forEach(function(t) {
    var r = t.replace(S, N);
    b[r] = new C(r, 1, !1, t, "http://www.w3.org/XML/1998/namespace", !1, !1);
  }), ["tabIndex", "crossOrigin"].forEach(function(t) {
    b[t] = new C(t, 1, !1, t.toLowerCase(), null, !1, !1);
  }), b.xlinkHref = new C("xlinkHref", 1, !1, "xlink:href", "http://www.w3.org/1999/xlink", !0, !1), ["src", "href", "action", "formAction"].forEach(function(t) {
    b[t] = new C(t, 1, !1, t.toLowerCase(), null, !0, !0);
  });
  function E(t, r, a, f) {
    var v = b.hasOwnProperty(r) ? b[r] : null;
    (v !== null ? v.type !== 0 : f || !(2 < r.length) || r[0] !== "o" && r[0] !== "O" || r[1] !== "n" && r[1] !== "N") && (w(r, a, v, f) && (a = null), f || v === null ? g(r) && (a === null ? t.removeAttribute(r) : t.setAttribute(r, "" + a)) : v.mustUseProperty ? t[v.propertyName] = a === null ? v.type === 3 ? !1 : "" : a : (r = v.attributeName, f = v.attributeNamespace, a === null ? t.removeAttribute(r) : (v = v.type, a = v === 3 || v === 4 && a === !0 ? "" : "" + a, f ? t.setAttributeNS(f, r, a) : t.setAttribute(r, a))));
  }
  var k = e.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED, R = Symbol.for("react.element"), M = Symbol.for("react.portal"), I = Symbol.for("react.fragment"), q = Symbol.for("react.strict_mode"), A = Symbol.for("react.profiler"), G = Symbol.for("react.provider"), z = Symbol.for("react.context"), ee = Symbol.for("react.forward_ref"), B = Symbol.for("react.suspense"), T = Symbol.for("react.suspense_list"), H = Symbol.for("react.memo"), W = Symbol.for("react.lazy"), J = Symbol.for("react.offscreen"), D = Symbol.iterator;
  function F(t) {
    return t === null || typeof t != "object" ? null : (t = D && t[D] || t["@@iterator"], typeof t == "function" ? t : null);
  }
  var X = Object.assign, P;
  function U(t) {
    if (P === void 0) try {
      throw Error();
    } catch (a) {
      var r = a.stack.trim().match(/\n( *(at )?)/);
      P = r && r[1] || "";
    }
    return `
` + P + t;
  }
  var fe = !1;
  function $(t, r) {
    if (!t || fe) return "";
    fe = !0;
    var a = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    try {
      if (r) if (r = function() {
        throw Error();
      }, Object.defineProperty(r.prototype, "props", { set: function() {
        throw Error();
      } }), typeof Reflect == "object" && Reflect.construct) {
        try {
          Reflect.construct(r, []);
        } catch (ue) {
          var f = ue;
        }
        Reflect.construct(t, [], r);
      } else {
        try {
          r.call();
        } catch (ue) {
          f = ue;
        }
        t.call(r.prototype);
      }
      else {
        try {
          throw Error();
        } catch (ue) {
          f = ue;
        }
        t();
      }
    } catch (ue) {
      if (ue && f && typeof ue.stack == "string") {
        for (var v = ue.stack.split(`
`), x = f.stack.split(`
`), j = v.length - 1, L = x.length - 1; 1 <= j && 0 <= L && v[j] !== x[L]; ) L--;
        for (; 1 <= j && 0 <= L; j--, L--) if (v[j] !== x[L]) {
          if (j !== 1 || L !== 1)
            do
              if (j--, L--, 0 > L || v[j] !== x[L]) {
                var V = `
` + v[j].replace(" at new ", " at ");
                return t.displayName && V.includes("<anonymous>") && (V = V.replace("<anonymous>", t.displayName)), V;
              }
            while (1 <= j && 0 <= L);
          break;
        }
      }
    } finally {
      fe = !1, Error.prepareStackTrace = a;
    }
    return (t = t ? t.displayName || t.name : "") ? U(t) : "";
  }
  function Z(t) {
    switch (t.tag) {
      case 5:
        return U(t.type);
      case 16:
        return U("Lazy");
      case 13:
        return U("Suspense");
      case 19:
        return U("SuspenseList");
      case 0:
      case 2:
      case 15:
        return t = $(t.type, !1), t;
      case 11:
        return t = $(t.type.render, !1), t;
      case 1:
        return t = $(t.type, !0), t;
      default:
        return "";
    }
  }
  function te(t) {
    if (t == null) return null;
    if (typeof t == "function") return t.displayName || t.name || null;
    if (typeof t == "string") return t;
    switch (t) {
      case I:
        return "Fragment";
      case M:
        return "Portal";
      case A:
        return "Profiler";
      case q:
        return "StrictMode";
      case B:
        return "Suspense";
      case T:
        return "SuspenseList";
    }
    if (typeof t == "object") switch (t.$$typeof) {
      case z:
        return (t.displayName || "Context") + ".Consumer";
      case G:
        return (t._context.displayName || "Context") + ".Provider";
      case ee:
        var r = t.render;
        return t = t.displayName, t || (t = r.displayName || r.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
      case H:
        return r = t.displayName || null, r !== null ? r : te(t.type) || "Memo";
      case W:
        r = t._payload, t = t._init;
        try {
          return te(t(r));
        } catch {
        }
    }
    return null;
  }
  function se(t) {
    var r = t.type;
    switch (t.tag) {
      case 24:
        return "Cache";
      case 9:
        return (r.displayName || "Context") + ".Consumer";
      case 10:
        return (r._context.displayName || "Context") + ".Provider";
      case 18:
        return "DehydratedFragment";
      case 11:
        return t = r.render, t = t.displayName || t.name || "", r.displayName || (t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef");
      case 7:
        return "Fragment";
      case 5:
        return r;
      case 4:
        return "Portal";
      case 3:
        return "Root";
      case 6:
        return "Text";
      case 16:
        return te(r);
      case 8:
        return r === q ? "StrictMode" : "Mode";
      case 22:
        return "Offscreen";
      case 12:
        return "Profiler";
      case 21:
        return "Scope";
      case 13:
        return "Suspense";
      case 19:
        return "SuspenseList";
      case 25:
        return "TracingMarker";
      case 1:
      case 0:
      case 17:
      case 2:
      case 14:
      case 15:
        if (typeof r == "function") return r.displayName || r.name || null;
        if (typeof r == "string") return r;
    }
    return null;
  }
  function Y(t) {
    switch (typeof t) {
      case "boolean":
      case "number":
      case "string":
      case "undefined":
        return t;
      case "object":
        return t;
      default:
        return "";
    }
  }
  function le(t) {
    var r = t.type;
    return (t = t.nodeName) && t.toLowerCase() === "input" && (r === "checkbox" || r === "radio");
  }
  function ne(t) {
    var r = le(t) ? "checked" : "value", a = Object.getOwnPropertyDescriptor(t.constructor.prototype, r), f = "" + t[r];
    if (!t.hasOwnProperty(r) && typeof a < "u" && typeof a.get == "function" && typeof a.set == "function") {
      var v = a.get, x = a.set;
      return Object.defineProperty(t, r, { configurable: !0, get: function() {
        return v.call(this);
      }, set: function(j) {
        f = "" + j, x.call(this, j);
      } }), Object.defineProperty(t, r, { enumerable: a.enumerable }), { getValue: function() {
        return f;
      }, setValue: function(j) {
        f = "" + j;
      }, stopTracking: function() {
        t._valueTracker = null, delete t[r];
      } };
    }
  }
  function de(t) {
    t._valueTracker || (t._valueTracker = ne(t));
  }
  function we(t) {
    if (!t) return !1;
    var r = t._valueTracker;
    if (!r) return !0;
    var a = r.getValue(), f = "";
    return t && (f = le(t) ? t.checked ? "true" : "false" : t.value), t = f, t !== a ? (r.setValue(t), !0) : !1;
  }
  function ve(t) {
    if (t = t || (typeof document < "u" ? document : void 0), typeof t > "u") return null;
    try {
      return t.activeElement || t.body;
    } catch {
      return t.body;
    }
  }
  function Ce(t, r) {
    var a = r.checked;
    return X({}, r, { defaultChecked: void 0, defaultValue: void 0, value: void 0, checked: a ?? t._wrapperState.initialChecked });
  }
  function be(t, r) {
    var a = r.defaultValue == null ? "" : r.defaultValue, f = r.checked != null ? r.checked : r.defaultChecked;
    a = Y(r.value != null ? r.value : a), t._wrapperState = { initialChecked: f, initialValue: a, controlled: r.type === "checkbox" || r.type === "radio" ? r.checked != null : r.value != null };
  }
  function ze(t, r) {
    r = r.checked, r != null && E(t, "checked", r, !1);
  }
  function Ne(t, r) {
    ze(t, r);
    var a = Y(r.value), f = r.type;
    if (a != null) f === "number" ? (a === 0 && t.value === "" || t.value != a) && (t.value = "" + a) : t.value !== "" + a && (t.value = "" + a);
    else if (f === "submit" || f === "reset") {
      t.removeAttribute("value");
      return;
    }
    r.hasOwnProperty("value") ? gt(t, r.type, a) : r.hasOwnProperty("defaultValue") && gt(t, r.type, Y(r.defaultValue)), r.checked == null && r.defaultChecked != null && (t.defaultChecked = !!r.defaultChecked);
  }
  function ft(t, r, a) {
    if (r.hasOwnProperty("value") || r.hasOwnProperty("defaultValue")) {
      var f = r.type;
      if (!(f !== "submit" && f !== "reset" || r.value !== void 0 && r.value !== null)) return;
      r = "" + t._wrapperState.initialValue, a || r === t.value || (t.value = r), t.defaultValue = r;
    }
    a = t.name, a !== "" && (t.name = ""), t.defaultChecked = !!t._wrapperState.initialChecked, a !== "" && (t.name = a);
  }
  function gt(t, r, a) {
    (r !== "number" || ve(t.ownerDocument) !== t) && (a == null ? t.defaultValue = "" + t._wrapperState.initialValue : t.defaultValue !== "" + a && (t.defaultValue = "" + a));
  }
  var Ve = Array.isArray;
  function et(t, r, a, f) {
    if (t = t.options, r) {
      r = {};
      for (var v = 0; v < a.length; v++) r["$" + a[v]] = !0;
      for (a = 0; a < t.length; a++) v = r.hasOwnProperty("$" + t[a].value), t[a].selected !== v && (t[a].selected = v), v && f && (t[a].defaultSelected = !0);
    } else {
      for (a = "" + Y(a), r = null, v = 0; v < t.length; v++) {
        if (t[v].value === a) {
          t[v].selected = !0, f && (t[v].defaultSelected = !0);
          return;
        }
        r !== null || t[v].disabled || (r = t[v]);
      }
      r !== null && (r.selected = !0);
    }
  }
  function ut(t, r) {
    if (r.dangerouslySetInnerHTML != null) throw Error(i(91));
    return X({}, r, { value: void 0, defaultValue: void 0, children: "" + t._wrapperState.initialValue });
  }
  function Ze(t, r) {
    var a = r.value;
    if (a == null) {
      if (a = r.children, r = r.defaultValue, a != null) {
        if (r != null) throw Error(i(92));
        if (Ve(a)) {
          if (1 < a.length) throw Error(i(93));
          a = a[0];
        }
        r = a;
      }
      r == null && (r = ""), a = r;
    }
    t._wrapperState = { initialValue: Y(a) };
  }
  function tt(t, r) {
    var a = Y(r.value), f = Y(r.defaultValue);
    a != null && (a = "" + a, a !== t.value && (t.value = a), r.defaultValue == null && t.defaultValue !== a && (t.defaultValue = a)), f != null && (t.defaultValue = "" + f);
  }
  function it(t) {
    var r = t.textContent;
    r === t._wrapperState.initialValue && r !== "" && r !== null && (t.value = r);
  }
  function Et(t) {
    switch (t) {
      case "svg":
        return "http://www.w3.org/2000/svg";
      case "math":
        return "http://www.w3.org/1998/Math/MathML";
      default:
        return "http://www.w3.org/1999/xhtml";
    }
  }
  function Ct(t, r) {
    return t == null || t === "http://www.w3.org/1999/xhtml" ? Et(r) : t === "http://www.w3.org/2000/svg" && r === "foreignObject" ? "http://www.w3.org/1999/xhtml" : t;
  }
  var lt, zt = (function(t) {
    return typeof MSApp < "u" && MSApp.execUnsafeLocalFunction ? function(r, a, f, v) {
      MSApp.execUnsafeLocalFunction(function() {
        return t(r, a, f, v);
      });
    } : t;
  })(function(t, r) {
    if (t.namespaceURI !== "http://www.w3.org/2000/svg" || "innerHTML" in t) t.innerHTML = r;
    else {
      for (lt = lt || document.createElement("div"), lt.innerHTML = "<svg>" + r.valueOf().toString() + "</svg>", r = lt.firstChild; t.firstChild; ) t.removeChild(t.firstChild);
      for (; r.firstChild; ) t.appendChild(r.firstChild);
    }
  });
  function Qt(t, r) {
    if (r) {
      var a = t.firstChild;
      if (a && a === t.lastChild && a.nodeType === 3) {
        a.nodeValue = r;
        return;
      }
    }
    t.textContent = r;
  }
  var Zt = {
    animationIterationCount: !0,
    aspectRatio: !0,
    borderImageOutset: !0,
    borderImageSlice: !0,
    borderImageWidth: !0,
    boxFlex: !0,
    boxFlexGroup: !0,
    boxOrdinalGroup: !0,
    columnCount: !0,
    columns: !0,
    flex: !0,
    flexGrow: !0,
    flexPositive: !0,
    flexShrink: !0,
    flexNegative: !0,
    flexOrder: !0,
    gridArea: !0,
    gridRow: !0,
    gridRowEnd: !0,
    gridRowSpan: !0,
    gridRowStart: !0,
    gridColumn: !0,
    gridColumnEnd: !0,
    gridColumnSpan: !0,
    gridColumnStart: !0,
    fontWeight: !0,
    lineClamp: !0,
    lineHeight: !0,
    opacity: !0,
    order: !0,
    orphans: !0,
    tabSize: !0,
    widows: !0,
    zIndex: !0,
    zoom: !0,
    fillOpacity: !0,
    floodOpacity: !0,
    stopOpacity: !0,
    strokeDasharray: !0,
    strokeDashoffset: !0,
    strokeMiterlimit: !0,
    strokeOpacity: !0,
    strokeWidth: !0
  }, kn = ["Webkit", "ms", "Moz", "O"];
  Object.keys(Zt).forEach(function(t) {
    kn.forEach(function(r) {
      r = r + t.charAt(0).toUpperCase() + t.substring(1), Zt[r] = Zt[t];
    });
  });
  function jt(t, r, a) {
    return r == null || typeof r == "boolean" || r === "" ? "" : a || typeof r != "number" || r === 0 || Zt.hasOwnProperty(t) && Zt[t] ? ("" + r).trim() : r + "px";
  }
  function Xe(t, r) {
    t = t.style;
    for (var a in r) if (r.hasOwnProperty(a)) {
      var f = a.indexOf("--") === 0, v = jt(a, r[a], f);
      a === "float" && (a = "cssFloat"), f ? t.setProperty(a, v) : t[a] = v;
    }
  }
  var pn = X({ menuitem: !0 }, { area: !0, base: !0, br: !0, col: !0, embed: !0, hr: !0, img: !0, input: !0, keygen: !0, link: !0, meta: !0, param: !0, source: !0, track: !0, wbr: !0 });
  function ot(t, r) {
    if (r) {
      if (pn[t] && (r.children != null || r.dangerouslySetInnerHTML != null)) throw Error(i(137, t));
      if (r.dangerouslySetInnerHTML != null) {
        if (r.children != null) throw Error(i(60));
        if (typeof r.dangerouslySetInnerHTML != "object" || !("__html" in r.dangerouslySetInnerHTML)) throw Error(i(61));
      }
      if (r.style != null && typeof r.style != "object") throw Error(i(62));
    }
  }
  function It(t, r) {
    if (t.indexOf("-") === -1) return typeof r.is == "string";
    switch (t) {
      case "annotation-xml":
      case "color-profile":
      case "font-face":
      case "font-face-src":
      case "font-face-uri":
      case "font-face-format":
      case "font-face-name":
      case "missing-glyph":
        return !1;
      default:
        return !0;
    }
  }
  var nn = null;
  function Gt(t) {
    return t = t.target || t.srcElement || window, t.correspondingUseElement && (t = t.correspondingUseElement), t.nodeType === 3 ? t.parentNode : t;
  }
  var Ke = null, Fe = null, Ge = null;
  function st(t) {
    if (t = ns(t)) {
      if (typeof Ke != "function") throw Error(i(280));
      var r = t.stateNode;
      r && (r = ca(r), Ke(t.stateNode, t.type, r));
    }
  }
  function dt(t) {
    Fe ? Ge ? Ge.push(t) : Ge = [t] : Fe = t;
  }
  function _n() {
    if (Fe) {
      var t = Fe, r = Ge;
      if (Ge = Fe = null, st(t), r) for (t = 0; t < r.length; t++) st(r[t]);
    }
  }
  function je(t, r) {
    return t(r);
  }
  function ht() {
  }
  var pt = !1;
  function xt(t, r, a) {
    if (pt) return t(r, a);
    pt = !0;
    try {
      return je(t, r, a);
    } finally {
      pt = !1, (Fe !== null || Ge !== null) && (ht(), _n());
    }
  }
  function Ft(t, r) {
    var a = t.stateNode;
    if (a === null) return null;
    var f = ca(a);
    if (f === null) return null;
    a = f[r];
    e: switch (r) {
      case "onClick":
      case "onClickCapture":
      case "onDoubleClick":
      case "onDoubleClickCapture":
      case "onMouseDown":
      case "onMouseDownCapture":
      case "onMouseMove":
      case "onMouseMoveCapture":
      case "onMouseUp":
      case "onMouseUpCapture":
      case "onMouseEnter":
        (f = !f.disabled) || (t = t.type, f = !(t === "button" || t === "input" || t === "select" || t === "textarea")), t = !f;
        break e;
      default:
        t = !1;
    }
    if (t) return null;
    if (a && typeof a != "function") throw Error(i(231, r, typeof a));
    return a;
  }
  var rn = !1;
  if (c) try {
    var Jt = {};
    Object.defineProperty(Jt, "passive", { get: function() {
      rn = !0;
    } }), window.addEventListener("test", Jt, Jt), window.removeEventListener("test", Jt, Jt);
  } catch {
    rn = !1;
  }
  function Zn(t, r, a, f, v, x, j, L, V) {
    var ue = Array.prototype.slice.call(arguments, 3);
    try {
      r.apply(a, ue);
    } catch (pe) {
      this.onError(pe);
    }
  }
  var mn = !1, zn = null, Fn = !1, yr = null, Mr = { onError: function(t) {
    mn = !0, zn = t;
  } };
  function Tr(t, r, a, f, v, x, j, L, V) {
    mn = !1, zn = null, Zn.apply(Mr, arguments);
  }
  function Yr(t, r, a, f, v, x, j, L, V) {
    if (Tr.apply(this, arguments), mn) {
      if (mn) {
        var ue = zn;
        mn = !1, zn = null;
      } else throw Error(i(198));
      Fn || (Fn = !0, yr = ue);
    }
  }
  function on(t) {
    var r = t, a = t;
    if (t.alternate) for (; r.return; ) r = r.return;
    else {
      t = r;
      do
        r = t, (r.flags & 4098) !== 0 && (a = r.return), t = r.return;
      while (t);
    }
    return r.tag === 3 ? a : null;
  }
  function Bn(t) {
    if (t.tag === 13) {
      var r = t.memoizedState;
      if (r === null && (t = t.alternate, t !== null && (r = t.memoizedState)), r !== null) return r.dehydrated;
    }
    return null;
  }
  function O(t) {
    if (on(t) !== t) throw Error(i(188));
  }
  function ce(t) {
    var r = t.alternate;
    if (!r) {
      if (r = on(t), r === null) throw Error(i(188));
      return r !== t ? null : t;
    }
    for (var a = t, f = r; ; ) {
      var v = a.return;
      if (v === null) break;
      var x = v.alternate;
      if (x === null) {
        if (f = v.return, f !== null) {
          a = f;
          continue;
        }
        break;
      }
      if (v.child === x.child) {
        for (x = v.child; x; ) {
          if (x === a) return O(v), t;
          if (x === f) return O(v), r;
          x = x.sibling;
        }
        throw Error(i(188));
      }
      if (a.return !== f.return) a = v, f = x;
      else {
        for (var j = !1, L = v.child; L; ) {
          if (L === a) {
            j = !0, a = v, f = x;
            break;
          }
          if (L === f) {
            j = !0, f = v, a = x;
            break;
          }
          L = L.sibling;
        }
        if (!j) {
          for (L = x.child; L; ) {
            if (L === a) {
              j = !0, a = x, f = v;
              break;
            }
            if (L === f) {
              j = !0, f = x, a = v;
              break;
            }
            L = L.sibling;
          }
          if (!j) throw Error(i(189));
        }
      }
      if (a.alternate !== f) throw Error(i(190));
    }
    if (a.tag !== 3) throw Error(i(188));
    return a.stateNode.current === a ? t : r;
  }
  function Ue(t) {
    return t = ce(t), t !== null ? Le(t) : null;
  }
  function Le(t) {
    if (t.tag === 5 || t.tag === 6) return t;
    for (t = t.child; t !== null; ) {
      var r = Le(t);
      if (r !== null) return r;
      t = t.sibling;
    }
    return null;
  }
  var We = n.unstable_scheduleCallback, Lt = n.unstable_cancelCallback, ye = n.unstable_shouldYield, at = n.unstable_requestPaint, Ee = n.unstable_now, sn = n.unstable_getCurrentPriorityLevel, an = n.unstable_ImmediatePriority, jn = n.unstable_UserBlockingPriority, un = n.unstable_NormalPriority, xe = n.unstable_LowPriority, ge = n.unstable_IdlePriority, Me = null, ae = null;
  function nt(t) {
    if (ae && typeof ae.onCommitFiberRoot == "function") try {
      ae.onCommitFiberRoot(Me, t, void 0, (t.current.flags & 128) === 128);
    } catch {
    }
  }
  var mt = Math.clz32 ? Math.clz32 : Bo, Hn = Math.log, gn = Math.LN2;
  function Bo(t) {
    return t >>>= 0, t === 0 ? 32 : 31 - (Hn(t) / gn | 0) | 0;
  }
  var Xr = 64, Kr = 4194304;
  function Ir(t) {
    switch (t & -t) {
      case 1:
        return 1;
      case 2:
        return 2;
      case 4:
        return 4;
      case 8:
        return 8;
      case 16:
        return 16;
      case 32:
        return 32;
      case 64:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return t & 4194240;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
      case 67108864:
        return t & 130023424;
      case 134217728:
        return 134217728;
      case 268435456:
        return 268435456;
      case 536870912:
        return 536870912;
      case 1073741824:
        return 1073741824;
      default:
        return t;
    }
  }
  function Jn(t, r) {
    var a = t.pendingLanes;
    if (a === 0) return 0;
    var f = 0, v = t.suspendedLanes, x = t.pingedLanes, j = a & 268435455;
    if (j !== 0) {
      var L = j & ~v;
      L !== 0 ? f = Ir(L) : (x &= j, x !== 0 && (f = Ir(x)));
    } else j = a & ~v, j !== 0 ? f = Ir(j) : x !== 0 && (f = Ir(x));
    if (f === 0) return 0;
    if (r !== 0 && r !== f && (r & v) === 0 && (v = f & -f, x = r & -r, v >= x || v === 16 && (x & 4194240) !== 0)) return r;
    if ((f & 4) !== 0 && (f |= a & 16), r = t.entangledLanes, r !== 0) for (t = t.entanglements, r &= f; 0 < r; ) a = 31 - mt(r), v = 1 << a, f |= t[a], r &= ~v;
    return f;
  }
  function Qi(t, r) {
    switch (t) {
      case 1:
      case 2:
      case 4:
        return r + 250;
      case 8:
      case 16:
      case 32:
      case 64:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return r + 5e3;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
      case 67108864:
        return -1;
      case 134217728:
      case 268435456:
      case 536870912:
      case 1073741824:
        return -1;
      default:
        return -1;
    }
  }
  function wi(t, r) {
    for (var a = t.suspendedLanes, f = t.pingedLanes, v = t.expirationTimes, x = t.pendingLanes; 0 < x; ) {
      var j = 31 - mt(x), L = 1 << j, V = v[j];
      V === -1 ? ((L & a) === 0 || (L & f) !== 0) && (v[j] = Qi(L, r)) : V <= r && (t.expiredLanes |= L), x &= ~L;
    }
  }
  function bi(t) {
    return t = t.pendingLanes & -1073741825, t !== 0 ? t : t & 1073741824 ? 1073741824 : 0;
  }
  function Zi() {
    var t = Xr;
    return Xr <<= 1, (Xr & 4194240) === 0 && (Xr = 64), t;
  }
  function Pr(t) {
    for (var r = [], a = 0; 31 > a; a++) r.push(t);
    return r;
  }
  function oe(t, r, a) {
    t.pendingLanes |= r, r !== 536870912 && (t.suspendedLanes = 0, t.pingedLanes = 0), t = t.eventTimes, r = 31 - mt(r), t[r] = a;
  }
  function Se(t, r) {
    var a = t.pendingLanes & ~r;
    t.pendingLanes = r, t.suspendedLanes = 0, t.pingedLanes = 0, t.expiredLanes &= r, t.mutableReadLanes &= r, t.entangledLanes &= r, r = t.entanglements;
    var f = t.eventTimes;
    for (t = t.expirationTimes; 0 < a; ) {
      var v = 31 - mt(a), x = 1 << v;
      r[v] = 0, f[v] = -1, t[v] = -1, a &= ~x;
    }
  }
  function Oe(t, r) {
    var a = t.entangledLanes |= r;
    for (t = t.entanglements; a; ) {
      var f = 31 - mt(a), v = 1 << f;
      v & r | t[f] & r && (t[f] |= r), a &= ~v;
    }
  }
  var qe = 0;
  function vt(t) {
    return t &= -t, 1 < t ? 4 < t ? (t & 268435455) !== 0 ? 16 : 536870912 : 4 : 1;
  }
  var Bt, ct, yt, Be, er, Rn = !1, Mn = [], Ht = null, tr = null, nr = null, _r = /* @__PURE__ */ new Map(), xr = /* @__PURE__ */ new Map(), ln = [], Tn = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset submit".split(" ");
  function Si(t, r) {
    switch (t) {
      case "focusin":
      case "focusout":
        Ht = null;
        break;
      case "dragenter":
      case "dragleave":
        tr = null;
        break;
      case "mouseover":
      case "mouseout":
        nr = null;
        break;
      case "pointerover":
      case "pointerout":
        _r.delete(r.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        xr.delete(r.pointerId);
    }
  }
  function In(t, r, a, f, v, x) {
    return t === null || t.nativeEvent !== x ? (t = { blockedOn: r, domEventName: a, eventSystemFlags: f, nativeEvent: x, targetContainers: [v] }, r !== null && (r = ns(r), r !== null && ct(r)), t) : (t.eventSystemFlags |= f, r = t.targetContainers, v !== null && r.indexOf(v) === -1 && r.push(v), t);
  }
  function rl(t, r, a, f, v) {
    switch (r) {
      case "focusin":
        return Ht = In(Ht, t, r, a, f, v), !0;
      case "dragenter":
        return tr = In(tr, t, r, a, f, v), !0;
      case "mouseover":
        return nr = In(nr, t, r, a, f, v), !0;
      case "pointerover":
        var x = v.pointerId;
        return _r.set(x, In(_r.get(x) || null, t, r, a, f, v)), !0;
      case "gotpointercapture":
        return x = v.pointerId, xr.set(x, In(xr.get(x) || null, t, r, a, f, v)), !0;
    }
    return !1;
  }
  function Qr(t) {
    var r = Ei(t.target);
    if (r !== null) {
      var a = on(r);
      if (a !== null) {
        if (r = a.tag, r === 13) {
          if (r = Bn(a), r !== null) {
            t.blockedOn = r, er(t.priority, function() {
              yt(a);
            });
            return;
          }
        } else if (r === 3 && a.stateNode.current.memoizedState.isDehydrated) {
          t.blockedOn = a.tag === 3 ? a.stateNode.containerInfo : null;
          return;
        }
      }
    }
    t.blockedOn = null;
  }
  function Ks(t) {
    if (t.blockedOn !== null) return !1;
    for (var r = t.targetContainers; 0 < r.length; ) {
      var a = ol(t.domEventName, t.eventSystemFlags, r[0], t.nativeEvent);
      if (a === null) {
        a = t.nativeEvent;
        var f = new a.constructor(a.type, a);
        nn = f, a.target.dispatchEvent(f), nn = null;
      } else return r = ns(a), r !== null && ct(r), t.blockedOn = a, !1;
      r.shift();
    }
    return !0;
  }
  function wv(t, r, a) {
    Ks(t) && a.delete(r);
  }
  function Mk() {
    Rn = !1, Ht !== null && Ks(Ht) && (Ht = null), tr !== null && Ks(tr) && (tr = null), nr !== null && Ks(nr) && (nr = null), _r.forEach(wv), xr.forEach(wv);
  }
  function Ho(t, r) {
    t.blockedOn === r && (t.blockedOn = null, Rn || (Rn = !0, n.unstable_scheduleCallback(n.unstable_NormalPriority, Mk)));
  }
  function Vo(t) {
    function r(v) {
      return Ho(v, t);
    }
    if (0 < Mn.length) {
      Ho(Mn[0], t);
      for (var a = 1; a < Mn.length; a++) {
        var f = Mn[a];
        f.blockedOn === t && (f.blockedOn = null);
      }
    }
    for (Ht !== null && Ho(Ht, t), tr !== null && Ho(tr, t), nr !== null && Ho(nr, t), _r.forEach(r), xr.forEach(r), a = 0; a < ln.length; a++) f = ln[a], f.blockedOn === t && (f.blockedOn = null);
    for (; 0 < ln.length && (a = ln[0], a.blockedOn === null); ) Qr(a), a.blockedOn === null && ln.shift();
  }
  var Ji = k.ReactCurrentBatchConfig, Qs = !0;
  function Tk(t, r, a, f) {
    var v = qe, x = Ji.transition;
    Ji.transition = null;
    try {
      qe = 1, il(t, r, a, f);
    } finally {
      qe = v, Ji.transition = x;
    }
  }
  function Ik(t, r, a, f) {
    var v = qe, x = Ji.transition;
    Ji.transition = null;
    try {
      qe = 4, il(t, r, a, f);
    } finally {
      qe = v, Ji.transition = x;
    }
  }
  function il(t, r, a, f) {
    if (Qs) {
      var v = ol(t, r, a, f);
      if (v === null) bl(t, r, f, Zs, a), Si(t, f);
      else if (rl(v, t, r, a, f)) f.stopPropagation();
      else if (Si(t, f), r & 4 && -1 < Tn.indexOf(t)) {
        for (; v !== null; ) {
          var x = ns(v);
          if (x !== null && Bt(x), x = ol(t, r, a, f), x === null && bl(t, r, f, Zs, a), x === v) break;
          v = x;
        }
        v !== null && f.stopPropagation();
      } else bl(t, r, f, null, a);
    }
  }
  var Zs = null;
  function ol(t, r, a, f) {
    if (Zs = null, t = Gt(f), t = Ei(t), t !== null) if (r = on(t), r === null) t = null;
    else if (a = r.tag, a === 13) {
      if (t = Bn(r), t !== null) return t;
      t = null;
    } else if (a === 3) {
      if (r.stateNode.current.memoizedState.isDehydrated) return r.tag === 3 ? r.stateNode.containerInfo : null;
      t = null;
    } else r !== t && (t = null);
    return Zs = t, null;
  }
  function bv(t) {
    switch (t) {
      case "cancel":
      case "click":
      case "close":
      case "contextmenu":
      case "copy":
      case "cut":
      case "auxclick":
      case "dblclick":
      case "dragend":
      case "dragstart":
      case "drop":
      case "focusin":
      case "focusout":
      case "input":
      case "invalid":
      case "keydown":
      case "keypress":
      case "keyup":
      case "mousedown":
      case "mouseup":
      case "paste":
      case "pause":
      case "play":
      case "pointercancel":
      case "pointerdown":
      case "pointerup":
      case "ratechange":
      case "reset":
      case "resize":
      case "seeked":
      case "submit":
      case "touchcancel":
      case "touchend":
      case "touchstart":
      case "volumechange":
      case "change":
      case "selectionchange":
      case "textInput":
      case "compositionstart":
      case "compositionend":
      case "compositionupdate":
      case "beforeblur":
      case "afterblur":
      case "beforeinput":
      case "blur":
      case "fullscreenchange":
      case "focus":
      case "hashchange":
      case "popstate":
      case "select":
      case "selectstart":
        return 1;
      case "drag":
      case "dragenter":
      case "dragexit":
      case "dragleave":
      case "dragover":
      case "mousemove":
      case "mouseout":
      case "mouseover":
      case "pointermove":
      case "pointerout":
      case "pointerover":
      case "scroll":
      case "toggle":
      case "touchmove":
      case "wheel":
      case "mouseenter":
      case "mouseleave":
      case "pointerenter":
      case "pointerleave":
        return 4;
      case "message":
        switch (sn()) {
          case an:
            return 1;
          case jn:
            return 4;
          case un:
          case xe:
            return 16;
          case ge:
            return 536870912;
          default:
            return 16;
        }
      default:
        return 16;
    }
  }
  var Zr = null, sl = null, Js = null;
  function Sv() {
    if (Js) return Js;
    var t, r = sl, a = r.length, f, v = "value" in Zr ? Zr.value : Zr.textContent, x = v.length;
    for (t = 0; t < a && r[t] === v[t]; t++) ;
    var j = a - t;
    for (f = 1; f <= j && r[a - f] === v[x - f]; f++) ;
    return Js = v.slice(t, 1 < f ? 1 - f : void 0);
  }
  function ea(t) {
    var r = t.keyCode;
    return "charCode" in t ? (t = t.charCode, t === 0 && r === 13 && (t = 13)) : t = r, t === 10 && (t = 13), 32 <= t || t === 13 ? t : 0;
  }
  function ta() {
    return !0;
  }
  function Ev() {
    return !1;
  }
  function Pn(t) {
    function r(a, f, v, x, j) {
      this._reactName = a, this._targetInst = v, this.type = f, this.nativeEvent = x, this.target = j, this.currentTarget = null;
      for (var L in t) t.hasOwnProperty(L) && (a = t[L], this[L] = a ? a(x) : x[L]);
      return this.isDefaultPrevented = (x.defaultPrevented != null ? x.defaultPrevented : x.returnValue === !1) ? ta : Ev, this.isPropagationStopped = Ev, this;
    }
    return X(r.prototype, { preventDefault: function() {
      this.defaultPrevented = !0;
      var a = this.nativeEvent;
      a && (a.preventDefault ? a.preventDefault() : typeof a.returnValue != "unknown" && (a.returnValue = !1), this.isDefaultPrevented = ta);
    }, stopPropagation: function() {
      var a = this.nativeEvent;
      a && (a.stopPropagation ? a.stopPropagation() : typeof a.cancelBubble != "unknown" && (a.cancelBubble = !0), this.isPropagationStopped = ta);
    }, persist: function() {
    }, isPersistent: ta }), r;
  }
  var eo = { eventPhase: 0, bubbles: 0, cancelable: 0, timeStamp: function(t) {
    return t.timeStamp || Date.now();
  }, defaultPrevented: 0, isTrusted: 0 }, al = Pn(eo), Uo = X({}, eo, { view: 0, detail: 0 }), Pk = Pn(Uo), ul, ll, Go, na = X({}, Uo, { screenX: 0, screenY: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, ctrlKey: 0, shiftKey: 0, altKey: 0, metaKey: 0, getModifierState: fl, button: 0, buttons: 0, relatedTarget: function(t) {
    return t.relatedTarget === void 0 ? t.fromElement === t.srcElement ? t.toElement : t.fromElement : t.relatedTarget;
  }, movementX: function(t) {
    return "movementX" in t ? t.movementX : (t !== Go && (Go && t.type === "mousemove" ? (ul = t.screenX - Go.screenX, ll = t.screenY - Go.screenY) : ll = ul = 0, Go = t), ul);
  }, movementY: function(t) {
    return "movementY" in t ? t.movementY : ll;
  } }), Cv = Pn(na), Ak = X({}, na, { dataTransfer: 0 }), Lk = Pn(Ak), qk = X({}, Uo, { relatedTarget: 0 }), cl = Pn(qk), Ok = X({}, eo, { animationName: 0, elapsedTime: 0, pseudoElement: 0 }), $k = Pn(Ok), Dk = X({}, eo, { clipboardData: function(t) {
    return "clipboardData" in t ? t.clipboardData : window.clipboardData;
  } }), zk = Pn(Dk), Fk = X({}, eo, { data: 0 }), Nv = Pn(Fk), Bk = {
    Esc: "Escape",
    Spacebar: " ",
    Left: "ArrowLeft",
    Up: "ArrowUp",
    Right: "ArrowRight",
    Down: "ArrowDown",
    Del: "Delete",
    Win: "OS",
    Menu: "ContextMenu",
    Apps: "ContextMenu",
    Scroll: "ScrollLock",
    MozPrintableKey: "Unidentified"
  }, Hk = {
    8: "Backspace",
    9: "Tab",
    12: "Clear",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    19: "Pause",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    45: "Insert",
    46: "Delete",
    112: "F1",
    113: "F2",
    114: "F3",
    115: "F4",
    116: "F5",
    117: "F6",
    118: "F7",
    119: "F8",
    120: "F9",
    121: "F10",
    122: "F11",
    123: "F12",
    144: "NumLock",
    145: "ScrollLock",
    224: "Meta"
  }, Vk = { Alt: "altKey", Control: "ctrlKey", Meta: "metaKey", Shift: "shiftKey" };
  function Uk(t) {
    var r = this.nativeEvent;
    return r.getModifierState ? r.getModifierState(t) : (t = Vk[t]) ? !!r[t] : !1;
  }
  function fl() {
    return Uk;
  }
  var Gk = X({}, Uo, { key: function(t) {
    if (t.key) {
      var r = Bk[t.key] || t.key;
      if (r !== "Unidentified") return r;
    }
    return t.type === "keypress" ? (t = ea(t), t === 13 ? "Enter" : String.fromCharCode(t)) : t.type === "keydown" || t.type === "keyup" ? Hk[t.keyCode] || "Unidentified" : "";
  }, code: 0, location: 0, ctrlKey: 0, shiftKey: 0, altKey: 0, metaKey: 0, repeat: 0, locale: 0, getModifierState: fl, charCode: function(t) {
    return t.type === "keypress" ? ea(t) : 0;
  }, keyCode: function(t) {
    return t.type === "keydown" || t.type === "keyup" ? t.keyCode : 0;
  }, which: function(t) {
    return t.type === "keypress" ? ea(t) : t.type === "keydown" || t.type === "keyup" ? t.keyCode : 0;
  } }), Wk = Pn(Gk), Yk = X({}, na, { pointerId: 0, width: 0, height: 0, pressure: 0, tangentialPressure: 0, tiltX: 0, tiltY: 0, twist: 0, pointerType: 0, isPrimary: 0 }), kv = Pn(Yk), Xk = X({}, Uo, { touches: 0, targetTouches: 0, changedTouches: 0, altKey: 0, metaKey: 0, ctrlKey: 0, shiftKey: 0, getModifierState: fl }), Kk = Pn(Xk), Qk = X({}, eo, { propertyName: 0, elapsedTime: 0, pseudoElement: 0 }), Zk = Pn(Qk), Jk = X({}, na, {
    deltaX: function(t) {
      return "deltaX" in t ? t.deltaX : "wheelDeltaX" in t ? -t.wheelDeltaX : 0;
    },
    deltaY: function(t) {
      return "deltaY" in t ? t.deltaY : "wheelDeltaY" in t ? -t.wheelDeltaY : "wheelDelta" in t ? -t.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), e2 = Pn(Jk), t2 = [9, 13, 27, 32], dl = c && "CompositionEvent" in window, Wo = null;
  c && "documentMode" in document && (Wo = document.documentMode);
  var n2 = c && "TextEvent" in window && !Wo, jv = c && (!dl || Wo && 8 < Wo && 11 >= Wo), Rv = " ", Mv = !1;
  function Tv(t, r) {
    switch (t) {
      case "keyup":
        return t2.indexOf(r.keyCode) !== -1;
      case "keydown":
        return r.keyCode !== 229;
      case "keypress":
      case "mousedown":
      case "focusout":
        return !0;
      default:
        return !1;
    }
  }
  function Iv(t) {
    return t = t.detail, typeof t == "object" && "data" in t ? t.data : null;
  }
  var to = !1;
  function r2(t, r) {
    switch (t) {
      case "compositionend":
        return Iv(r);
      case "keypress":
        return r.which !== 32 ? null : (Mv = !0, Rv);
      case "textInput":
        return t = r.data, t === Rv && Mv ? null : t;
      default:
        return null;
    }
  }
  function i2(t, r) {
    if (to) return t === "compositionend" || !dl && Tv(t, r) ? (t = Sv(), Js = sl = Zr = null, to = !1, t) : null;
    switch (t) {
      case "paste":
        return null;
      case "keypress":
        if (!(r.ctrlKey || r.altKey || r.metaKey) || r.ctrlKey && r.altKey) {
          if (r.char && 1 < r.char.length) return r.char;
          if (r.which) return String.fromCharCode(r.which);
        }
        return null;
      case "compositionend":
        return jv && r.locale !== "ko" ? null : r.data;
      default:
        return null;
    }
  }
  var o2 = { color: !0, date: !0, datetime: !0, "datetime-local": !0, email: !0, month: !0, number: !0, password: !0, range: !0, search: !0, tel: !0, text: !0, time: !0, url: !0, week: !0 };
  function Pv(t) {
    var r = t && t.nodeName && t.nodeName.toLowerCase();
    return r === "input" ? !!o2[t.type] : r === "textarea";
  }
  function Av(t, r, a, f) {
    dt(f), r = aa(r, "onChange"), 0 < r.length && (a = new al("onChange", "change", null, a, f), t.push({ event: a, listeners: r }));
  }
  var Yo = null, Xo = null;
  function s2(t) {
    Zv(t, 0);
  }
  function ra(t) {
    var r = so(t);
    if (we(r)) return t;
  }
  function a2(t, r) {
    if (t === "change") return r;
  }
  var Lv = !1;
  if (c) {
    var hl;
    if (c) {
      var pl = "oninput" in document;
      if (!pl) {
        var qv = document.createElement("div");
        qv.setAttribute("oninput", "return;"), pl = typeof qv.oninput == "function";
      }
      hl = pl;
    } else hl = !1;
    Lv = hl && (!document.documentMode || 9 < document.documentMode);
  }
  function Ov() {
    Yo && (Yo.detachEvent("onpropertychange", $v), Xo = Yo = null);
  }
  function $v(t) {
    if (t.propertyName === "value" && ra(Xo)) {
      var r = [];
      Av(r, Xo, t, Gt(t)), xt(s2, r);
    }
  }
  function u2(t, r, a) {
    t === "focusin" ? (Ov(), Yo = r, Xo = a, Yo.attachEvent("onpropertychange", $v)) : t === "focusout" && Ov();
  }
  function l2(t) {
    if (t === "selectionchange" || t === "keyup" || t === "keydown") return ra(Xo);
  }
  function c2(t, r) {
    if (t === "click") return ra(r);
  }
  function f2(t, r) {
    if (t === "input" || t === "change") return ra(r);
  }
  function d2(t, r) {
    return t === r && (t !== 0 || 1 / t === 1 / r) || t !== t && r !== r;
  }
  var rr = typeof Object.is == "function" ? Object.is : d2;
  function Ko(t, r) {
    if (rr(t, r)) return !0;
    if (typeof t != "object" || t === null || typeof r != "object" || r === null) return !1;
    var a = Object.keys(t), f = Object.keys(r);
    if (a.length !== f.length) return !1;
    for (f = 0; f < a.length; f++) {
      var v = a[f];
      if (!d.call(r, v) || !rr(t[v], r[v])) return !1;
    }
    return !0;
  }
  function Dv(t) {
    for (; t && t.firstChild; ) t = t.firstChild;
    return t;
  }
  function zv(t, r) {
    var a = Dv(t);
    t = 0;
    for (var f; a; ) {
      if (a.nodeType === 3) {
        if (f = t + a.textContent.length, t <= r && f >= r) return { node: a, offset: r - t };
        t = f;
      }
      e: {
        for (; a; ) {
          if (a.nextSibling) {
            a = a.nextSibling;
            break e;
          }
          a = a.parentNode;
        }
        a = void 0;
      }
      a = Dv(a);
    }
  }
  function Fv(t, r) {
    return t && r ? t === r ? !0 : t && t.nodeType === 3 ? !1 : r && r.nodeType === 3 ? Fv(t, r.parentNode) : "contains" in t ? t.contains(r) : t.compareDocumentPosition ? !!(t.compareDocumentPosition(r) & 16) : !1 : !1;
  }
  function Bv() {
    for (var t = window, r = ve(); r instanceof t.HTMLIFrameElement; ) {
      try {
        var a = typeof r.contentWindow.location.href == "string";
      } catch {
        a = !1;
      }
      if (a) t = r.contentWindow;
      else break;
      r = ve(t.document);
    }
    return r;
  }
  function ml(t) {
    var r = t && t.nodeName && t.nodeName.toLowerCase();
    return r && (r === "input" && (t.type === "text" || t.type === "search" || t.type === "tel" || t.type === "url" || t.type === "password") || r === "textarea" || t.contentEditable === "true");
  }
  function h2(t) {
    var r = Bv(), a = t.focusedElem, f = t.selectionRange;
    if (r !== a && a && a.ownerDocument && Fv(a.ownerDocument.documentElement, a)) {
      if (f !== null && ml(a)) {
        if (r = f.start, t = f.end, t === void 0 && (t = r), "selectionStart" in a) a.selectionStart = r, a.selectionEnd = Math.min(t, a.value.length);
        else if (t = (r = a.ownerDocument || document) && r.defaultView || window, t.getSelection) {
          t = t.getSelection();
          var v = a.textContent.length, x = Math.min(f.start, v);
          f = f.end === void 0 ? x : Math.min(f.end, v), !t.extend && x > f && (v = f, f = x, x = v), v = zv(a, x);
          var j = zv(
            a,
            f
          );
          v && j && (t.rangeCount !== 1 || t.anchorNode !== v.node || t.anchorOffset !== v.offset || t.focusNode !== j.node || t.focusOffset !== j.offset) && (r = r.createRange(), r.setStart(v.node, v.offset), t.removeAllRanges(), x > f ? (t.addRange(r), t.extend(j.node, j.offset)) : (r.setEnd(j.node, j.offset), t.addRange(r)));
        }
      }
      for (r = [], t = a; t = t.parentNode; ) t.nodeType === 1 && r.push({ element: t, left: t.scrollLeft, top: t.scrollTop });
      for (typeof a.focus == "function" && a.focus(), a = 0; a < r.length; a++) t = r[a], t.element.scrollLeft = t.left, t.element.scrollTop = t.top;
    }
  }
  var p2 = c && "documentMode" in document && 11 >= document.documentMode, no = null, gl = null, Qo = null, vl = !1;
  function Hv(t, r, a) {
    var f = a.window === a ? a.document : a.nodeType === 9 ? a : a.ownerDocument;
    vl || no == null || no !== ve(f) || (f = no, "selectionStart" in f && ml(f) ? f = { start: f.selectionStart, end: f.selectionEnd } : (f = (f.ownerDocument && f.ownerDocument.defaultView || window).getSelection(), f = { anchorNode: f.anchorNode, anchorOffset: f.anchorOffset, focusNode: f.focusNode, focusOffset: f.focusOffset }), Qo && Ko(Qo, f) || (Qo = f, f = aa(gl, "onSelect"), 0 < f.length && (r = new al("onSelect", "select", null, r, a), t.push({ event: r, listeners: f }), r.target = no)));
  }
  function ia(t, r) {
    var a = {};
    return a[t.toLowerCase()] = r.toLowerCase(), a["Webkit" + t] = "webkit" + r, a["Moz" + t] = "moz" + r, a;
  }
  var ro = { animationend: ia("Animation", "AnimationEnd"), animationiteration: ia("Animation", "AnimationIteration"), animationstart: ia("Animation", "AnimationStart"), transitionend: ia("Transition", "TransitionEnd") }, yl = {}, Vv = {};
  c && (Vv = document.createElement("div").style, "AnimationEvent" in window || (delete ro.animationend.animation, delete ro.animationiteration.animation, delete ro.animationstart.animation), "TransitionEvent" in window || delete ro.transitionend.transition);
  function oa(t) {
    if (yl[t]) return yl[t];
    if (!ro[t]) return t;
    var r = ro[t], a;
    for (a in r) if (r.hasOwnProperty(a) && a in Vv) return yl[t] = r[a];
    return t;
  }
  var Uv = oa("animationend"), Gv = oa("animationiteration"), Wv = oa("animationstart"), Yv = oa("transitionend"), Xv = /* @__PURE__ */ new Map(), Kv = "abort auxClick cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(" ");
  function Jr(t, r) {
    Xv.set(t, r), u(r, [t]);
  }
  for (var _l = 0; _l < Kv.length; _l++) {
    var xl = Kv[_l], m2 = xl.toLowerCase(), g2 = xl[0].toUpperCase() + xl.slice(1);
    Jr(m2, "on" + g2);
  }
  Jr(Uv, "onAnimationEnd"), Jr(Gv, "onAnimationIteration"), Jr(Wv, "onAnimationStart"), Jr("dblclick", "onDoubleClick"), Jr("focusin", "onFocus"), Jr("focusout", "onBlur"), Jr(Yv, "onTransitionEnd"), l("onMouseEnter", ["mouseout", "mouseover"]), l("onMouseLeave", ["mouseout", "mouseover"]), l("onPointerEnter", ["pointerout", "pointerover"]), l("onPointerLeave", ["pointerout", "pointerover"]), u("onChange", "change click focusin focusout input keydown keyup selectionchange".split(" ")), u("onSelect", "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(" ")), u("onBeforeInput", ["compositionend", "keypress", "textInput", "paste"]), u("onCompositionEnd", "compositionend focusout keydown keypress keyup mousedown".split(" ")), u("onCompositionStart", "compositionstart focusout keydown keypress keyup mousedown".split(" ")), u("onCompositionUpdate", "compositionupdate focusout keydown keypress keyup mousedown".split(" "));
  var Zo = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), v2 = new Set("cancel close invalid load scroll toggle".split(" ").concat(Zo));
  function Qv(t, r, a) {
    var f = t.type || "unknown-event";
    t.currentTarget = a, Yr(f, r, void 0, t), t.currentTarget = null;
  }
  function Zv(t, r) {
    r = (r & 4) !== 0;
    for (var a = 0; a < t.length; a++) {
      var f = t[a], v = f.event;
      f = f.listeners;
      e: {
        var x = void 0;
        if (r) for (var j = f.length - 1; 0 <= j; j--) {
          var L = f[j], V = L.instance, ue = L.currentTarget;
          if (L = L.listener, V !== x && v.isPropagationStopped()) break e;
          Qv(v, L, ue), x = V;
        }
        else for (j = 0; j < f.length; j++) {
          if (L = f[j], V = L.instance, ue = L.currentTarget, L = L.listener, V !== x && v.isPropagationStopped()) break e;
          Qv(v, L, ue), x = V;
        }
      }
    }
    if (Fn) throw t = yr, Fn = !1, yr = null, t;
  }
  function wt(t, r) {
    var a = r[jl];
    a === void 0 && (a = r[jl] = /* @__PURE__ */ new Set());
    var f = t + "__bubble";
    a.has(f) || (Jv(r, t, 2, !1), a.add(f));
  }
  function wl(t, r, a) {
    var f = 0;
    r && (f |= 4), Jv(a, t, f, r);
  }
  var sa = "_reactListening" + Math.random().toString(36).slice(2);
  function Jo(t) {
    if (!t[sa]) {
      t[sa] = !0, o.forEach(function(a) {
        a !== "selectionchange" && (v2.has(a) || wl(a, !1, t), wl(a, !0, t));
      });
      var r = t.nodeType === 9 ? t : t.ownerDocument;
      r === null || r[sa] || (r[sa] = !0, wl("selectionchange", !1, r));
    }
  }
  function Jv(t, r, a, f) {
    switch (bv(r)) {
      case 1:
        var v = Tk;
        break;
      case 4:
        v = Ik;
        break;
      default:
        v = il;
    }
    a = v.bind(null, r, a, t), v = void 0, !rn || r !== "touchstart" && r !== "touchmove" && r !== "wheel" || (v = !0), f ? v !== void 0 ? t.addEventListener(r, a, { capture: !0, passive: v }) : t.addEventListener(r, a, !0) : v !== void 0 ? t.addEventListener(r, a, { passive: v }) : t.addEventListener(r, a, !1);
  }
  function bl(t, r, a, f, v) {
    var x = f;
    if ((r & 1) === 0 && (r & 2) === 0 && f !== null) e: for (; ; ) {
      if (f === null) return;
      var j = f.tag;
      if (j === 3 || j === 4) {
        var L = f.stateNode.containerInfo;
        if (L === v || L.nodeType === 8 && L.parentNode === v) break;
        if (j === 4) for (j = f.return; j !== null; ) {
          var V = j.tag;
          if ((V === 3 || V === 4) && (V = j.stateNode.containerInfo, V === v || V.nodeType === 8 && V.parentNode === v)) return;
          j = j.return;
        }
        for (; L !== null; ) {
          if (j = Ei(L), j === null) return;
          if (V = j.tag, V === 5 || V === 6) {
            f = x = j;
            continue e;
          }
          L = L.parentNode;
        }
      }
      f = f.return;
    }
    xt(function() {
      var ue = x, pe = Gt(a), me = [];
      e: {
        var he = Xv.get(t);
        if (he !== void 0) {
          var Re = al, Ie = t;
          switch (t) {
            case "keypress":
              if (ea(a) === 0) break e;
            case "keydown":
            case "keyup":
              Re = Wk;
              break;
            case "focusin":
              Ie = "focus", Re = cl;
              break;
            case "focusout":
              Ie = "blur", Re = cl;
              break;
            case "beforeblur":
            case "afterblur":
              Re = cl;
              break;
            case "click":
              if (a.button === 2) break e;
            case "auxclick":
            case "dblclick":
            case "mousedown":
            case "mousemove":
            case "mouseup":
            case "mouseout":
            case "mouseover":
            case "contextmenu":
              Re = Cv;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              Re = Lk;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              Re = Kk;
              break;
            case Uv:
            case Gv:
            case Wv:
              Re = $k;
              break;
            case Yv:
              Re = Zk;
              break;
            case "scroll":
              Re = Pk;
              break;
            case "wheel":
              Re = e2;
              break;
            case "copy":
            case "cut":
            case "paste":
              Re = zk;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              Re = kv;
          }
          var Pe = (r & 4) !== 0, At = !Pe && t === "scroll", re = Pe ? he !== null ? he + "Capture" : null : he;
          Pe = [];
          for (var Q = ue, ie; Q !== null; ) {
            ie = Q;
            var _e = ie.stateNode;
            if (ie.tag === 5 && _e !== null && (ie = _e, re !== null && (_e = Ft(Q, re), _e != null && Pe.push(es(Q, _e, ie)))), At) break;
            Q = Q.return;
          }
          0 < Pe.length && (he = new Re(he, Ie, null, a, pe), me.push({ event: he, listeners: Pe }));
        }
      }
      if ((r & 7) === 0) {
        e: {
          if (he = t === "mouseover" || t === "pointerover", Re = t === "mouseout" || t === "pointerout", he && a !== nn && (Ie = a.relatedTarget || a.fromElement) && (Ei(Ie) || Ie[Ar])) break e;
          if ((Re || he) && (he = pe.window === pe ? pe : (he = pe.ownerDocument) ? he.defaultView || he.parentWindow : window, Re ? (Ie = a.relatedTarget || a.toElement, Re = ue, Ie = Ie ? Ei(Ie) : null, Ie !== null && (At = on(Ie), Ie !== At || Ie.tag !== 5 && Ie.tag !== 6) && (Ie = null)) : (Re = null, Ie = ue), Re !== Ie)) {
            if (Pe = Cv, _e = "onMouseLeave", re = "onMouseEnter", Q = "mouse", (t === "pointerout" || t === "pointerover") && (Pe = kv, _e = "onPointerLeave", re = "onPointerEnter", Q = "pointer"), At = Re == null ? he : so(Re), ie = Ie == null ? he : so(Ie), he = new Pe(_e, Q + "leave", Re, a, pe), he.target = At, he.relatedTarget = ie, _e = null, Ei(pe) === ue && (Pe = new Pe(re, Q + "enter", Ie, a, pe), Pe.target = ie, Pe.relatedTarget = At, _e = Pe), At = _e, Re && Ie) t: {
              for (Pe = Re, re = Ie, Q = 0, ie = Pe; ie; ie = io(ie)) Q++;
              for (ie = 0, _e = re; _e; _e = io(_e)) ie++;
              for (; 0 < Q - ie; ) Pe = io(Pe), Q--;
              for (; 0 < ie - Q; ) re = io(re), ie--;
              for (; Q--; ) {
                if (Pe === re || re !== null && Pe === re.alternate) break t;
                Pe = io(Pe), re = io(re);
              }
              Pe = null;
            }
            else Pe = null;
            Re !== null && ey(me, he, Re, Pe, !1), Ie !== null && At !== null && ey(me, At, Ie, Pe, !0);
          }
        }
        e: {
          if (he = ue ? so(ue) : window, Re = he.nodeName && he.nodeName.toLowerCase(), Re === "select" || Re === "input" && he.type === "file") var Ae = a2;
          else if (Pv(he)) if (Lv) Ae = f2;
          else {
            Ae = l2;
            var $e = u2;
          }
          else (Re = he.nodeName) && Re.toLowerCase() === "input" && (he.type === "checkbox" || he.type === "radio") && (Ae = c2);
          if (Ae && (Ae = Ae(t, ue))) {
            Av(me, Ae, a, pe);
            break e;
          }
          $e && $e(t, he, ue), t === "focusout" && ($e = he._wrapperState) && $e.controlled && he.type === "number" && gt(he, "number", he.value);
        }
        switch ($e = ue ? so(ue) : window, t) {
          case "focusin":
            (Pv($e) || $e.contentEditable === "true") && (no = $e, gl = ue, Qo = null);
            break;
          case "focusout":
            Qo = gl = no = null;
            break;
          case "mousedown":
            vl = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            vl = !1, Hv(me, a, pe);
            break;
          case "selectionchange":
            if (p2) break;
          case "keydown":
          case "keyup":
            Hv(me, a, pe);
        }
        var De;
        if (dl) e: {
          switch (t) {
            case "compositionstart":
              var He = "onCompositionStart";
              break e;
            case "compositionend":
              He = "onCompositionEnd";
              break e;
            case "compositionupdate":
              He = "onCompositionUpdate";
              break e;
          }
          He = void 0;
        }
        else to ? Tv(t, a) && (He = "onCompositionEnd") : t === "keydown" && a.keyCode === 229 && (He = "onCompositionStart");
        He && (jv && a.locale !== "ko" && (to || He !== "onCompositionStart" ? He === "onCompositionEnd" && to && (De = Sv()) : (Zr = pe, sl = "value" in Zr ? Zr.value : Zr.textContent, to = !0)), $e = aa(ue, He), 0 < $e.length && (He = new Nv(He, t, null, a, pe), me.push({ event: He, listeners: $e }), De ? He.data = De : (De = Iv(a), De !== null && (He.data = De)))), (De = n2 ? r2(t, a) : i2(t, a)) && (ue = aa(ue, "onBeforeInput"), 0 < ue.length && (pe = new Nv("onBeforeInput", "beforeinput", null, a, pe), me.push({ event: pe, listeners: ue }), pe.data = De));
      }
      Zv(me, r);
    });
  }
  function es(t, r, a) {
    return { instance: t, listener: r, currentTarget: a };
  }
  function aa(t, r) {
    for (var a = r + "Capture", f = []; t !== null; ) {
      var v = t, x = v.stateNode;
      v.tag === 5 && x !== null && (v = x, x = Ft(t, a), x != null && f.unshift(es(t, x, v)), x = Ft(t, r), x != null && f.push(es(t, x, v))), t = t.return;
    }
    return f;
  }
  function io(t) {
    if (t === null) return null;
    do
      t = t.return;
    while (t && t.tag !== 5);
    return t || null;
  }
  function ey(t, r, a, f, v) {
    for (var x = r._reactName, j = []; a !== null && a !== f; ) {
      var L = a, V = L.alternate, ue = L.stateNode;
      if (V !== null && V === f) break;
      L.tag === 5 && ue !== null && (L = ue, v ? (V = Ft(a, x), V != null && j.unshift(es(a, V, L))) : v || (V = Ft(a, x), V != null && j.push(es(a, V, L)))), a = a.return;
    }
    j.length !== 0 && t.push({ event: r, listeners: j });
  }
  var y2 = /\r\n?/g, _2 = /\u0000|\uFFFD/g;
  function ty(t) {
    return (typeof t == "string" ? t : "" + t).replace(y2, `
`).replace(_2, "");
  }
  function ua(t, r, a) {
    if (r = ty(r), ty(t) !== r && a) throw Error(i(425));
  }
  function la() {
  }
  var Sl = null, El = null;
  function Cl(t, r) {
    return t === "textarea" || t === "noscript" || typeof r.children == "string" || typeof r.children == "number" || typeof r.dangerouslySetInnerHTML == "object" && r.dangerouslySetInnerHTML !== null && r.dangerouslySetInnerHTML.__html != null;
  }
  var Nl = typeof setTimeout == "function" ? setTimeout : void 0, x2 = typeof clearTimeout == "function" ? clearTimeout : void 0, ny = typeof Promise == "function" ? Promise : void 0, w2 = typeof queueMicrotask == "function" ? queueMicrotask : typeof ny < "u" ? function(t) {
    return ny.resolve(null).then(t).catch(b2);
  } : Nl;
  function b2(t) {
    setTimeout(function() {
      throw t;
    });
  }
  function kl(t, r) {
    var a = r, f = 0;
    do {
      var v = a.nextSibling;
      if (t.removeChild(a), v && v.nodeType === 8) if (a = v.data, a === "/$") {
        if (f === 0) {
          t.removeChild(v), Vo(r);
          return;
        }
        f--;
      } else a !== "$" && a !== "$?" && a !== "$!" || f++;
      a = v;
    } while (a);
    Vo(r);
  }
  function ei(t) {
    for (; t != null; t = t.nextSibling) {
      var r = t.nodeType;
      if (r === 1 || r === 3) break;
      if (r === 8) {
        if (r = t.data, r === "$" || r === "$!" || r === "$?") break;
        if (r === "/$") return null;
      }
    }
    return t;
  }
  function ry(t) {
    t = t.previousSibling;
    for (var r = 0; t; ) {
      if (t.nodeType === 8) {
        var a = t.data;
        if (a === "$" || a === "$!" || a === "$?") {
          if (r === 0) return t;
          r--;
        } else a === "/$" && r++;
      }
      t = t.previousSibling;
    }
    return null;
  }
  var oo = Math.random().toString(36).slice(2), wr = "__reactFiber$" + oo, ts = "__reactProps$" + oo, Ar = "__reactContainer$" + oo, jl = "__reactEvents$" + oo, S2 = "__reactListeners$" + oo, E2 = "__reactHandles$" + oo;
  function Ei(t) {
    var r = t[wr];
    if (r) return r;
    for (var a = t.parentNode; a; ) {
      if (r = a[Ar] || a[wr]) {
        if (a = r.alternate, r.child !== null || a !== null && a.child !== null) for (t = ry(t); t !== null; ) {
          if (a = t[wr]) return a;
          t = ry(t);
        }
        return r;
      }
      t = a, a = t.parentNode;
    }
    return null;
  }
  function ns(t) {
    return t = t[wr] || t[Ar], !t || t.tag !== 5 && t.tag !== 6 && t.tag !== 13 && t.tag !== 3 ? null : t;
  }
  function so(t) {
    if (t.tag === 5 || t.tag === 6) return t.stateNode;
    throw Error(i(33));
  }
  function ca(t) {
    return t[ts] || null;
  }
  var Rl = [], ao = -1;
  function ti(t) {
    return { current: t };
  }
  function bt(t) {
    0 > ao || (t.current = Rl[ao], Rl[ao] = null, ao--);
  }
  function _t(t, r) {
    ao++, Rl[ao] = t.current, t.current = r;
  }
  var ni = {}, cn = ti(ni), xn = ti(!1), Ci = ni;
  function uo(t, r) {
    var a = t.type.contextTypes;
    if (!a) return ni;
    var f = t.stateNode;
    if (f && f.__reactInternalMemoizedUnmaskedChildContext === r) return f.__reactInternalMemoizedMaskedChildContext;
    var v = {}, x;
    for (x in a) v[x] = r[x];
    return f && (t = t.stateNode, t.__reactInternalMemoizedUnmaskedChildContext = r, t.__reactInternalMemoizedMaskedChildContext = v), v;
  }
  function wn(t) {
    return t = t.childContextTypes, t != null;
  }
  function fa() {
    bt(xn), bt(cn);
  }
  function iy(t, r, a) {
    if (cn.current !== ni) throw Error(i(168));
    _t(cn, r), _t(xn, a);
  }
  function oy(t, r, a) {
    var f = t.stateNode;
    if (r = r.childContextTypes, typeof f.getChildContext != "function") return a;
    f = f.getChildContext();
    for (var v in f) if (!(v in r)) throw Error(i(108, se(t) || "Unknown", v));
    return X({}, a, f);
  }
  function da(t) {
    return t = (t = t.stateNode) && t.__reactInternalMemoizedMergedChildContext || ni, Ci = cn.current, _t(cn, t), _t(xn, xn.current), !0;
  }
  function sy(t, r, a) {
    var f = t.stateNode;
    if (!f) throw Error(i(169));
    a ? (t = oy(t, r, Ci), f.__reactInternalMemoizedMergedChildContext = t, bt(xn), bt(cn), _t(cn, t)) : bt(xn), _t(xn, a);
  }
  var Lr = null, ha = !1, Ml = !1;
  function ay(t) {
    Lr === null ? Lr = [t] : Lr.push(t);
  }
  function C2(t) {
    ha = !0, ay(t);
  }
  function ri() {
    if (!Ml && Lr !== null) {
      Ml = !0;
      var t = 0, r = qe;
      try {
        var a = Lr;
        for (qe = 1; t < a.length; t++) {
          var f = a[t];
          do
            f = f(!0);
          while (f !== null);
        }
        Lr = null, ha = !1;
      } catch (v) {
        throw Lr !== null && (Lr = Lr.slice(t + 1)), We(an, ri), v;
      } finally {
        qe = r, Ml = !1;
      }
    }
    return null;
  }
  var lo = [], co = 0, pa = null, ma = 0, Vn = [], Un = 0, Ni = null, qr = 1, Or = "";
  function ki(t, r) {
    lo[co++] = ma, lo[co++] = pa, pa = t, ma = r;
  }
  function uy(t, r, a) {
    Vn[Un++] = qr, Vn[Un++] = Or, Vn[Un++] = Ni, Ni = t;
    var f = qr;
    t = Or;
    var v = 32 - mt(f) - 1;
    f &= ~(1 << v), a += 1;
    var x = 32 - mt(r) + v;
    if (30 < x) {
      var j = v - v % 5;
      x = (f & (1 << j) - 1).toString(32), f >>= j, v -= j, qr = 1 << 32 - mt(r) + v | a << v | f, Or = x + t;
    } else qr = 1 << x | a << v | f, Or = t;
  }
  function Tl(t) {
    t.return !== null && (ki(t, 1), uy(t, 1, 0));
  }
  function Il(t) {
    for (; t === pa; ) pa = lo[--co], lo[co] = null, ma = lo[--co], lo[co] = null;
    for (; t === Ni; ) Ni = Vn[--Un], Vn[Un] = null, Or = Vn[--Un], Vn[Un] = null, qr = Vn[--Un], Vn[Un] = null;
  }
  var An = null, Ln = null, Nt = !1, ir = null;
  function ly(t, r) {
    var a = Xn(5, null, null, 0);
    a.elementType = "DELETED", a.stateNode = r, a.return = t, r = t.deletions, r === null ? (t.deletions = [a], t.flags |= 16) : r.push(a);
  }
  function cy(t, r) {
    switch (t.tag) {
      case 5:
        var a = t.type;
        return r = r.nodeType !== 1 || a.toLowerCase() !== r.nodeName.toLowerCase() ? null : r, r !== null ? (t.stateNode = r, An = t, Ln = ei(r.firstChild), !0) : !1;
      case 6:
        return r = t.pendingProps === "" || r.nodeType !== 3 ? null : r, r !== null ? (t.stateNode = r, An = t, Ln = null, !0) : !1;
      case 13:
        return r = r.nodeType !== 8 ? null : r, r !== null ? (a = Ni !== null ? { id: qr, overflow: Or } : null, t.memoizedState = { dehydrated: r, treeContext: a, retryLane: 1073741824 }, a = Xn(18, null, null, 0), a.stateNode = r, a.return = t, t.child = a, An = t, Ln = null, !0) : !1;
      default:
        return !1;
    }
  }
  function Pl(t) {
    return (t.mode & 1) !== 0 && (t.flags & 128) === 0;
  }
  function Al(t) {
    if (Nt) {
      var r = Ln;
      if (r) {
        var a = r;
        if (!cy(t, r)) {
          if (Pl(t)) throw Error(i(418));
          r = ei(a.nextSibling);
          var f = An;
          r && cy(t, r) ? ly(f, a) : (t.flags = t.flags & -4097 | 2, Nt = !1, An = t);
        }
      } else {
        if (Pl(t)) throw Error(i(418));
        t.flags = t.flags & -4097 | 2, Nt = !1, An = t;
      }
    }
  }
  function fy(t) {
    for (t = t.return; t !== null && t.tag !== 5 && t.tag !== 3 && t.tag !== 13; ) t = t.return;
    An = t;
  }
  function ga(t) {
    if (t !== An) return !1;
    if (!Nt) return fy(t), Nt = !0, !1;
    var r;
    if ((r = t.tag !== 3) && !(r = t.tag !== 5) && (r = t.type, r = r !== "head" && r !== "body" && !Cl(t.type, t.memoizedProps)), r && (r = Ln)) {
      if (Pl(t)) throw dy(), Error(i(418));
      for (; r; ) ly(t, r), r = ei(r.nextSibling);
    }
    if (fy(t), t.tag === 13) {
      if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
      e: {
        for (t = t.nextSibling, r = 0; t; ) {
          if (t.nodeType === 8) {
            var a = t.data;
            if (a === "/$") {
              if (r === 0) {
                Ln = ei(t.nextSibling);
                break e;
              }
              r--;
            } else a !== "$" && a !== "$!" && a !== "$?" || r++;
          }
          t = t.nextSibling;
        }
        Ln = null;
      }
    } else Ln = An ? ei(t.stateNode.nextSibling) : null;
    return !0;
  }
  function dy() {
    for (var t = Ln; t; ) t = ei(t.nextSibling);
  }
  function fo() {
    Ln = An = null, Nt = !1;
  }
  function Ll(t) {
    ir === null ? ir = [t] : ir.push(t);
  }
  var N2 = k.ReactCurrentBatchConfig;
  function rs(t, r, a) {
    if (t = a.ref, t !== null && typeof t != "function" && typeof t != "object") {
      if (a._owner) {
        if (a = a._owner, a) {
          if (a.tag !== 1) throw Error(i(309));
          var f = a.stateNode;
        }
        if (!f) throw Error(i(147, t));
        var v = f, x = "" + t;
        return r !== null && r.ref !== null && typeof r.ref == "function" && r.ref._stringRef === x ? r.ref : (r = function(j) {
          var L = v.refs;
          j === null ? delete L[x] : L[x] = j;
        }, r._stringRef = x, r);
      }
      if (typeof t != "string") throw Error(i(284));
      if (!a._owner) throw Error(i(290, t));
    }
    return t;
  }
  function va(t, r) {
    throw t = Object.prototype.toString.call(r), Error(i(31, t === "[object Object]" ? "object with keys {" + Object.keys(r).join(", ") + "}" : t));
  }
  function hy(t) {
    var r = t._init;
    return r(t._payload);
  }
  function py(t) {
    function r(re, Q) {
      if (t) {
        var ie = re.deletions;
        ie === null ? (re.deletions = [Q], re.flags |= 16) : ie.push(Q);
      }
    }
    function a(re, Q) {
      if (!t) return null;
      for (; Q !== null; ) r(re, Q), Q = Q.sibling;
      return null;
    }
    function f(re, Q) {
      for (re = /* @__PURE__ */ new Map(); Q !== null; ) Q.key !== null ? re.set(Q.key, Q) : re.set(Q.index, Q), Q = Q.sibling;
      return re;
    }
    function v(re, Q) {
      return re = fi(re, Q), re.index = 0, re.sibling = null, re;
    }
    function x(re, Q, ie) {
      return re.index = ie, t ? (ie = re.alternate, ie !== null ? (ie = ie.index, ie < Q ? (re.flags |= 2, Q) : ie) : (re.flags |= 2, Q)) : (re.flags |= 1048576, Q);
    }
    function j(re) {
      return t && re.alternate === null && (re.flags |= 2), re;
    }
    function L(re, Q, ie, _e) {
      return Q === null || Q.tag !== 6 ? (Q = Nc(ie, re.mode, _e), Q.return = re, Q) : (Q = v(Q, ie), Q.return = re, Q);
    }
    function V(re, Q, ie, _e) {
      var Ae = ie.type;
      return Ae === I ? pe(re, Q, ie.props.children, _e, ie.key) : Q !== null && (Q.elementType === Ae || typeof Ae == "object" && Ae !== null && Ae.$$typeof === W && hy(Ae) === Q.type) ? (_e = v(Q, ie.props), _e.ref = rs(re, Q, ie), _e.return = re, _e) : (_e = Fa(ie.type, ie.key, ie.props, null, re.mode, _e), _e.ref = rs(re, Q, ie), _e.return = re, _e);
    }
    function ue(re, Q, ie, _e) {
      return Q === null || Q.tag !== 4 || Q.stateNode.containerInfo !== ie.containerInfo || Q.stateNode.implementation !== ie.implementation ? (Q = kc(ie, re.mode, _e), Q.return = re, Q) : (Q = v(Q, ie.children || []), Q.return = re, Q);
    }
    function pe(re, Q, ie, _e, Ae) {
      return Q === null || Q.tag !== 7 ? (Q = Li(ie, re.mode, _e, Ae), Q.return = re, Q) : (Q = v(Q, ie), Q.return = re, Q);
    }
    function me(re, Q, ie) {
      if (typeof Q == "string" && Q !== "" || typeof Q == "number") return Q = Nc("" + Q, re.mode, ie), Q.return = re, Q;
      if (typeof Q == "object" && Q !== null) {
        switch (Q.$$typeof) {
          case R:
            return ie = Fa(Q.type, Q.key, Q.props, null, re.mode, ie), ie.ref = rs(re, null, Q), ie.return = re, ie;
          case M:
            return Q = kc(Q, re.mode, ie), Q.return = re, Q;
          case W:
            var _e = Q._init;
            return me(re, _e(Q._payload), ie);
        }
        if (Ve(Q) || F(Q)) return Q = Li(Q, re.mode, ie, null), Q.return = re, Q;
        va(re, Q);
      }
      return null;
    }
    function he(re, Q, ie, _e) {
      var Ae = Q !== null ? Q.key : null;
      if (typeof ie == "string" && ie !== "" || typeof ie == "number") return Ae !== null ? null : L(re, Q, "" + ie, _e);
      if (typeof ie == "object" && ie !== null) {
        switch (ie.$$typeof) {
          case R:
            return ie.key === Ae ? V(re, Q, ie, _e) : null;
          case M:
            return ie.key === Ae ? ue(re, Q, ie, _e) : null;
          case W:
            return Ae = ie._init, he(
              re,
              Q,
              Ae(ie._payload),
              _e
            );
        }
        if (Ve(ie) || F(ie)) return Ae !== null ? null : pe(re, Q, ie, _e, null);
        va(re, ie);
      }
      return null;
    }
    function Re(re, Q, ie, _e, Ae) {
      if (typeof _e == "string" && _e !== "" || typeof _e == "number") return re = re.get(ie) || null, L(Q, re, "" + _e, Ae);
      if (typeof _e == "object" && _e !== null) {
        switch (_e.$$typeof) {
          case R:
            return re = re.get(_e.key === null ? ie : _e.key) || null, V(Q, re, _e, Ae);
          case M:
            return re = re.get(_e.key === null ? ie : _e.key) || null, ue(Q, re, _e, Ae);
          case W:
            var $e = _e._init;
            return Re(re, Q, ie, $e(_e._payload), Ae);
        }
        if (Ve(_e) || F(_e)) return re = re.get(ie) || null, pe(Q, re, _e, Ae, null);
        va(Q, _e);
      }
      return null;
    }
    function Ie(re, Q, ie, _e) {
      for (var Ae = null, $e = null, De = Q, He = Q = 0, Xt = null; De !== null && He < ie.length; He++) {
        De.index > He ? (Xt = De, De = null) : Xt = De.sibling;
        var rt = he(re, De, ie[He], _e);
        if (rt === null) {
          De === null && (De = Xt);
          break;
        }
        t && De && rt.alternate === null && r(re, De), Q = x(rt, Q, He), $e === null ? Ae = rt : $e.sibling = rt, $e = rt, De = Xt;
      }
      if (He === ie.length) return a(re, De), Nt && ki(re, He), Ae;
      if (De === null) {
        for (; He < ie.length; He++) De = me(re, ie[He], _e), De !== null && (Q = x(De, Q, He), $e === null ? Ae = De : $e.sibling = De, $e = De);
        return Nt && ki(re, He), Ae;
      }
      for (De = f(re, De); He < ie.length; He++) Xt = Re(De, re, He, ie[He], _e), Xt !== null && (t && Xt.alternate !== null && De.delete(Xt.key === null ? He : Xt.key), Q = x(Xt, Q, He), $e === null ? Ae = Xt : $e.sibling = Xt, $e = Xt);
      return t && De.forEach(function(di) {
        return r(re, di);
      }), Nt && ki(re, He), Ae;
    }
    function Pe(re, Q, ie, _e) {
      var Ae = F(ie);
      if (typeof Ae != "function") throw Error(i(150));
      if (ie = Ae.call(ie), ie == null) throw Error(i(151));
      for (var $e = Ae = null, De = Q, He = Q = 0, Xt = null, rt = ie.next(); De !== null && !rt.done; He++, rt = ie.next()) {
        De.index > He ? (Xt = De, De = null) : Xt = De.sibling;
        var di = he(re, De, rt.value, _e);
        if (di === null) {
          De === null && (De = Xt);
          break;
        }
        t && De && di.alternate === null && r(re, De), Q = x(di, Q, He), $e === null ? Ae = di : $e.sibling = di, $e = di, De = Xt;
      }
      if (rt.done) return a(
        re,
        De
      ), Nt && ki(re, He), Ae;
      if (De === null) {
        for (; !rt.done; He++, rt = ie.next()) rt = me(re, rt.value, _e), rt !== null && (Q = x(rt, Q, He), $e === null ? Ae = rt : $e.sibling = rt, $e = rt);
        return Nt && ki(re, He), Ae;
      }
      for (De = f(re, De); !rt.done; He++, rt = ie.next()) rt = Re(De, re, He, rt.value, _e), rt !== null && (t && rt.alternate !== null && De.delete(rt.key === null ? He : rt.key), Q = x(rt, Q, He), $e === null ? Ae = rt : $e.sibling = rt, $e = rt);
      return t && De.forEach(function(oj) {
        return r(re, oj);
      }), Nt && ki(re, He), Ae;
    }
    function At(re, Q, ie, _e) {
      if (typeof ie == "object" && ie !== null && ie.type === I && ie.key === null && (ie = ie.props.children), typeof ie == "object" && ie !== null) {
        switch (ie.$$typeof) {
          case R:
            e: {
              for (var Ae = ie.key, $e = Q; $e !== null; ) {
                if ($e.key === Ae) {
                  if (Ae = ie.type, Ae === I) {
                    if ($e.tag === 7) {
                      a(re, $e.sibling), Q = v($e, ie.props.children), Q.return = re, re = Q;
                      break e;
                    }
                  } else if ($e.elementType === Ae || typeof Ae == "object" && Ae !== null && Ae.$$typeof === W && hy(Ae) === $e.type) {
                    a(re, $e.sibling), Q = v($e, ie.props), Q.ref = rs(re, $e, ie), Q.return = re, re = Q;
                    break e;
                  }
                  a(re, $e);
                  break;
                } else r(re, $e);
                $e = $e.sibling;
              }
              ie.type === I ? (Q = Li(ie.props.children, re.mode, _e, ie.key), Q.return = re, re = Q) : (_e = Fa(ie.type, ie.key, ie.props, null, re.mode, _e), _e.ref = rs(re, Q, ie), _e.return = re, re = _e);
            }
            return j(re);
          case M:
            e: {
              for ($e = ie.key; Q !== null; ) {
                if (Q.key === $e) if (Q.tag === 4 && Q.stateNode.containerInfo === ie.containerInfo && Q.stateNode.implementation === ie.implementation) {
                  a(re, Q.sibling), Q = v(Q, ie.children || []), Q.return = re, re = Q;
                  break e;
                } else {
                  a(re, Q);
                  break;
                }
                else r(re, Q);
                Q = Q.sibling;
              }
              Q = kc(ie, re.mode, _e), Q.return = re, re = Q;
            }
            return j(re);
          case W:
            return $e = ie._init, At(re, Q, $e(ie._payload), _e);
        }
        if (Ve(ie)) return Ie(re, Q, ie, _e);
        if (F(ie)) return Pe(re, Q, ie, _e);
        va(re, ie);
      }
      return typeof ie == "string" && ie !== "" || typeof ie == "number" ? (ie = "" + ie, Q !== null && Q.tag === 6 ? (a(re, Q.sibling), Q = v(Q, ie), Q.return = re, re = Q) : (a(re, Q), Q = Nc(ie, re.mode, _e), Q.return = re, re = Q), j(re)) : a(re, Q);
    }
    return At;
  }
  var ho = py(!0), my = py(!1), ya = ti(null), _a = null, po = null, ql = null;
  function Ol() {
    ql = po = _a = null;
  }
  function $l(t) {
    var r = ya.current;
    bt(ya), t._currentValue = r;
  }
  function Dl(t, r, a) {
    for (; t !== null; ) {
      var f = t.alternate;
      if ((t.childLanes & r) !== r ? (t.childLanes |= r, f !== null && (f.childLanes |= r)) : f !== null && (f.childLanes & r) !== r && (f.childLanes |= r), t === a) break;
      t = t.return;
    }
  }
  function mo(t, r) {
    _a = t, ql = po = null, t = t.dependencies, t !== null && t.firstContext !== null && ((t.lanes & r) !== 0 && (bn = !0), t.firstContext = null);
  }
  function Gn(t) {
    var r = t._currentValue;
    if (ql !== t) if (t = { context: t, memoizedValue: r, next: null }, po === null) {
      if (_a === null) throw Error(i(308));
      po = t, _a.dependencies = { lanes: 0, firstContext: t };
    } else po = po.next = t;
    return r;
  }
  var ji = null;
  function zl(t) {
    ji === null ? ji = [t] : ji.push(t);
  }
  function gy(t, r, a, f) {
    var v = r.interleaved;
    return v === null ? (a.next = a, zl(r)) : (a.next = v.next, v.next = a), r.interleaved = a, $r(t, f);
  }
  function $r(t, r) {
    t.lanes |= r;
    var a = t.alternate;
    for (a !== null && (a.lanes |= r), a = t, t = t.return; t !== null; ) t.childLanes |= r, a = t.alternate, a !== null && (a.childLanes |= r), a = t, t = t.return;
    return a.tag === 3 ? a.stateNode : null;
  }
  var ii = !1;
  function Fl(t) {
    t.updateQueue = { baseState: t.memoizedState, firstBaseUpdate: null, lastBaseUpdate: null, shared: { pending: null, interleaved: null, lanes: 0 }, effects: null };
  }
  function vy(t, r) {
    t = t.updateQueue, r.updateQueue === t && (r.updateQueue = { baseState: t.baseState, firstBaseUpdate: t.firstBaseUpdate, lastBaseUpdate: t.lastBaseUpdate, shared: t.shared, effects: t.effects });
  }
  function Dr(t, r) {
    return { eventTime: t, lane: r, tag: 0, payload: null, callback: null, next: null };
  }
  function oi(t, r, a) {
    var f = t.updateQueue;
    if (f === null) return null;
    if (f = f.shared, (Je & 2) !== 0) {
      var v = f.pending;
      return v === null ? r.next = r : (r.next = v.next, v.next = r), f.pending = r, $r(t, a);
    }
    return v = f.interleaved, v === null ? (r.next = r, zl(f)) : (r.next = v.next, v.next = r), f.interleaved = r, $r(t, a);
  }
  function xa(t, r, a) {
    if (r = r.updateQueue, r !== null && (r = r.shared, (a & 4194240) !== 0)) {
      var f = r.lanes;
      f &= t.pendingLanes, a |= f, r.lanes = a, Oe(t, a);
    }
  }
  function yy(t, r) {
    var a = t.updateQueue, f = t.alternate;
    if (f !== null && (f = f.updateQueue, a === f)) {
      var v = null, x = null;
      if (a = a.firstBaseUpdate, a !== null) {
        do {
          var j = { eventTime: a.eventTime, lane: a.lane, tag: a.tag, payload: a.payload, callback: a.callback, next: null };
          x === null ? v = x = j : x = x.next = j, a = a.next;
        } while (a !== null);
        x === null ? v = x = r : x = x.next = r;
      } else v = x = r;
      a = { baseState: f.baseState, firstBaseUpdate: v, lastBaseUpdate: x, shared: f.shared, effects: f.effects }, t.updateQueue = a;
      return;
    }
    t = a.lastBaseUpdate, t === null ? a.firstBaseUpdate = r : t.next = r, a.lastBaseUpdate = r;
  }
  function wa(t, r, a, f) {
    var v = t.updateQueue;
    ii = !1;
    var x = v.firstBaseUpdate, j = v.lastBaseUpdate, L = v.shared.pending;
    if (L !== null) {
      v.shared.pending = null;
      var V = L, ue = V.next;
      V.next = null, j === null ? x = ue : j.next = ue, j = V;
      var pe = t.alternate;
      pe !== null && (pe = pe.updateQueue, L = pe.lastBaseUpdate, L !== j && (L === null ? pe.firstBaseUpdate = ue : L.next = ue, pe.lastBaseUpdate = V));
    }
    if (x !== null) {
      var me = v.baseState;
      j = 0, pe = ue = V = null, L = x;
      do {
        var he = L.lane, Re = L.eventTime;
        if ((f & he) === he) {
          pe !== null && (pe = pe.next = {
            eventTime: Re,
            lane: 0,
            tag: L.tag,
            payload: L.payload,
            callback: L.callback,
            next: null
          });
          e: {
            var Ie = t, Pe = L;
            switch (he = r, Re = a, Pe.tag) {
              case 1:
                if (Ie = Pe.payload, typeof Ie == "function") {
                  me = Ie.call(Re, me, he);
                  break e;
                }
                me = Ie;
                break e;
              case 3:
                Ie.flags = Ie.flags & -65537 | 128;
              case 0:
                if (Ie = Pe.payload, he = typeof Ie == "function" ? Ie.call(Re, me, he) : Ie, he == null) break e;
                me = X({}, me, he);
                break e;
              case 2:
                ii = !0;
            }
          }
          L.callback !== null && L.lane !== 0 && (t.flags |= 64, he = v.effects, he === null ? v.effects = [L] : he.push(L));
        } else Re = { eventTime: Re, lane: he, tag: L.tag, payload: L.payload, callback: L.callback, next: null }, pe === null ? (ue = pe = Re, V = me) : pe = pe.next = Re, j |= he;
        if (L = L.next, L === null) {
          if (L = v.shared.pending, L === null) break;
          he = L, L = he.next, he.next = null, v.lastBaseUpdate = he, v.shared.pending = null;
        }
      } while (!0);
      if (pe === null && (V = me), v.baseState = V, v.firstBaseUpdate = ue, v.lastBaseUpdate = pe, r = v.shared.interleaved, r !== null) {
        v = r;
        do
          j |= v.lane, v = v.next;
        while (v !== r);
      } else x === null && (v.shared.lanes = 0);
      Ti |= j, t.lanes = j, t.memoizedState = me;
    }
  }
  function _y(t, r, a) {
    if (t = r.effects, r.effects = null, t !== null) for (r = 0; r < t.length; r++) {
      var f = t[r], v = f.callback;
      if (v !== null) {
        if (f.callback = null, f = a, typeof v != "function") throw Error(i(191, v));
        v.call(f);
      }
    }
  }
  var is = {}, br = ti(is), os = ti(is), ss = ti(is);
  function Ri(t) {
    if (t === is) throw Error(i(174));
    return t;
  }
  function Bl(t, r) {
    switch (_t(ss, r), _t(os, t), _t(br, is), t = r.nodeType, t) {
      case 9:
      case 11:
        r = (r = r.documentElement) ? r.namespaceURI : Ct(null, "");
        break;
      default:
        t = t === 8 ? r.parentNode : r, r = t.namespaceURI || null, t = t.tagName, r = Ct(r, t);
    }
    bt(br), _t(br, r);
  }
  function go() {
    bt(br), bt(os), bt(ss);
  }
  function xy(t) {
    Ri(ss.current);
    var r = Ri(br.current), a = Ct(r, t.type);
    r !== a && (_t(os, t), _t(br, a));
  }
  function Hl(t) {
    os.current === t && (bt(br), bt(os));
  }
  var Rt = ti(0);
  function ba(t) {
    for (var r = t; r !== null; ) {
      if (r.tag === 13) {
        var a = r.memoizedState;
        if (a !== null && (a = a.dehydrated, a === null || a.data === "$?" || a.data === "$!")) return r;
      } else if (r.tag === 19 && r.memoizedProps.revealOrder !== void 0) {
        if ((r.flags & 128) !== 0) return r;
      } else if (r.child !== null) {
        r.child.return = r, r = r.child;
        continue;
      }
      if (r === t) break;
      for (; r.sibling === null; ) {
        if (r.return === null || r.return === t) return null;
        r = r.return;
      }
      r.sibling.return = r.return, r = r.sibling;
    }
    return null;
  }
  var Vl = [];
  function Ul() {
    for (var t = 0; t < Vl.length; t++) Vl[t]._workInProgressVersionPrimary = null;
    Vl.length = 0;
  }
  var Sa = k.ReactCurrentDispatcher, Gl = k.ReactCurrentBatchConfig, Mi = 0, Mt = null, Vt = null, Wt = null, Ea = !1, as = !1, us = 0, k2 = 0;
  function fn() {
    throw Error(i(321));
  }
  function Wl(t, r) {
    if (r === null) return !1;
    for (var a = 0; a < r.length && a < t.length; a++) if (!rr(t[a], r[a])) return !1;
    return !0;
  }
  function Yl(t, r, a, f, v, x) {
    if (Mi = x, Mt = r, r.memoizedState = null, r.updateQueue = null, r.lanes = 0, Sa.current = t === null || t.memoizedState === null ? T2 : I2, t = a(f, v), as) {
      x = 0;
      do {
        if (as = !1, us = 0, 25 <= x) throw Error(i(301));
        x += 1, Wt = Vt = null, r.updateQueue = null, Sa.current = P2, t = a(f, v);
      } while (as);
    }
    if (Sa.current = ka, r = Vt !== null && Vt.next !== null, Mi = 0, Wt = Vt = Mt = null, Ea = !1, r) throw Error(i(300));
    return t;
  }
  function Xl() {
    var t = us !== 0;
    return us = 0, t;
  }
  function Sr() {
    var t = { memoizedState: null, baseState: null, baseQueue: null, queue: null, next: null };
    return Wt === null ? Mt.memoizedState = Wt = t : Wt = Wt.next = t, Wt;
  }
  function Wn() {
    if (Vt === null) {
      var t = Mt.alternate;
      t = t !== null ? t.memoizedState : null;
    } else t = Vt.next;
    var r = Wt === null ? Mt.memoizedState : Wt.next;
    if (r !== null) Wt = r, Vt = t;
    else {
      if (t === null) throw Error(i(310));
      Vt = t, t = { memoizedState: Vt.memoizedState, baseState: Vt.baseState, baseQueue: Vt.baseQueue, queue: Vt.queue, next: null }, Wt === null ? Mt.memoizedState = Wt = t : Wt = Wt.next = t;
    }
    return Wt;
  }
  function ls(t, r) {
    return typeof r == "function" ? r(t) : r;
  }
  function Kl(t) {
    var r = Wn(), a = r.queue;
    if (a === null) throw Error(i(311));
    a.lastRenderedReducer = t;
    var f = Vt, v = f.baseQueue, x = a.pending;
    if (x !== null) {
      if (v !== null) {
        var j = v.next;
        v.next = x.next, x.next = j;
      }
      f.baseQueue = v = x, a.pending = null;
    }
    if (v !== null) {
      x = v.next, f = f.baseState;
      var L = j = null, V = null, ue = x;
      do {
        var pe = ue.lane;
        if ((Mi & pe) === pe) V !== null && (V = V.next = { lane: 0, action: ue.action, hasEagerState: ue.hasEagerState, eagerState: ue.eagerState, next: null }), f = ue.hasEagerState ? ue.eagerState : t(f, ue.action);
        else {
          var me = {
            lane: pe,
            action: ue.action,
            hasEagerState: ue.hasEagerState,
            eagerState: ue.eagerState,
            next: null
          };
          V === null ? (L = V = me, j = f) : V = V.next = me, Mt.lanes |= pe, Ti |= pe;
        }
        ue = ue.next;
      } while (ue !== null && ue !== x);
      V === null ? j = f : V.next = L, rr(f, r.memoizedState) || (bn = !0), r.memoizedState = f, r.baseState = j, r.baseQueue = V, a.lastRenderedState = f;
    }
    if (t = a.interleaved, t !== null) {
      v = t;
      do
        x = v.lane, Mt.lanes |= x, Ti |= x, v = v.next;
      while (v !== t);
    } else v === null && (a.lanes = 0);
    return [r.memoizedState, a.dispatch];
  }
  function Ql(t) {
    var r = Wn(), a = r.queue;
    if (a === null) throw Error(i(311));
    a.lastRenderedReducer = t;
    var f = a.dispatch, v = a.pending, x = r.memoizedState;
    if (v !== null) {
      a.pending = null;
      var j = v = v.next;
      do
        x = t(x, j.action), j = j.next;
      while (j !== v);
      rr(x, r.memoizedState) || (bn = !0), r.memoizedState = x, r.baseQueue === null && (r.baseState = x), a.lastRenderedState = x;
    }
    return [x, f];
  }
  function wy() {
  }
  function by(t, r) {
    var a = Mt, f = Wn(), v = r(), x = !rr(f.memoizedState, v);
    if (x && (f.memoizedState = v, bn = !0), f = f.queue, Zl(Cy.bind(null, a, f, t), [t]), f.getSnapshot !== r || x || Wt !== null && Wt.memoizedState.tag & 1) {
      if (a.flags |= 2048, cs(9, Ey.bind(null, a, f, v, r), void 0, null), Yt === null) throw Error(i(349));
      (Mi & 30) !== 0 || Sy(a, r, v);
    }
    return v;
  }
  function Sy(t, r, a) {
    t.flags |= 16384, t = { getSnapshot: r, value: a }, r = Mt.updateQueue, r === null ? (r = { lastEffect: null, stores: null }, Mt.updateQueue = r, r.stores = [t]) : (a = r.stores, a === null ? r.stores = [t] : a.push(t));
  }
  function Ey(t, r, a, f) {
    r.value = a, r.getSnapshot = f, Ny(r) && ky(t);
  }
  function Cy(t, r, a) {
    return a(function() {
      Ny(r) && ky(t);
    });
  }
  function Ny(t) {
    var r = t.getSnapshot;
    t = t.value;
    try {
      var a = r();
      return !rr(t, a);
    } catch {
      return !0;
    }
  }
  function ky(t) {
    var r = $r(t, 1);
    r !== null && ur(r, t, 1, -1);
  }
  function jy(t) {
    var r = Sr();
    return typeof t == "function" && (t = t()), r.memoizedState = r.baseState = t, t = { pending: null, interleaved: null, lanes: 0, dispatch: null, lastRenderedReducer: ls, lastRenderedState: t }, r.queue = t, t = t.dispatch = M2.bind(null, Mt, t), [r.memoizedState, t];
  }
  function cs(t, r, a, f) {
    return t = { tag: t, create: r, destroy: a, deps: f, next: null }, r = Mt.updateQueue, r === null ? (r = { lastEffect: null, stores: null }, Mt.updateQueue = r, r.lastEffect = t.next = t) : (a = r.lastEffect, a === null ? r.lastEffect = t.next = t : (f = a.next, a.next = t, t.next = f, r.lastEffect = t)), t;
  }
  function Ry() {
    return Wn().memoizedState;
  }
  function Ca(t, r, a, f) {
    var v = Sr();
    Mt.flags |= t, v.memoizedState = cs(1 | r, a, void 0, f === void 0 ? null : f);
  }
  function Na(t, r, a, f) {
    var v = Wn();
    f = f === void 0 ? null : f;
    var x = void 0;
    if (Vt !== null) {
      var j = Vt.memoizedState;
      if (x = j.destroy, f !== null && Wl(f, j.deps)) {
        v.memoizedState = cs(r, a, x, f);
        return;
      }
    }
    Mt.flags |= t, v.memoizedState = cs(1 | r, a, x, f);
  }
  function My(t, r) {
    return Ca(8390656, 8, t, r);
  }
  function Zl(t, r) {
    return Na(2048, 8, t, r);
  }
  function Ty(t, r) {
    return Na(4, 2, t, r);
  }
  function Iy(t, r) {
    return Na(4, 4, t, r);
  }
  function Py(t, r) {
    if (typeof r == "function") return t = t(), r(t), function() {
      r(null);
    };
    if (r != null) return t = t(), r.current = t, function() {
      r.current = null;
    };
  }
  function Ay(t, r, a) {
    return a = a != null ? a.concat([t]) : null, Na(4, 4, Py.bind(null, r, t), a);
  }
  function Jl() {
  }
  function Ly(t, r) {
    var a = Wn();
    r = r === void 0 ? null : r;
    var f = a.memoizedState;
    return f !== null && r !== null && Wl(r, f[1]) ? f[0] : (a.memoizedState = [t, r], t);
  }
  function qy(t, r) {
    var a = Wn();
    r = r === void 0 ? null : r;
    var f = a.memoizedState;
    return f !== null && r !== null && Wl(r, f[1]) ? f[0] : (t = t(), a.memoizedState = [t, r], t);
  }
  function Oy(t, r, a) {
    return (Mi & 21) === 0 ? (t.baseState && (t.baseState = !1, bn = !0), t.memoizedState = a) : (rr(a, r) || (a = Zi(), Mt.lanes |= a, Ti |= a, t.baseState = !0), r);
  }
  function j2(t, r) {
    var a = qe;
    qe = a !== 0 && 4 > a ? a : 4, t(!0);
    var f = Gl.transition;
    Gl.transition = {};
    try {
      t(!1), r();
    } finally {
      qe = a, Gl.transition = f;
    }
  }
  function $y() {
    return Wn().memoizedState;
  }
  function R2(t, r, a) {
    var f = li(t);
    if (a = { lane: f, action: a, hasEagerState: !1, eagerState: null, next: null }, Dy(t)) zy(r, a);
    else if (a = gy(t, r, a, f), a !== null) {
      var v = yn();
      ur(a, t, f, v), Fy(a, r, f);
    }
  }
  function M2(t, r, a) {
    var f = li(t), v = { lane: f, action: a, hasEagerState: !1, eagerState: null, next: null };
    if (Dy(t)) zy(r, v);
    else {
      var x = t.alternate;
      if (t.lanes === 0 && (x === null || x.lanes === 0) && (x = r.lastRenderedReducer, x !== null)) try {
        var j = r.lastRenderedState, L = x(j, a);
        if (v.hasEagerState = !0, v.eagerState = L, rr(L, j)) {
          var V = r.interleaved;
          V === null ? (v.next = v, zl(r)) : (v.next = V.next, V.next = v), r.interleaved = v;
          return;
        }
      } catch {
      } finally {
      }
      a = gy(t, r, v, f), a !== null && (v = yn(), ur(a, t, f, v), Fy(a, r, f));
    }
  }
  function Dy(t) {
    var r = t.alternate;
    return t === Mt || r !== null && r === Mt;
  }
  function zy(t, r) {
    as = Ea = !0;
    var a = t.pending;
    a === null ? r.next = r : (r.next = a.next, a.next = r), t.pending = r;
  }
  function Fy(t, r, a) {
    if ((a & 4194240) !== 0) {
      var f = r.lanes;
      f &= t.pendingLanes, a |= f, r.lanes = a, Oe(t, a);
    }
  }
  var ka = { readContext: Gn, useCallback: fn, useContext: fn, useEffect: fn, useImperativeHandle: fn, useInsertionEffect: fn, useLayoutEffect: fn, useMemo: fn, useReducer: fn, useRef: fn, useState: fn, useDebugValue: fn, useDeferredValue: fn, useTransition: fn, useMutableSource: fn, useSyncExternalStore: fn, useId: fn, unstable_isNewReconciler: !1 }, T2 = { readContext: Gn, useCallback: function(t, r) {
    return Sr().memoizedState = [t, r === void 0 ? null : r], t;
  }, useContext: Gn, useEffect: My, useImperativeHandle: function(t, r, a) {
    return a = a != null ? a.concat([t]) : null, Ca(
      4194308,
      4,
      Py.bind(null, r, t),
      a
    );
  }, useLayoutEffect: function(t, r) {
    return Ca(4194308, 4, t, r);
  }, useInsertionEffect: function(t, r) {
    return Ca(4, 2, t, r);
  }, useMemo: function(t, r) {
    var a = Sr();
    return r = r === void 0 ? null : r, t = t(), a.memoizedState = [t, r], t;
  }, useReducer: function(t, r, a) {
    var f = Sr();
    return r = a !== void 0 ? a(r) : r, f.memoizedState = f.baseState = r, t = { pending: null, interleaved: null, lanes: 0, dispatch: null, lastRenderedReducer: t, lastRenderedState: r }, f.queue = t, t = t.dispatch = R2.bind(null, Mt, t), [f.memoizedState, t];
  }, useRef: function(t) {
    var r = Sr();
    return t = { current: t }, r.memoizedState = t;
  }, useState: jy, useDebugValue: Jl, useDeferredValue: function(t) {
    return Sr().memoizedState = t;
  }, useTransition: function() {
    var t = jy(!1), r = t[0];
    return t = j2.bind(null, t[1]), Sr().memoizedState = t, [r, t];
  }, useMutableSource: function() {
  }, useSyncExternalStore: function(t, r, a) {
    var f = Mt, v = Sr();
    if (Nt) {
      if (a === void 0) throw Error(i(407));
      a = a();
    } else {
      if (a = r(), Yt === null) throw Error(i(349));
      (Mi & 30) !== 0 || Sy(f, r, a);
    }
    v.memoizedState = a;
    var x = { value: a, getSnapshot: r };
    return v.queue = x, My(Cy.bind(
      null,
      f,
      x,
      t
    ), [t]), f.flags |= 2048, cs(9, Ey.bind(null, f, x, a, r), void 0, null), a;
  }, useId: function() {
    var t = Sr(), r = Yt.identifierPrefix;
    if (Nt) {
      var a = Or, f = qr;
      a = (f & ~(1 << 32 - mt(f) - 1)).toString(32) + a, r = ":" + r + "R" + a, a = us++, 0 < a && (r += "H" + a.toString(32)), r += ":";
    } else a = k2++, r = ":" + r + "r" + a.toString(32) + ":";
    return t.memoizedState = r;
  }, unstable_isNewReconciler: !1 }, I2 = {
    readContext: Gn,
    useCallback: Ly,
    useContext: Gn,
    useEffect: Zl,
    useImperativeHandle: Ay,
    useInsertionEffect: Ty,
    useLayoutEffect: Iy,
    useMemo: qy,
    useReducer: Kl,
    useRef: Ry,
    useState: function() {
      return Kl(ls);
    },
    useDebugValue: Jl,
    useDeferredValue: function(t) {
      var r = Wn();
      return Oy(r, Vt.memoizedState, t);
    },
    useTransition: function() {
      var t = Kl(ls)[0], r = Wn().memoizedState;
      return [t, r];
    },
    useMutableSource: wy,
    useSyncExternalStore: by,
    useId: $y,
    unstable_isNewReconciler: !1
  }, P2 = { readContext: Gn, useCallback: Ly, useContext: Gn, useEffect: Zl, useImperativeHandle: Ay, useInsertionEffect: Ty, useLayoutEffect: Iy, useMemo: qy, useReducer: Ql, useRef: Ry, useState: function() {
    return Ql(ls);
  }, useDebugValue: Jl, useDeferredValue: function(t) {
    var r = Wn();
    return Vt === null ? r.memoizedState = t : Oy(r, Vt.memoizedState, t);
  }, useTransition: function() {
    var t = Ql(ls)[0], r = Wn().memoizedState;
    return [t, r];
  }, useMutableSource: wy, useSyncExternalStore: by, useId: $y, unstable_isNewReconciler: !1 };
  function or(t, r) {
    if (t && t.defaultProps) {
      r = X({}, r), t = t.defaultProps;
      for (var a in t) r[a] === void 0 && (r[a] = t[a]);
      return r;
    }
    return r;
  }
  function ec(t, r, a, f) {
    r = t.memoizedState, a = a(f, r), a = a == null ? r : X({}, r, a), t.memoizedState = a, t.lanes === 0 && (t.updateQueue.baseState = a);
  }
  var ja = { isMounted: function(t) {
    return (t = t._reactInternals) ? on(t) === t : !1;
  }, enqueueSetState: function(t, r, a) {
    t = t._reactInternals;
    var f = yn(), v = li(t), x = Dr(f, v);
    x.payload = r, a != null && (x.callback = a), r = oi(t, x, v), r !== null && (ur(r, t, v, f), xa(r, t, v));
  }, enqueueReplaceState: function(t, r, a) {
    t = t._reactInternals;
    var f = yn(), v = li(t), x = Dr(f, v);
    x.tag = 1, x.payload = r, a != null && (x.callback = a), r = oi(t, x, v), r !== null && (ur(r, t, v, f), xa(r, t, v));
  }, enqueueForceUpdate: function(t, r) {
    t = t._reactInternals;
    var a = yn(), f = li(t), v = Dr(a, f);
    v.tag = 2, r != null && (v.callback = r), r = oi(t, v, f), r !== null && (ur(r, t, f, a), xa(r, t, f));
  } };
  function By(t, r, a, f, v, x, j) {
    return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(f, x, j) : r.prototype && r.prototype.isPureReactComponent ? !Ko(a, f) || !Ko(v, x) : !0;
  }
  function Hy(t, r, a) {
    var f = !1, v = ni, x = r.contextType;
    return typeof x == "object" && x !== null ? x = Gn(x) : (v = wn(r) ? Ci : cn.current, f = r.contextTypes, x = (f = f != null) ? uo(t, v) : ni), r = new r(a, x), t.memoizedState = r.state !== null && r.state !== void 0 ? r.state : null, r.updater = ja, t.stateNode = r, r._reactInternals = t, f && (t = t.stateNode, t.__reactInternalMemoizedUnmaskedChildContext = v, t.__reactInternalMemoizedMaskedChildContext = x), r;
  }
  function Vy(t, r, a, f) {
    t = r.state, typeof r.componentWillReceiveProps == "function" && r.componentWillReceiveProps(a, f), typeof r.UNSAFE_componentWillReceiveProps == "function" && r.UNSAFE_componentWillReceiveProps(a, f), r.state !== t && ja.enqueueReplaceState(r, r.state, null);
  }
  function tc(t, r, a, f) {
    var v = t.stateNode;
    v.props = a, v.state = t.memoizedState, v.refs = {}, Fl(t);
    var x = r.contextType;
    typeof x == "object" && x !== null ? v.context = Gn(x) : (x = wn(r) ? Ci : cn.current, v.context = uo(t, x)), v.state = t.memoizedState, x = r.getDerivedStateFromProps, typeof x == "function" && (ec(t, r, x, a), v.state = t.memoizedState), typeof r.getDerivedStateFromProps == "function" || typeof v.getSnapshotBeforeUpdate == "function" || typeof v.UNSAFE_componentWillMount != "function" && typeof v.componentWillMount != "function" || (r = v.state, typeof v.componentWillMount == "function" && v.componentWillMount(), typeof v.UNSAFE_componentWillMount == "function" && v.UNSAFE_componentWillMount(), r !== v.state && ja.enqueueReplaceState(v, v.state, null), wa(t, a, v, f), v.state = t.memoizedState), typeof v.componentDidMount == "function" && (t.flags |= 4194308);
  }
  function vo(t, r) {
    try {
      var a = "", f = r;
      do
        a += Z(f), f = f.return;
      while (f);
      var v = a;
    } catch (x) {
      v = `
Error generating stack: ` + x.message + `
` + x.stack;
    }
    return { value: t, source: r, stack: v, digest: null };
  }
  function nc(t, r, a) {
    return { value: t, source: null, stack: a ?? null, digest: r ?? null };
  }
  function rc(t, r) {
    try {
      console.error(r.value);
    } catch (a) {
      setTimeout(function() {
        throw a;
      });
    }
  }
  var A2 = typeof WeakMap == "function" ? WeakMap : Map;
  function Uy(t, r, a) {
    a = Dr(-1, a), a.tag = 3, a.payload = { element: null };
    var f = r.value;
    return a.callback = function() {
      La || (La = !0, yc = f), rc(t, r);
    }, a;
  }
  function Gy(t, r, a) {
    a = Dr(-1, a), a.tag = 3;
    var f = t.type.getDerivedStateFromError;
    if (typeof f == "function") {
      var v = r.value;
      a.payload = function() {
        return f(v);
      }, a.callback = function() {
        rc(t, r);
      };
    }
    var x = t.stateNode;
    return x !== null && typeof x.componentDidCatch == "function" && (a.callback = function() {
      rc(t, r), typeof f != "function" && (ai === null ? ai = /* @__PURE__ */ new Set([this]) : ai.add(this));
      var j = r.stack;
      this.componentDidCatch(r.value, { componentStack: j !== null ? j : "" });
    }), a;
  }
  function Wy(t, r, a) {
    var f = t.pingCache;
    if (f === null) {
      f = t.pingCache = new A2();
      var v = /* @__PURE__ */ new Set();
      f.set(r, v);
    } else v = f.get(r), v === void 0 && (v = /* @__PURE__ */ new Set(), f.set(r, v));
    v.has(a) || (v.add(a), t = Y2.bind(null, t, r, a), r.then(t, t));
  }
  function Yy(t) {
    do {
      var r;
      if ((r = t.tag === 13) && (r = t.memoizedState, r = r !== null ? r.dehydrated !== null : !0), r) return t;
      t = t.return;
    } while (t !== null);
    return null;
  }
  function Xy(t, r, a, f, v) {
    return (t.mode & 1) === 0 ? (t === r ? t.flags |= 65536 : (t.flags |= 128, a.flags |= 131072, a.flags &= -52805, a.tag === 1 && (a.alternate === null ? a.tag = 17 : (r = Dr(-1, 1), r.tag = 2, oi(a, r, 1))), a.lanes |= 1), t) : (t.flags |= 65536, t.lanes = v, t);
  }
  var L2 = k.ReactCurrentOwner, bn = !1;
  function vn(t, r, a, f) {
    r.child = t === null ? my(r, null, a, f) : ho(r, t.child, a, f);
  }
  function Ky(t, r, a, f, v) {
    a = a.render;
    var x = r.ref;
    return mo(r, v), f = Yl(t, r, a, f, x, v), a = Xl(), t !== null && !bn ? (r.updateQueue = t.updateQueue, r.flags &= -2053, t.lanes &= ~v, zr(t, r, v)) : (Nt && a && Tl(r), r.flags |= 1, vn(t, r, f, v), r.child);
  }
  function Qy(t, r, a, f, v) {
    if (t === null) {
      var x = a.type;
      return typeof x == "function" && !Cc(x) && x.defaultProps === void 0 && a.compare === null && a.defaultProps === void 0 ? (r.tag = 15, r.type = x, Zy(t, r, x, f, v)) : (t = Fa(a.type, null, f, r, r.mode, v), t.ref = r.ref, t.return = r, r.child = t);
    }
    if (x = t.child, (t.lanes & v) === 0) {
      var j = x.memoizedProps;
      if (a = a.compare, a = a !== null ? a : Ko, a(j, f) && t.ref === r.ref) return zr(t, r, v);
    }
    return r.flags |= 1, t = fi(x, f), t.ref = r.ref, t.return = r, r.child = t;
  }
  function Zy(t, r, a, f, v) {
    if (t !== null) {
      var x = t.memoizedProps;
      if (Ko(x, f) && t.ref === r.ref) if (bn = !1, r.pendingProps = f = x, (t.lanes & v) !== 0) (t.flags & 131072) !== 0 && (bn = !0);
      else return r.lanes = t.lanes, zr(t, r, v);
    }
    return ic(t, r, a, f, v);
  }
  function Jy(t, r, a) {
    var f = r.pendingProps, v = f.children, x = t !== null ? t.memoizedState : null;
    if (f.mode === "hidden") if ((r.mode & 1) === 0) r.memoizedState = { baseLanes: 0, cachePool: null, transitions: null }, _t(_o, qn), qn |= a;
    else {
      if ((a & 1073741824) === 0) return t = x !== null ? x.baseLanes | a : a, r.lanes = r.childLanes = 1073741824, r.memoizedState = { baseLanes: t, cachePool: null, transitions: null }, r.updateQueue = null, _t(_o, qn), qn |= t, null;
      r.memoizedState = { baseLanes: 0, cachePool: null, transitions: null }, f = x !== null ? x.baseLanes : a, _t(_o, qn), qn |= f;
    }
    else x !== null ? (f = x.baseLanes | a, r.memoizedState = null) : f = a, _t(_o, qn), qn |= f;
    return vn(t, r, v, a), r.child;
  }
  function e0(t, r) {
    var a = r.ref;
    (t === null && a !== null || t !== null && t.ref !== a) && (r.flags |= 512, r.flags |= 2097152);
  }
  function ic(t, r, a, f, v) {
    var x = wn(a) ? Ci : cn.current;
    return x = uo(r, x), mo(r, v), a = Yl(t, r, a, f, x, v), f = Xl(), t !== null && !bn ? (r.updateQueue = t.updateQueue, r.flags &= -2053, t.lanes &= ~v, zr(t, r, v)) : (Nt && f && Tl(r), r.flags |= 1, vn(t, r, a, v), r.child);
  }
  function t0(t, r, a, f, v) {
    if (wn(a)) {
      var x = !0;
      da(r);
    } else x = !1;
    if (mo(r, v), r.stateNode === null) Ma(t, r), Hy(r, a, f), tc(r, a, f, v), f = !0;
    else if (t === null) {
      var j = r.stateNode, L = r.memoizedProps;
      j.props = L;
      var V = j.context, ue = a.contextType;
      typeof ue == "object" && ue !== null ? ue = Gn(ue) : (ue = wn(a) ? Ci : cn.current, ue = uo(r, ue));
      var pe = a.getDerivedStateFromProps, me = typeof pe == "function" || typeof j.getSnapshotBeforeUpdate == "function";
      me || typeof j.UNSAFE_componentWillReceiveProps != "function" && typeof j.componentWillReceiveProps != "function" || (L !== f || V !== ue) && Vy(r, j, f, ue), ii = !1;
      var he = r.memoizedState;
      j.state = he, wa(r, f, j, v), V = r.memoizedState, L !== f || he !== V || xn.current || ii ? (typeof pe == "function" && (ec(r, a, pe, f), V = r.memoizedState), (L = ii || By(r, a, L, f, he, V, ue)) ? (me || typeof j.UNSAFE_componentWillMount != "function" && typeof j.componentWillMount != "function" || (typeof j.componentWillMount == "function" && j.componentWillMount(), typeof j.UNSAFE_componentWillMount == "function" && j.UNSAFE_componentWillMount()), typeof j.componentDidMount == "function" && (r.flags |= 4194308)) : (typeof j.componentDidMount == "function" && (r.flags |= 4194308), r.memoizedProps = f, r.memoizedState = V), j.props = f, j.state = V, j.context = ue, f = L) : (typeof j.componentDidMount == "function" && (r.flags |= 4194308), f = !1);
    } else {
      j = r.stateNode, vy(t, r), L = r.memoizedProps, ue = r.type === r.elementType ? L : or(r.type, L), j.props = ue, me = r.pendingProps, he = j.context, V = a.contextType, typeof V == "object" && V !== null ? V = Gn(V) : (V = wn(a) ? Ci : cn.current, V = uo(r, V));
      var Re = a.getDerivedStateFromProps;
      (pe = typeof Re == "function" || typeof j.getSnapshotBeforeUpdate == "function") || typeof j.UNSAFE_componentWillReceiveProps != "function" && typeof j.componentWillReceiveProps != "function" || (L !== me || he !== V) && Vy(r, j, f, V), ii = !1, he = r.memoizedState, j.state = he, wa(r, f, j, v);
      var Ie = r.memoizedState;
      L !== me || he !== Ie || xn.current || ii ? (typeof Re == "function" && (ec(r, a, Re, f), Ie = r.memoizedState), (ue = ii || By(r, a, ue, f, he, Ie, V) || !1) ? (pe || typeof j.UNSAFE_componentWillUpdate != "function" && typeof j.componentWillUpdate != "function" || (typeof j.componentWillUpdate == "function" && j.componentWillUpdate(f, Ie, V), typeof j.UNSAFE_componentWillUpdate == "function" && j.UNSAFE_componentWillUpdate(f, Ie, V)), typeof j.componentDidUpdate == "function" && (r.flags |= 4), typeof j.getSnapshotBeforeUpdate == "function" && (r.flags |= 1024)) : (typeof j.componentDidUpdate != "function" || L === t.memoizedProps && he === t.memoizedState || (r.flags |= 4), typeof j.getSnapshotBeforeUpdate != "function" || L === t.memoizedProps && he === t.memoizedState || (r.flags |= 1024), r.memoizedProps = f, r.memoizedState = Ie), j.props = f, j.state = Ie, j.context = V, f = ue) : (typeof j.componentDidUpdate != "function" || L === t.memoizedProps && he === t.memoizedState || (r.flags |= 4), typeof j.getSnapshotBeforeUpdate != "function" || L === t.memoizedProps && he === t.memoizedState || (r.flags |= 1024), f = !1);
    }
    return oc(t, r, a, f, x, v);
  }
  function oc(t, r, a, f, v, x) {
    e0(t, r);
    var j = (r.flags & 128) !== 0;
    if (!f && !j) return v && sy(r, a, !1), zr(t, r, x);
    f = r.stateNode, L2.current = r;
    var L = j && typeof a.getDerivedStateFromError != "function" ? null : f.render();
    return r.flags |= 1, t !== null && j ? (r.child = ho(r, t.child, null, x), r.child = ho(r, null, L, x)) : vn(t, r, L, x), r.memoizedState = f.state, v && sy(r, a, !0), r.child;
  }
  function n0(t) {
    var r = t.stateNode;
    r.pendingContext ? iy(t, r.pendingContext, r.pendingContext !== r.context) : r.context && iy(t, r.context, !1), Bl(t, r.containerInfo);
  }
  function r0(t, r, a, f, v) {
    return fo(), Ll(v), r.flags |= 256, vn(t, r, a, f), r.child;
  }
  var sc = { dehydrated: null, treeContext: null, retryLane: 0 };
  function ac(t) {
    return { baseLanes: t, cachePool: null, transitions: null };
  }
  function i0(t, r, a) {
    var f = r.pendingProps, v = Rt.current, x = !1, j = (r.flags & 128) !== 0, L;
    if ((L = j) || (L = t !== null && t.memoizedState === null ? !1 : (v & 2) !== 0), L ? (x = !0, r.flags &= -129) : (t === null || t.memoizedState !== null) && (v |= 1), _t(Rt, v & 1), t === null)
      return Al(r), t = r.memoizedState, t !== null && (t = t.dehydrated, t !== null) ? ((r.mode & 1) === 0 ? r.lanes = 1 : t.data === "$!" ? r.lanes = 8 : r.lanes = 1073741824, null) : (j = f.children, t = f.fallback, x ? (f = r.mode, x = r.child, j = { mode: "hidden", children: j }, (f & 1) === 0 && x !== null ? (x.childLanes = 0, x.pendingProps = j) : x = Ba(j, f, 0, null), t = Li(t, f, a, null), x.return = r, t.return = r, x.sibling = t, r.child = x, r.child.memoizedState = ac(a), r.memoizedState = sc, t) : uc(r, j));
    if (v = t.memoizedState, v !== null && (L = v.dehydrated, L !== null)) return q2(t, r, j, f, L, v, a);
    if (x) {
      x = f.fallback, j = r.mode, v = t.child, L = v.sibling;
      var V = { mode: "hidden", children: f.children };
      return (j & 1) === 0 && r.child !== v ? (f = r.child, f.childLanes = 0, f.pendingProps = V, r.deletions = null) : (f = fi(v, V), f.subtreeFlags = v.subtreeFlags & 14680064), L !== null ? x = fi(L, x) : (x = Li(x, j, a, null), x.flags |= 2), x.return = r, f.return = r, f.sibling = x, r.child = f, f = x, x = r.child, j = t.child.memoizedState, j = j === null ? ac(a) : { baseLanes: j.baseLanes | a, cachePool: null, transitions: j.transitions }, x.memoizedState = j, x.childLanes = t.childLanes & ~a, r.memoizedState = sc, f;
    }
    return x = t.child, t = x.sibling, f = fi(x, { mode: "visible", children: f.children }), (r.mode & 1) === 0 && (f.lanes = a), f.return = r, f.sibling = null, t !== null && (a = r.deletions, a === null ? (r.deletions = [t], r.flags |= 16) : a.push(t)), r.child = f, r.memoizedState = null, f;
  }
  function uc(t, r) {
    return r = Ba({ mode: "visible", children: r }, t.mode, 0, null), r.return = t, t.child = r;
  }
  function Ra(t, r, a, f) {
    return f !== null && Ll(f), ho(r, t.child, null, a), t = uc(r, r.pendingProps.children), t.flags |= 2, r.memoizedState = null, t;
  }
  function q2(t, r, a, f, v, x, j) {
    if (a)
      return r.flags & 256 ? (r.flags &= -257, f = nc(Error(i(422))), Ra(t, r, j, f)) : r.memoizedState !== null ? (r.child = t.child, r.flags |= 128, null) : (x = f.fallback, v = r.mode, f = Ba({ mode: "visible", children: f.children }, v, 0, null), x = Li(x, v, j, null), x.flags |= 2, f.return = r, x.return = r, f.sibling = x, r.child = f, (r.mode & 1) !== 0 && ho(r, t.child, null, j), r.child.memoizedState = ac(j), r.memoizedState = sc, x);
    if ((r.mode & 1) === 0) return Ra(t, r, j, null);
    if (v.data === "$!") {
      if (f = v.nextSibling && v.nextSibling.dataset, f) var L = f.dgst;
      return f = L, x = Error(i(419)), f = nc(x, f, void 0), Ra(t, r, j, f);
    }
    if (L = (j & t.childLanes) !== 0, bn || L) {
      if (f = Yt, f !== null) {
        switch (j & -j) {
          case 4:
            v = 2;
            break;
          case 16:
            v = 8;
            break;
          case 64:
          case 128:
          case 256:
          case 512:
          case 1024:
          case 2048:
          case 4096:
          case 8192:
          case 16384:
          case 32768:
          case 65536:
          case 131072:
          case 262144:
          case 524288:
          case 1048576:
          case 2097152:
          case 4194304:
          case 8388608:
          case 16777216:
          case 33554432:
          case 67108864:
            v = 32;
            break;
          case 536870912:
            v = 268435456;
            break;
          default:
            v = 0;
        }
        v = (v & (f.suspendedLanes | j)) !== 0 ? 0 : v, v !== 0 && v !== x.retryLane && (x.retryLane = v, $r(t, v), ur(f, t, v, -1));
      }
      return Ec(), f = nc(Error(i(421))), Ra(t, r, j, f);
    }
    return v.data === "$?" ? (r.flags |= 128, r.child = t.child, r = X2.bind(null, t), v._reactRetry = r, null) : (t = x.treeContext, Ln = ei(v.nextSibling), An = r, Nt = !0, ir = null, t !== null && (Vn[Un++] = qr, Vn[Un++] = Or, Vn[Un++] = Ni, qr = t.id, Or = t.overflow, Ni = r), r = uc(r, f.children), r.flags |= 4096, r);
  }
  function o0(t, r, a) {
    t.lanes |= r;
    var f = t.alternate;
    f !== null && (f.lanes |= r), Dl(t.return, r, a);
  }
  function lc(t, r, a, f, v) {
    var x = t.memoizedState;
    x === null ? t.memoizedState = { isBackwards: r, rendering: null, renderingStartTime: 0, last: f, tail: a, tailMode: v } : (x.isBackwards = r, x.rendering = null, x.renderingStartTime = 0, x.last = f, x.tail = a, x.tailMode = v);
  }
  function s0(t, r, a) {
    var f = r.pendingProps, v = f.revealOrder, x = f.tail;
    if (vn(t, r, f.children, a), f = Rt.current, (f & 2) !== 0) f = f & 1 | 2, r.flags |= 128;
    else {
      if (t !== null && (t.flags & 128) !== 0) e: for (t = r.child; t !== null; ) {
        if (t.tag === 13) t.memoizedState !== null && o0(t, a, r);
        else if (t.tag === 19) o0(t, a, r);
        else if (t.child !== null) {
          t.child.return = t, t = t.child;
          continue;
        }
        if (t === r) break e;
        for (; t.sibling === null; ) {
          if (t.return === null || t.return === r) break e;
          t = t.return;
        }
        t.sibling.return = t.return, t = t.sibling;
      }
      f &= 1;
    }
    if (_t(Rt, f), (r.mode & 1) === 0) r.memoizedState = null;
    else switch (v) {
      case "forwards":
        for (a = r.child, v = null; a !== null; ) t = a.alternate, t !== null && ba(t) === null && (v = a), a = a.sibling;
        a = v, a === null ? (v = r.child, r.child = null) : (v = a.sibling, a.sibling = null), lc(r, !1, v, a, x);
        break;
      case "backwards":
        for (a = null, v = r.child, r.child = null; v !== null; ) {
          if (t = v.alternate, t !== null && ba(t) === null) {
            r.child = v;
            break;
          }
          t = v.sibling, v.sibling = a, a = v, v = t;
        }
        lc(r, !0, a, null, x);
        break;
      case "together":
        lc(r, !1, null, null, void 0);
        break;
      default:
        r.memoizedState = null;
    }
    return r.child;
  }
  function Ma(t, r) {
    (r.mode & 1) === 0 && t !== null && (t.alternate = null, r.alternate = null, r.flags |= 2);
  }
  function zr(t, r, a) {
    if (t !== null && (r.dependencies = t.dependencies), Ti |= r.lanes, (a & r.childLanes) === 0) return null;
    if (t !== null && r.child !== t.child) throw Error(i(153));
    if (r.child !== null) {
      for (t = r.child, a = fi(t, t.pendingProps), r.child = a, a.return = r; t.sibling !== null; ) t = t.sibling, a = a.sibling = fi(t, t.pendingProps), a.return = r;
      a.sibling = null;
    }
    return r.child;
  }
  function O2(t, r, a) {
    switch (r.tag) {
      case 3:
        n0(r), fo();
        break;
      case 5:
        xy(r);
        break;
      case 1:
        wn(r.type) && da(r);
        break;
      case 4:
        Bl(r, r.stateNode.containerInfo);
        break;
      case 10:
        var f = r.type._context, v = r.memoizedProps.value;
        _t(ya, f._currentValue), f._currentValue = v;
        break;
      case 13:
        if (f = r.memoizedState, f !== null)
          return f.dehydrated !== null ? (_t(Rt, Rt.current & 1), r.flags |= 128, null) : (a & r.child.childLanes) !== 0 ? i0(t, r, a) : (_t(Rt, Rt.current & 1), t = zr(t, r, a), t !== null ? t.sibling : null);
        _t(Rt, Rt.current & 1);
        break;
      case 19:
        if (f = (a & r.childLanes) !== 0, (t.flags & 128) !== 0) {
          if (f) return s0(t, r, a);
          r.flags |= 128;
        }
        if (v = r.memoizedState, v !== null && (v.rendering = null, v.tail = null, v.lastEffect = null), _t(Rt, Rt.current), f) break;
        return null;
      case 22:
      case 23:
        return r.lanes = 0, Jy(t, r, a);
    }
    return zr(t, r, a);
  }
  var a0, cc, u0, l0;
  a0 = function(t, r) {
    for (var a = r.child; a !== null; ) {
      if (a.tag === 5 || a.tag === 6) t.appendChild(a.stateNode);
      else if (a.tag !== 4 && a.child !== null) {
        a.child.return = a, a = a.child;
        continue;
      }
      if (a === r) break;
      for (; a.sibling === null; ) {
        if (a.return === null || a.return === r) return;
        a = a.return;
      }
      a.sibling.return = a.return, a = a.sibling;
    }
  }, cc = function() {
  }, u0 = function(t, r, a, f) {
    var v = t.memoizedProps;
    if (v !== f) {
      t = r.stateNode, Ri(br.current);
      var x = null;
      switch (a) {
        case "input":
          v = Ce(t, v), f = Ce(t, f), x = [];
          break;
        case "select":
          v = X({}, v, { value: void 0 }), f = X({}, f, { value: void 0 }), x = [];
          break;
        case "textarea":
          v = ut(t, v), f = ut(t, f), x = [];
          break;
        default:
          typeof v.onClick != "function" && typeof f.onClick == "function" && (t.onclick = la);
      }
      ot(a, f);
      var j;
      a = null;
      for (ue in v) if (!f.hasOwnProperty(ue) && v.hasOwnProperty(ue) && v[ue] != null) if (ue === "style") {
        var L = v[ue];
        for (j in L) L.hasOwnProperty(j) && (a || (a = {}), a[j] = "");
      } else ue !== "dangerouslySetInnerHTML" && ue !== "children" && ue !== "suppressContentEditableWarning" && ue !== "suppressHydrationWarning" && ue !== "autoFocus" && (s.hasOwnProperty(ue) ? x || (x = []) : (x = x || []).push(ue, null));
      for (ue in f) {
        var V = f[ue];
        if (L = v != null ? v[ue] : void 0, f.hasOwnProperty(ue) && V !== L && (V != null || L != null)) if (ue === "style") if (L) {
          for (j in L) !L.hasOwnProperty(j) || V && V.hasOwnProperty(j) || (a || (a = {}), a[j] = "");
          for (j in V) V.hasOwnProperty(j) && L[j] !== V[j] && (a || (a = {}), a[j] = V[j]);
        } else a || (x || (x = []), x.push(
          ue,
          a
        )), a = V;
        else ue === "dangerouslySetInnerHTML" ? (V = V ? V.__html : void 0, L = L ? L.__html : void 0, V != null && L !== V && (x = x || []).push(ue, V)) : ue === "children" ? typeof V != "string" && typeof V != "number" || (x = x || []).push(ue, "" + V) : ue !== "suppressContentEditableWarning" && ue !== "suppressHydrationWarning" && (s.hasOwnProperty(ue) ? (V != null && ue === "onScroll" && wt("scroll", t), x || L === V || (x = [])) : (x = x || []).push(ue, V));
      }
      a && (x = x || []).push("style", a);
      var ue = x;
      (r.updateQueue = ue) && (r.flags |= 4);
    }
  }, l0 = function(t, r, a, f) {
    a !== f && (r.flags |= 4);
  };
  function fs(t, r) {
    if (!Nt) switch (t.tailMode) {
      case "hidden":
        r = t.tail;
        for (var a = null; r !== null; ) r.alternate !== null && (a = r), r = r.sibling;
        a === null ? t.tail = null : a.sibling = null;
        break;
      case "collapsed":
        a = t.tail;
        for (var f = null; a !== null; ) a.alternate !== null && (f = a), a = a.sibling;
        f === null ? r || t.tail === null ? t.tail = null : t.tail.sibling = null : f.sibling = null;
    }
  }
  function dn(t) {
    var r = t.alternate !== null && t.alternate.child === t.child, a = 0, f = 0;
    if (r) for (var v = t.child; v !== null; ) a |= v.lanes | v.childLanes, f |= v.subtreeFlags & 14680064, f |= v.flags & 14680064, v.return = t, v = v.sibling;
    else for (v = t.child; v !== null; ) a |= v.lanes | v.childLanes, f |= v.subtreeFlags, f |= v.flags, v.return = t, v = v.sibling;
    return t.subtreeFlags |= f, t.childLanes = a, r;
  }
  function $2(t, r, a) {
    var f = r.pendingProps;
    switch (Il(r), r.tag) {
      case 2:
      case 16:
      case 15:
      case 0:
      case 11:
      case 7:
      case 8:
      case 12:
      case 9:
      case 14:
        return dn(r), null;
      case 1:
        return wn(r.type) && fa(), dn(r), null;
      case 3:
        return f = r.stateNode, go(), bt(xn), bt(cn), Ul(), f.pendingContext && (f.context = f.pendingContext, f.pendingContext = null), (t === null || t.child === null) && (ga(r) ? r.flags |= 4 : t === null || t.memoizedState.isDehydrated && (r.flags & 256) === 0 || (r.flags |= 1024, ir !== null && (wc(ir), ir = null))), cc(t, r), dn(r), null;
      case 5:
        Hl(r);
        var v = Ri(ss.current);
        if (a = r.type, t !== null && r.stateNode != null) u0(t, r, a, f, v), t.ref !== r.ref && (r.flags |= 512, r.flags |= 2097152);
        else {
          if (!f) {
            if (r.stateNode === null) throw Error(i(166));
            return dn(r), null;
          }
          if (t = Ri(br.current), ga(r)) {
            f = r.stateNode, a = r.type;
            var x = r.memoizedProps;
            switch (f[wr] = r, f[ts] = x, t = (r.mode & 1) !== 0, a) {
              case "dialog":
                wt("cancel", f), wt("close", f);
                break;
              case "iframe":
              case "object":
              case "embed":
                wt("load", f);
                break;
              case "video":
              case "audio":
                for (v = 0; v < Zo.length; v++) wt(Zo[v], f);
                break;
              case "source":
                wt("error", f);
                break;
              case "img":
              case "image":
              case "link":
                wt(
                  "error",
                  f
                ), wt("load", f);
                break;
              case "details":
                wt("toggle", f);
                break;
              case "input":
                be(f, x), wt("invalid", f);
                break;
              case "select":
                f._wrapperState = { wasMultiple: !!x.multiple }, wt("invalid", f);
                break;
              case "textarea":
                Ze(f, x), wt("invalid", f);
            }
            ot(a, x), v = null;
            for (var j in x) if (x.hasOwnProperty(j)) {
              var L = x[j];
              j === "children" ? typeof L == "string" ? f.textContent !== L && (x.suppressHydrationWarning !== !0 && ua(f.textContent, L, t), v = ["children", L]) : typeof L == "number" && f.textContent !== "" + L && (x.suppressHydrationWarning !== !0 && ua(
                f.textContent,
                L,
                t
              ), v = ["children", "" + L]) : s.hasOwnProperty(j) && L != null && j === "onScroll" && wt("scroll", f);
            }
            switch (a) {
              case "input":
                de(f), ft(f, x, !0);
                break;
              case "textarea":
                de(f), it(f);
                break;
              case "select":
              case "option":
                break;
              default:
                typeof x.onClick == "function" && (f.onclick = la);
            }
            f = v, r.updateQueue = f, f !== null && (r.flags |= 4);
          } else {
            j = v.nodeType === 9 ? v : v.ownerDocument, t === "http://www.w3.org/1999/xhtml" && (t = Et(a)), t === "http://www.w3.org/1999/xhtml" ? a === "script" ? (t = j.createElement("div"), t.innerHTML = "<script><\/script>", t = t.removeChild(t.firstChild)) : typeof f.is == "string" ? t = j.createElement(a, { is: f.is }) : (t = j.createElement(a), a === "select" && (j = t, f.multiple ? j.multiple = !0 : f.size && (j.size = f.size))) : t = j.createElementNS(t, a), t[wr] = r, t[ts] = f, a0(t, r, !1, !1), r.stateNode = t;
            e: {
              switch (j = It(a, f), a) {
                case "dialog":
                  wt("cancel", t), wt("close", t), v = f;
                  break;
                case "iframe":
                case "object":
                case "embed":
                  wt("load", t), v = f;
                  break;
                case "video":
                case "audio":
                  for (v = 0; v < Zo.length; v++) wt(Zo[v], t);
                  v = f;
                  break;
                case "source":
                  wt("error", t), v = f;
                  break;
                case "img":
                case "image":
                case "link":
                  wt(
                    "error",
                    t
                  ), wt("load", t), v = f;
                  break;
                case "details":
                  wt("toggle", t), v = f;
                  break;
                case "input":
                  be(t, f), v = Ce(t, f), wt("invalid", t);
                  break;
                case "option":
                  v = f;
                  break;
                case "select":
                  t._wrapperState = { wasMultiple: !!f.multiple }, v = X({}, f, { value: void 0 }), wt("invalid", t);
                  break;
                case "textarea":
                  Ze(t, f), v = ut(t, f), wt("invalid", t);
                  break;
                default:
                  v = f;
              }
              ot(a, v), L = v;
              for (x in L) if (L.hasOwnProperty(x)) {
                var V = L[x];
                x === "style" ? Xe(t, V) : x === "dangerouslySetInnerHTML" ? (V = V ? V.__html : void 0, V != null && zt(t, V)) : x === "children" ? typeof V == "string" ? (a !== "textarea" || V !== "") && Qt(t, V) : typeof V == "number" && Qt(t, "" + V) : x !== "suppressContentEditableWarning" && x !== "suppressHydrationWarning" && x !== "autoFocus" && (s.hasOwnProperty(x) ? V != null && x === "onScroll" && wt("scroll", t) : V != null && E(t, x, V, j));
              }
              switch (a) {
                case "input":
                  de(t), ft(t, f, !1);
                  break;
                case "textarea":
                  de(t), it(t);
                  break;
                case "option":
                  f.value != null && t.setAttribute("value", "" + Y(f.value));
                  break;
                case "select":
                  t.multiple = !!f.multiple, x = f.value, x != null ? et(t, !!f.multiple, x, !1) : f.defaultValue != null && et(
                    t,
                    !!f.multiple,
                    f.defaultValue,
                    !0
                  );
                  break;
                default:
                  typeof v.onClick == "function" && (t.onclick = la);
              }
              switch (a) {
                case "button":
                case "input":
                case "select":
                case "textarea":
                  f = !!f.autoFocus;
                  break e;
                case "img":
                  f = !0;
                  break e;
                default:
                  f = !1;
              }
            }
            f && (r.flags |= 4);
          }
          r.ref !== null && (r.flags |= 512, r.flags |= 2097152);
        }
        return dn(r), null;
      case 6:
        if (t && r.stateNode != null) l0(t, r, t.memoizedProps, f);
        else {
          if (typeof f != "string" && r.stateNode === null) throw Error(i(166));
          if (a = Ri(ss.current), Ri(br.current), ga(r)) {
            if (f = r.stateNode, a = r.memoizedProps, f[wr] = r, (x = f.nodeValue !== a) && (t = An, t !== null)) switch (t.tag) {
              case 3:
                ua(f.nodeValue, a, (t.mode & 1) !== 0);
                break;
              case 5:
                t.memoizedProps.suppressHydrationWarning !== !0 && ua(f.nodeValue, a, (t.mode & 1) !== 0);
            }
            x && (r.flags |= 4);
          } else f = (a.nodeType === 9 ? a : a.ownerDocument).createTextNode(f), f[wr] = r, r.stateNode = f;
        }
        return dn(r), null;
      case 13:
        if (bt(Rt), f = r.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
          if (Nt && Ln !== null && (r.mode & 1) !== 0 && (r.flags & 128) === 0) dy(), fo(), r.flags |= 98560, x = !1;
          else if (x = ga(r), f !== null && f.dehydrated !== null) {
            if (t === null) {
              if (!x) throw Error(i(318));
              if (x = r.memoizedState, x = x !== null ? x.dehydrated : null, !x) throw Error(i(317));
              x[wr] = r;
            } else fo(), (r.flags & 128) === 0 && (r.memoizedState = null), r.flags |= 4;
            dn(r), x = !1;
          } else ir !== null && (wc(ir), ir = null), x = !0;
          if (!x) return r.flags & 65536 ? r : null;
        }
        return (r.flags & 128) !== 0 ? (r.lanes = a, r) : (f = f !== null, f !== (t !== null && t.memoizedState !== null) && f && (r.child.flags |= 8192, (r.mode & 1) !== 0 && (t === null || (Rt.current & 1) !== 0 ? Ut === 0 && (Ut = 3) : Ec())), r.updateQueue !== null && (r.flags |= 4), dn(r), null);
      case 4:
        return go(), cc(t, r), t === null && Jo(r.stateNode.containerInfo), dn(r), null;
      case 10:
        return $l(r.type._context), dn(r), null;
      case 17:
        return wn(r.type) && fa(), dn(r), null;
      case 19:
        if (bt(Rt), x = r.memoizedState, x === null) return dn(r), null;
        if (f = (r.flags & 128) !== 0, j = x.rendering, j === null) if (f) fs(x, !1);
        else {
          if (Ut !== 0 || t !== null && (t.flags & 128) !== 0) for (t = r.child; t !== null; ) {
            if (j = ba(t), j !== null) {
              for (r.flags |= 128, fs(x, !1), f = j.updateQueue, f !== null && (r.updateQueue = f, r.flags |= 4), r.subtreeFlags = 0, f = a, a = r.child; a !== null; ) x = a, t = f, x.flags &= 14680066, j = x.alternate, j === null ? (x.childLanes = 0, x.lanes = t, x.child = null, x.subtreeFlags = 0, x.memoizedProps = null, x.memoizedState = null, x.updateQueue = null, x.dependencies = null, x.stateNode = null) : (x.childLanes = j.childLanes, x.lanes = j.lanes, x.child = j.child, x.subtreeFlags = 0, x.deletions = null, x.memoizedProps = j.memoizedProps, x.memoizedState = j.memoizedState, x.updateQueue = j.updateQueue, x.type = j.type, t = j.dependencies, x.dependencies = t === null ? null : { lanes: t.lanes, firstContext: t.firstContext }), a = a.sibling;
              return _t(Rt, Rt.current & 1 | 2), r.child;
            }
            t = t.sibling;
          }
          x.tail !== null && Ee() > xo && (r.flags |= 128, f = !0, fs(x, !1), r.lanes = 4194304);
        }
        else {
          if (!f) if (t = ba(j), t !== null) {
            if (r.flags |= 128, f = !0, a = t.updateQueue, a !== null && (r.updateQueue = a, r.flags |= 4), fs(x, !0), x.tail === null && x.tailMode === "hidden" && !j.alternate && !Nt) return dn(r), null;
          } else 2 * Ee() - x.renderingStartTime > xo && a !== 1073741824 && (r.flags |= 128, f = !0, fs(x, !1), r.lanes = 4194304);
          x.isBackwards ? (j.sibling = r.child, r.child = j) : (a = x.last, a !== null ? a.sibling = j : r.child = j, x.last = j);
        }
        return x.tail !== null ? (r = x.tail, x.rendering = r, x.tail = r.sibling, x.renderingStartTime = Ee(), r.sibling = null, a = Rt.current, _t(Rt, f ? a & 1 | 2 : a & 1), r) : (dn(r), null);
      case 22:
      case 23:
        return Sc(), f = r.memoizedState !== null, t !== null && t.memoizedState !== null !== f && (r.flags |= 8192), f && (r.mode & 1) !== 0 ? (qn & 1073741824) !== 0 && (dn(r), r.subtreeFlags & 6 && (r.flags |= 8192)) : dn(r), null;
      case 24:
        return null;
      case 25:
        return null;
    }
    throw Error(i(156, r.tag));
  }
  function D2(t, r) {
    switch (Il(r), r.tag) {
      case 1:
        return wn(r.type) && fa(), t = r.flags, t & 65536 ? (r.flags = t & -65537 | 128, r) : null;
      case 3:
        return go(), bt(xn), bt(cn), Ul(), t = r.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (r.flags = t & -65537 | 128, r) : null;
      case 5:
        return Hl(r), null;
      case 13:
        if (bt(Rt), t = r.memoizedState, t !== null && t.dehydrated !== null) {
          if (r.alternate === null) throw Error(i(340));
          fo();
        }
        return t = r.flags, t & 65536 ? (r.flags = t & -65537 | 128, r) : null;
      case 19:
        return bt(Rt), null;
      case 4:
        return go(), null;
      case 10:
        return $l(r.type._context), null;
      case 22:
      case 23:
        return Sc(), null;
      case 24:
        return null;
      default:
        return null;
    }
  }
  var Ta = !1, hn = !1, z2 = typeof WeakSet == "function" ? WeakSet : Set, Te = null;
  function yo(t, r) {
    var a = t.ref;
    if (a !== null) if (typeof a == "function") try {
      a(null);
    } catch (f) {
      Pt(t, r, f);
    }
    else a.current = null;
  }
  function fc(t, r, a) {
    try {
      a();
    } catch (f) {
      Pt(t, r, f);
    }
  }
  var c0 = !1;
  function F2(t, r) {
    if (Sl = Qs, t = Bv(), ml(t)) {
      if ("selectionStart" in t) var a = { start: t.selectionStart, end: t.selectionEnd };
      else e: {
        a = (a = t.ownerDocument) && a.defaultView || window;
        var f = a.getSelection && a.getSelection();
        if (f && f.rangeCount !== 0) {
          a = f.anchorNode;
          var v = f.anchorOffset, x = f.focusNode;
          f = f.focusOffset;
          try {
            a.nodeType, x.nodeType;
          } catch {
            a = null;
            break e;
          }
          var j = 0, L = -1, V = -1, ue = 0, pe = 0, me = t, he = null;
          t: for (; ; ) {
            for (var Re; me !== a || v !== 0 && me.nodeType !== 3 || (L = j + v), me !== x || f !== 0 && me.nodeType !== 3 || (V = j + f), me.nodeType === 3 && (j += me.nodeValue.length), (Re = me.firstChild) !== null; )
              he = me, me = Re;
            for (; ; ) {
              if (me === t) break t;
              if (he === a && ++ue === v && (L = j), he === x && ++pe === f && (V = j), (Re = me.nextSibling) !== null) break;
              me = he, he = me.parentNode;
            }
            me = Re;
          }
          a = L === -1 || V === -1 ? null : { start: L, end: V };
        } else a = null;
      }
      a = a || { start: 0, end: 0 };
    } else a = null;
    for (El = { focusedElem: t, selectionRange: a }, Qs = !1, Te = r; Te !== null; ) if (r = Te, t = r.child, (r.subtreeFlags & 1028) !== 0 && t !== null) t.return = r, Te = t;
    else for (; Te !== null; ) {
      r = Te;
      try {
        var Ie = r.alternate;
        if ((r.flags & 1024) !== 0) switch (r.tag) {
          case 0:
          case 11:
          case 15:
            break;
          case 1:
            if (Ie !== null) {
              var Pe = Ie.memoizedProps, At = Ie.memoizedState, re = r.stateNode, Q = re.getSnapshotBeforeUpdate(r.elementType === r.type ? Pe : or(r.type, Pe), At);
              re.__reactInternalSnapshotBeforeUpdate = Q;
            }
            break;
          case 3:
            var ie = r.stateNode.containerInfo;
            ie.nodeType === 1 ? ie.textContent = "" : ie.nodeType === 9 && ie.documentElement && ie.removeChild(ie.documentElement);
            break;
          case 5:
          case 6:
          case 4:
          case 17:
            break;
          default:
            throw Error(i(163));
        }
      } catch (_e) {
        Pt(r, r.return, _e);
      }
      if (t = r.sibling, t !== null) {
        t.return = r.return, Te = t;
        break;
      }
      Te = r.return;
    }
    return Ie = c0, c0 = !1, Ie;
  }
  function ds(t, r, a) {
    var f = r.updateQueue;
    if (f = f !== null ? f.lastEffect : null, f !== null) {
      var v = f = f.next;
      do {
        if ((v.tag & t) === t) {
          var x = v.destroy;
          v.destroy = void 0, x !== void 0 && fc(r, a, x);
        }
        v = v.next;
      } while (v !== f);
    }
  }
  function Ia(t, r) {
    if (r = r.updateQueue, r = r !== null ? r.lastEffect : null, r !== null) {
      var a = r = r.next;
      do {
        if ((a.tag & t) === t) {
          var f = a.create;
          a.destroy = f();
        }
        a = a.next;
      } while (a !== r);
    }
  }
  function dc(t) {
    var r = t.ref;
    if (r !== null) {
      var a = t.stateNode;
      switch (t.tag) {
        case 5:
          t = a;
          break;
        default:
          t = a;
      }
      typeof r == "function" ? r(t) : r.current = t;
    }
  }
  function f0(t) {
    var r = t.alternate;
    r !== null && (t.alternate = null, f0(r)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (r = t.stateNode, r !== null && (delete r[wr], delete r[ts], delete r[jl], delete r[S2], delete r[E2])), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
  }
  function d0(t) {
    return t.tag === 5 || t.tag === 3 || t.tag === 4;
  }
  function h0(t) {
    e: for (; ; ) {
      for (; t.sibling === null; ) {
        if (t.return === null || d0(t.return)) return null;
        t = t.return;
      }
      for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
        if (t.flags & 2 || t.child === null || t.tag === 4) continue e;
        t.child.return = t, t = t.child;
      }
      if (!(t.flags & 2)) return t.stateNode;
    }
  }
  function hc(t, r, a) {
    var f = t.tag;
    if (f === 5 || f === 6) t = t.stateNode, r ? a.nodeType === 8 ? a.parentNode.insertBefore(t, r) : a.insertBefore(t, r) : (a.nodeType === 8 ? (r = a.parentNode, r.insertBefore(t, a)) : (r = a, r.appendChild(t)), a = a._reactRootContainer, a != null || r.onclick !== null || (r.onclick = la));
    else if (f !== 4 && (t = t.child, t !== null)) for (hc(t, r, a), t = t.sibling; t !== null; ) hc(t, r, a), t = t.sibling;
  }
  function pc(t, r, a) {
    var f = t.tag;
    if (f === 5 || f === 6) t = t.stateNode, r ? a.insertBefore(t, r) : a.appendChild(t);
    else if (f !== 4 && (t = t.child, t !== null)) for (pc(t, r, a), t = t.sibling; t !== null; ) pc(t, r, a), t = t.sibling;
  }
  var en = null, sr = !1;
  function si(t, r, a) {
    for (a = a.child; a !== null; ) p0(t, r, a), a = a.sibling;
  }
  function p0(t, r, a) {
    if (ae && typeof ae.onCommitFiberUnmount == "function") try {
      ae.onCommitFiberUnmount(Me, a);
    } catch {
    }
    switch (a.tag) {
      case 5:
        hn || yo(a, r);
      case 6:
        var f = en, v = sr;
        en = null, si(t, r, a), en = f, sr = v, en !== null && (sr ? (t = en, a = a.stateNode, t.nodeType === 8 ? t.parentNode.removeChild(a) : t.removeChild(a)) : en.removeChild(a.stateNode));
        break;
      case 18:
        en !== null && (sr ? (t = en, a = a.stateNode, t.nodeType === 8 ? kl(t.parentNode, a) : t.nodeType === 1 && kl(t, a), Vo(t)) : kl(en, a.stateNode));
        break;
      case 4:
        f = en, v = sr, en = a.stateNode.containerInfo, sr = !0, si(t, r, a), en = f, sr = v;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        if (!hn && (f = a.updateQueue, f !== null && (f = f.lastEffect, f !== null))) {
          v = f = f.next;
          do {
            var x = v, j = x.destroy;
            x = x.tag, j !== void 0 && ((x & 2) !== 0 || (x & 4) !== 0) && fc(a, r, j), v = v.next;
          } while (v !== f);
        }
        si(t, r, a);
        break;
      case 1:
        if (!hn && (yo(a, r), f = a.stateNode, typeof f.componentWillUnmount == "function")) try {
          f.props = a.memoizedProps, f.state = a.memoizedState, f.componentWillUnmount();
        } catch (L) {
          Pt(a, r, L);
        }
        si(t, r, a);
        break;
      case 21:
        si(t, r, a);
        break;
      case 22:
        a.mode & 1 ? (hn = (f = hn) || a.memoizedState !== null, si(t, r, a), hn = f) : si(t, r, a);
        break;
      default:
        si(t, r, a);
    }
  }
  function m0(t) {
    var r = t.updateQueue;
    if (r !== null) {
      t.updateQueue = null;
      var a = t.stateNode;
      a === null && (a = t.stateNode = new z2()), r.forEach(function(f) {
        var v = K2.bind(null, t, f);
        a.has(f) || (a.add(f), f.then(v, v));
      });
    }
  }
  function ar(t, r) {
    var a = r.deletions;
    if (a !== null) for (var f = 0; f < a.length; f++) {
      var v = a[f];
      try {
        var x = t, j = r, L = j;
        e: for (; L !== null; ) {
          switch (L.tag) {
            case 5:
              en = L.stateNode, sr = !1;
              break e;
            case 3:
              en = L.stateNode.containerInfo, sr = !0;
              break e;
            case 4:
              en = L.stateNode.containerInfo, sr = !0;
              break e;
          }
          L = L.return;
        }
        if (en === null) throw Error(i(160));
        p0(x, j, v), en = null, sr = !1;
        var V = v.alternate;
        V !== null && (V.return = null), v.return = null;
      } catch (ue) {
        Pt(v, r, ue);
      }
    }
    if (r.subtreeFlags & 12854) for (r = r.child; r !== null; ) g0(r, t), r = r.sibling;
  }
  function g0(t, r) {
    var a = t.alternate, f = t.flags;
    switch (t.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        if (ar(r, t), Er(t), f & 4) {
          try {
            ds(3, t, t.return), Ia(3, t);
          } catch (Pe) {
            Pt(t, t.return, Pe);
          }
          try {
            ds(5, t, t.return);
          } catch (Pe) {
            Pt(t, t.return, Pe);
          }
        }
        break;
      case 1:
        ar(r, t), Er(t), f & 512 && a !== null && yo(a, a.return);
        break;
      case 5:
        if (ar(r, t), Er(t), f & 512 && a !== null && yo(a, a.return), t.flags & 32) {
          var v = t.stateNode;
          try {
            Qt(v, "");
          } catch (Pe) {
            Pt(t, t.return, Pe);
          }
        }
        if (f & 4 && (v = t.stateNode, v != null)) {
          var x = t.memoizedProps, j = a !== null ? a.memoizedProps : x, L = t.type, V = t.updateQueue;
          if (t.updateQueue = null, V !== null) try {
            L === "input" && x.type === "radio" && x.name != null && ze(v, x), It(L, j);
            var ue = It(L, x);
            for (j = 0; j < V.length; j += 2) {
              var pe = V[j], me = V[j + 1];
              pe === "style" ? Xe(v, me) : pe === "dangerouslySetInnerHTML" ? zt(v, me) : pe === "children" ? Qt(v, me) : E(v, pe, me, ue);
            }
            switch (L) {
              case "input":
                Ne(v, x);
                break;
              case "textarea":
                tt(v, x);
                break;
              case "select":
                var he = v._wrapperState.wasMultiple;
                v._wrapperState.wasMultiple = !!x.multiple;
                var Re = x.value;
                Re != null ? et(v, !!x.multiple, Re, !1) : he !== !!x.multiple && (x.defaultValue != null ? et(
                  v,
                  !!x.multiple,
                  x.defaultValue,
                  !0
                ) : et(v, !!x.multiple, x.multiple ? [] : "", !1));
            }
            v[ts] = x;
          } catch (Pe) {
            Pt(t, t.return, Pe);
          }
        }
        break;
      case 6:
        if (ar(r, t), Er(t), f & 4) {
          if (t.stateNode === null) throw Error(i(162));
          v = t.stateNode, x = t.memoizedProps;
          try {
            v.nodeValue = x;
          } catch (Pe) {
            Pt(t, t.return, Pe);
          }
        }
        break;
      case 3:
        if (ar(r, t), Er(t), f & 4 && a !== null && a.memoizedState.isDehydrated) try {
          Vo(r.containerInfo);
        } catch (Pe) {
          Pt(t, t.return, Pe);
        }
        break;
      case 4:
        ar(r, t), Er(t);
        break;
      case 13:
        ar(r, t), Er(t), v = t.child, v.flags & 8192 && (x = v.memoizedState !== null, v.stateNode.isHidden = x, !x || v.alternate !== null && v.alternate.memoizedState !== null || (vc = Ee())), f & 4 && m0(t);
        break;
      case 22:
        if (pe = a !== null && a.memoizedState !== null, t.mode & 1 ? (hn = (ue = hn) || pe, ar(r, t), hn = ue) : ar(r, t), Er(t), f & 8192) {
          if (ue = t.memoizedState !== null, (t.stateNode.isHidden = ue) && !pe && (t.mode & 1) !== 0) for (Te = t, pe = t.child; pe !== null; ) {
            for (me = Te = pe; Te !== null; ) {
              switch (he = Te, Re = he.child, he.tag) {
                case 0:
                case 11:
                case 14:
                case 15:
                  ds(4, he, he.return);
                  break;
                case 1:
                  yo(he, he.return);
                  var Ie = he.stateNode;
                  if (typeof Ie.componentWillUnmount == "function") {
                    f = he, a = he.return;
                    try {
                      r = f, Ie.props = r.memoizedProps, Ie.state = r.memoizedState, Ie.componentWillUnmount();
                    } catch (Pe) {
                      Pt(f, a, Pe);
                    }
                  }
                  break;
                case 5:
                  yo(he, he.return);
                  break;
                case 22:
                  if (he.memoizedState !== null) {
                    _0(me);
                    continue;
                  }
              }
              Re !== null ? (Re.return = he, Te = Re) : _0(me);
            }
            pe = pe.sibling;
          }
          e: for (pe = null, me = t; ; ) {
            if (me.tag === 5) {
              if (pe === null) {
                pe = me;
                try {
                  v = me.stateNode, ue ? (x = v.style, typeof x.setProperty == "function" ? x.setProperty("display", "none", "important") : x.display = "none") : (L = me.stateNode, V = me.memoizedProps.style, j = V != null && V.hasOwnProperty("display") ? V.display : null, L.style.display = jt("display", j));
                } catch (Pe) {
                  Pt(t, t.return, Pe);
                }
              }
            } else if (me.tag === 6) {
              if (pe === null) try {
                me.stateNode.nodeValue = ue ? "" : me.memoizedProps;
              } catch (Pe) {
                Pt(t, t.return, Pe);
              }
            } else if ((me.tag !== 22 && me.tag !== 23 || me.memoizedState === null || me === t) && me.child !== null) {
              me.child.return = me, me = me.child;
              continue;
            }
            if (me === t) break e;
            for (; me.sibling === null; ) {
              if (me.return === null || me.return === t) break e;
              pe === me && (pe = null), me = me.return;
            }
            pe === me && (pe = null), me.sibling.return = me.return, me = me.sibling;
          }
        }
        break;
      case 19:
        ar(r, t), Er(t), f & 4 && m0(t);
        break;
      case 21:
        break;
      default:
        ar(
          r,
          t
        ), Er(t);
    }
  }
  function Er(t) {
    var r = t.flags;
    if (r & 2) {
      try {
        e: {
          for (var a = t.return; a !== null; ) {
            if (d0(a)) {
              var f = a;
              break e;
            }
            a = a.return;
          }
          throw Error(i(160));
        }
        switch (f.tag) {
          case 5:
            var v = f.stateNode;
            f.flags & 32 && (Qt(v, ""), f.flags &= -33);
            var x = h0(t);
            pc(t, x, v);
            break;
          case 3:
          case 4:
            var j = f.stateNode.containerInfo, L = h0(t);
            hc(t, L, j);
            break;
          default:
            throw Error(i(161));
        }
      } catch (V) {
        Pt(t, t.return, V);
      }
      t.flags &= -3;
    }
    r & 4096 && (t.flags &= -4097);
  }
  function B2(t, r, a) {
    Te = t, v0(t);
  }
  function v0(t, r, a) {
    for (var f = (t.mode & 1) !== 0; Te !== null; ) {
      var v = Te, x = v.child;
      if (v.tag === 22 && f) {
        var j = v.memoizedState !== null || Ta;
        if (!j) {
          var L = v.alternate, V = L !== null && L.memoizedState !== null || hn;
          L = Ta;
          var ue = hn;
          if (Ta = j, (hn = V) && !ue) for (Te = v; Te !== null; ) j = Te, V = j.child, j.tag === 22 && j.memoizedState !== null ? x0(v) : V !== null ? (V.return = j, Te = V) : x0(v);
          for (; x !== null; ) Te = x, v0(x), x = x.sibling;
          Te = v, Ta = L, hn = ue;
        }
        y0(t);
      } else (v.subtreeFlags & 8772) !== 0 && x !== null ? (x.return = v, Te = x) : y0(t);
    }
  }
  function y0(t) {
    for (; Te !== null; ) {
      var r = Te;
      if ((r.flags & 8772) !== 0) {
        var a = r.alternate;
        try {
          if ((r.flags & 8772) !== 0) switch (r.tag) {
            case 0:
            case 11:
            case 15:
              hn || Ia(5, r);
              break;
            case 1:
              var f = r.stateNode;
              if (r.flags & 4 && !hn) if (a === null) f.componentDidMount();
              else {
                var v = r.elementType === r.type ? a.memoizedProps : or(r.type, a.memoizedProps);
                f.componentDidUpdate(v, a.memoizedState, f.__reactInternalSnapshotBeforeUpdate);
              }
              var x = r.updateQueue;
              x !== null && _y(r, x, f);
              break;
            case 3:
              var j = r.updateQueue;
              if (j !== null) {
                if (a = null, r.child !== null) switch (r.child.tag) {
                  case 5:
                    a = r.child.stateNode;
                    break;
                  case 1:
                    a = r.child.stateNode;
                }
                _y(r, j, a);
              }
              break;
            case 5:
              var L = r.stateNode;
              if (a === null && r.flags & 4) {
                a = L;
                var V = r.memoizedProps;
                switch (r.type) {
                  case "button":
                  case "input":
                  case "select":
                  case "textarea":
                    V.autoFocus && a.focus();
                    break;
                  case "img":
                    V.src && (a.src = V.src);
                }
              }
              break;
            case 6:
              break;
            case 4:
              break;
            case 12:
              break;
            case 13:
              if (r.memoizedState === null) {
                var ue = r.alternate;
                if (ue !== null) {
                  var pe = ue.memoizedState;
                  if (pe !== null) {
                    var me = pe.dehydrated;
                    me !== null && Vo(me);
                  }
                }
              }
              break;
            case 19:
            case 17:
            case 21:
            case 22:
            case 23:
            case 25:
              break;
            default:
              throw Error(i(163));
          }
          hn || r.flags & 512 && dc(r);
        } catch (he) {
          Pt(r, r.return, he);
        }
      }
      if (r === t) {
        Te = null;
        break;
      }
      if (a = r.sibling, a !== null) {
        a.return = r.return, Te = a;
        break;
      }
      Te = r.return;
    }
  }
  function _0(t) {
    for (; Te !== null; ) {
      var r = Te;
      if (r === t) {
        Te = null;
        break;
      }
      var a = r.sibling;
      if (a !== null) {
        a.return = r.return, Te = a;
        break;
      }
      Te = r.return;
    }
  }
  function x0(t) {
    for (; Te !== null; ) {
      var r = Te;
      try {
        switch (r.tag) {
          case 0:
          case 11:
          case 15:
            var a = r.return;
            try {
              Ia(4, r);
            } catch (V) {
              Pt(r, a, V);
            }
            break;
          case 1:
            var f = r.stateNode;
            if (typeof f.componentDidMount == "function") {
              var v = r.return;
              try {
                f.componentDidMount();
              } catch (V) {
                Pt(r, v, V);
              }
            }
            var x = r.return;
            try {
              dc(r);
            } catch (V) {
              Pt(r, x, V);
            }
            break;
          case 5:
            var j = r.return;
            try {
              dc(r);
            } catch (V) {
              Pt(r, j, V);
            }
        }
      } catch (V) {
        Pt(r, r.return, V);
      }
      if (r === t) {
        Te = null;
        break;
      }
      var L = r.sibling;
      if (L !== null) {
        L.return = r.return, Te = L;
        break;
      }
      Te = r.return;
    }
  }
  var H2 = Math.ceil, Pa = k.ReactCurrentDispatcher, mc = k.ReactCurrentOwner, Yn = k.ReactCurrentBatchConfig, Je = 0, Yt = null, qt = null, tn = 0, qn = 0, _o = ti(0), Ut = 0, hs = null, Ti = 0, Aa = 0, gc = 0, ps = null, Sn = null, vc = 0, xo = 1 / 0, Fr = null, La = !1, yc = null, ai = null, qa = !1, ui = null, Oa = 0, ms = 0, _c = null, $a = -1, Da = 0;
  function yn() {
    return (Je & 6) !== 0 ? Ee() : $a !== -1 ? $a : $a = Ee();
  }
  function li(t) {
    return (t.mode & 1) === 0 ? 1 : (Je & 2) !== 0 && tn !== 0 ? tn & -tn : N2.transition !== null ? (Da === 0 && (Da = Zi()), Da) : (t = qe, t !== 0 || (t = window.event, t = t === void 0 ? 16 : bv(t.type)), t);
  }
  function ur(t, r, a, f) {
    if (50 < ms) throw ms = 0, _c = null, Error(i(185));
    oe(t, a, f), ((Je & 2) === 0 || t !== Yt) && (t === Yt && ((Je & 2) === 0 && (Aa |= a), Ut === 4 && ci(t, tn)), En(t, f), a === 1 && Je === 0 && (r.mode & 1) === 0 && (xo = Ee() + 500, ha && ri()));
  }
  function En(t, r) {
    var a = t.callbackNode;
    wi(t, r);
    var f = Jn(t, t === Yt ? tn : 0);
    if (f === 0) a !== null && Lt(a), t.callbackNode = null, t.callbackPriority = 0;
    else if (r = f & -f, t.callbackPriority !== r) {
      if (a != null && Lt(a), r === 1) t.tag === 0 ? C2(b0.bind(null, t)) : ay(b0.bind(null, t)), w2(function() {
        (Je & 6) === 0 && ri();
      }), a = null;
      else {
        switch (vt(f)) {
          case 1:
            a = an;
            break;
          case 4:
            a = jn;
            break;
          case 16:
            a = un;
            break;
          case 536870912:
            a = ge;
            break;
          default:
            a = un;
        }
        a = M0(a, w0.bind(null, t));
      }
      t.callbackPriority = r, t.callbackNode = a;
    }
  }
  function w0(t, r) {
    if ($a = -1, Da = 0, (Je & 6) !== 0) throw Error(i(327));
    var a = t.callbackNode;
    if (wo() && t.callbackNode !== a) return null;
    var f = Jn(t, t === Yt ? tn : 0);
    if (f === 0) return null;
    if ((f & 30) !== 0 || (f & t.expiredLanes) !== 0 || r) r = za(t, f);
    else {
      r = f;
      var v = Je;
      Je |= 2;
      var x = E0();
      (Yt !== t || tn !== r) && (Fr = null, xo = Ee() + 500, Pi(t, r));
      do
        try {
          G2();
          break;
        } catch (L) {
          S0(t, L);
        }
      while (!0);
      Ol(), Pa.current = x, Je = v, qt !== null ? r = 0 : (Yt = null, tn = 0, r = Ut);
    }
    if (r !== 0) {
      if (r === 2 && (v = bi(t), v !== 0 && (f = v, r = xc(t, v))), r === 1) throw a = hs, Pi(t, 0), ci(t, f), En(t, Ee()), a;
      if (r === 6) ci(t, f);
      else {
        if (v = t.current.alternate, (f & 30) === 0 && !V2(v) && (r = za(t, f), r === 2 && (x = bi(t), x !== 0 && (f = x, r = xc(t, x))), r === 1)) throw a = hs, Pi(t, 0), ci(t, f), En(t, Ee()), a;
        switch (t.finishedWork = v, t.finishedLanes = f, r) {
          case 0:
          case 1:
            throw Error(i(345));
          case 2:
            Ai(t, Sn, Fr);
            break;
          case 3:
            if (ci(t, f), (f & 130023424) === f && (r = vc + 500 - Ee(), 10 < r)) {
              if (Jn(t, 0) !== 0) break;
              if (v = t.suspendedLanes, (v & f) !== f) {
                yn(), t.pingedLanes |= t.suspendedLanes & v;
                break;
              }
              t.timeoutHandle = Nl(Ai.bind(null, t, Sn, Fr), r);
              break;
            }
            Ai(t, Sn, Fr);
            break;
          case 4:
            if (ci(t, f), (f & 4194240) === f) break;
            for (r = t.eventTimes, v = -1; 0 < f; ) {
              var j = 31 - mt(f);
              x = 1 << j, j = r[j], j > v && (v = j), f &= ~x;
            }
            if (f = v, f = Ee() - f, f = (120 > f ? 120 : 480 > f ? 480 : 1080 > f ? 1080 : 1920 > f ? 1920 : 3e3 > f ? 3e3 : 4320 > f ? 4320 : 1960 * H2(f / 1960)) - f, 10 < f) {
              t.timeoutHandle = Nl(Ai.bind(null, t, Sn, Fr), f);
              break;
            }
            Ai(t, Sn, Fr);
            break;
          case 5:
            Ai(t, Sn, Fr);
            break;
          default:
            throw Error(i(329));
        }
      }
    }
    return En(t, Ee()), t.callbackNode === a ? w0.bind(null, t) : null;
  }
  function xc(t, r) {
    var a = ps;
    return t.current.memoizedState.isDehydrated && (Pi(t, r).flags |= 256), t = za(t, r), t !== 2 && (r = Sn, Sn = a, r !== null && wc(r)), t;
  }
  function wc(t) {
    Sn === null ? Sn = t : Sn.push.apply(Sn, t);
  }
  function V2(t) {
    for (var r = t; ; ) {
      if (r.flags & 16384) {
        var a = r.updateQueue;
        if (a !== null && (a = a.stores, a !== null)) for (var f = 0; f < a.length; f++) {
          var v = a[f], x = v.getSnapshot;
          v = v.value;
          try {
            if (!rr(x(), v)) return !1;
          } catch {
            return !1;
          }
        }
      }
      if (a = r.child, r.subtreeFlags & 16384 && a !== null) a.return = r, r = a;
      else {
        if (r === t) break;
        for (; r.sibling === null; ) {
          if (r.return === null || r.return === t) return !0;
          r = r.return;
        }
        r.sibling.return = r.return, r = r.sibling;
      }
    }
    return !0;
  }
  function ci(t, r) {
    for (r &= ~gc, r &= ~Aa, t.suspendedLanes |= r, t.pingedLanes &= ~r, t = t.expirationTimes; 0 < r; ) {
      var a = 31 - mt(r), f = 1 << a;
      t[a] = -1, r &= ~f;
    }
  }
  function b0(t) {
    if ((Je & 6) !== 0) throw Error(i(327));
    wo();
    var r = Jn(t, 0);
    if ((r & 1) === 0) return En(t, Ee()), null;
    var a = za(t, r);
    if (t.tag !== 0 && a === 2) {
      var f = bi(t);
      f !== 0 && (r = f, a = xc(t, f));
    }
    if (a === 1) throw a = hs, Pi(t, 0), ci(t, r), En(t, Ee()), a;
    if (a === 6) throw Error(i(345));
    return t.finishedWork = t.current.alternate, t.finishedLanes = r, Ai(t, Sn, Fr), En(t, Ee()), null;
  }
  function bc(t, r) {
    var a = Je;
    Je |= 1;
    try {
      return t(r);
    } finally {
      Je = a, Je === 0 && (xo = Ee() + 500, ha && ri());
    }
  }
  function Ii(t) {
    ui !== null && ui.tag === 0 && (Je & 6) === 0 && wo();
    var r = Je;
    Je |= 1;
    var a = Yn.transition, f = qe;
    try {
      if (Yn.transition = null, qe = 1, t) return t();
    } finally {
      qe = f, Yn.transition = a, Je = r, (Je & 6) === 0 && ri();
    }
  }
  function Sc() {
    qn = _o.current, bt(_o);
  }
  function Pi(t, r) {
    t.finishedWork = null, t.finishedLanes = 0;
    var a = t.timeoutHandle;
    if (a !== -1 && (t.timeoutHandle = -1, x2(a)), qt !== null) for (a = qt.return; a !== null; ) {
      var f = a;
      switch (Il(f), f.tag) {
        case 1:
          f = f.type.childContextTypes, f != null && fa();
          break;
        case 3:
          go(), bt(xn), bt(cn), Ul();
          break;
        case 5:
          Hl(f);
          break;
        case 4:
          go();
          break;
        case 13:
          bt(Rt);
          break;
        case 19:
          bt(Rt);
          break;
        case 10:
          $l(f.type._context);
          break;
        case 22:
        case 23:
          Sc();
      }
      a = a.return;
    }
    if (Yt = t, qt = t = fi(t.current, null), tn = qn = r, Ut = 0, hs = null, gc = Aa = Ti = 0, Sn = ps = null, ji !== null) {
      for (r = 0; r < ji.length; r++) if (a = ji[r], f = a.interleaved, f !== null) {
        a.interleaved = null;
        var v = f.next, x = a.pending;
        if (x !== null) {
          var j = x.next;
          x.next = v, f.next = j;
        }
        a.pending = f;
      }
      ji = null;
    }
    return t;
  }
  function S0(t, r) {
    do {
      var a = qt;
      try {
        if (Ol(), Sa.current = ka, Ea) {
          for (var f = Mt.memoizedState; f !== null; ) {
            var v = f.queue;
            v !== null && (v.pending = null), f = f.next;
          }
          Ea = !1;
        }
        if (Mi = 0, Wt = Vt = Mt = null, as = !1, us = 0, mc.current = null, a === null || a.return === null) {
          Ut = 1, hs = r, qt = null;
          break;
        }
        e: {
          var x = t, j = a.return, L = a, V = r;
          if (r = tn, L.flags |= 32768, V !== null && typeof V == "object" && typeof V.then == "function") {
            var ue = V, pe = L, me = pe.tag;
            if ((pe.mode & 1) === 0 && (me === 0 || me === 11 || me === 15)) {
              var he = pe.alternate;
              he ? (pe.updateQueue = he.updateQueue, pe.memoizedState = he.memoizedState, pe.lanes = he.lanes) : (pe.updateQueue = null, pe.memoizedState = null);
            }
            var Re = Yy(j);
            if (Re !== null) {
              Re.flags &= -257, Xy(Re, j, L, x, r), Re.mode & 1 && Wy(x, ue, r), r = Re, V = ue;
              var Ie = r.updateQueue;
              if (Ie === null) {
                var Pe = /* @__PURE__ */ new Set();
                Pe.add(V), r.updateQueue = Pe;
              } else Ie.add(V);
              break e;
            } else {
              if ((r & 1) === 0) {
                Wy(x, ue, r), Ec();
                break e;
              }
              V = Error(i(426));
            }
          } else if (Nt && L.mode & 1) {
            var At = Yy(j);
            if (At !== null) {
              (At.flags & 65536) === 0 && (At.flags |= 256), Xy(At, j, L, x, r), Ll(vo(V, L));
              break e;
            }
          }
          x = V = vo(V, L), Ut !== 4 && (Ut = 2), ps === null ? ps = [x] : ps.push(x), x = j;
          do {
            switch (x.tag) {
              case 3:
                x.flags |= 65536, r &= -r, x.lanes |= r;
                var re = Uy(x, V, r);
                yy(x, re);
                break e;
              case 1:
                L = V;
                var Q = x.type, ie = x.stateNode;
                if ((x.flags & 128) === 0 && (typeof Q.getDerivedStateFromError == "function" || ie !== null && typeof ie.componentDidCatch == "function" && (ai === null || !ai.has(ie)))) {
                  x.flags |= 65536, r &= -r, x.lanes |= r;
                  var _e = Gy(x, L, r);
                  yy(x, _e);
                  break e;
                }
            }
            x = x.return;
          } while (x !== null);
        }
        N0(a);
      } catch (Ae) {
        r = Ae, qt === a && a !== null && (qt = a = a.return);
        continue;
      }
      break;
    } while (!0);
  }
  function E0() {
    var t = Pa.current;
    return Pa.current = ka, t === null ? ka : t;
  }
  function Ec() {
    (Ut === 0 || Ut === 3 || Ut === 2) && (Ut = 4), Yt === null || (Ti & 268435455) === 0 && (Aa & 268435455) === 0 || ci(Yt, tn);
  }
  function za(t, r) {
    var a = Je;
    Je |= 2;
    var f = E0();
    (Yt !== t || tn !== r) && (Fr = null, Pi(t, r));
    do
      try {
        U2();
        break;
      } catch (v) {
        S0(t, v);
      }
    while (!0);
    if (Ol(), Je = a, Pa.current = f, qt !== null) throw Error(i(261));
    return Yt = null, tn = 0, Ut;
  }
  function U2() {
    for (; qt !== null; ) C0(qt);
  }
  function G2() {
    for (; qt !== null && !ye(); ) C0(qt);
  }
  function C0(t) {
    var r = R0(t.alternate, t, qn);
    t.memoizedProps = t.pendingProps, r === null ? N0(t) : qt = r, mc.current = null;
  }
  function N0(t) {
    var r = t;
    do {
      var a = r.alternate;
      if (t = r.return, (r.flags & 32768) === 0) {
        if (a = $2(a, r, qn), a !== null) {
          qt = a;
          return;
        }
      } else {
        if (a = D2(a, r), a !== null) {
          a.flags &= 32767, qt = a;
          return;
        }
        if (t !== null) t.flags |= 32768, t.subtreeFlags = 0, t.deletions = null;
        else {
          Ut = 6, qt = null;
          return;
        }
      }
      if (r = r.sibling, r !== null) {
        qt = r;
        return;
      }
      qt = r = t;
    } while (r !== null);
    Ut === 0 && (Ut = 5);
  }
  function Ai(t, r, a) {
    var f = qe, v = Yn.transition;
    try {
      Yn.transition = null, qe = 1, W2(t, r, a, f);
    } finally {
      Yn.transition = v, qe = f;
    }
    return null;
  }
  function W2(t, r, a, f) {
    do
      wo();
    while (ui !== null);
    if ((Je & 6) !== 0) throw Error(i(327));
    a = t.finishedWork;
    var v = t.finishedLanes;
    if (a === null) return null;
    if (t.finishedWork = null, t.finishedLanes = 0, a === t.current) throw Error(i(177));
    t.callbackNode = null, t.callbackPriority = 0;
    var x = a.lanes | a.childLanes;
    if (Se(t, x), t === Yt && (qt = Yt = null, tn = 0), (a.subtreeFlags & 2064) === 0 && (a.flags & 2064) === 0 || qa || (qa = !0, M0(un, function() {
      return wo(), null;
    })), x = (a.flags & 15990) !== 0, (a.subtreeFlags & 15990) !== 0 || x) {
      x = Yn.transition, Yn.transition = null;
      var j = qe;
      qe = 1;
      var L = Je;
      Je |= 4, mc.current = null, F2(t, a), g0(a, t), h2(El), Qs = !!Sl, El = Sl = null, t.current = a, B2(a), at(), Je = L, qe = j, Yn.transition = x;
    } else t.current = a;
    if (qa && (qa = !1, ui = t, Oa = v), x = t.pendingLanes, x === 0 && (ai = null), nt(a.stateNode), En(t, Ee()), r !== null) for (f = t.onRecoverableError, a = 0; a < r.length; a++) v = r[a], f(v.value, { componentStack: v.stack, digest: v.digest });
    if (La) throw La = !1, t = yc, yc = null, t;
    return (Oa & 1) !== 0 && t.tag !== 0 && wo(), x = t.pendingLanes, (x & 1) !== 0 ? t === _c ? ms++ : (ms = 0, _c = t) : ms = 0, ri(), null;
  }
  function wo() {
    if (ui !== null) {
      var t = vt(Oa), r = Yn.transition, a = qe;
      try {
        if (Yn.transition = null, qe = 16 > t ? 16 : t, ui === null) var f = !1;
        else {
          if (t = ui, ui = null, Oa = 0, (Je & 6) !== 0) throw Error(i(331));
          var v = Je;
          for (Je |= 4, Te = t.current; Te !== null; ) {
            var x = Te, j = x.child;
            if ((Te.flags & 16) !== 0) {
              var L = x.deletions;
              if (L !== null) {
                for (var V = 0; V < L.length; V++) {
                  var ue = L[V];
                  for (Te = ue; Te !== null; ) {
                    var pe = Te;
                    switch (pe.tag) {
                      case 0:
                      case 11:
                      case 15:
                        ds(8, pe, x);
                    }
                    var me = pe.child;
                    if (me !== null) me.return = pe, Te = me;
                    else for (; Te !== null; ) {
                      pe = Te;
                      var he = pe.sibling, Re = pe.return;
                      if (f0(pe), pe === ue) {
                        Te = null;
                        break;
                      }
                      if (he !== null) {
                        he.return = Re, Te = he;
                        break;
                      }
                      Te = Re;
                    }
                  }
                }
                var Ie = x.alternate;
                if (Ie !== null) {
                  var Pe = Ie.child;
                  if (Pe !== null) {
                    Ie.child = null;
                    do {
                      var At = Pe.sibling;
                      Pe.sibling = null, Pe = At;
                    } while (Pe !== null);
                  }
                }
                Te = x;
              }
            }
            if ((x.subtreeFlags & 2064) !== 0 && j !== null) j.return = x, Te = j;
            else e: for (; Te !== null; ) {
              if (x = Te, (x.flags & 2048) !== 0) switch (x.tag) {
                case 0:
                case 11:
                case 15:
                  ds(9, x, x.return);
              }
              var re = x.sibling;
              if (re !== null) {
                re.return = x.return, Te = re;
                break e;
              }
              Te = x.return;
            }
          }
          var Q = t.current;
          for (Te = Q; Te !== null; ) {
            j = Te;
            var ie = j.child;
            if ((j.subtreeFlags & 2064) !== 0 && ie !== null) ie.return = j, Te = ie;
            else e: for (j = Q; Te !== null; ) {
              if (L = Te, (L.flags & 2048) !== 0) try {
                switch (L.tag) {
                  case 0:
                  case 11:
                  case 15:
                    Ia(9, L);
                }
              } catch (Ae) {
                Pt(L, L.return, Ae);
              }
              if (L === j) {
                Te = null;
                break e;
              }
              var _e = L.sibling;
              if (_e !== null) {
                _e.return = L.return, Te = _e;
                break e;
              }
              Te = L.return;
            }
          }
          if (Je = v, ri(), ae && typeof ae.onPostCommitFiberRoot == "function") try {
            ae.onPostCommitFiberRoot(Me, t);
          } catch {
          }
          f = !0;
        }
        return f;
      } finally {
        qe = a, Yn.transition = r;
      }
    }
    return !1;
  }
  function k0(t, r, a) {
    r = vo(a, r), r = Uy(t, r, 1), t = oi(t, r, 1), r = yn(), t !== null && (oe(t, 1, r), En(t, r));
  }
  function Pt(t, r, a) {
    if (t.tag === 3) k0(t, t, a);
    else for (; r !== null; ) {
      if (r.tag === 3) {
        k0(r, t, a);
        break;
      } else if (r.tag === 1) {
        var f = r.stateNode;
        if (typeof r.type.getDerivedStateFromError == "function" || typeof f.componentDidCatch == "function" && (ai === null || !ai.has(f))) {
          t = vo(a, t), t = Gy(r, t, 1), r = oi(r, t, 1), t = yn(), r !== null && (oe(r, 1, t), En(r, t));
          break;
        }
      }
      r = r.return;
    }
  }
  function Y2(t, r, a) {
    var f = t.pingCache;
    f !== null && f.delete(r), r = yn(), t.pingedLanes |= t.suspendedLanes & a, Yt === t && (tn & a) === a && (Ut === 4 || Ut === 3 && (tn & 130023424) === tn && 500 > Ee() - vc ? Pi(t, 0) : gc |= a), En(t, r);
  }
  function j0(t, r) {
    r === 0 && ((t.mode & 1) === 0 ? r = 1 : (r = Kr, Kr <<= 1, (Kr & 130023424) === 0 && (Kr = 4194304)));
    var a = yn();
    t = $r(t, r), t !== null && (oe(t, r, a), En(t, a));
  }
  function X2(t) {
    var r = t.memoizedState, a = 0;
    r !== null && (a = r.retryLane), j0(t, a);
  }
  function K2(t, r) {
    var a = 0;
    switch (t.tag) {
      case 13:
        var f = t.stateNode, v = t.memoizedState;
        v !== null && (a = v.retryLane);
        break;
      case 19:
        f = t.stateNode;
        break;
      default:
        throw Error(i(314));
    }
    f !== null && f.delete(r), j0(t, a);
  }
  var R0;
  R0 = function(t, r, a) {
    if (t !== null) if (t.memoizedProps !== r.pendingProps || xn.current) bn = !0;
    else {
      if ((t.lanes & a) === 0 && (r.flags & 128) === 0) return bn = !1, O2(t, r, a);
      bn = (t.flags & 131072) !== 0;
    }
    else bn = !1, Nt && (r.flags & 1048576) !== 0 && uy(r, ma, r.index);
    switch (r.lanes = 0, r.tag) {
      case 2:
        var f = r.type;
        Ma(t, r), t = r.pendingProps;
        var v = uo(r, cn.current);
        mo(r, a), v = Yl(null, r, f, t, v, a);
        var x = Xl();
        return r.flags |= 1, typeof v == "object" && v !== null && typeof v.render == "function" && v.$$typeof === void 0 ? (r.tag = 1, r.memoizedState = null, r.updateQueue = null, wn(f) ? (x = !0, da(r)) : x = !1, r.memoizedState = v.state !== null && v.state !== void 0 ? v.state : null, Fl(r), v.updater = ja, r.stateNode = v, v._reactInternals = r, tc(r, f, t, a), r = oc(null, r, f, !0, x, a)) : (r.tag = 0, Nt && x && Tl(r), vn(null, r, v, a), r = r.child), r;
      case 16:
        f = r.elementType;
        e: {
          switch (Ma(t, r), t = r.pendingProps, v = f._init, f = v(f._payload), r.type = f, v = r.tag = Z2(f), t = or(f, t), v) {
            case 0:
              r = ic(null, r, f, t, a);
              break e;
            case 1:
              r = t0(null, r, f, t, a);
              break e;
            case 11:
              r = Ky(null, r, f, t, a);
              break e;
            case 14:
              r = Qy(null, r, f, or(f.type, t), a);
              break e;
          }
          throw Error(i(
            306,
            f,
            ""
          ));
        }
        return r;
      case 0:
        return f = r.type, v = r.pendingProps, v = r.elementType === f ? v : or(f, v), ic(t, r, f, v, a);
      case 1:
        return f = r.type, v = r.pendingProps, v = r.elementType === f ? v : or(f, v), t0(t, r, f, v, a);
      case 3:
        e: {
          if (n0(r), t === null) throw Error(i(387));
          f = r.pendingProps, x = r.memoizedState, v = x.element, vy(t, r), wa(r, f, null, a);
          var j = r.memoizedState;
          if (f = j.element, x.isDehydrated) if (x = { element: f, isDehydrated: !1, cache: j.cache, pendingSuspenseBoundaries: j.pendingSuspenseBoundaries, transitions: j.transitions }, r.updateQueue.baseState = x, r.memoizedState = x, r.flags & 256) {
            v = vo(Error(i(423)), r), r = r0(t, r, f, a, v);
            break e;
          } else if (f !== v) {
            v = vo(Error(i(424)), r), r = r0(t, r, f, a, v);
            break e;
          } else for (Ln = ei(r.stateNode.containerInfo.firstChild), An = r, Nt = !0, ir = null, a = my(r, null, f, a), r.child = a; a; ) a.flags = a.flags & -3 | 4096, a = a.sibling;
          else {
            if (fo(), f === v) {
              r = zr(t, r, a);
              break e;
            }
            vn(t, r, f, a);
          }
          r = r.child;
        }
        return r;
      case 5:
        return xy(r), t === null && Al(r), f = r.type, v = r.pendingProps, x = t !== null ? t.memoizedProps : null, j = v.children, Cl(f, v) ? j = null : x !== null && Cl(f, x) && (r.flags |= 32), e0(t, r), vn(t, r, j, a), r.child;
      case 6:
        return t === null && Al(r), null;
      case 13:
        return i0(t, r, a);
      case 4:
        return Bl(r, r.stateNode.containerInfo), f = r.pendingProps, t === null ? r.child = ho(r, null, f, a) : vn(t, r, f, a), r.child;
      case 11:
        return f = r.type, v = r.pendingProps, v = r.elementType === f ? v : or(f, v), Ky(t, r, f, v, a);
      case 7:
        return vn(t, r, r.pendingProps, a), r.child;
      case 8:
        return vn(t, r, r.pendingProps.children, a), r.child;
      case 12:
        return vn(t, r, r.pendingProps.children, a), r.child;
      case 10:
        e: {
          if (f = r.type._context, v = r.pendingProps, x = r.memoizedProps, j = v.value, _t(ya, f._currentValue), f._currentValue = j, x !== null) if (rr(x.value, j)) {
            if (x.children === v.children && !xn.current) {
              r = zr(t, r, a);
              break e;
            }
          } else for (x = r.child, x !== null && (x.return = r); x !== null; ) {
            var L = x.dependencies;
            if (L !== null) {
              j = x.child;
              for (var V = L.firstContext; V !== null; ) {
                if (V.context === f) {
                  if (x.tag === 1) {
                    V = Dr(-1, a & -a), V.tag = 2;
                    var ue = x.updateQueue;
                    if (ue !== null) {
                      ue = ue.shared;
                      var pe = ue.pending;
                      pe === null ? V.next = V : (V.next = pe.next, pe.next = V), ue.pending = V;
                    }
                  }
                  x.lanes |= a, V = x.alternate, V !== null && (V.lanes |= a), Dl(
                    x.return,
                    a,
                    r
                  ), L.lanes |= a;
                  break;
                }
                V = V.next;
              }
            } else if (x.tag === 10) j = x.type === r.type ? null : x.child;
            else if (x.tag === 18) {
              if (j = x.return, j === null) throw Error(i(341));
              j.lanes |= a, L = j.alternate, L !== null && (L.lanes |= a), Dl(j, a, r), j = x.sibling;
            } else j = x.child;
            if (j !== null) j.return = x;
            else for (j = x; j !== null; ) {
              if (j === r) {
                j = null;
                break;
              }
              if (x = j.sibling, x !== null) {
                x.return = j.return, j = x;
                break;
              }
              j = j.return;
            }
            x = j;
          }
          vn(t, r, v.children, a), r = r.child;
        }
        return r;
      case 9:
        return v = r.type, f = r.pendingProps.children, mo(r, a), v = Gn(v), f = f(v), r.flags |= 1, vn(t, r, f, a), r.child;
      case 14:
        return f = r.type, v = or(f, r.pendingProps), v = or(f.type, v), Qy(t, r, f, v, a);
      case 15:
        return Zy(t, r, r.type, r.pendingProps, a);
      case 17:
        return f = r.type, v = r.pendingProps, v = r.elementType === f ? v : or(f, v), Ma(t, r), r.tag = 1, wn(f) ? (t = !0, da(r)) : t = !1, mo(r, a), Hy(r, f, v), tc(r, f, v, a), oc(null, r, f, !0, t, a);
      case 19:
        return s0(t, r, a);
      case 22:
        return Jy(t, r, a);
    }
    throw Error(i(156, r.tag));
  };
  function M0(t, r) {
    return We(t, r);
  }
  function Q2(t, r, a, f) {
    this.tag = t, this.key = a, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.ref = null, this.pendingProps = r, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = f, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function Xn(t, r, a, f) {
    return new Q2(t, r, a, f);
  }
  function Cc(t) {
    return t = t.prototype, !(!t || !t.isReactComponent);
  }
  function Z2(t) {
    if (typeof t == "function") return Cc(t) ? 1 : 0;
    if (t != null) {
      if (t = t.$$typeof, t === ee) return 11;
      if (t === H) return 14;
    }
    return 2;
  }
  function fi(t, r) {
    var a = t.alternate;
    return a === null ? (a = Xn(t.tag, r, t.key, t.mode), a.elementType = t.elementType, a.type = t.type, a.stateNode = t.stateNode, a.alternate = t, t.alternate = a) : (a.pendingProps = r, a.type = t.type, a.flags = 0, a.subtreeFlags = 0, a.deletions = null), a.flags = t.flags & 14680064, a.childLanes = t.childLanes, a.lanes = t.lanes, a.child = t.child, a.memoizedProps = t.memoizedProps, a.memoizedState = t.memoizedState, a.updateQueue = t.updateQueue, r = t.dependencies, a.dependencies = r === null ? null : { lanes: r.lanes, firstContext: r.firstContext }, a.sibling = t.sibling, a.index = t.index, a.ref = t.ref, a;
  }
  function Fa(t, r, a, f, v, x) {
    var j = 2;
    if (f = t, typeof t == "function") Cc(t) && (j = 1);
    else if (typeof t == "string") j = 5;
    else e: switch (t) {
      case I:
        return Li(a.children, v, x, r);
      case q:
        j = 8, v |= 8;
        break;
      case A:
        return t = Xn(12, a, r, v | 2), t.elementType = A, t.lanes = x, t;
      case B:
        return t = Xn(13, a, r, v), t.elementType = B, t.lanes = x, t;
      case T:
        return t = Xn(19, a, r, v), t.elementType = T, t.lanes = x, t;
      case J:
        return Ba(a, v, x, r);
      default:
        if (typeof t == "object" && t !== null) switch (t.$$typeof) {
          case G:
            j = 10;
            break e;
          case z:
            j = 9;
            break e;
          case ee:
            j = 11;
            break e;
          case H:
            j = 14;
            break e;
          case W:
            j = 16, f = null;
            break e;
        }
        throw Error(i(130, t == null ? t : typeof t, ""));
    }
    return r = Xn(j, a, r, v), r.elementType = t, r.type = f, r.lanes = x, r;
  }
  function Li(t, r, a, f) {
    return t = Xn(7, t, f, r), t.lanes = a, t;
  }
  function Ba(t, r, a, f) {
    return t = Xn(22, t, f, r), t.elementType = J, t.lanes = a, t.stateNode = { isHidden: !1 }, t;
  }
  function Nc(t, r, a) {
    return t = Xn(6, t, null, r), t.lanes = a, t;
  }
  function kc(t, r, a) {
    return r = Xn(4, t.children !== null ? t.children : [], t.key, r), r.lanes = a, r.stateNode = { containerInfo: t.containerInfo, pendingChildren: null, implementation: t.implementation }, r;
  }
  function J2(t, r, a, f, v) {
    this.tag = r, this.containerInfo = t, this.finishedWork = this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.pendingContext = this.context = null, this.callbackPriority = 0, this.eventTimes = Pr(0), this.expirationTimes = Pr(-1), this.entangledLanes = this.finishedLanes = this.mutableReadLanes = this.expiredLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = Pr(0), this.identifierPrefix = f, this.onRecoverableError = v, this.mutableSourceEagerHydrationData = null;
  }
  function jc(t, r, a, f, v, x, j, L, V) {
    return t = new J2(t, r, a, L, V), r === 1 ? (r = 1, x === !0 && (r |= 8)) : r = 0, x = Xn(3, null, null, r), t.current = x, x.stateNode = t, x.memoizedState = { element: f, isDehydrated: a, cache: null, transitions: null, pendingSuspenseBoundaries: null }, Fl(x), t;
  }
  function ej(t, r, a) {
    var f = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return { $$typeof: M, key: f == null ? null : "" + f, children: t, containerInfo: r, implementation: a };
  }
  function T0(t) {
    if (!t) return ni;
    t = t._reactInternals;
    e: {
      if (on(t) !== t || t.tag !== 1) throw Error(i(170));
      var r = t;
      do {
        switch (r.tag) {
          case 3:
            r = r.stateNode.context;
            break e;
          case 1:
            if (wn(r.type)) {
              r = r.stateNode.__reactInternalMemoizedMergedChildContext;
              break e;
            }
        }
        r = r.return;
      } while (r !== null);
      throw Error(i(171));
    }
    if (t.tag === 1) {
      var a = t.type;
      if (wn(a)) return oy(t, a, r);
    }
    return r;
  }
  function I0(t, r, a, f, v, x, j, L, V) {
    return t = jc(a, f, !0, t, v, x, j, L, V), t.context = T0(null), a = t.current, f = yn(), v = li(a), x = Dr(f, v), x.callback = r ?? null, oi(a, x, v), t.current.lanes = v, oe(t, v, f), En(t, f), t;
  }
  function Ha(t, r, a, f) {
    var v = r.current, x = yn(), j = li(v);
    return a = T0(a), r.context === null ? r.context = a : r.pendingContext = a, r = Dr(x, j), r.payload = { element: t }, f = f === void 0 ? null : f, f !== null && (r.callback = f), t = oi(v, r, j), t !== null && (ur(t, v, j, x), xa(t, v, j)), j;
  }
  function Va(t) {
    if (t = t.current, !t.child) return null;
    switch (t.child.tag) {
      case 5:
        return t.child.stateNode;
      default:
        return t.child.stateNode;
    }
  }
  function P0(t, r) {
    if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
      var a = t.retryLane;
      t.retryLane = a !== 0 && a < r ? a : r;
    }
  }
  function Rc(t, r) {
    P0(t, r), (t = t.alternate) && P0(t, r);
  }
  function tj() {
    return null;
  }
  var A0 = typeof reportError == "function" ? reportError : function(t) {
    console.error(t);
  };
  function Mc(t) {
    this._internalRoot = t;
  }
  Ua.prototype.render = Mc.prototype.render = function(t) {
    var r = this._internalRoot;
    if (r === null) throw Error(i(409));
    Ha(t, r, null, null);
  }, Ua.prototype.unmount = Mc.prototype.unmount = function() {
    var t = this._internalRoot;
    if (t !== null) {
      this._internalRoot = null;
      var r = t.containerInfo;
      Ii(function() {
        Ha(null, t, null, null);
      }), r[Ar] = null;
    }
  };
  function Ua(t) {
    this._internalRoot = t;
  }
  Ua.prototype.unstable_scheduleHydration = function(t) {
    if (t) {
      var r = Be();
      t = { blockedOn: null, target: t, priority: r };
      for (var a = 0; a < ln.length && r !== 0 && r < ln[a].priority; a++) ;
      ln.splice(a, 0, t), a === 0 && Qr(t);
    }
  };
  function Tc(t) {
    return !(!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11);
  }
  function Ga(t) {
    return !(!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11 && (t.nodeType !== 8 || t.nodeValue !== " react-mount-point-unstable "));
  }
  function L0() {
  }
  function nj(t, r, a, f, v) {
    if (v) {
      if (typeof f == "function") {
        var x = f;
        f = function() {
          var ue = Va(j);
          x.call(ue);
        };
      }
      var j = I0(r, f, t, 0, null, !1, !1, "", L0);
      return t._reactRootContainer = j, t[Ar] = j.current, Jo(t.nodeType === 8 ? t.parentNode : t), Ii(), j;
    }
    for (; v = t.lastChild; ) t.removeChild(v);
    if (typeof f == "function") {
      var L = f;
      f = function() {
        var ue = Va(V);
        L.call(ue);
      };
    }
    var V = jc(t, 0, !1, null, null, !1, !1, "", L0);
    return t._reactRootContainer = V, t[Ar] = V.current, Jo(t.nodeType === 8 ? t.parentNode : t), Ii(function() {
      Ha(r, V, a, f);
    }), V;
  }
  function Wa(t, r, a, f, v) {
    var x = a._reactRootContainer;
    if (x) {
      var j = x;
      if (typeof v == "function") {
        var L = v;
        v = function() {
          var V = Va(j);
          L.call(V);
        };
      }
      Ha(r, j, t, v);
    } else j = nj(a, r, t, v, f);
    return Va(j);
  }
  Bt = function(t) {
    switch (t.tag) {
      case 3:
        var r = t.stateNode;
        if (r.current.memoizedState.isDehydrated) {
          var a = Ir(r.pendingLanes);
          a !== 0 && (Oe(r, a | 1), En(r, Ee()), (Je & 6) === 0 && (xo = Ee() + 500, ri()));
        }
        break;
      case 13:
        Ii(function() {
          var f = $r(t, 1);
          if (f !== null) {
            var v = yn();
            ur(f, t, 1, v);
          }
        }), Rc(t, 1);
    }
  }, ct = function(t) {
    if (t.tag === 13) {
      var r = $r(t, 134217728);
      if (r !== null) {
        var a = yn();
        ur(r, t, 134217728, a);
      }
      Rc(t, 134217728);
    }
  }, yt = function(t) {
    if (t.tag === 13) {
      var r = li(t), a = $r(t, r);
      if (a !== null) {
        var f = yn();
        ur(a, t, r, f);
      }
      Rc(t, r);
    }
  }, Be = function() {
    return qe;
  }, er = function(t, r) {
    var a = qe;
    try {
      return qe = t, r();
    } finally {
      qe = a;
    }
  }, Ke = function(t, r, a) {
    switch (r) {
      case "input":
        if (Ne(t, a), r = a.name, a.type === "radio" && r != null) {
          for (a = t; a.parentNode; ) a = a.parentNode;
          for (a = a.querySelectorAll("input[name=" + JSON.stringify("" + r) + '][type="radio"]'), r = 0; r < a.length; r++) {
            var f = a[r];
            if (f !== t && f.form === t.form) {
              var v = ca(f);
              if (!v) throw Error(i(90));
              we(f), Ne(f, v);
            }
          }
        }
        break;
      case "textarea":
        tt(t, a);
        break;
      case "select":
        r = a.value, r != null && et(t, !!a.multiple, r, !1);
    }
  }, je = bc, ht = Ii;
  var rj = { usingClientEntryPoint: !1, Events: [ns, so, ca, dt, _n, bc] }, gs = { findFiberByHostInstance: Ei, bundleType: 0, version: "18.3.1", rendererPackageName: "react-dom" }, ij = { bundleType: gs.bundleType, version: gs.version, rendererPackageName: gs.rendererPackageName, rendererConfig: gs.rendererConfig, overrideHookState: null, overrideHookStateDeletePath: null, overrideHookStateRenamePath: null, overrideProps: null, overridePropsDeletePath: null, overridePropsRenamePath: null, setErrorHandler: null, setSuspenseHandler: null, scheduleUpdate: null, currentDispatcherRef: k.ReactCurrentDispatcher, findHostInstanceByFiber: function(t) {
    return t = Ue(t), t === null ? null : t.stateNode;
  }, findFiberByHostInstance: gs.findFiberByHostInstance || tj, findHostInstancesForRefresh: null, scheduleRefresh: null, scheduleRoot: null, setRefreshHandler: null, getCurrentFiber: null, reconcilerVersion: "18.3.1-next-f1338f8080-20240426" };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var Ya = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!Ya.isDisabled && Ya.supportsFiber) try {
      Me = Ya.inject(ij), ae = Ya;
    } catch {
    }
  }
  return Cn.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = rj, Cn.createPortal = function(t, r) {
    var a = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!Tc(r)) throw Error(i(200));
    return ej(t, r, null, a);
  }, Cn.createRoot = function(t, r) {
    if (!Tc(t)) throw Error(i(299));
    var a = !1, f = "", v = A0;
    return r != null && (r.unstable_strictMode === !0 && (a = !0), r.identifierPrefix !== void 0 && (f = r.identifierPrefix), r.onRecoverableError !== void 0 && (v = r.onRecoverableError)), r = jc(t, 1, !1, null, null, a, !1, f, v), t[Ar] = r.current, Jo(t.nodeType === 8 ? t.parentNode : t), new Mc(r);
  }, Cn.findDOMNode = function(t) {
    if (t == null) return null;
    if (t.nodeType === 1) return t;
    var r = t._reactInternals;
    if (r === void 0)
      throw typeof t.render == "function" ? Error(i(188)) : (t = Object.keys(t).join(","), Error(i(268, t)));
    return t = Ue(r), t = t === null ? null : t.stateNode, t;
  }, Cn.flushSync = function(t) {
    return Ii(t);
  }, Cn.hydrate = function(t, r, a) {
    if (!Ga(r)) throw Error(i(200));
    return Wa(null, t, r, !0, a);
  }, Cn.hydrateRoot = function(t, r, a) {
    if (!Tc(t)) throw Error(i(405));
    var f = a != null && a.hydratedSources || null, v = !1, x = "", j = A0;
    if (a != null && (a.unstable_strictMode === !0 && (v = !0), a.identifierPrefix !== void 0 && (x = a.identifierPrefix), a.onRecoverableError !== void 0 && (j = a.onRecoverableError)), r = I0(r, null, t, 1, a ?? null, v, !1, x, j), t[Ar] = r.current, Jo(t), f) for (t = 0; t < f.length; t++) a = f[t], v = a._getVersion, v = v(a._source), r.mutableSourceEagerHydrationData == null ? r.mutableSourceEagerHydrationData = [a, v] : r.mutableSourceEagerHydrationData.push(
      a,
      v
    );
    return new Ua(r);
  }, Cn.render = function(t, r, a) {
    if (!Ga(r)) throw Error(i(200));
    return Wa(null, t, r, !1, a);
  }, Cn.unmountComponentAtNode = function(t) {
    if (!Ga(t)) throw Error(i(40));
    return t._reactRootContainer ? (Ii(function() {
      Wa(null, null, t, !1, function() {
        t._reactRootContainer = null, t[Ar] = null;
      });
    }), !0) : !1;
  }, Cn.unstable_batchedUpdates = bc, Cn.unstable_renderSubtreeIntoContainer = function(t, r, a, f) {
    if (!Ga(a)) throw Error(i(200));
    if (t == null || t._reactInternals === void 0) throw Error(i(38));
    return Wa(t, r, a, !1, f);
  }, Cn.version = "18.3.1-next-f1338f8080-20240426", Cn;
}
var F0;
function ME() {
  if (F0) return Pc.exports;
  F0 = 1;
  function e() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(e);
      } catch (n) {
        console.error(n);
      }
  }
  return e(), Pc.exports = lj(), Pc.exports;
}
var B0;
function cj() {
  if (B0) return Ka;
  B0 = 1;
  var e = ME();
  return Ka.createRoot = e.createRoot, Ka.hydrateRoot = e.hydrateRoot, Ka;
}
var fj = cj(), qc = { exports: {} }, vs = {};
/**
 * @license React
 * react-jsx-runtime.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var H0;
function dj() {
  if (H0) return vs;
  H0 = 1;
  var e = Os(), n = Symbol.for("react.element"), i = Symbol.for("react.fragment"), o = Object.prototype.hasOwnProperty, s = e.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentOwner, u = { key: !0, ref: !0, __self: !0, __source: !0 };
  function l(c, d, h) {
    var p, m = {}, g = null, y = null;
    h !== void 0 && (g = "" + h), d.key !== void 0 && (g = "" + d.key), d.ref !== void 0 && (y = d.ref);
    for (p in d) o.call(d, p) && !u.hasOwnProperty(p) && (m[p] = d[p]);
    if (c && c.defaultProps) for (p in d = c.defaultProps, d) m[p] === void 0 && (m[p] = d[p]);
    return { $$typeof: n, type: c, key: g, ref: y, props: m, _owner: s.current };
  }
  return vs.Fragment = i, vs.jsx = l, vs.jsxs = l, vs;
}
var V0;
function hj() {
  return V0 || (V0 = 1, qc.exports = dj()), qc.exports;
}
var _ = hj();
function $t(e) {
  if (typeof e == "string" || typeof e == "number") return "" + e;
  let n = "";
  if (Array.isArray(e))
    for (let i = 0, o; i < e.length; i++)
      (o = $t(e[i])) !== "" && (n += (n && " ") + o);
  else
    for (let i in e)
      e[i] && (n += (n && " ") + i);
  return n;
}
var pj = { value: () => {
} };
function ku() {
  for (var e = 0, n = arguments.length, i = {}, o; e < n; ++e) {
    if (!(o = arguments[e] + "") || o in i || /[\s.]/.test(o)) throw new Error("illegal type: " + o);
    i[o] = [];
  }
  return new uu(i);
}
function uu(e) {
  this._ = e;
}
function mj(e, n) {
  return e.trim().split(/^|\s+/).map(function(i) {
    var o = "", s = i.indexOf(".");
    if (s >= 0 && (o = i.slice(s + 1), i = i.slice(0, s)), i && !n.hasOwnProperty(i)) throw new Error("unknown type: " + i);
    return { type: i, name: o };
  });
}
uu.prototype = ku.prototype = {
  constructor: uu,
  on: function(e, n) {
    var i = this._, o = mj(e + "", i), s, u = -1, l = o.length;
    if (arguments.length < 2) {
      for (; ++u < l; ) if ((s = (e = o[u]).type) && (s = gj(i[s], e.name))) return s;
      return;
    }
    if (n != null && typeof n != "function") throw new Error("invalid callback: " + n);
    for (; ++u < l; )
      if (s = (e = o[u]).type) i[s] = U0(i[s], e.name, n);
      else if (n == null) for (s in i) i[s] = U0(i[s], e.name, null);
    return this;
  },
  copy: function() {
    var e = {}, n = this._;
    for (var i in n) e[i] = n[i].slice();
    return new uu(e);
  },
  call: function(e, n) {
    if ((s = arguments.length - 2) > 0) for (var i = new Array(s), o = 0, s, u; o < s; ++o) i[o] = arguments[o + 2];
    if (!this._.hasOwnProperty(e)) throw new Error("unknown type: " + e);
    for (u = this._[e], o = 0, s = u.length; o < s; ++o) u[o].value.apply(n, i);
  },
  apply: function(e, n, i) {
    if (!this._.hasOwnProperty(e)) throw new Error("unknown type: " + e);
    for (var o = this._[e], s = 0, u = o.length; s < u; ++s) o[s].value.apply(n, i);
  }
};
function gj(e, n) {
  for (var i = 0, o = e.length, s; i < o; ++i)
    if ((s = e[i]).name === n)
      return s.value;
}
function U0(e, n, i) {
  for (var o = 0, s = e.length; o < s; ++o)
    if (e[o].name === n) {
      e[o] = pj, e = e.slice(0, o).concat(e.slice(o + 1));
      break;
    }
  return i != null && e.push({ name: n, value: i }), e;
}
var yg = "http://www.w3.org/1999/xhtml", G0 = {
  svg: "http://www.w3.org/2000/svg",
  xhtml: yg,
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/"
};
function ju(e) {
  var n = e += "", i = n.indexOf(":");
  return i >= 0 && (n = e.slice(0, i)) !== "xmlns" && (e = e.slice(i + 1)), G0.hasOwnProperty(n) ? { space: G0[n], local: e } : e;
}
function vj(e) {
  return function() {
    var n = this.ownerDocument, i = this.namespaceURI;
    return i === yg && n.documentElement.namespaceURI === yg ? n.createElement(e) : n.createElementNS(i, e);
  };
}
function yj(e) {
  return function() {
    return this.ownerDocument.createElementNS(e.space, e.local);
  };
}
function TE(e) {
  var n = ju(e);
  return (n.local ? yj : vj)(n);
}
function _j() {
}
function Ag(e) {
  return e == null ? _j : function() {
    return this.querySelector(e);
  };
}
function xj(e) {
  typeof e != "function" && (e = Ag(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = new Array(l), d, h, p = 0; p < l; ++p)
      (d = u[p]) && (h = e.call(d, d.__data__, p, u)) && ("__data__" in d && (h.__data__ = d.__data__), c[p] = h);
  return new Dn(o, this._parents);
}
function wj(e) {
  return e == null ? [] : Array.isArray(e) ? e : Array.from(e);
}
function bj() {
  return [];
}
function IE(e) {
  return e == null ? bj : function() {
    return this.querySelectorAll(e);
  };
}
function Sj(e) {
  return function() {
    return wj(e.apply(this, arguments));
  };
}
function Ej(e) {
  typeof e == "function" ? e = Sj(e) : e = IE(e);
  for (var n = this._groups, i = n.length, o = [], s = [], u = 0; u < i; ++u)
    for (var l = n[u], c = l.length, d, h = 0; h < c; ++h)
      (d = l[h]) && (o.push(e.call(d, d.__data__, h, l)), s.push(d));
  return new Dn(o, s);
}
function PE(e) {
  return function() {
    return this.matches(e);
  };
}
function AE(e) {
  return function(n) {
    return n.matches(e);
  };
}
var Cj = Array.prototype.find;
function Nj(e) {
  return function() {
    return Cj.call(this.children, e);
  };
}
function kj() {
  return this.firstElementChild;
}
function jj(e) {
  return this.select(e == null ? kj : Nj(typeof e == "function" ? e : AE(e)));
}
var Rj = Array.prototype.filter;
function Mj() {
  return Array.from(this.children);
}
function Tj(e) {
  return function() {
    return Rj.call(this.children, e);
  };
}
function Ij(e) {
  return this.selectAll(e == null ? Mj : Tj(typeof e == "function" ? e : AE(e)));
}
function Pj(e) {
  typeof e != "function" && (e = PE(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = [], d, h = 0; h < l; ++h)
      (d = u[h]) && e.call(d, d.__data__, h, u) && c.push(d);
  return new Dn(o, this._parents);
}
function LE(e) {
  return new Array(e.length);
}
function Aj() {
  return new Dn(this._enter || this._groups.map(LE), this._parents);
}
function hu(e, n) {
  this.ownerDocument = e.ownerDocument, this.namespaceURI = e.namespaceURI, this._next = null, this._parent = e, this.__data__ = n;
}
hu.prototype = {
  constructor: hu,
  appendChild: function(e) {
    return this._parent.insertBefore(e, this._next);
  },
  insertBefore: function(e, n) {
    return this._parent.insertBefore(e, n);
  },
  querySelector: function(e) {
    return this._parent.querySelector(e);
  },
  querySelectorAll: function(e) {
    return this._parent.querySelectorAll(e);
  }
};
function Lj(e) {
  return function() {
    return e;
  };
}
function qj(e, n, i, o, s, u) {
  for (var l = 0, c, d = n.length, h = u.length; l < h; ++l)
    (c = n[l]) ? (c.__data__ = u[l], o[l] = c) : i[l] = new hu(e, u[l]);
  for (; l < d; ++l)
    (c = n[l]) && (s[l] = c);
}
function Oj(e, n, i, o, s, u, l) {
  var c, d, h = /* @__PURE__ */ new Map(), p = n.length, m = u.length, g = new Array(p), y;
  for (c = 0; c < p; ++c)
    (d = n[c]) && (g[c] = y = l.call(d, d.__data__, c, n) + "", h.has(y) ? s[c] = d : h.set(y, d));
  for (c = 0; c < m; ++c)
    y = l.call(e, u[c], c, u) + "", (d = h.get(y)) ? (o[c] = d, d.__data__ = u[c], h.delete(y)) : i[c] = new hu(e, u[c]);
  for (c = 0; c < p; ++c)
    (d = n[c]) && h.get(g[c]) === d && (s[c] = d);
}
function $j(e) {
  return e.__data__;
}
function Dj(e, n) {
  if (!arguments.length) return Array.from(this, $j);
  var i = n ? Oj : qj, o = this._parents, s = this._groups;
  typeof e != "function" && (e = Lj(e));
  for (var u = s.length, l = new Array(u), c = new Array(u), d = new Array(u), h = 0; h < u; ++h) {
    var p = o[h], m = s[h], g = m.length, y = zj(e.call(p, p && p.__data__, h, o)), w = y.length, C = c[h] = new Array(w), b = l[h] = new Array(w), S = d[h] = new Array(g);
    i(p, m, C, b, S, y, n);
    for (var N = 0, E = 0, k, R; N < w; ++N)
      if (k = C[N]) {
        for (N >= E && (E = N + 1); !(R = b[E]) && ++E < w; ) ;
        k._next = R || null;
      }
  }
  return l = new Dn(l, o), l._enter = c, l._exit = d, l;
}
function zj(e) {
  return typeof e == "object" && "length" in e ? e : Array.from(e);
}
function Fj() {
  return new Dn(this._exit || this._groups.map(LE), this._parents);
}
function Bj(e, n, i) {
  var o = this.enter(), s = this, u = this.exit();
  return typeof e == "function" ? (o = e(o), o && (o = o.selection())) : o = o.append(e + ""), n != null && (s = n(s), s && (s = s.selection())), i == null ? u.remove() : i(u), o && s ? o.merge(s).order() : s;
}
function Hj(e) {
  for (var n = e.selection ? e.selection() : e, i = this._groups, o = n._groups, s = i.length, u = o.length, l = Math.min(s, u), c = new Array(s), d = 0; d < l; ++d)
    for (var h = i[d], p = o[d], m = h.length, g = c[d] = new Array(m), y, w = 0; w < m; ++w)
      (y = h[w] || p[w]) && (g[w] = y);
  for (; d < s; ++d)
    c[d] = i[d];
  return new Dn(c, this._parents);
}
function Vj() {
  for (var e = this._groups, n = -1, i = e.length; ++n < i; )
    for (var o = e[n], s = o.length - 1, u = o[s], l; --s >= 0; )
      (l = o[s]) && (u && l.compareDocumentPosition(u) ^ 4 && u.parentNode.insertBefore(l, u), u = l);
  return this;
}
function Uj(e) {
  e || (e = Gj);
  function n(m, g) {
    return m && g ? e(m.__data__, g.__data__) : !m - !g;
  }
  for (var i = this._groups, o = i.length, s = new Array(o), u = 0; u < o; ++u) {
    for (var l = i[u], c = l.length, d = s[u] = new Array(c), h, p = 0; p < c; ++p)
      (h = l[p]) && (d[p] = h);
    d.sort(n);
  }
  return new Dn(s, this._parents).order();
}
function Gj(e, n) {
  return e < n ? -1 : e > n ? 1 : e >= n ? 0 : NaN;
}
function Wj() {
  var e = arguments[0];
  return arguments[0] = this, e.apply(null, arguments), this;
}
function Yj() {
  return Array.from(this);
}
function Xj() {
  for (var e = this._groups, n = 0, i = e.length; n < i; ++n)
    for (var o = e[n], s = 0, u = o.length; s < u; ++s) {
      var l = o[s];
      if (l) return l;
    }
  return null;
}
function Kj() {
  let e = 0;
  for (const n of this) ++e;
  return e;
}
function Qj() {
  return !this.node();
}
function Zj(e) {
  for (var n = this._groups, i = 0, o = n.length; i < o; ++i)
    for (var s = n[i], u = 0, l = s.length, c; u < l; ++u)
      (c = s[u]) && e.call(c, c.__data__, u, s);
  return this;
}
function Jj(e) {
  return function() {
    this.removeAttribute(e);
  };
}
function eR(e) {
  return function() {
    this.removeAttributeNS(e.space, e.local);
  };
}
function tR(e, n) {
  return function() {
    this.setAttribute(e, n);
  };
}
function nR(e, n) {
  return function() {
    this.setAttributeNS(e.space, e.local, n);
  };
}
function rR(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? this.removeAttribute(e) : this.setAttribute(e, i);
  };
}
function iR(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? this.removeAttributeNS(e.space, e.local) : this.setAttributeNS(e.space, e.local, i);
  };
}
function oR(e, n) {
  var i = ju(e);
  if (arguments.length < 2) {
    var o = this.node();
    return i.local ? o.getAttributeNS(i.space, i.local) : o.getAttribute(i);
  }
  return this.each((n == null ? i.local ? eR : Jj : typeof n == "function" ? i.local ? iR : rR : i.local ? nR : tR)(i, n));
}
function qE(e) {
  return e.ownerDocument && e.ownerDocument.defaultView || e.document && e || e.defaultView;
}
function sR(e) {
  return function() {
    this.style.removeProperty(e);
  };
}
function aR(e, n, i) {
  return function() {
    this.style.setProperty(e, n, i);
  };
}
function uR(e, n, i) {
  return function() {
    var o = n.apply(this, arguments);
    o == null ? this.style.removeProperty(e) : this.style.setProperty(e, o, i);
  };
}
function lR(e, n, i) {
  return arguments.length > 1 ? this.each((n == null ? sR : typeof n == "function" ? uR : aR)(e, n, i ?? "")) : jo(this.node(), e);
}
function jo(e, n) {
  return e.style.getPropertyValue(n) || qE(e).getComputedStyle(e, null).getPropertyValue(n);
}
function cR(e) {
  return function() {
    delete this[e];
  };
}
function fR(e, n) {
  return function() {
    this[e] = n;
  };
}
function dR(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? delete this[e] : this[e] = i;
  };
}
function hR(e, n) {
  return arguments.length > 1 ? this.each((n == null ? cR : typeof n == "function" ? dR : fR)(e, n)) : this.node()[e];
}
function OE(e) {
  return e.trim().split(/^|\s+/);
}
function Lg(e) {
  return e.classList || new $E(e);
}
function $E(e) {
  this._node = e, this._names = OE(e.getAttribute("class") || "");
}
$E.prototype = {
  add: function(e) {
    var n = this._names.indexOf(e);
    n < 0 && (this._names.push(e), this._node.setAttribute("class", this._names.join(" ")));
  },
  remove: function(e) {
    var n = this._names.indexOf(e);
    n >= 0 && (this._names.splice(n, 1), this._node.setAttribute("class", this._names.join(" ")));
  },
  contains: function(e) {
    return this._names.indexOf(e) >= 0;
  }
};
function DE(e, n) {
  for (var i = Lg(e), o = -1, s = n.length; ++o < s; ) i.add(n[o]);
}
function zE(e, n) {
  for (var i = Lg(e), o = -1, s = n.length; ++o < s; ) i.remove(n[o]);
}
function pR(e) {
  return function() {
    DE(this, e);
  };
}
function mR(e) {
  return function() {
    zE(this, e);
  };
}
function gR(e, n) {
  return function() {
    (n.apply(this, arguments) ? DE : zE)(this, e);
  };
}
function vR(e, n) {
  var i = OE(e + "");
  if (arguments.length < 2) {
    for (var o = Lg(this.node()), s = -1, u = i.length; ++s < u; ) if (!o.contains(i[s])) return !1;
    return !0;
  }
  return this.each((typeof n == "function" ? gR : n ? pR : mR)(i, n));
}
function yR() {
  this.textContent = "";
}
function _R(e) {
  return function() {
    this.textContent = e;
  };
}
function xR(e) {
  return function() {
    var n = e.apply(this, arguments);
    this.textContent = n ?? "";
  };
}
function wR(e) {
  return arguments.length ? this.each(e == null ? yR : (typeof e == "function" ? xR : _R)(e)) : this.node().textContent;
}
function bR() {
  this.innerHTML = "";
}
function SR(e) {
  return function() {
    this.innerHTML = e;
  };
}
function ER(e) {
  return function() {
    var n = e.apply(this, arguments);
    this.innerHTML = n ?? "";
  };
}
function CR(e) {
  return arguments.length ? this.each(e == null ? bR : (typeof e == "function" ? ER : SR)(e)) : this.node().innerHTML;
}
function NR() {
  this.nextSibling && this.parentNode.appendChild(this);
}
function kR() {
  return this.each(NR);
}
function jR() {
  this.previousSibling && this.parentNode.insertBefore(this, this.parentNode.firstChild);
}
function RR() {
  return this.each(jR);
}
function MR(e) {
  var n = typeof e == "function" ? e : TE(e);
  return this.select(function() {
    return this.appendChild(n.apply(this, arguments));
  });
}
function TR() {
  return null;
}
function IR(e, n) {
  var i = typeof e == "function" ? e : TE(e), o = n == null ? TR : typeof n == "function" ? n : Ag(n);
  return this.select(function() {
    return this.insertBefore(i.apply(this, arguments), o.apply(this, arguments) || null);
  });
}
function PR() {
  var e = this.parentNode;
  e && e.removeChild(this);
}
function AR() {
  return this.each(PR);
}
function LR() {
  var e = this.cloneNode(!1), n = this.parentNode;
  return n ? n.insertBefore(e, this.nextSibling) : e;
}
function qR() {
  var e = this.cloneNode(!0), n = this.parentNode;
  return n ? n.insertBefore(e, this.nextSibling) : e;
}
function OR(e) {
  return this.select(e ? qR : LR);
}
function $R(e) {
  return arguments.length ? this.property("__data__", e) : this.node().__data__;
}
function DR(e) {
  return function(n) {
    e.call(this, n, this.__data__);
  };
}
function zR(e) {
  return e.trim().split(/^|\s+/).map(function(n) {
    var i = "", o = n.indexOf(".");
    return o >= 0 && (i = n.slice(o + 1), n = n.slice(0, o)), { type: n, name: i };
  });
}
function FR(e) {
  return function() {
    var n = this.__on;
    if (n) {
      for (var i = 0, o = -1, s = n.length, u; i < s; ++i)
        u = n[i], (!e.type || u.type === e.type) && u.name === e.name ? this.removeEventListener(u.type, u.listener, u.options) : n[++o] = u;
      ++o ? n.length = o : delete this.__on;
    }
  };
}
function BR(e, n, i) {
  return function() {
    var o = this.__on, s, u = DR(n);
    if (o) {
      for (var l = 0, c = o.length; l < c; ++l)
        if ((s = o[l]).type === e.type && s.name === e.name) {
          this.removeEventListener(s.type, s.listener, s.options), this.addEventListener(s.type, s.listener = u, s.options = i), s.value = n;
          return;
        }
    }
    this.addEventListener(e.type, u, i), s = { type: e.type, name: e.name, value: n, listener: u, options: i }, o ? o.push(s) : this.__on = [s];
  };
}
function HR(e, n, i) {
  var o = zR(e + ""), s, u = o.length, l;
  if (arguments.length < 2) {
    var c = this.node().__on;
    if (c) {
      for (var d = 0, h = c.length, p; d < h; ++d)
        for (s = 0, p = c[d]; s < u; ++s)
          if ((l = o[s]).type === p.type && l.name === p.name)
            return p.value;
    }
    return;
  }
  for (c = n ? BR : FR, s = 0; s < u; ++s) this.each(c(o[s], n, i));
  return this;
}
function FE(e, n, i) {
  var o = qE(e), s = o.CustomEvent;
  typeof s == "function" ? s = new s(n, i) : (s = o.document.createEvent("Event"), i ? (s.initEvent(n, i.bubbles, i.cancelable), s.detail = i.detail) : s.initEvent(n, !1, !1)), e.dispatchEvent(s);
}
function VR(e, n) {
  return function() {
    return FE(this, e, n);
  };
}
function UR(e, n) {
  return function() {
    return FE(this, e, n.apply(this, arguments));
  };
}
function GR(e, n) {
  return this.each((typeof n == "function" ? UR : VR)(e, n));
}
function* WR() {
  for (var e = this._groups, n = 0, i = e.length; n < i; ++n)
    for (var o = e[n], s = 0, u = o.length, l; s < u; ++s)
      (l = o[s]) && (yield l);
}
var BE = [null];
function Dn(e, n) {
  this._groups = e, this._parents = n;
}
function $s() {
  return new Dn([[document.documentElement]], BE);
}
function YR() {
  return this;
}
Dn.prototype = $s.prototype = {
  constructor: Dn,
  select: xj,
  selectAll: Ej,
  selectChild: jj,
  selectChildren: Ij,
  filter: Pj,
  data: Dj,
  enter: Aj,
  exit: Fj,
  join: Bj,
  merge: Hj,
  selection: YR,
  order: Vj,
  sort: Uj,
  call: Wj,
  nodes: Yj,
  node: Xj,
  size: Kj,
  empty: Qj,
  each: Zj,
  attr: oR,
  style: lR,
  property: hR,
  classed: vR,
  text: wR,
  html: CR,
  raise: kR,
  lower: RR,
  append: MR,
  insert: IR,
  remove: AR,
  clone: OR,
  datum: $R,
  on: HR,
  dispatch: GR,
  [Symbol.iterator]: WR
};
function $n(e) {
  return typeof e == "string" ? new Dn([[document.querySelector(e)]], [document.documentElement]) : new Dn([[e]], BE);
}
var XR = 0;
function W0() {
  this._ = "@" + (++XR).toString(36);
}
W0.prototype = {
  constructor: W0,
  get: function(e) {
    for (var n = this._; !(n in e); ) if (!(e = e.parentNode)) return;
    return e[n];
  },
  set: function(e, n) {
    return e[this._] = n;
  },
  remove: function(e) {
    return this._ in e && delete e[this._];
  },
  toString: function() {
    return this._;
  }
};
function KR(e) {
  let n;
  for (; n = e.sourceEvent; ) e = n;
  return e;
}
function lr(e, n) {
  if (e = KR(e), n === void 0 && (n = e.currentTarget), n) {
    var i = n.ownerSVGElement || n;
    if (i.createSVGPoint) {
      var o = i.createSVGPoint();
      return o.x = e.clientX, o.y = e.clientY, o = o.matrixTransform(n.getScreenCTM().inverse()), [o.x, o.y];
    }
    if (n.getBoundingClientRect) {
      var s = n.getBoundingClientRect();
      return [e.clientX - s.left - n.clientLeft, e.clientY - s.top - n.clientTop];
    }
  }
  return [e.pageX, e.pageY];
}
const QR = { passive: !1 }, js = { capture: !0, passive: !1 };
function Oc(e) {
  e.stopImmediatePropagation();
}
function Eo(e) {
  e.preventDefault(), e.stopImmediatePropagation();
}
function HE(e) {
  var n = e.document.documentElement, i = $n(e).on("dragstart.drag", Eo, js);
  "onselectstart" in n ? i.on("selectstart.drag", Eo, js) : (n.__noselect = n.style.MozUserSelect, n.style.MozUserSelect = "none");
}
function VE(e, n) {
  var i = e.document.documentElement, o = $n(e).on("dragstart.drag", null);
  n && (o.on("click.drag", Eo, js), setTimeout(function() {
    o.on("click.drag", null);
  }, 0)), "onselectstart" in i ? o.on("selectstart.drag", null) : (i.style.MozUserSelect = i.__noselect, delete i.__noselect);
}
var Qa = (e) => () => e;
function _g(e, {
  sourceEvent: n,
  subject: i,
  target: o,
  identifier: s,
  active: u,
  x: l,
  y: c,
  dx: d,
  dy: h,
  dispatch: p
}) {
  Object.defineProperties(this, {
    type: { value: e, enumerable: !0, configurable: !0 },
    sourceEvent: { value: n, enumerable: !0, configurable: !0 },
    subject: { value: i, enumerable: !0, configurable: !0 },
    target: { value: o, enumerable: !0, configurable: !0 },
    identifier: { value: s, enumerable: !0, configurable: !0 },
    active: { value: u, enumerable: !0, configurable: !0 },
    x: { value: l, enumerable: !0, configurable: !0 },
    y: { value: c, enumerable: !0, configurable: !0 },
    dx: { value: d, enumerable: !0, configurable: !0 },
    dy: { value: h, enumerable: !0, configurable: !0 },
    _: { value: p }
  });
}
_g.prototype.on = function() {
  var e = this._.on.apply(this._, arguments);
  return e === this._ ? this : e;
};
function ZR(e) {
  return !e.ctrlKey && !e.button;
}
function JR() {
  return this.parentNode;
}
function eM(e, n) {
  return n ?? { x: e.x, y: e.y };
}
function tM() {
  return navigator.maxTouchPoints || "ontouchstart" in this;
}
function UE() {
  var e = ZR, n = JR, i = eM, o = tM, s = {}, u = ku("start", "drag", "end"), l = 0, c, d, h, p, m = 0;
  function g(k) {
    k.on("mousedown.drag", y).filter(o).on("touchstart.drag", b).on("touchmove.drag", S, QR).on("touchend.drag touchcancel.drag", N).style("touch-action", "none").style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
  }
  function y(k, R) {
    if (!(p || !e.call(this, k, R))) {
      var M = E(this, n.call(this, k, R), k, R, "mouse");
      M && ($n(k.view).on("mousemove.drag", w, js).on("mouseup.drag", C, js), HE(k.view), Oc(k), h = !1, c = k.clientX, d = k.clientY, M("start", k));
    }
  }
  function w(k) {
    if (Eo(k), !h) {
      var R = k.clientX - c, M = k.clientY - d;
      h = R * R + M * M > m;
    }
    s.mouse("drag", k);
  }
  function C(k) {
    $n(k.view).on("mousemove.drag mouseup.drag", null), VE(k.view, h), Eo(k), s.mouse("end", k);
  }
  function b(k, R) {
    if (e.call(this, k, R)) {
      var M = k.changedTouches, I = n.call(this, k, R), q = M.length, A, G;
      for (A = 0; A < q; ++A)
        (G = E(this, I, k, R, M[A].identifier, M[A])) && (Oc(k), G("start", k, M[A]));
    }
  }
  function S(k) {
    var R = k.changedTouches, M = R.length, I, q;
    for (I = 0; I < M; ++I)
      (q = s[R[I].identifier]) && (Eo(k), q("drag", k, R[I]));
  }
  function N(k) {
    var R = k.changedTouches, M = R.length, I, q;
    for (p && clearTimeout(p), p = setTimeout(function() {
      p = null;
    }, 500), I = 0; I < M; ++I)
      (q = s[R[I].identifier]) && (Oc(k), q("end", k, R[I]));
  }
  function E(k, R, M, I, q, A) {
    var G = u.copy(), z = lr(A || M, R), ee, B, T;
    if ((T = i.call(k, new _g("beforestart", {
      sourceEvent: M,
      target: g,
      identifier: q,
      active: l,
      x: z[0],
      y: z[1],
      dx: 0,
      dy: 0,
      dispatch: G
    }), I)) != null)
      return ee = T.x - z[0] || 0, B = T.y - z[1] || 0, function H(W, J, D) {
        var F = z, X;
        switch (W) {
          case "start":
            s[q] = H, X = l++;
            break;
          case "end":
            delete s[q], --l;
          // falls through
          case "drag":
            z = lr(D || J, R), X = l;
            break;
        }
        G.call(
          W,
          k,
          new _g(W, {
            sourceEvent: J,
            subject: T,
            target: g,
            identifier: q,
            active: X,
            x: z[0] + ee,
            y: z[1] + B,
            dx: z[0] - F[0],
            dy: z[1] - F[1],
            dispatch: G
          }),
          I
        );
      };
  }
  return g.filter = function(k) {
    return arguments.length ? (e = typeof k == "function" ? k : Qa(!!k), g) : e;
  }, g.container = function(k) {
    return arguments.length ? (n = typeof k == "function" ? k : Qa(k), g) : n;
  }, g.subject = function(k) {
    return arguments.length ? (i = typeof k == "function" ? k : Qa(k), g) : i;
  }, g.touchable = function(k) {
    return arguments.length ? (o = typeof k == "function" ? k : Qa(!!k), g) : o;
  }, g.on = function() {
    var k = u.on.apply(u, arguments);
    return k === u ? g : k;
  }, g.clickDistance = function(k) {
    return arguments.length ? (m = (k = +k) * k, g) : Math.sqrt(m);
  }, g;
}
function qo(e, n, i) {
  e.prototype = n.prototype = i, i.constructor = e;
}
function Ds(e, n) {
  var i = Object.create(e.prototype);
  for (var o in n) i[o] = n[o];
  return i;
}
function _i() {
}
var Fi = 0.7, Ro = 1 / Fi, Co = "\\s*([+-]?\\d+)\\s*", Rs = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)\\s*", Nr = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)%\\s*", nM = /^#([0-9a-f]{3,8})$/, rM = new RegExp(`^rgb\\(${Co},${Co},${Co}\\)$`), iM = new RegExp(`^rgb\\(${Nr},${Nr},${Nr}\\)$`), oM = new RegExp(`^rgba\\(${Co},${Co},${Co},${Rs}\\)$`), sM = new RegExp(`^rgba\\(${Nr},${Nr},${Nr},${Rs}\\)$`), aM = new RegExp(`^hsl\\(${Rs},${Nr},${Nr}\\)$`), uM = new RegExp(`^hsla\\(${Rs},${Nr},${Nr},${Rs}\\)$`), Y0 = {
  aliceblue: 15792383,
  antiquewhite: 16444375,
  aqua: 65535,
  aquamarine: 8388564,
  azure: 15794175,
  beige: 16119260,
  bisque: 16770244,
  black: 0,
  blanchedalmond: 16772045,
  blue: 255,
  blueviolet: 9055202,
  brown: 10824234,
  burlywood: 14596231,
  cadetblue: 6266528,
  chartreuse: 8388352,
  chocolate: 13789470,
  coral: 16744272,
  cornflowerblue: 6591981,
  cornsilk: 16775388,
  crimson: 14423100,
  cyan: 65535,
  darkblue: 139,
  darkcyan: 35723,
  darkgoldenrod: 12092939,
  darkgray: 11119017,
  darkgreen: 25600,
  darkgrey: 11119017,
  darkkhaki: 12433259,
  darkmagenta: 9109643,
  darkolivegreen: 5597999,
  darkorange: 16747520,
  darkorchid: 10040012,
  darkred: 9109504,
  darksalmon: 15308410,
  darkseagreen: 9419919,
  darkslateblue: 4734347,
  darkslategray: 3100495,
  darkslategrey: 3100495,
  darkturquoise: 52945,
  darkviolet: 9699539,
  deeppink: 16716947,
  deepskyblue: 49151,
  dimgray: 6908265,
  dimgrey: 6908265,
  dodgerblue: 2003199,
  firebrick: 11674146,
  floralwhite: 16775920,
  forestgreen: 2263842,
  fuchsia: 16711935,
  gainsboro: 14474460,
  ghostwhite: 16316671,
  gold: 16766720,
  goldenrod: 14329120,
  gray: 8421504,
  green: 32768,
  greenyellow: 11403055,
  grey: 8421504,
  honeydew: 15794160,
  hotpink: 16738740,
  indianred: 13458524,
  indigo: 4915330,
  ivory: 16777200,
  khaki: 15787660,
  lavender: 15132410,
  lavenderblush: 16773365,
  lawngreen: 8190976,
  lemonchiffon: 16775885,
  lightblue: 11393254,
  lightcoral: 15761536,
  lightcyan: 14745599,
  lightgoldenrodyellow: 16448210,
  lightgray: 13882323,
  lightgreen: 9498256,
  lightgrey: 13882323,
  lightpink: 16758465,
  lightsalmon: 16752762,
  lightseagreen: 2142890,
  lightskyblue: 8900346,
  lightslategray: 7833753,
  lightslategrey: 7833753,
  lightsteelblue: 11584734,
  lightyellow: 16777184,
  lime: 65280,
  limegreen: 3329330,
  linen: 16445670,
  magenta: 16711935,
  maroon: 8388608,
  mediumaquamarine: 6737322,
  mediumblue: 205,
  mediumorchid: 12211667,
  mediumpurple: 9662683,
  mediumseagreen: 3978097,
  mediumslateblue: 8087790,
  mediumspringgreen: 64154,
  mediumturquoise: 4772300,
  mediumvioletred: 13047173,
  midnightblue: 1644912,
  mintcream: 16121850,
  mistyrose: 16770273,
  moccasin: 16770229,
  navajowhite: 16768685,
  navy: 128,
  oldlace: 16643558,
  olive: 8421376,
  olivedrab: 7048739,
  orange: 16753920,
  orangered: 16729344,
  orchid: 14315734,
  palegoldenrod: 15657130,
  palegreen: 10025880,
  paleturquoise: 11529966,
  palevioletred: 14381203,
  papayawhip: 16773077,
  peachpuff: 16767673,
  peru: 13468991,
  pink: 16761035,
  plum: 14524637,
  powderblue: 11591910,
  purple: 8388736,
  rebeccapurple: 6697881,
  red: 16711680,
  rosybrown: 12357519,
  royalblue: 4286945,
  saddlebrown: 9127187,
  salmon: 16416882,
  sandybrown: 16032864,
  seagreen: 3050327,
  seashell: 16774638,
  sienna: 10506797,
  silver: 12632256,
  skyblue: 8900331,
  slateblue: 6970061,
  slategray: 7372944,
  slategrey: 7372944,
  snow: 16775930,
  springgreen: 65407,
  steelblue: 4620980,
  tan: 13808780,
  teal: 32896,
  thistle: 14204888,
  tomato: 16737095,
  turquoise: 4251856,
  violet: 15631086,
  wheat: 16113331,
  white: 16777215,
  whitesmoke: 16119285,
  yellow: 16776960,
  yellowgreen: 10145074
};
qo(_i, Bi, {
  copy(e) {
    return Object.assign(new this.constructor(), this, e);
  },
  displayable() {
    return this.rgb().displayable();
  },
  hex: X0,
  // Deprecated! Use color.formatHex.
  formatHex: X0,
  formatHex8: lM,
  formatHsl: cM,
  formatRgb: K0,
  toString: K0
});
function X0() {
  return this.rgb().formatHex();
}
function lM() {
  return this.rgb().formatHex8();
}
function cM() {
  return GE(this).formatHsl();
}
function K0() {
  return this.rgb().formatRgb();
}
function Bi(e) {
  var n, i;
  return e = (e + "").trim().toLowerCase(), (n = nM.exec(e)) ? (i = n[1].length, n = parseInt(n[1], 16), i === 6 ? Q0(n) : i === 3 ? new Kt(n >> 8 & 15 | n >> 4 & 240, n >> 4 & 15 | n & 240, (n & 15) << 4 | n & 15, 1) : i === 8 ? Za(n >> 24 & 255, n >> 16 & 255, n >> 8 & 255, (n & 255) / 255) : i === 4 ? Za(n >> 12 & 15 | n >> 8 & 240, n >> 8 & 15 | n >> 4 & 240, n >> 4 & 15 | n & 240, ((n & 15) << 4 | n & 15) / 255) : null) : (n = rM.exec(e)) ? new Kt(n[1], n[2], n[3], 1) : (n = iM.exec(e)) ? new Kt(n[1] * 255 / 100, n[2] * 255 / 100, n[3] * 255 / 100, 1) : (n = oM.exec(e)) ? Za(n[1], n[2], n[3], n[4]) : (n = sM.exec(e)) ? Za(n[1] * 255 / 100, n[2] * 255 / 100, n[3] * 255 / 100, n[4]) : (n = aM.exec(e)) ? e_(n[1], n[2] / 100, n[3] / 100, 1) : (n = uM.exec(e)) ? e_(n[1], n[2] / 100, n[3] / 100, n[4]) : Y0.hasOwnProperty(e) ? Q0(Y0[e]) : e === "transparent" ? new Kt(NaN, NaN, NaN, 0) : null;
}
function Q0(e) {
  return new Kt(e >> 16 & 255, e >> 8 & 255, e & 255, 1);
}
function Za(e, n, i, o) {
  return o <= 0 && (e = n = i = NaN), new Kt(e, n, i, o);
}
function qg(e) {
  return e instanceof _i || (e = Bi(e)), e ? (e = e.rgb(), new Kt(e.r, e.g, e.b, e.opacity)) : new Kt();
}
function xg(e, n, i, o) {
  return arguments.length === 1 ? qg(e) : new Kt(e, n, i, o ?? 1);
}
function Kt(e, n, i, o) {
  this.r = +e, this.g = +n, this.b = +i, this.opacity = +o;
}
qo(Kt, xg, Ds(_i, {
  brighter(e) {
    return e = e == null ? Ro : Math.pow(Ro, e), new Kt(this.r * e, this.g * e, this.b * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? Fi : Math.pow(Fi, e), new Kt(this.r * e, this.g * e, this.b * e, this.opacity);
  },
  rgb() {
    return this;
  },
  clamp() {
    return new Kt($i(this.r), $i(this.g), $i(this.b), pu(this.opacity));
  },
  displayable() {
    return -0.5 <= this.r && this.r < 255.5 && -0.5 <= this.g && this.g < 255.5 && -0.5 <= this.b && this.b < 255.5 && 0 <= this.opacity && this.opacity <= 1;
  },
  hex: Z0,
  // Deprecated! Use color.formatHex.
  formatHex: Z0,
  formatHex8: fM,
  formatRgb: J0,
  toString: J0
}));
function Z0() {
  return `#${Oi(this.r)}${Oi(this.g)}${Oi(this.b)}`;
}
function fM() {
  return `#${Oi(this.r)}${Oi(this.g)}${Oi(this.b)}${Oi((isNaN(this.opacity) ? 1 : this.opacity) * 255)}`;
}
function J0() {
  const e = pu(this.opacity);
  return `${e === 1 ? "rgb(" : "rgba("}${$i(this.r)}, ${$i(this.g)}, ${$i(this.b)}${e === 1 ? ")" : `, ${e})`}`;
}
function pu(e) {
  return isNaN(e) ? 1 : Math.max(0, Math.min(1, e));
}
function $i(e) {
  return Math.max(0, Math.min(255, Math.round(e) || 0));
}
function Oi(e) {
  return e = $i(e), (e < 16 ? "0" : "") + e.toString(16);
}
function e_(e, n, i, o) {
  return o <= 0 ? e = n = i = NaN : i <= 0 || i >= 1 ? e = n = NaN : n <= 0 && (e = NaN), new cr(e, n, i, o);
}
function GE(e) {
  if (e instanceof cr) return new cr(e.h, e.s, e.l, e.opacity);
  if (e instanceof _i || (e = Bi(e)), !e) return new cr();
  if (e instanceof cr) return e;
  e = e.rgb();
  var n = e.r / 255, i = e.g / 255, o = e.b / 255, s = Math.min(n, i, o), u = Math.max(n, i, o), l = NaN, c = u - s, d = (u + s) / 2;
  return c ? (n === u ? l = (i - o) / c + (i < o) * 6 : i === u ? l = (o - n) / c + 2 : l = (n - i) / c + 4, c /= d < 0.5 ? u + s : 2 - u - s, l *= 60) : c = d > 0 && d < 1 ? 0 : l, new cr(l, c, d, e.opacity);
}
function dM(e, n, i, o) {
  return arguments.length === 1 ? GE(e) : new cr(e, n, i, o ?? 1);
}
function cr(e, n, i, o) {
  this.h = +e, this.s = +n, this.l = +i, this.opacity = +o;
}
qo(cr, dM, Ds(_i, {
  brighter(e) {
    return e = e == null ? Ro : Math.pow(Ro, e), new cr(this.h, this.s, this.l * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? Fi : Math.pow(Fi, e), new cr(this.h, this.s, this.l * e, this.opacity);
  },
  rgb() {
    var e = this.h % 360 + (this.h < 0) * 360, n = isNaN(e) || isNaN(this.s) ? 0 : this.s, i = this.l, o = i + (i < 0.5 ? i : 1 - i) * n, s = 2 * i - o;
    return new Kt(
      $c(e >= 240 ? e - 240 : e + 120, s, o),
      $c(e, s, o),
      $c(e < 120 ? e + 240 : e - 120, s, o),
      this.opacity
    );
  },
  clamp() {
    return new cr(t_(this.h), Ja(this.s), Ja(this.l), pu(this.opacity));
  },
  displayable() {
    return (0 <= this.s && this.s <= 1 || isNaN(this.s)) && 0 <= this.l && this.l <= 1 && 0 <= this.opacity && this.opacity <= 1;
  },
  formatHsl() {
    const e = pu(this.opacity);
    return `${e === 1 ? "hsl(" : "hsla("}${t_(this.h)}, ${Ja(this.s) * 100}%, ${Ja(this.l) * 100}%${e === 1 ? ")" : `, ${e})`}`;
  }
}));
function t_(e) {
  return e = (e || 0) % 360, e < 0 ? e + 360 : e;
}
function Ja(e) {
  return Math.max(0, Math.min(1, e || 0));
}
function $c(e, n, i) {
  return (e < 60 ? n + (i - n) * e / 60 : e < 180 ? i : e < 240 ? n + (i - n) * (240 - e) / 60 : n) * 255;
}
const WE = Math.PI / 180, YE = 180 / Math.PI, mu = 18, XE = 0.96422, KE = 1, QE = 0.82521, ZE = 4 / 29, No = 6 / 29, JE = 3 * No * No, hM = No * No * No;
function eC(e) {
  if (e instanceof kr) return new kr(e.l, e.a, e.b, e.opacity);
  if (e instanceof Hr) return tC(e);
  e instanceof Kt || (e = qg(e));
  var n = Bc(e.r), i = Bc(e.g), o = Bc(e.b), s = Dc((0.2225045 * n + 0.7168786 * i + 0.0606169 * o) / KE), u, l;
  return n === i && i === o ? u = l = s : (u = Dc((0.4360747 * n + 0.3850649 * i + 0.1430804 * o) / XE), l = Dc((0.0139322 * n + 0.0971045 * i + 0.7141733 * o) / QE)), new kr(116 * s - 16, 500 * (u - s), 200 * (s - l), e.opacity);
}
function pM(e, n, i, o) {
  return arguments.length === 1 ? eC(e) : new kr(e, n, i, o ?? 1);
}
function kr(e, n, i, o) {
  this.l = +e, this.a = +n, this.b = +i, this.opacity = +o;
}
qo(kr, pM, Ds(_i, {
  brighter(e) {
    return new kr(this.l + mu * (e ?? 1), this.a, this.b, this.opacity);
  },
  darker(e) {
    return new kr(this.l - mu * (e ?? 1), this.a, this.b, this.opacity);
  },
  rgb() {
    var e = (this.l + 16) / 116, n = isNaN(this.a) ? e : e + this.a / 500, i = isNaN(this.b) ? e : e - this.b / 200;
    return n = XE * zc(n), e = KE * zc(e), i = QE * zc(i), new Kt(
      Fc(3.1338561 * n - 1.6168667 * e - 0.4906146 * i),
      Fc(-0.9787684 * n + 1.9161415 * e + 0.033454 * i),
      Fc(0.0719453 * n - 0.2289914 * e + 1.4052427 * i),
      this.opacity
    );
  }
}));
function Dc(e) {
  return e > hM ? Math.pow(e, 1 / 3) : e / JE + ZE;
}
function zc(e) {
  return e > No ? e * e * e : JE * (e - ZE);
}
function Fc(e) {
  return 255 * (e <= 31308e-7 ? 12.92 * e : 1.055 * Math.pow(e, 1 / 2.4) - 0.055);
}
function Bc(e) {
  return (e /= 255) <= 0.04045 ? e / 12.92 : Math.pow((e + 0.055) / 1.055, 2.4);
}
function mM(e) {
  if (e instanceof Hr) return new Hr(e.h, e.c, e.l, e.opacity);
  if (e instanceof kr || (e = eC(e)), e.a === 0 && e.b === 0) return new Hr(NaN, 0 < e.l && e.l < 100 ? 0 : NaN, e.l, e.opacity);
  var n = Math.atan2(e.b, e.a) * YE;
  return new Hr(n < 0 ? n + 360 : n, Math.sqrt(e.a * e.a + e.b * e.b), e.l, e.opacity);
}
function gM(e, n, i, o) {
  return arguments.length === 1 ? mM(e) : new Hr(e, n, i, o ?? 1);
}
function Hr(e, n, i, o) {
  this.h = +e, this.c = +n, this.l = +i, this.opacity = +o;
}
function tC(e) {
  if (isNaN(e.h)) return new kr(e.l, 0, 0, e.opacity);
  var n = e.h * WE;
  return new kr(e.l, Math.cos(n) * e.c, Math.sin(n) * e.c, e.opacity);
}
qo(Hr, gM, Ds(_i, {
  brighter(e) {
    return new Hr(this.h, this.c, this.l + mu * (e ?? 1), this.opacity);
  },
  darker(e) {
    return new Hr(this.h, this.c, this.l - mu * (e ?? 1), this.opacity);
  },
  rgb() {
    return tC(this).rgb();
  }
}));
var nC = -0.14861, Og = 1.78277, $g = -0.29227, Ru = -0.90649, Ms = 1.97294, n_ = Ms * Ru, r_ = Ms * Og, i_ = Og * $g - Ru * nC;
function vM(e) {
  if (e instanceof Di) return new Di(e.h, e.s, e.l, e.opacity);
  e instanceof Kt || (e = qg(e));
  var n = e.r / 255, i = e.g / 255, o = e.b / 255, s = (i_ * o + n_ * n - r_ * i) / (i_ + n_ - r_), u = o - s, l = (Ms * (i - s) - $g * u) / Ru, c = Math.sqrt(l * l + u * u) / (Ms * s * (1 - s)), d = c ? Math.atan2(l, u) * YE - 120 : NaN;
  return new Di(d < 0 ? d + 360 : d, c, s, e.opacity);
}
function wg(e, n, i, o) {
  return arguments.length === 1 ? vM(e) : new Di(e, n, i, o ?? 1);
}
function Di(e, n, i, o) {
  this.h = +e, this.s = +n, this.l = +i, this.opacity = +o;
}
qo(Di, wg, Ds(_i, {
  brighter(e) {
    return e = e == null ? Ro : Math.pow(Ro, e), new Di(this.h, this.s, this.l * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? Fi : Math.pow(Fi, e), new Di(this.h, this.s, this.l * e, this.opacity);
  },
  rgb() {
    var e = isNaN(this.h) ? 0 : (this.h + 120) * WE, n = +this.l, i = isNaN(this.s) ? 0 : this.s * n * (1 - n), o = Math.cos(e), s = Math.sin(e);
    return new Kt(
      255 * (n + i * (nC * o + Og * s)),
      255 * (n + i * ($g * o + Ru * s)),
      255 * (n + i * (Ms * o)),
      this.opacity
    );
  }
}));
var Mu = (e) => () => e;
function rC(e, n) {
  return function(i) {
    return e + i * n;
  };
}
function yM(e, n, i) {
  return e = Math.pow(e, i), n = Math.pow(n, i) - e, i = 1 / i, function(o) {
    return Math.pow(e + o * n, i);
  };
}
function _M(e, n) {
  var i = n - e;
  return i ? rC(e, i > 180 || i < -180 ? i - 360 * Math.round(i / 360) : i) : Mu(isNaN(e) ? n : e);
}
function xM(e) {
  return (e = +e) == 1 ? ko : function(n, i) {
    return i - n ? yM(n, i, e) : Mu(isNaN(n) ? i : n);
  };
}
function ko(e, n) {
  var i = n - e;
  return i ? rC(e, i) : Mu(isNaN(e) ? n : e);
}
var gu = (function e(n) {
  var i = xM(n);
  function o(s, u) {
    var l = i((s = xg(s)).r, (u = xg(u)).r), c = i(s.g, u.g), d = i(s.b, u.b), h = ko(s.opacity, u.opacity);
    return function(p) {
      return s.r = l(p), s.g = c(p), s.b = d(p), s.opacity = h(p), s + "";
    };
  }
  return o.gamma = e, o;
})(1);
function wM(e, n) {
  n || (n = []);
  var i = e ? Math.min(n.length, e.length) : 0, o = n.slice(), s;
  return function(u) {
    for (s = 0; s < i; ++s) o[s] = e[s] * (1 - u) + n[s] * u;
    return o;
  };
}
function bM(e) {
  return ArrayBuffer.isView(e) && !(e instanceof DataView);
}
function SM(e, n) {
  var i = n ? n.length : 0, o = e ? Math.min(i, e.length) : 0, s = new Array(o), u = new Array(i), l;
  for (l = 0; l < o; ++l) s[l] = Ns(e[l], n[l]);
  for (; l < i; ++l) u[l] = n[l];
  return function(c) {
    for (l = 0; l < o; ++l) u[l] = s[l](c);
    return u;
  };
}
function EM(e, n) {
  var i = /* @__PURE__ */ new Date();
  return e = +e, n = +n, function(o) {
    return i.setTime(e * (1 - o) + n * o), i;
  };
}
function Cr(e, n) {
  return e = +e, n = +n, function(i) {
    return e * (1 - i) + n * i;
  };
}
function CM(e, n) {
  var i = {}, o = {}, s;
  (e === null || typeof e != "object") && (e = {}), (n === null || typeof n != "object") && (n = {});
  for (s in n)
    s in e ? i[s] = Ns(e[s], n[s]) : o[s] = n[s];
  return function(u) {
    for (s in i) o[s] = i[s](u);
    return o;
  };
}
var bg = /[-+]?(?:\d+\.?\d*|\.?\d+)(?:[eE][-+]?\d+)?/g, Hc = new RegExp(bg.source, "g");
function NM(e) {
  return function() {
    return e;
  };
}
function kM(e) {
  return function(n) {
    return e(n) + "";
  };
}
function iC(e, n) {
  var i = bg.lastIndex = Hc.lastIndex = 0, o, s, u, l = -1, c = [], d = [];
  for (e = e + "", n = n + ""; (o = bg.exec(e)) && (s = Hc.exec(n)); )
    (u = s.index) > i && (u = n.slice(i, u), c[l] ? c[l] += u : c[++l] = u), (o = o[0]) === (s = s[0]) ? c[l] ? c[l] += s : c[++l] = s : (c[++l] = null, d.push({ i: l, x: Cr(o, s) })), i = Hc.lastIndex;
  return i < n.length && (u = n.slice(i), c[l] ? c[l] += u : c[++l] = u), c.length < 2 ? d[0] ? kM(d[0].x) : NM(n) : (n = d.length, function(h) {
    for (var p = 0, m; p < n; ++p) c[(m = d[p]).i] = m.x(h);
    return c.join("");
  });
}
function Ns(e, n) {
  var i = typeof n, o;
  return n == null || i === "boolean" ? Mu(n) : (i === "number" ? Cr : i === "string" ? (o = Bi(n)) ? (n = o, gu) : iC : n instanceof Bi ? gu : n instanceof Date ? EM : bM(n) ? wM : Array.isArray(n) ? SM : typeof n.valueOf != "function" && typeof n.toString != "function" || isNaN(n) ? CM : Cr)(e, n);
}
var o_ = 180 / Math.PI, Sg = {
  translateX: 0,
  translateY: 0,
  rotate: 0,
  skewX: 0,
  scaleX: 1,
  scaleY: 1
};
function oC(e, n, i, o, s, u) {
  var l, c, d;
  return (l = Math.sqrt(e * e + n * n)) && (e /= l, n /= l), (d = e * i + n * o) && (i -= e * d, o -= n * d), (c = Math.sqrt(i * i + o * o)) && (i /= c, o /= c, d /= c), e * o < n * i && (e = -e, n = -n, d = -d, l = -l), {
    translateX: s,
    translateY: u,
    rotate: Math.atan2(n, e) * o_,
    skewX: Math.atan(d) * o_,
    scaleX: l,
    scaleY: c
  };
}
var eu;
function jM(e) {
  const n = new (typeof DOMMatrix == "function" ? DOMMatrix : WebKitCSSMatrix)(e + "");
  return n.isIdentity ? Sg : oC(n.a, n.b, n.c, n.d, n.e, n.f);
}
function RM(e) {
  return e == null || (eu || (eu = document.createElementNS("http://www.w3.org/2000/svg", "g")), eu.setAttribute("transform", e), !(e = eu.transform.baseVal.consolidate())) ? Sg : (e = e.matrix, oC(e.a, e.b, e.c, e.d, e.e, e.f));
}
function sC(e, n, i, o) {
  function s(h) {
    return h.length ? h.pop() + " " : "";
  }
  function u(h, p, m, g, y, w) {
    if (h !== m || p !== g) {
      var C = y.push("translate(", null, n, null, i);
      w.push({ i: C - 4, x: Cr(h, m) }, { i: C - 2, x: Cr(p, g) });
    } else (m || g) && y.push("translate(" + m + n + g + i);
  }
  function l(h, p, m, g) {
    h !== p ? (h - p > 180 ? p += 360 : p - h > 180 && (h += 360), g.push({ i: m.push(s(m) + "rotate(", null, o) - 2, x: Cr(h, p) })) : p && m.push(s(m) + "rotate(" + p + o);
  }
  function c(h, p, m, g) {
    h !== p ? g.push({ i: m.push(s(m) + "skewX(", null, o) - 2, x: Cr(h, p) }) : p && m.push(s(m) + "skewX(" + p + o);
  }
  function d(h, p, m, g, y, w) {
    if (h !== m || p !== g) {
      var C = y.push(s(y) + "scale(", null, ",", null, ")");
      w.push({ i: C - 4, x: Cr(h, m) }, { i: C - 2, x: Cr(p, g) });
    } else (m !== 1 || g !== 1) && y.push(s(y) + "scale(" + m + "," + g + ")");
  }
  return function(h, p) {
    var m = [], g = [];
    return h = e(h), p = e(p), u(h.translateX, h.translateY, p.translateX, p.translateY, m, g), l(h.rotate, p.rotate, m, g), c(h.skewX, p.skewX, m, g), d(h.scaleX, h.scaleY, p.scaleX, p.scaleY, m, g), h = p = null, function(y) {
      for (var w = -1, C = g.length, b; ++w < C; ) m[(b = g[w]).i] = b.x(y);
      return m.join("");
    };
  };
}
var MM = sC(jM, "px, ", "px)", "deg)"), TM = sC(RM, ", ", ")", ")"), IM = 1e-12;
function s_(e) {
  return ((e = Math.exp(e)) + 1 / e) / 2;
}
function PM(e) {
  return ((e = Math.exp(e)) - 1 / e) / 2;
}
function AM(e) {
  return ((e = Math.exp(2 * e)) - 1) / (e + 1);
}
var lu = (function e(n, i, o) {
  function s(u, l) {
    var c = u[0], d = u[1], h = u[2], p = l[0], m = l[1], g = l[2], y = p - c, w = m - d, C = y * y + w * w, b, S;
    if (C < IM)
      S = Math.log(g / h) / n, b = function(I) {
        return [
          c + I * y,
          d + I * w,
          h * Math.exp(n * I * S)
        ];
      };
    else {
      var N = Math.sqrt(C), E = (g * g - h * h + o * C) / (2 * h * i * N), k = (g * g - h * h - o * C) / (2 * g * i * N), R = Math.log(Math.sqrt(E * E + 1) - E), M = Math.log(Math.sqrt(k * k + 1) - k);
      S = (M - R) / n, b = function(I) {
        var q = I * S, A = s_(R), G = h / (i * N) * (A * AM(n * q + R) - PM(R));
        return [
          c + G * y,
          d + G * w,
          h * A / s_(n * q + R)
        ];
      };
    }
    return b.duration = Math.abs(S) * 1e3 * n / Math.SQRT2, b;
  }
  return s.rho = function(u) {
    var l = Math.max(1e-3, +u), c = l * l, d = c * c;
    return e(l, c, d);
  }, s;
})(Math.SQRT2, 2, 4);
function aC(e) {
  return (function n(i) {
    i = +i;
    function o(s, u) {
      var l = e((s = wg(s)).h, (u = wg(u)).h), c = ko(s.s, u.s), d = ko(s.l, u.l), h = ko(s.opacity, u.opacity);
      return function(p) {
        return s.h = l(p), s.s = c(p), s.l = d(Math.pow(p, i)), s.opacity = h(p), s + "";
      };
    }
    return o.gamma = n, o;
  })(1);
}
aC(_M);
aC(ko);
var Mo = 0, xs = 0, ys = 0, uC = 1e3, vu, ws, yu = 0, Hi = 0, Tu = 0, Ts = typeof performance == "object" && performance.now ? performance : Date, lC = typeof window == "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(e) {
  setTimeout(e, 17);
};
function Dg() {
  return Hi || (lC(LM), Hi = Ts.now() + Tu);
}
function LM() {
  Hi = 0;
}
function _u() {
  this._call = this._time = this._next = null;
}
_u.prototype = cC.prototype = {
  constructor: _u,
  restart: function(e, n, i) {
    if (typeof e != "function") throw new TypeError("callback is not a function");
    i = (i == null ? Dg() : +i) + (n == null ? 0 : +n), !this._next && ws !== this && (ws ? ws._next = this : vu = this, ws = this), this._call = e, this._time = i, Eg();
  },
  stop: function() {
    this._call && (this._call = null, this._time = 1 / 0, Eg());
  }
};
function cC(e, n, i) {
  var o = new _u();
  return o.restart(e, n, i), o;
}
function qM() {
  Dg(), ++Mo;
  for (var e = vu, n; e; )
    (n = Hi - e._time) >= 0 && e._call.call(void 0, n), e = e._next;
  --Mo;
}
function a_() {
  Hi = (yu = Ts.now()) + Tu, Mo = xs = 0;
  try {
    qM();
  } finally {
    Mo = 0, $M(), Hi = 0;
  }
}
function OM() {
  var e = Ts.now(), n = e - yu;
  n > uC && (Tu -= n, yu = e);
}
function $M() {
  for (var e, n = vu, i, o = 1 / 0; n; )
    n._call ? (o > n._time && (o = n._time), e = n, n = n._next) : (i = n._next, n._next = null, n = e ? e._next = i : vu = i);
  ws = e, Eg(o);
}
function Eg(e) {
  if (!Mo) {
    xs && (xs = clearTimeout(xs));
    var n = e - Hi;
    n > 24 ? (e < 1 / 0 && (xs = setTimeout(a_, Math.ceil(e - Ts.now() - Tu) + 1)), ys && (ys = clearInterval(ys))) : (ys || (yu = Ts.now(), ys = setInterval(OM, uC)), Mo = 1, lC(a_));
  }
}
function u_(e, n, i) {
  var o = new _u();
  return n = n == null ? 0 : +n, o.restart((s) => {
    o.stop(), e(s + n);
  }, n, i), o;
}
function DM(e) {
  return ((e *= 2) <= 1 ? e * e * e : (e -= 2) * e * e + 2) / 2;
}
var zg = 3;
(function e(n) {
  n = +n;
  function i(o) {
    return Math.pow(o, n);
  }
  return i.exponent = e, i;
})(zg);
(function e(n) {
  n = +n;
  function i(o) {
    return 1 - Math.pow(1 - o, n);
  }
  return i.exponent = e, i;
})(zg);
(function e(n) {
  n = +n;
  function i(o) {
    return ((o *= 2) <= 1 ? Math.pow(o, n) : 2 - Math.pow(2 - o, n)) / 2;
  }
  return i.exponent = e, i;
})(zg);
function xu(e) {
  return (Math.pow(2, -10 * e) - 9765625e-10) * 1.0009775171065494;
}
var Fg = 1.70158;
(function e(n) {
  n = +n;
  function i(o) {
    return (o = +o) * o * (n * (o - 1) + o);
  }
  return i.overshoot = e, i;
})(Fg);
(function e(n) {
  n = +n;
  function i(o) {
    return --o * o * ((o + 1) * n + o) + 1;
  }
  return i.overshoot = e, i;
})(Fg);
(function e(n) {
  n = +n;
  function i(o) {
    return ((o *= 2) < 1 ? o * o * ((n + 1) * o - n) : (o -= 2) * o * ((n + 1) * o + n) + 2) / 2;
  }
  return i.overshoot = e, i;
})(Fg);
var To = 2 * Math.PI, Bg = 1, Hg = 0.3;
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= To);
  function s(u) {
    return n * xu(- --u) * Math.sin((o - u) / i);
  }
  return s.amplitude = function(u) {
    return e(u, i * To);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Bg, Hg);
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= To);
  function s(u) {
    return 1 - n * xu(u = +u) * Math.sin((u + o) / i);
  }
  return s.amplitude = function(u) {
    return e(u, i * To);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Bg, Hg);
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= To);
  function s(u) {
    return ((u = u * 2 - 1) < 0 ? n * xu(-u) * Math.sin((o - u) / i) : 2 - n * xu(u) * Math.sin((o + u) / i)) / 2;
  }
  return s.amplitude = function(u) {
    return e(u, i * To);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Bg, Hg);
var zM = ku("start", "end", "cancel", "interrupt"), FM = [], fC = 0, l_ = 1, Cg = 2, cu = 3, c_ = 4, Ng = 5, fu = 6;
function Iu(e, n, i, o, s, u) {
  var l = e.__transition;
  if (!l) e.__transition = {};
  else if (i in l) return;
  BM(e, i, {
    name: n,
    index: o,
    // For context during callback.
    group: s,
    // For context during callback.
    on: zM,
    tween: FM,
    time: u.time,
    delay: u.delay,
    duration: u.duration,
    ease: u.ease,
    timer: null,
    state: fC
  });
}
function Vg(e, n) {
  var i = mr(e, n);
  if (i.state > fC) throw new Error("too late; already scheduled");
  return i;
}
function jr(e, n) {
  var i = mr(e, n);
  if (i.state > cu) throw new Error("too late; already running");
  return i;
}
function mr(e, n) {
  var i = e.__transition;
  if (!i || !(i = i[n])) throw new Error("transition not found");
  return i;
}
function BM(e, n, i) {
  var o = e.__transition, s;
  o[n] = i, i.timer = cC(u, 0, i.time);
  function u(h) {
    i.state = l_, i.timer.restart(l, i.delay, i.time), i.delay <= h && l(h - i.delay);
  }
  function l(h) {
    var p, m, g, y;
    if (i.state !== l_) return d();
    for (p in o)
      if (y = o[p], y.name === i.name) {
        if (y.state === cu) return u_(l);
        y.state === c_ ? (y.state = fu, y.timer.stop(), y.on.call("interrupt", e, e.__data__, y.index, y.group), delete o[p]) : +p < n && (y.state = fu, y.timer.stop(), y.on.call("cancel", e, e.__data__, y.index, y.group), delete o[p]);
      }
    if (u_(function() {
      i.state === cu && (i.state = c_, i.timer.restart(c, i.delay, i.time), c(h));
    }), i.state = Cg, i.on.call("start", e, e.__data__, i.index, i.group), i.state === Cg) {
      for (i.state = cu, s = new Array(g = i.tween.length), p = 0, m = -1; p < g; ++p)
        (y = i.tween[p].value.call(e, e.__data__, i.index, i.group)) && (s[++m] = y);
      s.length = m + 1;
    }
  }
  function c(h) {
    for (var p = h < i.duration ? i.ease.call(null, h / i.duration) : (i.timer.restart(d), i.state = Ng, 1), m = -1, g = s.length; ++m < g; )
      s[m].call(e, p);
    i.state === Ng && (i.on.call("end", e, e.__data__, i.index, i.group), d());
  }
  function d() {
    i.state = fu, i.timer.stop(), delete o[n];
    for (var h in o) return;
    delete e.__transition;
  }
}
function du(e, n) {
  var i = e.__transition, o, s, u = !0, l;
  if (i) {
    n = n == null ? null : n + "";
    for (l in i) {
      if ((o = i[l]).name !== n) {
        u = !1;
        continue;
      }
      s = o.state > Cg && o.state < Ng, o.state = fu, o.timer.stop(), o.on.call(s ? "interrupt" : "cancel", e, e.__data__, o.index, o.group), delete i[l];
    }
    u && delete e.__transition;
  }
}
function HM(e) {
  return this.each(function() {
    du(this, e);
  });
}
function VM(e, n) {
  var i, o;
  return function() {
    var s = jr(this, e), u = s.tween;
    if (u !== i) {
      o = i = u;
      for (var l = 0, c = o.length; l < c; ++l)
        if (o[l].name === n) {
          o = o.slice(), o.splice(l, 1);
          break;
        }
    }
    s.tween = o;
  };
}
function UM(e, n, i) {
  var o, s;
  if (typeof i != "function") throw new Error();
  return function() {
    var u = jr(this, e), l = u.tween;
    if (l !== o) {
      s = (o = l).slice();
      for (var c = { name: n, value: i }, d = 0, h = s.length; d < h; ++d)
        if (s[d].name === n) {
          s[d] = c;
          break;
        }
      d === h && s.push(c);
    }
    u.tween = s;
  };
}
function GM(e, n) {
  var i = this._id;
  if (e += "", arguments.length < 2) {
    for (var o = mr(this.node(), i).tween, s = 0, u = o.length, l; s < u; ++s)
      if ((l = o[s]).name === e)
        return l.value;
    return null;
  }
  return this.each((n == null ? VM : UM)(i, e, n));
}
function Ug(e, n, i) {
  var o = e._id;
  return e.each(function() {
    var s = jr(this, o);
    (s.value || (s.value = {}))[n] = i.apply(this, arguments);
  }), function(s) {
    return mr(s, o).value[n];
  };
}
function dC(e, n) {
  var i;
  return (typeof n == "number" ? Cr : n instanceof Bi ? gu : (i = Bi(n)) ? (n = i, gu) : iC)(e, n);
}
function WM(e) {
  return function() {
    this.removeAttribute(e);
  };
}
function YM(e) {
  return function() {
    this.removeAttributeNS(e.space, e.local);
  };
}
function XM(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = this.getAttribute(e);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function KM(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = this.getAttributeNS(e.space, e.local);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function QM(e, n, i) {
  var o, s, u;
  return function() {
    var l, c = i(this), d;
    return c == null ? void this.removeAttribute(e) : (l = this.getAttribute(e), d = c + "", l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c)));
  };
}
function ZM(e, n, i) {
  var o, s, u;
  return function() {
    var l, c = i(this), d;
    return c == null ? void this.removeAttributeNS(e.space, e.local) : (l = this.getAttributeNS(e.space, e.local), d = c + "", l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c)));
  };
}
function JM(e, n) {
  var i = ju(e), o = i === "transform" ? TM : dC;
  return this.attrTween(e, typeof n == "function" ? (i.local ? ZM : QM)(i, o, Ug(this, "attr." + e, n)) : n == null ? (i.local ? YM : WM)(i) : (i.local ? KM : XM)(i, o, n));
}
function eT(e, n) {
  return function(i) {
    this.setAttribute(e, n.call(this, i));
  };
}
function tT(e, n) {
  return function(i) {
    this.setAttributeNS(e.space, e.local, n.call(this, i));
  };
}
function nT(e, n) {
  var i, o;
  function s() {
    var u = n.apply(this, arguments);
    return u !== o && (i = (o = u) && tT(e, u)), i;
  }
  return s._value = n, s;
}
function rT(e, n) {
  var i, o;
  function s() {
    var u = n.apply(this, arguments);
    return u !== o && (i = (o = u) && eT(e, u)), i;
  }
  return s._value = n, s;
}
function iT(e, n) {
  var i = "attr." + e;
  if (arguments.length < 2) return (i = this.tween(i)) && i._value;
  if (n == null) return this.tween(i, null);
  if (typeof n != "function") throw new Error();
  var o = ju(e);
  return this.tween(i, (o.local ? nT : rT)(o, n));
}
function oT(e, n) {
  return function() {
    Vg(this, e).delay = +n.apply(this, arguments);
  };
}
function sT(e, n) {
  return n = +n, function() {
    Vg(this, e).delay = n;
  };
}
function aT(e) {
  var n = this._id;
  return arguments.length ? this.each((typeof e == "function" ? oT : sT)(n, e)) : mr(this.node(), n).delay;
}
function uT(e, n) {
  return function() {
    jr(this, e).duration = +n.apply(this, arguments);
  };
}
function lT(e, n) {
  return n = +n, function() {
    jr(this, e).duration = n;
  };
}
function cT(e) {
  var n = this._id;
  return arguments.length ? this.each((typeof e == "function" ? uT : lT)(n, e)) : mr(this.node(), n).duration;
}
function fT(e, n) {
  if (typeof n != "function") throw new Error();
  return function() {
    jr(this, e).ease = n;
  };
}
function dT(e) {
  var n = this._id;
  return arguments.length ? this.each(fT(n, e)) : mr(this.node(), n).ease;
}
function hT(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    if (typeof i != "function") throw new Error();
    jr(this, e).ease = i;
  };
}
function pT(e) {
  if (typeof e != "function") throw new Error();
  return this.each(hT(this._id, e));
}
function mT(e) {
  typeof e != "function" && (e = PE(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = [], d, h = 0; h < l; ++h)
      (d = u[h]) && e.call(d, d.__data__, h, u) && c.push(d);
  return new Ur(o, this._parents, this._name, this._id);
}
function gT(e) {
  if (e._id !== this._id) throw new Error();
  for (var n = this._groups, i = e._groups, o = n.length, s = i.length, u = Math.min(o, s), l = new Array(o), c = 0; c < u; ++c)
    for (var d = n[c], h = i[c], p = d.length, m = l[c] = new Array(p), g, y = 0; y < p; ++y)
      (g = d[y] || h[y]) && (m[y] = g);
  for (; c < o; ++c)
    l[c] = n[c];
  return new Ur(l, this._parents, this._name, this._id);
}
function vT(e) {
  return (e + "").trim().split(/^|\s+/).every(function(n) {
    var i = n.indexOf(".");
    return i >= 0 && (n = n.slice(0, i)), !n || n === "start";
  });
}
function yT(e, n, i) {
  var o, s, u = vT(n) ? Vg : jr;
  return function() {
    var l = u(this, e), c = l.on;
    c !== o && (s = (o = c).copy()).on(n, i), l.on = s;
  };
}
function _T(e, n) {
  var i = this._id;
  return arguments.length < 2 ? mr(this.node(), i).on.on(e) : this.each(yT(i, e, n));
}
function xT(e) {
  return function() {
    var n = this.parentNode;
    for (var i in this.__transition) if (+i !== e) return;
    n && n.removeChild(this);
  };
}
function wT() {
  return this.on("end.remove", xT(this._id));
}
function bT(e) {
  var n = this._name, i = this._id;
  typeof e != "function" && (e = Ag(e));
  for (var o = this._groups, s = o.length, u = new Array(s), l = 0; l < s; ++l)
    for (var c = o[l], d = c.length, h = u[l] = new Array(d), p, m, g = 0; g < d; ++g)
      (p = c[g]) && (m = e.call(p, p.__data__, g, c)) && ("__data__" in p && (m.__data__ = p.__data__), h[g] = m, Iu(h[g], n, i, g, h, mr(p, i)));
  return new Ur(u, this._parents, n, i);
}
function ST(e) {
  var n = this._name, i = this._id;
  typeof e != "function" && (e = IE(e));
  for (var o = this._groups, s = o.length, u = [], l = [], c = 0; c < s; ++c)
    for (var d = o[c], h = d.length, p, m = 0; m < h; ++m)
      if (p = d[m]) {
        for (var g = e.call(p, p.__data__, m, d), y, w = mr(p, i), C = 0, b = g.length; C < b; ++C)
          (y = g[C]) && Iu(y, n, i, C, g, w);
        u.push(g), l.push(p);
      }
  return new Ur(u, l, n, i);
}
var ET = $s.prototype.constructor;
function CT() {
  return new ET(this._groups, this._parents);
}
function NT(e, n) {
  var i, o, s;
  return function() {
    var u = jo(this, e), l = (this.style.removeProperty(e), jo(this, e));
    return u === l ? null : u === i && l === o ? s : s = n(i = u, o = l);
  };
}
function hC(e) {
  return function() {
    this.style.removeProperty(e);
  };
}
function kT(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = jo(this, e);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function jT(e, n, i) {
  var o, s, u;
  return function() {
    var l = jo(this, e), c = i(this), d = c + "";
    return c == null && (d = c = (this.style.removeProperty(e), jo(this, e))), l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c));
  };
}
function RT(e, n) {
  var i, o, s, u = "style." + n, l = "end." + u, c;
  return function() {
    var d = jr(this, e), h = d.on, p = d.value[u] == null ? c || (c = hC(n)) : void 0;
    (h !== i || s !== p) && (o = (i = h).copy()).on(l, s = p), d.on = o;
  };
}
function MT(e, n, i) {
  var o = (e += "") == "transform" ? MM : dC;
  return n == null ? this.styleTween(e, NT(e, o)).on("end.style." + e, hC(e)) : typeof n == "function" ? this.styleTween(e, jT(e, o, Ug(this, "style." + e, n))).each(RT(this._id, e)) : this.styleTween(e, kT(e, o, n), i).on("end.style." + e, null);
}
function TT(e, n, i) {
  return function(o) {
    this.style.setProperty(e, n.call(this, o), i);
  };
}
function IT(e, n, i) {
  var o, s;
  function u() {
    var l = n.apply(this, arguments);
    return l !== s && (o = (s = l) && TT(e, l, i)), o;
  }
  return u._value = n, u;
}
function PT(e, n, i) {
  var o = "style." + (e += "");
  if (arguments.length < 2) return (o = this.tween(o)) && o._value;
  if (n == null) return this.tween(o, null);
  if (typeof n != "function") throw new Error();
  return this.tween(o, IT(e, n, i ?? ""));
}
function AT(e) {
  return function() {
    this.textContent = e;
  };
}
function LT(e) {
  return function() {
    var n = e(this);
    this.textContent = n ?? "";
  };
}
function qT(e) {
  return this.tween("text", typeof e == "function" ? LT(Ug(this, "text", e)) : AT(e == null ? "" : e + ""));
}
function OT(e) {
  return function(n) {
    this.textContent = e.call(this, n);
  };
}
function $T(e) {
  var n, i;
  function o() {
    var s = e.apply(this, arguments);
    return s !== i && (n = (i = s) && OT(s)), n;
  }
  return o._value = e, o;
}
function DT(e) {
  var n = "text";
  if (arguments.length < 1) return (n = this.tween(n)) && n._value;
  if (e == null) return this.tween(n, null);
  if (typeof e != "function") throw new Error();
  return this.tween(n, $T(e));
}
function zT() {
  for (var e = this._name, n = this._id, i = pC(), o = this._groups, s = o.length, u = 0; u < s; ++u)
    for (var l = o[u], c = l.length, d, h = 0; h < c; ++h)
      if (d = l[h]) {
        var p = mr(d, n);
        Iu(d, e, i, h, l, {
          time: p.time + p.delay + p.duration,
          delay: 0,
          duration: p.duration,
          ease: p.ease
        });
      }
  return new Ur(o, this._parents, e, i);
}
function FT() {
  var e, n, i = this, o = i._id, s = i.size();
  return new Promise(function(u, l) {
    var c = { value: l }, d = { value: function() {
      --s === 0 && u();
    } };
    i.each(function() {
      var h = jr(this, o), p = h.on;
      p !== e && (n = (e = p).copy(), n._.cancel.push(c), n._.interrupt.push(c), n._.end.push(d)), h.on = n;
    }), s === 0 && u();
  });
}
var BT = 0;
function Ur(e, n, i, o) {
  this._groups = e, this._parents = n, this._name = i, this._id = o;
}
function pC() {
  return ++BT;
}
var Br = $s.prototype;
Ur.prototype = {
  constructor: Ur,
  select: bT,
  selectAll: ST,
  selectChild: Br.selectChild,
  selectChildren: Br.selectChildren,
  filter: mT,
  merge: gT,
  selection: CT,
  transition: zT,
  call: Br.call,
  nodes: Br.nodes,
  node: Br.node,
  size: Br.size,
  empty: Br.empty,
  each: Br.each,
  on: _T,
  attr: JM,
  attrTween: iT,
  style: MT,
  styleTween: PT,
  text: qT,
  textTween: DT,
  remove: wT,
  tween: GM,
  delay: aT,
  duration: cT,
  ease: dT,
  easeVarying: pT,
  end: FT,
  [Symbol.iterator]: Br[Symbol.iterator]
};
var HT = {
  time: null,
  // Set on use.
  delay: 0,
  duration: 250,
  ease: DM
};
function VT(e, n) {
  for (var i; !(i = e.__transition) || !(i = i[n]); )
    if (!(e = e.parentNode))
      throw new Error(`transition ${n} not found`);
  return i;
}
function UT(e) {
  var n, i;
  e instanceof Ur ? (n = e._id, e = e._name) : (n = pC(), (i = HT).time = Dg(), e = e == null ? null : e + "");
  for (var o = this._groups, s = o.length, u = 0; u < s; ++u)
    for (var l = o[u], c = l.length, d, h = 0; h < c; ++h)
      (d = l[h]) && Iu(d, e, n, h, l, i || VT(d, n));
  return new Ur(o, this._parents, e, n);
}
$s.prototype.interrupt = HM;
$s.prototype.transition = UT;
var tu = (e) => () => e;
function GT(e, {
  sourceEvent: n,
  target: i,
  transform: o,
  dispatch: s
}) {
  Object.defineProperties(this, {
    type: { value: e, enumerable: !0, configurable: !0 },
    sourceEvent: { value: n, enumerable: !0, configurable: !0 },
    target: { value: i, enumerable: !0, configurable: !0 },
    transform: { value: o, enumerable: !0, configurable: !0 },
    _: { value: s }
  });
}
function Vr(e, n, i) {
  this.k = e, this.x = n, this.y = i;
}
Vr.prototype = {
  constructor: Vr,
  scale: function(e) {
    return e === 1 ? this : new Vr(this.k * e, this.x, this.y);
  },
  translate: function(e, n) {
    return e === 0 & n === 0 ? this : new Vr(this.k, this.x + this.k * e, this.y + this.k * n);
  },
  apply: function(e) {
    return [e[0] * this.k + this.x, e[1] * this.k + this.y];
  },
  applyX: function(e) {
    return e * this.k + this.x;
  },
  applyY: function(e) {
    return e * this.k + this.y;
  },
  invert: function(e) {
    return [(e[0] - this.x) / this.k, (e[1] - this.y) / this.k];
  },
  invertX: function(e) {
    return (e - this.x) / this.k;
  },
  invertY: function(e) {
    return (e - this.y) / this.k;
  },
  rescaleX: function(e) {
    return e.copy().domain(e.range().map(this.invertX, this).map(e.invert, e));
  },
  rescaleY: function(e) {
    return e.copy().domain(e.range().map(this.invertY, this).map(e.invert, e));
  },
  toString: function() {
    return "translate(" + this.x + "," + this.y + ") scale(" + this.k + ")";
  }
};
var Pu = new Vr(1, 0, 0);
mC.prototype = Vr.prototype;
function mC(e) {
  for (; !e.__zoom; ) if (!(e = e.parentNode)) return Pu;
  return e.__zoom;
}
function Vc(e) {
  e.stopImmediatePropagation();
}
function _s(e) {
  e.preventDefault(), e.stopImmediatePropagation();
}
function WT(e) {
  return (!e.ctrlKey || e.type === "wheel") && !e.button;
}
function YT() {
  var e = this;
  return e instanceof SVGElement ? (e = e.ownerSVGElement || e, e.hasAttribute("viewBox") ? (e = e.viewBox.baseVal, [[e.x, e.y], [e.x + e.width, e.y + e.height]]) : [[0, 0], [e.width.baseVal.value, e.height.baseVal.value]]) : [[0, 0], [e.clientWidth, e.clientHeight]];
}
function f_() {
  return this.__zoom || Pu;
}
function XT(e) {
  return -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 2e-3) * (e.ctrlKey ? 10 : 1);
}
function KT() {
  return navigator.maxTouchPoints || "ontouchstart" in this;
}
function QT(e, n, i) {
  var o = e.invertX(n[0][0]) - i[0][0], s = e.invertX(n[1][0]) - i[1][0], u = e.invertY(n[0][1]) - i[0][1], l = e.invertY(n[1][1]) - i[1][1];
  return e.translate(
    s > o ? (o + s) / 2 : Math.min(0, o) || Math.max(0, s),
    l > u ? (u + l) / 2 : Math.min(0, u) || Math.max(0, l)
  );
}
function gC() {
  var e = WT, n = YT, i = QT, o = XT, s = KT, u = [0, 1 / 0], l = [[-1 / 0, -1 / 0], [1 / 0, 1 / 0]], c = 250, d = lu, h = ku("start", "zoom", "end"), p, m, g, y = 500, w = 150, C = 0, b = 10;
  function S(T) {
    T.property("__zoom", f_).on("wheel.zoom", q, { passive: !1 }).on("mousedown.zoom", A).on("dblclick.zoom", G).filter(s).on("touchstart.zoom", z).on("touchmove.zoom", ee).on("touchend.zoom touchcancel.zoom", B).style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
  }
  S.transform = function(T, H, W, J) {
    var D = T.selection ? T.selection() : T;
    D.property("__zoom", f_), T !== D ? R(T, H, W, J) : D.interrupt().each(function() {
      M(this, arguments).event(J).start().zoom(null, typeof H == "function" ? H.apply(this, arguments) : H).end();
    });
  }, S.scaleBy = function(T, H, W, J) {
    S.scaleTo(T, function() {
      var D = this.__zoom.k, F = typeof H == "function" ? H.apply(this, arguments) : H;
      return D * F;
    }, W, J);
  }, S.scaleTo = function(T, H, W, J) {
    S.transform(T, function() {
      var D = n.apply(this, arguments), F = this.__zoom, X = W == null ? k(D) : typeof W == "function" ? W.apply(this, arguments) : W, P = F.invert(X), U = typeof H == "function" ? H.apply(this, arguments) : H;
      return i(E(N(F, U), X, P), D, l);
    }, W, J);
  }, S.translateBy = function(T, H, W, J) {
    S.transform(T, function() {
      return i(this.__zoom.translate(
        typeof H == "function" ? H.apply(this, arguments) : H,
        typeof W == "function" ? W.apply(this, arguments) : W
      ), n.apply(this, arguments), l);
    }, null, J);
  }, S.translateTo = function(T, H, W, J, D) {
    S.transform(T, function() {
      var F = n.apply(this, arguments), X = this.__zoom, P = J == null ? k(F) : typeof J == "function" ? J.apply(this, arguments) : J;
      return i(Pu.translate(P[0], P[1]).scale(X.k).translate(
        typeof H == "function" ? -H.apply(this, arguments) : -H,
        typeof W == "function" ? -W.apply(this, arguments) : -W
      ), F, l);
    }, J, D);
  };
  function N(T, H) {
    return H = Math.max(u[0], Math.min(u[1], H)), H === T.k ? T : new Vr(H, T.x, T.y);
  }
  function E(T, H, W) {
    var J = H[0] - W[0] * T.k, D = H[1] - W[1] * T.k;
    return J === T.x && D === T.y ? T : new Vr(T.k, J, D);
  }
  function k(T) {
    return [(+T[0][0] + +T[1][0]) / 2, (+T[0][1] + +T[1][1]) / 2];
  }
  function R(T, H, W, J) {
    T.on("start.zoom", function() {
      M(this, arguments).event(J).start();
    }).on("interrupt.zoom end.zoom", function() {
      M(this, arguments).event(J).end();
    }).tween("zoom", function() {
      var D = this, F = arguments, X = M(D, F).event(J), P = n.apply(D, F), U = W == null ? k(P) : typeof W == "function" ? W.apply(D, F) : W, fe = Math.max(P[1][0] - P[0][0], P[1][1] - P[0][1]), $ = D.__zoom, Z = typeof H == "function" ? H.apply(D, F) : H, te = d($.invert(U).concat(fe / $.k), Z.invert(U).concat(fe / Z.k));
      return function(se) {
        if (se === 1) se = Z;
        else {
          var Y = te(se), le = fe / Y[2];
          se = new Vr(le, U[0] - Y[0] * le, U[1] - Y[1] * le);
        }
        X.zoom(null, se);
      };
    });
  }
  function M(T, H, W) {
    return !W && T.__zooming || new I(T, H);
  }
  function I(T, H) {
    this.that = T, this.args = H, this.active = 0, this.sourceEvent = null, this.extent = n.apply(T, H), this.taps = 0;
  }
  I.prototype = {
    event: function(T) {
      return T && (this.sourceEvent = T), this;
    },
    start: function() {
      return ++this.active === 1 && (this.that.__zooming = this, this.emit("start")), this;
    },
    zoom: function(T, H) {
      return this.mouse && T !== "mouse" && (this.mouse[1] = H.invert(this.mouse[0])), this.touch0 && T !== "touch" && (this.touch0[1] = H.invert(this.touch0[0])), this.touch1 && T !== "touch" && (this.touch1[1] = H.invert(this.touch1[0])), this.that.__zoom = H, this.emit("zoom"), this;
    },
    end: function() {
      return --this.active === 0 && (delete this.that.__zooming, this.emit("end")), this;
    },
    emit: function(T) {
      var H = $n(this.that).datum();
      h.call(
        T,
        this.that,
        new GT(T, {
          sourceEvent: this.sourceEvent,
          target: S,
          transform: this.that.__zoom,
          dispatch: h
        }),
        H
      );
    }
  };
  function q(T, ...H) {
    if (!e.apply(this, arguments)) return;
    var W = M(this, H).event(T), J = this.__zoom, D = Math.max(u[0], Math.min(u[1], J.k * Math.pow(2, o.apply(this, arguments)))), F = lr(T);
    if (W.wheel)
      (W.mouse[0][0] !== F[0] || W.mouse[0][1] !== F[1]) && (W.mouse[1] = J.invert(W.mouse[0] = F)), clearTimeout(W.wheel);
    else {
      if (J.k === D) return;
      W.mouse = [F, J.invert(F)], du(this), W.start();
    }
    _s(T), W.wheel = setTimeout(X, w), W.zoom("mouse", i(E(N(J, D), W.mouse[0], W.mouse[1]), W.extent, l));
    function X() {
      W.wheel = null, W.end();
    }
  }
  function A(T, ...H) {
    if (g || !e.apply(this, arguments)) return;
    var W = T.currentTarget, J = M(this, H, !0).event(T), D = $n(T.view).on("mousemove.zoom", U, !0).on("mouseup.zoom", fe, !0), F = lr(T, W), X = T.clientX, P = T.clientY;
    HE(T.view), Vc(T), J.mouse = [F, this.__zoom.invert(F)], du(this), J.start();
    function U($) {
      if (_s($), !J.moved) {
        var Z = $.clientX - X, te = $.clientY - P;
        J.moved = Z * Z + te * te > C;
      }
      J.event($).zoom("mouse", i(E(J.that.__zoom, J.mouse[0] = lr($, W), J.mouse[1]), J.extent, l));
    }
    function fe($) {
      D.on("mousemove.zoom mouseup.zoom", null), VE($.view, J.moved), _s($), J.event($).end();
    }
  }
  function G(T, ...H) {
    if (e.apply(this, arguments)) {
      var W = this.__zoom, J = lr(T.changedTouches ? T.changedTouches[0] : T, this), D = W.invert(J), F = W.k * (T.shiftKey ? 0.5 : 2), X = i(E(N(W, F), J, D), n.apply(this, H), l);
      _s(T), c > 0 ? $n(this).transition().duration(c).call(R, X, J, T) : $n(this).call(S.transform, X, J, T);
    }
  }
  function z(T, ...H) {
    if (e.apply(this, arguments)) {
      var W = T.touches, J = W.length, D = M(this, H, T.changedTouches.length === J).event(T), F, X, P, U;
      for (Vc(T), X = 0; X < J; ++X)
        P = W[X], U = lr(P, this), U = [U, this.__zoom.invert(U), P.identifier], D.touch0 ? !D.touch1 && D.touch0[2] !== U[2] && (D.touch1 = U, D.taps = 0) : (D.touch0 = U, F = !0, D.taps = 1 + !!p);
      p && (p = clearTimeout(p)), F && (D.taps < 2 && (m = U[0], p = setTimeout(function() {
        p = null;
      }, y)), du(this), D.start());
    }
  }
  function ee(T, ...H) {
    if (this.__zooming) {
      var W = M(this, H).event(T), J = T.changedTouches, D = J.length, F, X, P, U;
      for (_s(T), F = 0; F < D; ++F)
        X = J[F], P = lr(X, this), W.touch0 && W.touch0[2] === X.identifier ? W.touch0[0] = P : W.touch1 && W.touch1[2] === X.identifier && (W.touch1[0] = P);
      if (X = W.that.__zoom, W.touch1) {
        var fe = W.touch0[0], $ = W.touch0[1], Z = W.touch1[0], te = W.touch1[1], se = (se = Z[0] - fe[0]) * se + (se = Z[1] - fe[1]) * se, Y = (Y = te[0] - $[0]) * Y + (Y = te[1] - $[1]) * Y;
        X = N(X, Math.sqrt(se / Y)), P = [(fe[0] + Z[0]) / 2, (fe[1] + Z[1]) / 2], U = [($[0] + te[0]) / 2, ($[1] + te[1]) / 2];
      } else if (W.touch0) P = W.touch0[0], U = W.touch0[1];
      else return;
      W.zoom("touch", i(E(X, P, U), W.extent, l));
    }
  }
  function B(T, ...H) {
    if (this.__zooming) {
      var W = M(this, H).event(T), J = T.changedTouches, D = J.length, F, X;
      for (Vc(T), g && clearTimeout(g), g = setTimeout(function() {
        g = null;
      }, y), F = 0; F < D; ++F)
        X = J[F], W.touch0 && W.touch0[2] === X.identifier ? delete W.touch0 : W.touch1 && W.touch1[2] === X.identifier && delete W.touch1;
      if (W.touch1 && !W.touch0 && (W.touch0 = W.touch1, delete W.touch1), W.touch0) W.touch0[1] = this.__zoom.invert(W.touch0[0]);
      else if (W.end(), W.taps === 2 && (X = lr(X, this), Math.hypot(m[0] - X[0], m[1] - X[1]) < b)) {
        var P = $n(this).on("dblclick.zoom");
        P && P.apply(this, arguments);
      }
    }
  }
  return S.wheelDelta = function(T) {
    return arguments.length ? (o = typeof T == "function" ? T : tu(+T), S) : o;
  }, S.filter = function(T) {
    return arguments.length ? (e = typeof T == "function" ? T : tu(!!T), S) : e;
  }, S.touchable = function(T) {
    return arguments.length ? (s = typeof T == "function" ? T : tu(!!T), S) : s;
  }, S.extent = function(T) {
    return arguments.length ? (n = typeof T == "function" ? T : tu([[+T[0][0], +T[0][1]], [+T[1][0], +T[1][1]]]), S) : n;
  }, S.scaleExtent = function(T) {
    return arguments.length ? (u[0] = +T[0], u[1] = +T[1], S) : [u[0], u[1]];
  }, S.translateExtent = function(T) {
    return arguments.length ? (l[0][0] = +T[0][0], l[1][0] = +T[1][0], l[0][1] = +T[0][1], l[1][1] = +T[1][1], S) : [[l[0][0], l[0][1]], [l[1][0], l[1][1]]];
  }, S.constrain = function(T) {
    return arguments.length ? (i = T, S) : i;
  }, S.duration = function(T) {
    return arguments.length ? (c = +T, S) : c;
  }, S.interpolate = function(T) {
    return arguments.length ? (d = T, S) : d;
  }, S.on = function() {
    var T = h.on.apply(h, arguments);
    return T === h ? S : T;
  }, S.clickDistance = function(T) {
    return arguments.length ? (C = (T = +T) * T, S) : Math.sqrt(C);
  }, S.tapDistance = function(T) {
    return arguments.length ? (b = +T, S) : b;
  }, S;
}
const hr = {
  error001: (e = "react") => `Seems like you have not used ${e === "svelte" ? "SvelteFlowProvider" : "ReactFlowProvider"} as an ancestor. Help: https://${e}flow.dev/error#001`,
  error002: () => "It looks like you've created a new nodeTypes or edgeTypes object. If this wasn't on purpose please define the nodeTypes/edgeTypes outside of the component or memoize them.",
  error003: (e) => `Node type "${e}" not found. Using fallback type "default".`,
  error004: () => "The parent container needs a width and a height to render the graph.",
  error005: () => "Only child nodes can use a parent extent.",
  error006: () => "Can't create edge. An edge needs a source and a target.",
  error007: (e) => `The old edge with id=${e} does not exist.`,
  error009: (e) => `Marker type "${e}" doesn't exist.`,
  error008: (e, { id: n, sourceHandle: i, targetHandle: o }) => `Couldn't create edge for ${e} handle id: "${e === "source" ? i : o}", edge id: ${n}.`,
  error010: () => "Handle: No node id found. Make sure to only use a Handle inside a custom Node.",
  error011: (e) => `Edge type "${e}" not found. Using fallback type "default".`,
  error012: (e) => `Node with id "${e}" does not exist, it may have been removed. This can happen when a node is deleted before the "onNodeClick" handler is called.`,
  error013: (e = "react") => `It seems that you haven't loaded the styles. Please import '@xyflow/${e}/dist/style.css' or base.css to make sure everything is working properly.`,
  error014: () => "useNodeConnections: No node ID found. Call useNodeConnections inside a custom Node or provide a node ID.",
  error015: () => "It seems that you are trying to drag a node that is not initialized. Please use onNodesChange as explained in the docs.",
  error016: (e) => `Edge with id "${e}" does not exist, it may have been removed. This can happen when an edge is deleted before the "onEdgeClick" handler is called.`
}, Is = [
  [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
  [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
], vC = ["Enter", " ", "Escape"], yC = {
  "node.a11yDescription.default": "Press enter or space to select a node. Press delete to remove it and escape to cancel.",
  "node.a11yDescription.keyboardDisabled": "Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.",
  "node.a11yDescription.ariaLiveMessage": ({ direction: e, x: n, y: i }) => `Moved selected node ${e}. New position, x: ${n}, y: ${i}`,
  "edge.a11yDescription.default": "Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.",
  // Control elements
  "controls.ariaLabel": "Control Panel",
  "controls.zoomIn.ariaLabel": "Zoom In",
  "controls.zoomOut.ariaLabel": "Zoom Out",
  "controls.fitView.ariaLabel": "Fit View",
  "controls.interactive.ariaLabel": "Toggle Interactivity",
  // Mini map
  "minimap.ariaLabel": "Mini Map",
  // Handle
  "handle.ariaLabel": "Handle"
};
var Io;
(function(e) {
  e.Strict = "strict", e.Loose = "loose";
})(Io || (Io = {}));
var zi;
(function(e) {
  e.Free = "free", e.Vertical = "vertical", e.Horizontal = "horizontal";
})(zi || (zi = {}));
var Ps;
(function(e) {
  e.Partial = "partial", e.Full = "full";
})(Ps || (Ps = {}));
const _C = {
  inProgress: !1,
  isValid: null,
  from: null,
  fromHandle: null,
  fromPosition: null,
  fromNode: null,
  to: null,
  toHandle: null,
  toPosition: null,
  toNode: null,
  pointer: null
};
var gi;
(function(e) {
  e.Bezier = "default", e.Straight = "straight", e.Step = "step", e.SmoothStep = "smoothstep", e.SimpleBezier = "simplebezier";
})(gi || (gi = {}));
var On;
(function(e) {
  e.Arrow = "arrow", e.ArrowClosed = "arrowclosed";
})(On || (On = {}));
var ke;
(function(e) {
  e.Left = "left", e.Top = "top", e.Right = "right", e.Bottom = "bottom";
})(ke || (ke = {}));
const d_ = {
  [ke.Left]: ke.Right,
  [ke.Right]: ke.Left,
  [ke.Top]: ke.Bottom,
  [ke.Bottom]: ke.Top
}, xC = (e) => !!e && typeof e == "object" && "id" in e && "source" in e && "target" in e, ZT = (e) => !!e && typeof e == "object" && "id" in e && "position" in e && !("source" in e) && !("target" in e), Gg = (e) => !!e && typeof e == "object" && "id" in e && "internals" in e && !("source" in e) && !("target" in e), zs = (e, n = [0, 0]) => {
  const { width: i, height: o } = gr(e), s = e.origin ?? n, u = i * s[0], l = o * s[1];
  return {
    x: e.position.x - u,
    y: e.position.y - l
  };
}, JT = (e, n = { nodeOrigin: [0, 0] }) => {
  if (e.length === 0)
    return { x: 0, y: 0, width: 0, height: 0 };
  let i = !1;
  const o = e.reduce((s, u) => {
    const l = typeof u == "string";
    let c = !n.nodeLookup && !l ? u : void 0;
    return n.nodeLookup && (c = l ? n.nodeLookup.get(u) : Gg(u) ? u : n.nodeLookup.get(u.id)), c ? (i = !0, Au(s, wu(c, n.nodeOrigin))) : s;
  }, { x: 1 / 0, y: 1 / 0, x2: -1 / 0, y2: -1 / 0 });
  return i ? Lu(o) : { x: 0, y: 0, width: 0, height: 0 };
}, Fs = (e, n = {}) => {
  let i = { x: 1 / 0, y: 1 / 0, x2: -1 / 0, y2: -1 / 0 }, o = !1;
  return e.forEach((s) => {
    (n.filter === void 0 || n.filter(s)) && (i = Au(i, wu(s)), o = !0);
  }), o ? Lu(i) : { x: 0, y: 0, width: 0, height: 0 };
}, Wg = (e, n, [i, o, s] = [0, 0, 1], u = !1, l = !1) => {
  const c = (n.x - i) / s, d = (n.y - o) / s, h = n.width / s, p = n.height / s, m = [];
  for (const g of e.values()) {
    const { measured: y, selectable: w = !0, hidden: C = !1 } = g;
    if (l && !w || C)
      continue;
    const b = y.width ?? g.width ?? g.initialWidth ?? 0, S = y.height ?? g.height ?? g.initialHeight ?? 0, { x: N, y: E } = g.internals.positionAbsolute, k = EC(c, d, h, p, N, E, b, S), R = b * S, M = u && k > 0;
    (!g.internals.handleBounds || M || k >= R || g.dragging) && m.push(g);
  }
  return m;
}, eI = (e, n) => {
  const i = /* @__PURE__ */ new Set();
  return e.forEach((o) => {
    i.add(o.id);
  }), n.filter((o) => i.has(o.source) || i.has(o.target));
};
function tI(e, n) {
  const i = /* @__PURE__ */ new Map(), o = n != null && n.nodes ? new Set(n.nodes.map((s) => s.id)) : null;
  return e.forEach((s) => {
    let u;
    if (n != null && n.includeHiddenNodes) {
      const { width: l, height: c } = gr(s);
      u = l > 0 && c > 0;
    } else
      u = !!(s.measured.width && s.measured.height && !s.hidden);
    u && (!o || o.has(s.id)) && i.set(s.id, s);
  }), i;
}
async function nI({ nodes: e, width: n, height: i, panZoom: o, minZoom: s, maxZoom: u }, l) {
  if (e.size === 0)
    return !0;
  const c = tI(e, l), d = Fs(c), h = Xg(d, n, i, (l == null ? void 0 : l.minZoom) ?? s, (l == null ? void 0 : l.maxZoom) ?? u, (l == null ? void 0 : l.padding) ?? 0.1);
  return await o.setViewport(h, {
    duration: l == null ? void 0 : l.duration,
    ease: l == null ? void 0 : l.ease,
    interpolate: l == null ? void 0 : l.interpolate
  }), !0;
}
function wC({ nodeId: e, nextPosition: n, nodeLookup: i, nodeOrigin: o = [0, 0], nodeExtent: s, onError: u }) {
  const l = i.get(e), c = l.parentId ? i.get(l.parentId) : void 0, { x: d, y: h } = c ? c.internals.positionAbsolute : { x: 0, y: 0 }, p = l.origin ?? o;
  let m = l.extent || s;
  if (l.extent === "parent" && !l.expandParent)
    if (!c)
      u == null || u("005", hr.error005());
    else {
      const { width: y, height: w } = gr(c);
      y && w && (m = [
        [d, h],
        [d + y, h + w]
      ]);
    }
  else c && Ui(l.extent) && (m = [
    [l.extent[0][0] + d, l.extent[0][1] + h],
    [l.extent[1][0] + d, l.extent[1][1] + h]
  ]);
  const g = Ui(m) ? Vi(n, m, l.measured) : n;
  return (l.measured.width === void 0 || l.measured.height === void 0) && (u == null || u("015", hr.error015())), {
    position: {
      x: g.x - d + (l.measured.width ?? 0) * p[0],
      y: g.y - h + (l.measured.height ?? 0) * p[1]
    },
    positionAbsolute: g
  };
}
async function rI({ nodesToRemove: e = [], edgesToRemove: n = [], nodes: i, edges: o, onBeforeDelete: s }) {
  const u = new Set(e.map((g) => g.id)), l = [];
  for (const g of i) {
    if (g.deletable === !1)
      continue;
    const y = u.has(g.id), w = !y && g.parentId && l.find((C) => C.id === g.parentId);
    (y || w) && l.push(g);
  }
  const c = new Set(n.map((g) => g.id)), d = o.filter((g) => g.deletable !== !1), p = eI(l, d);
  for (const g of d)
    c.has(g.id) && !p.find((w) => w.id === g.id) && p.push(g);
  if (!s)
    return {
      edges: p,
      nodes: l
    };
  const m = await s({
    nodes: l,
    edges: p
  });
  return typeof m == "boolean" ? m ? { edges: p, nodes: l } : { edges: [], nodes: [] } : m;
}
const Po = (e, n = 0, i = 1) => Math.min(Math.max(e, n), i), Vi = (e = { x: 0, y: 0 }, n, i) => ({
  x: Po(e.x, n[0][0], n[1][0] - ((i == null ? void 0 : i.width) ?? 0)),
  y: Po(e.y, n[0][1], n[1][1] - ((i == null ? void 0 : i.height) ?? 0))
});
function bC(e, n, i) {
  const { width: o, height: s } = gr(i), { x: u, y: l } = i.internals.positionAbsolute;
  return Vi(e, [
    [u, l],
    [u + o, l + s]
  ], n);
}
const h_ = (e, n, i) => e < n ? Po(Math.abs(e - n), 1, n) / n : e > i ? -Po(Math.abs(e - i), 1, n) / n : 0, Yg = (e, n, i = 15, o = 40) => {
  const s = h_(e.x, o, n.width - o) * i, u = h_(e.y, o, n.height - o) * i;
  return [s, u];
}, Au = (e, n) => ({
  x: Math.min(e.x, n.x),
  y: Math.min(e.y, n.y),
  x2: Math.max(e.x2, n.x2),
  y2: Math.max(e.y2, n.y2)
}), kg = ({ x: e, y: n, width: i, height: o }) => ({
  x: e,
  y: n,
  x2: e + i,
  y2: n + o
}), Lu = ({ x: e, y: n, x2: i, y2: o }) => ({
  x: e,
  y: n,
  width: i - e,
  height: o - n
}), As = (e, n = [0, 0]) => {
  var s, u;
  const { x: i, y: o } = Gg(e) ? e.internals.positionAbsolute : zs(e, n);
  return {
    x: i,
    y: o,
    width: ((s = e.measured) == null ? void 0 : s.width) ?? e.width ?? e.initialWidth ?? 0,
    height: ((u = e.measured) == null ? void 0 : u.height) ?? e.height ?? e.initialHeight ?? 0
  };
}, wu = (e, n = [0, 0]) => {
  var s, u;
  const { x: i, y: o } = Gg(e) ? e.internals.positionAbsolute : zs(e, n);
  return {
    x: i,
    y: o,
    x2: i + (((s = e.measured) == null ? void 0 : s.width) ?? e.width ?? e.initialWidth ?? 0),
    y2: o + (((u = e.measured) == null ? void 0 : u.height) ?? e.height ?? e.initialHeight ?? 0)
  };
}, SC = (e, n) => Lu(Au(kg(e), kg(n))), EC = (e, n, i, o, s, u, l, c) => {
  const d = Math.max(0, Math.min(e + i, s + l) - Math.max(e, s)), h = Math.max(0, Math.min(n + o, u + c) - Math.max(n, u));
  return Math.ceil(d * h);
}, bu = (e, n) => EC(e.x, e.y, e.width, e.height, n.x, n.y, n.width, n.height), p_ = (e) => fr(e.width) && fr(e.height) && fr(e.x) && fr(e.y), fr = (e) => !isNaN(e) && isFinite(e), CC = (e, n) => (i, o) => {
}, Bs = (e, n = [1, 1]) => ({
  x: n[0] * Math.round(e.x / n[0]),
  y: n[1] * Math.round(e.y / n[1])
}), Hs = ({ x: e, y: n }, [i, o, s], u = !1, l = [1, 1]) => {
  const c = {
    x: (e - i) / s,
    y: (n - o) / s
  };
  return u ? Bs(c, l) : c;
}, Ao = ({ x: e, y: n }, [i, o, s]) => ({
  x: e * s + i,
  y: n * s + o
});
function bo(e, n) {
  if (typeof e == "number")
    return Math.floor((n - n / (1 + e)) * 0.5);
  if (typeof e == "string" && e.endsWith("px")) {
    const i = parseFloat(e);
    if (!Number.isNaN(i))
      return Math.floor(i);
  }
  if (typeof e == "string" && e.endsWith("%")) {
    const i = parseFloat(e);
    if (!Number.isNaN(i))
      return Math.floor(n * i * 0.01);
  }
  return console.error(`The padding value "${e}" is invalid. Please provide a number or a string with a valid unit (px or %).`), 0;
}
function iI(e, n, i) {
  if (typeof e == "string" || typeof e == "number") {
    const o = bo(e, i), s = bo(e, n);
    return {
      top: o,
      right: s,
      bottom: o,
      left: s,
      x: s * 2,
      y: o * 2
    };
  }
  if (typeof e == "object") {
    const o = bo(e.top ?? e.y ?? 0, i), s = bo(e.bottom ?? e.y ?? 0, i), u = bo(e.left ?? e.x ?? 0, n), l = bo(e.right ?? e.x ?? 0, n);
    return { top: o, right: l, bottom: s, left: u, x: u + l, y: o + s };
  }
  return { top: 0, right: 0, bottom: 0, left: 0, x: 0, y: 0 };
}
function oI(e, n, i, o, s, u) {
  const { x: l, y: c } = Ao(e, [n, i, o]), { x: d, y: h } = Ao({ x: e.x + e.width, y: e.y + e.height }, [n, i, o]), p = s - d, m = u - h;
  return {
    left: Math.floor(l),
    top: Math.floor(c),
    right: Math.floor(p),
    bottom: Math.floor(m)
  };
}
const Xg = (e, n, i, o, s, u) => {
  const l = iI(u, n, i), c = (n - l.x) / e.width, d = (i - l.y) / e.height, h = Math.min(c, d), p = Po(h, o, s), m = e.x + e.width / 2, g = e.y + e.height / 2, y = n / 2 - m * p, w = i / 2 - g * p, C = oI(e, y, w, p, n, i), b = {
    left: Math.min(C.left - l.left, 0),
    top: Math.min(C.top - l.top, 0),
    right: Math.min(C.right - l.right, 0),
    bottom: Math.min(C.bottom - l.bottom, 0)
  };
  return {
    x: y - b.left + b.right,
    y: w - b.top + b.bottom,
    zoom: p
  };
}, Ls = () => {
  var e;
  return typeof navigator < "u" && ((e = navigator == null ? void 0 : navigator.userAgent) == null ? void 0 : e.indexOf("Mac")) >= 0;
};
function Ui(e) {
  return e != null && e !== "parent";
}
function gr(e) {
  var n, i;
  return {
    width: ((n = e.measured) == null ? void 0 : n.width) ?? e.width ?? e.initialWidth ?? 0,
    height: ((i = e.measured) == null ? void 0 : i.height) ?? e.height ?? e.initialHeight ?? 0
  };
}
function NC(e) {
  var n, i;
  return (((n = e.measured) == null ? void 0 : n.width) ?? e.width ?? e.initialWidth) !== void 0 && (((i = e.measured) == null ? void 0 : i.height) ?? e.height ?? e.initialHeight) !== void 0;
}
function kC(e, n = { width: 0, height: 0 }, i, o, s) {
  const u = { ...e }, l = o.get(i);
  if (l) {
    const c = l.origin || s;
    u.x += l.internals.positionAbsolute.x - (n.width ?? 0) * c[0], u.y += l.internals.positionAbsolute.y - (n.height ?? 0) * c[1];
  }
  return u;
}
function m_(e, n) {
  if (e.size !== n.size)
    return !1;
  for (const i of e)
    if (!n.has(i))
      return !1;
  return !0;
}
function sI() {
  let e, n;
  return { promise: new Promise((o, s) => {
    e = o, n = s;
  }), resolve: e, reject: n };
}
function aI(e) {
  return { ...yC, ...e || {} };
}
function jC(e) {
  return e === null ? null : e ? "valid" : "invalid";
}
function ks(e, { snapGrid: n = [0, 0], snapToGrid: i = !1, transform: o, containerBounds: s }) {
  const { x: u, y: l } = dr(e), c = Hs({ x: u - ((s == null ? void 0 : s.left) ?? 0), y: l - ((s == null ? void 0 : s.top) ?? 0) }, o), { x: d, y: h } = i ? Bs(c, n) : c;
  return {
    xSnapped: d,
    ySnapped: h,
    ...c
  };
}
const Kg = (e) => ({
  width: e.offsetWidth,
  height: e.offsetHeight
}), RC = (e) => {
  var n;
  return ((n = e == null ? void 0 : e.getRootNode) == null ? void 0 : n.call(e)) || (window == null ? void 0 : window.document);
}, uI = ["INPUT", "SELECT", "TEXTAREA"];
function MC(e) {
  var o, s;
  const n = ((s = (o = e.composedPath) == null ? void 0 : o.call(e)) == null ? void 0 : s[0]) || e.target;
  return (n == null ? void 0 : n.nodeType) !== 1 ? !1 : uI.includes(n.nodeName) || n.hasAttribute("contenteditable") || !!n.closest(".nokey");
}
const TC = (e) => "clientX" in e, dr = (e, n) => {
  var u, l;
  const i = TC(e), o = i ? e.clientX : (u = e.touches) == null ? void 0 : u[0].clientX, s = i ? e.clientY : (l = e.touches) == null ? void 0 : l[0].clientY;
  return {
    x: o - ((n == null ? void 0 : n.left) ?? 0),
    y: s - ((n == null ? void 0 : n.top) ?? 0)
  };
}, g_ = (e, n, i, o, s) => {
  const u = n.querySelectorAll(`.${e}`);
  return !u || !u.length ? null : Array.from(u).map((l) => {
    const c = l.getBoundingClientRect();
    return {
      id: l.getAttribute("data-handleid"),
      type: e,
      nodeId: s,
      position: l.getAttribute("data-handlepos"),
      x: (c.left - i.left) / o,
      y: (c.top - i.top) / o,
      ...Kg(l)
    };
  });
};
function IC({ sourceX: e, sourceY: n, targetX: i, targetY: o, sourceControlX: s, sourceControlY: u, targetControlX: l, targetControlY: c }) {
  const d = e * 0.125 + s * 0.375 + l * 0.375 + i * 0.125, h = n * 0.125 + u * 0.375 + c * 0.375 + o * 0.125, p = Math.abs(d - e), m = Math.abs(h - n);
  return [d, h, p, m];
}
function nu(e, n) {
  return e >= 0 ? 0.5 * e : n * 25 * Math.sqrt(-e);
}
function v_({ pos: e, x1: n, y1: i, x2: o, y2: s, c: u }) {
  switch (e) {
    case ke.Left:
      return [n - nu(n - o, u), i];
    case ke.Right:
      return [n + nu(o - n, u), i];
    case ke.Top:
      return [n, i - nu(i - s, u)];
    case ke.Bottom:
      return [n, i + nu(s - i, u)];
  }
}
function PC({ sourceX: e, sourceY: n, sourcePosition: i = ke.Bottom, targetX: o, targetY: s, targetPosition: u = ke.Top, curvature: l = 0.25 }) {
  const [c, d] = v_({
    pos: i,
    x1: e,
    y1: n,
    x2: o,
    y2: s,
    c: l
  }), [h, p] = v_({
    pos: u,
    x1: o,
    y1: s,
    x2: e,
    y2: n,
    c: l
  }), [m, g, y, w] = IC({
    sourceX: e,
    sourceY: n,
    targetX: o,
    targetY: s,
    sourceControlX: c,
    sourceControlY: d,
    targetControlX: h,
    targetControlY: p
  });
  return [
    `M${e},${n} C${c},${d} ${h},${p} ${o},${s}`,
    m,
    g,
    y,
    w
  ];
}
function AC({ sourceX: e, sourceY: n, targetX: i, targetY: o }) {
  const s = Math.abs(i - e) / 2, u = i < e ? i + s : i - s, l = Math.abs(o - n) / 2, c = o < n ? o + l : o - l;
  return [u, c, s, l];
}
function lI({ sourceNode: e, targetNode: n, selected: i = !1, zIndex: o = 0, elevateOnSelect: s = !1, zIndexMode: u = "basic" }) {
  if (u === "manual")
    return o;
  const l = s && i ? o + 1e3 : o, c = Math.max(e.parentId || s && e.selected ? e.internals.z : 0, n.parentId || s && n.selected ? n.internals.z : 0);
  return l + c;
}
function cI({ sourceNode: e, targetNode: n, width: i, height: o, transform: s }) {
  const u = Au(wu(e), wu(n));
  u.x === u.x2 && (u.x2 += 1), u.y === u.y2 && (u.y2 += 1);
  const l = {
    x: -s[0] / s[2],
    y: -s[1] / s[2],
    width: i / s[2],
    height: o / s[2]
  };
  return bu(l, Lu(u)) > 0;
}
const fI = ({ source: e, sourceHandle: n, target: i, targetHandle: o }) => `xy-edge__${e}${n || ""}-${i}${o || ""}`, dI = (e, n) => n.some((i) => i.source === e.source && i.target === e.target && (i.sourceHandle === e.sourceHandle || !i.sourceHandle && !e.sourceHandle) && (i.targetHandle === e.targetHandle || !i.targetHandle && !e.targetHandle)), hI = (e, n, i = {}) => {
  var u;
  if (!e.source || !e.target)
    return (u = i.onError) == null || u.call(i, "006", hr.error006()), n;
  const o = i.getEdgeId || fI;
  let s;
  return xC(e) ? s = { ...e } : s = {
    ...e,
    id: o(e)
  }, dI(s, n) ? n : (s.sourceHandle === null && delete s.sourceHandle, s.targetHandle === null && delete s.targetHandle, n.concat(s));
};
function LC({ sourceX: e, sourceY: n, targetX: i, targetY: o }) {
  const [s, u, l, c] = AC({
    sourceX: e,
    sourceY: n,
    targetX: i,
    targetY: o
  });
  return [`M ${e},${n}L ${i},${o}`, s, u, l, c];
}
const y_ = {
  [ke.Left]: { x: -1, y: 0 },
  [ke.Right]: { x: 1, y: 0 },
  [ke.Top]: { x: 0, y: -1 },
  [ke.Bottom]: { x: 0, y: 1 }
}, pI = ({ source: e, sourcePosition: n = ke.Bottom, target: i }) => n === ke.Left || n === ke.Right ? e.x < i.x ? { x: 1, y: 0 } : { x: -1, y: 0 } : e.y < i.y ? { x: 0, y: 1 } : { x: 0, y: -1 }, __ = (e, n) => Math.sqrt(Math.pow(n.x - e.x, 2) + Math.pow(n.y - e.y, 2)), mI = (e, n, i) => e.x === n.x && n.x === i.x && (n.y - e.y) * (i.y - n.y) >= 0 || e.y === n.y && n.y === i.y && (n.x - e.x) * (i.x - n.x) >= 0;
function gI({ source: e, sourcePosition: n = ke.Bottom, target: i, targetPosition: o = ke.Top, center: s, offset: u, stepPosition: l }) {
  const c = y_[n], d = y_[o], h = { x: e.x + c.x * u, y: e.y + c.y * u }, p = { x: i.x + d.x * u, y: i.y + d.y * u }, m = pI({
    source: h,
    sourcePosition: n,
    target: p
  }), g = m.x !== 0 ? "x" : "y", y = m[g];
  let w = [], C, b;
  const S = { x: 0, y: 0 }, N = { x: 0, y: 0 }, [, , E, k] = AC({
    sourceX: e.x,
    sourceY: e.y,
    targetX: i.x,
    targetY: i.y
  });
  if (c[g] * d[g] === -1) {
    g === "x" ? (C = s.x ?? h.x + (p.x - h.x) * l, b = s.y ?? (h.y + p.y) / 2) : (C = s.x ?? (h.x + p.x) / 2, b = s.y ?? h.y + (p.y - h.y) * l);
    const q = [
      { x: C, y: h.y },
      { x: C, y: p.y }
    ], A = [
      { x: h.x, y: b },
      { x: p.x, y: b }
    ];
    c[g] === y ? w = g === "x" ? q : A : w = g === "x" ? A : q;
  } else {
    const q = [{ x: h.x, y: p.y }], A = [{ x: p.x, y: h.y }];
    if (g === "x" ? w = c.x === y ? A : q : w = c.y === y ? q : A, n === o) {
      const T = Math.abs(e[g] - i[g]);
      if (T <= u) {
        const H = Math.min(u - 1, u - T);
        c[g] === y ? S[g] = (h[g] > e[g] ? -1 : 1) * H : N[g] = (p[g] > i[g] ? -1 : 1) * H;
      }
    }
    if (n !== o) {
      const T = g === "x" ? "y" : "x", H = c[g] === d[T], W = h[T] > p[T], J = h[T] < p[T];
      (c[g] === 1 && (!H && W || H && J) || c[g] !== 1 && (!H && J || H && W)) && (w = g === "x" ? q : A);
    }
    const G = { x: h.x + S.x, y: h.y + S.y }, z = { x: p.x + N.x, y: p.y + N.y }, ee = Math.max(Math.abs(G.x - w[0].x), Math.abs(z.x - w[0].x)), B = Math.max(Math.abs(G.y - w[0].y), Math.abs(z.y - w[0].y));
    ee >= B ? (C = (G.x + z.x) / 2, b = w[0].y) : (C = w[0].x, b = (G.y + z.y) / 2);
  }
  const R = { x: h.x + S.x, y: h.y + S.y }, M = { x: p.x + N.x, y: p.y + N.y }, I = [];
  for (const q of [e, R, ...w, M, i]) {
    const [A, G] = I.slice(-2);
    G && mI(A, G, q) && I.pop(), I.push(q);
  }
  return [I, C, b, E, k];
}
function vI(e, n, i, o) {
  const s = Math.min(__(e, n) / 2, __(n, i) / 2, o), { x: u, y: l } = n;
  if (e.x === u && u === i.x || e.y === l && l === i.y)
    return `L${u} ${l}`;
  if (e.y === l) {
    const h = e.x < i.x ? -1 : 1, p = e.y < i.y ? 1 : -1;
    return `L ${u + s * h},${l}Q ${u},${l} ${u},${l + s * p}`;
  }
  const c = e.x < i.x ? 1 : -1, d = e.y < i.y ? -1 : 1;
  return `L ${u},${l + s * d}Q ${u},${l} ${u + s * c},${l}`;
}
function Su({ sourceX: e, sourceY: n, sourcePosition: i = ke.Bottom, targetX: o, targetY: s, targetPosition: u = ke.Top, borderRadius: l = 5, centerX: c, centerY: d, offset: h = 20, stepPosition: p = 0.5 }) {
  const [m, g, y, w, C] = gI({
    source: { x: e, y: n },
    sourcePosition: i,
    target: { x: o, y: s },
    targetPosition: u,
    center: { x: c, y: d },
    offset: h,
    stepPosition: p
  });
  let b = `M${m[0].x} ${m[0].y}`;
  for (let S = 1; S < m.length - 1; S++)
    b += vI(m[S - 1], m[S], m[S + 1], l);
  return b += `L${m[m.length - 1].x} ${m[m.length - 1].y}`, [b, g, y, w, C];
}
function x_(e) {
  var n;
  return e && !!(e.internals.handleBounds || (n = e.handles) != null && n.length) && !!(e.measured.width || e.width || e.initialWidth);
}
function yI(e) {
  var m;
  const { sourceNode: n, targetNode: i } = e;
  if (!x_(n) || !x_(i))
    return null;
  const o = n.internals.handleBounds || w_(n.handles), s = i.internals.handleBounds || w_(i.handles), u = b_((o == null ? void 0 : o.source) ?? [], e.sourceHandle), l = b_(
    // when connection type is loose we can define all handles as sources and connect source -> source
    e.connectionMode === Io.Strict ? (s == null ? void 0 : s.target) ?? [] : ((s == null ? void 0 : s.target) ?? []).concat((s == null ? void 0 : s.source) ?? []),
    e.targetHandle
  );
  if (!u || !l)
    return (m = e.onError) == null || m.call(e, "008", hr.error008(u ? "target" : "source", {
      id: e.id,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle
    })), null;
  const c = (u == null ? void 0 : u.position) || ke.Bottom, d = (l == null ? void 0 : l.position) || ke.Top, h = Gi(n, u, c), p = Gi(i, l, d);
  return {
    sourceX: h.x,
    sourceY: h.y,
    targetX: p.x,
    targetY: p.y,
    sourcePosition: c,
    targetPosition: d
  };
}
function w_(e) {
  if (!e)
    return null;
  const n = [], i = [];
  for (const o of e)
    o.width = o.width ?? 1, o.height = o.height ?? 1, o.type === "source" ? n.push(o) : o.type === "target" && i.push(o);
  return {
    source: n,
    target: i
  };
}
function Gi(e, n, i = ke.Left, o = !1) {
  const s = ((n == null ? void 0 : n.x) ?? 0) + e.internals.positionAbsolute.x, u = ((n == null ? void 0 : n.y) ?? 0) + e.internals.positionAbsolute.y, { width: l, height: c } = n ?? gr(e);
  if (o)
    return { x: s + l / 2, y: u + c / 2 };
  switch ((n == null ? void 0 : n.position) ?? i) {
    case ke.Top:
      return { x: s + l / 2, y: u };
    case ke.Right:
      return { x: s + l, y: u + c / 2 };
    case ke.Bottom:
      return { x: s + l / 2, y: u + c };
    case ke.Left:
      return { x: s, y: u + c / 2 };
  }
}
function b_(e, n) {
  return e && (n ? e.find((i) => i.id === n) : e[0]) || null;
}
function jg(e, n) {
  return e ? typeof e == "string" ? e : `${n ? `${n}__` : ""}${Object.keys(e).sort().map((o) => `${o}=${e[o]}`).join("&")}` : "";
}
function _I(e, { id: n, defaultColor: i, defaultMarkerStart: o, defaultMarkerEnd: s }) {
  const u = /* @__PURE__ */ new Set();
  return e.reduce((l, c) => ([c.markerStart || o, c.markerEnd || s].forEach((d) => {
    if (d && typeof d == "object") {
      const h = jg(d, n);
      u.has(h) || (l.push({ id: h, color: d.color || i, ...d }), u.add(h));
    }
  }), l), []).sort((l, c) => l.id.localeCompare(c.id));
}
const qC = 1e3, xI = 10, Qg = {
  nodeOrigin: [0, 0],
  nodeExtent: Is,
  elevateNodesOnSelect: !0,
  zIndexMode: "basic",
  defaults: {}
}, wI = {
  ...Qg,
  checkEquality: !0
};
function Zg(e, n) {
  const i = { ...e };
  for (const o in n)
    n[o] !== void 0 && (i[o] = n[o]);
  return i;
}
function bI(e, n, i) {
  const o = Zg(Qg, i);
  for (const s of e.values())
    if (s.parentId)
      ev(s, e, n, o);
    else {
      const u = zs(s, o.nodeOrigin), l = Ui(s.extent) ? s.extent : o.nodeExtent, c = Vi(u, l, gr(s));
      s.internals.positionAbsolute = c;
    }
}
function SI(e, n) {
  if (!e.handles)
    return e.measured ? n == null ? void 0 : n.internals.handleBounds : void 0;
  const i = [], o = [];
  for (const s of e.handles) {
    const u = {
      id: s.id,
      width: s.width ?? 1,
      height: s.height ?? 1,
      nodeId: e.id,
      x: s.x,
      y: s.y,
      position: s.position,
      type: s.type
    };
    s.type === "source" ? i.push(u) : s.type === "target" && o.push(u);
  }
  return {
    source: i,
    target: o
  };
}
function Jg(e) {
  return e === "manual";
}
function Rg(e, n, i, o = {}) {
  var p, m;
  const s = Zg(wI, o), u = { i: 0 }, l = new Map(n), c = s != null && s.elevateNodesOnSelect && !Jg(s.zIndexMode) ? qC : 0;
  let d = e.length > 0, h = !1;
  n.clear(), i.clear();
  for (const g of e) {
    let y = l.get(g.id);
    if (s.checkEquality && g === (y == null ? void 0 : y.internals.userNode))
      n.set(g.id, y);
    else {
      const w = zs(g, s.nodeOrigin), C = Ui(g.extent) ? g.extent : s.nodeExtent, b = Vi(w, C, gr(g));
      y = {
        ...s.defaults,
        ...g,
        measured: {
          width: (p = g.measured) == null ? void 0 : p.width,
          height: (m = g.measured) == null ? void 0 : m.height
        },
        internals: {
          positionAbsolute: b,
          // if user re-initializes the node or removes `measured` for whatever reason, we reset the handleBounds so that the node gets re-measured
          handleBounds: SI(g, y),
          z: OC(g, c, s.zIndexMode),
          userNode: g
        }
      }, n.set(g.id, y);
    }
    (y.measured === void 0 || y.measured.width === void 0 || y.measured.height === void 0) && !y.hidden && (d = !1), g.parentId && ev(y, n, i, o, u), h || (h = g.selected ?? !1);
  }
  return { nodesInitialized: d, hasSelectedNodes: h };
}
function EI(e, n) {
  if (!e.parentId)
    return;
  const i = n.get(e.parentId);
  i ? i.set(e.id, e) : n.set(e.parentId, /* @__PURE__ */ new Map([[e.id, e]]));
}
function ev(e, n, i, o, s) {
  const { elevateNodesOnSelect: u, nodeOrigin: l, nodeExtent: c, zIndexMode: d } = Zg(Qg, o), h = e.parentId, p = n.get(h);
  if (!p) {
    console.warn(`Parent node ${h} not found. Please make sure that parent nodes are in front of their child nodes in the nodes array.`);
    return;
  }
  EI(e, i), s && !p.parentId && p.internals.rootParentIndex === void 0 && d === "auto" && (p.internals.rootParentIndex = ++s.i, p.internals.z = p.internals.z + s.i * xI), s && p.internals.rootParentIndex !== void 0 && (s.i = p.internals.rootParentIndex);
  const m = u && !Jg(d) ? qC : 0, { x: g, y, z: w } = CI(e, p, l, c, m, d), { positionAbsolute: C } = e.internals, b = g !== C.x || y !== C.y;
  (b || w !== e.internals.z) && n.set(e.id, {
    ...e,
    internals: {
      ...e.internals,
      positionAbsolute: b ? { x: g, y } : C,
      z: w
    }
  });
}
function OC(e, n, i) {
  const o = fr(e.zIndex) ? e.zIndex : 0;
  return Jg(i) ? o : o + (e.selected ? n : 0);
}
function CI(e, n, i, o, s, u) {
  const { x: l, y: c } = n.internals.positionAbsolute, d = gr(e), h = zs(e, i), p = Ui(e.extent) ? Vi(h, e.extent, d) : h;
  let m = Vi({ x: l + p.x, y: c + p.y }, o, d);
  e.extent === "parent" && (m = bC(m, d, n));
  const g = OC(e, s, u), y = n.internals.z ?? 0;
  return {
    x: m.x,
    y: m.y,
    z: y >= g ? y + 1 : g
  };
}
function tv(e, n, i, o = [0, 0]) {
  var l;
  const s = [], u = /* @__PURE__ */ new Map();
  for (const c of e) {
    const d = n.get(c.parentId);
    if (!d)
      continue;
    const h = ((l = u.get(c.parentId)) == null ? void 0 : l.expandedRect) ?? As(d), p = SC(h, c.rect);
    u.set(c.parentId, { expandedRect: p, parent: d });
  }
  return u.size > 0 && u.forEach(({ expandedRect: c, parent: d }, h) => {
    var E;
    const p = d.internals.positionAbsolute, m = gr(d), g = d.origin ?? o, y = c.x < p.x ? Math.round(Math.abs(p.x - c.x)) : 0, w = c.y < p.y ? Math.round(Math.abs(p.y - c.y)) : 0, C = Math.max(m.width, Math.round(c.width)), b = Math.max(m.height, Math.round(c.height)), S = (C - m.width) * g[0], N = (b - m.height) * g[1];
    (y > 0 || w > 0 || S || N) && (s.push({
      id: h,
      type: "position",
      position: {
        x: d.position.x - y + S,
        y: d.position.y - w + N
      }
    }), (E = i.get(h)) == null || E.forEach((k) => {
      e.some((R) => R.id === k.id) || s.push({
        id: k.id,
        type: "position",
        position: {
          x: k.position.x + y,
          y: k.position.y + w
        }
      });
    })), (m.width < c.width || m.height < c.height || y || w) && s.push({
      id: h,
      type: "dimensions",
      setAttributes: !0,
      dimensions: {
        width: C + (y ? g[0] * y - S : 0),
        height: b + (w ? g[1] * w - N : 0)
      }
    });
  }), s;
}
function NI(e, n, i, o, s, u, l) {
  const c = o == null ? void 0 : o.querySelector(".xyflow__viewport");
  let d = !1;
  if (!c)
    return { changes: [], updatedInternals: d };
  const h = [], p = window.getComputedStyle(c), { m22: m } = new window.DOMMatrixReadOnly(p.transform), g = [];
  for (const y of e.values()) {
    const w = n.get(y.id);
    if (!w)
      continue;
    if (w.hidden) {
      n.set(w.id, {
        ...w,
        internals: {
          ...w.internals,
          handleBounds: void 0
        }
      }), d = !0;
      continue;
    }
    const C = Kg(y.nodeElement), b = w.measured.width !== C.width || w.measured.height !== C.height;
    if (!!(C.width && C.height && (b || !w.internals.handleBounds || y.force))) {
      const N = y.nodeElement.getBoundingClientRect(), E = Ui(w.extent) ? w.extent : u;
      let { positionAbsolute: k } = w.internals;
      if (w.parentId && w.extent === "parent") {
        const M = n.get(w.parentId);
        M && (k = bC(k, C, M));
      } else E && (k = Vi(k, E, C));
      const R = {
        ...w,
        measured: C,
        internals: {
          ...w.internals,
          positionAbsolute: k,
          handleBounds: {
            source: g_("source", y.nodeElement, N, m, w.id),
            target: g_("target", y.nodeElement, N, m, w.id)
          }
        }
      };
      n.set(w.id, R), w.parentId && ev(R, n, i, { nodeOrigin: s, zIndexMode: l }), d = !0, b && (h.push({
        id: w.id,
        type: "dimensions",
        dimensions: C
      }), w.expandParent && w.parentId && g.push({
        id: w.id,
        parentId: w.parentId,
        rect: As(R, s)
      }));
    }
  }
  if (g.length > 0) {
    const y = tv(g, n, i, s);
    h.push(...y);
  }
  return { changes: h, updatedInternals: d };
}
async function kI({ delta: e, panZoom: n, transform: i, translateExtent: o, width: s, height: u }) {
  if (!n || !e.x && !e.y)
    return !1;
  const l = await n.setViewportConstrained({
    x: i[0] + e.x,
    y: i[1] + e.y,
    zoom: i[2]
  }, [
    [0, 0],
    [s, u]
  ], o);
  return !!l && (l.x !== i[0] || l.y !== i[1] || l.k !== i[2]);
}
function S_(e, n, i, o, s, u) {
  let l = s;
  const c = o.get(l) || /* @__PURE__ */ new Map();
  o.set(l, c.set(i, n)), l = `${s}-${e}`;
  const d = o.get(l) || /* @__PURE__ */ new Map();
  if (o.set(l, d.set(i, n)), u) {
    l = `${s}-${e}-${u}`;
    const h = o.get(l) || /* @__PURE__ */ new Map();
    o.set(l, h.set(i, n));
  }
}
function $C(e, n, i) {
  e.clear(), n.clear();
  for (const o of i) {
    const { source: s, target: u, sourceHandle: l = null, targetHandle: c = null } = o, d = { edgeId: o.id, source: s, target: u, sourceHandle: l, targetHandle: c }, h = `${s}-${l}--${u}-${c}`, p = `${u}-${c}--${s}-${l}`;
    S_("source", d, p, e, s, l), S_("target", d, h, e, u, c), n.set(o.id, o);
  }
}
function DC(e, n) {
  if (!e.parentId)
    return !1;
  const i = n.get(e.parentId);
  return i ? i.selected ? !0 : DC(i, n) : !1;
}
function E_(e, n, i) {
  var s;
  let o = e;
  do {
    if ((s = o == null ? void 0 : o.matches) != null && s.call(o, n))
      return !0;
    if (o === i)
      return !1;
    o = o == null ? void 0 : o.parentElement;
  } while (o);
  return !1;
}
function jI(e, n, i, o, s) {
  const u = /* @__PURE__ */ new Map();
  for (const [l, c] of e)
    if ((s ? c.id === o : c.selected || c.id === o) && (s || !c.parentId || !DC(c, e)) && (c.draggable || n && typeof c.draggable > "u")) {
      const h = e.get(l);
      h && u.set(l, {
        id: l,
        position: h.position || { x: 0, y: 0 },
        distance: {
          x: i.x - h.internals.positionAbsolute.x,
          y: i.y - h.internals.positionAbsolute.y
        },
        extent: h.extent,
        parentId: h.parentId,
        origin: h.origin,
        expandParent: h.expandParent,
        internals: {
          positionAbsolute: h.internals.positionAbsolute || { x: 0, y: 0 }
        },
        measured: {
          width: h.measured.width ?? 0,
          height: h.measured.height ?? 0
        }
      });
    }
  return u;
}
function Uc({ nodeId: e, dragItems: n, nodeLookup: i, dragging: o = !0 }) {
  var l, c, d;
  const s = [];
  for (const [h, p] of n) {
    const m = (l = i.get(h)) == null ? void 0 : l.internals.userNode;
    m && s.push({
      ...m,
      position: p.position,
      dragging: o
    });
  }
  if (!e)
    return [s[0], s];
  const u = (c = i.get(e)) == null ? void 0 : c.internals.userNode;
  return [
    u ? {
      ...u,
      position: ((d = n.get(e)) == null ? void 0 : d.position) || u.position,
      dragging: o
    } : s[0],
    s
  ];
}
function RI({ dragItems: e, snapGrid: n, x: i, y: o }) {
  const s = e.values().next().value;
  if (!s)
    return null;
  const u = {
    x: i - s.distance.x,
    y: o - s.distance.y
  }, l = Bs(u, n);
  return {
    x: l.x - u.x,
    y: l.y - u.y
  };
}
function MI({ onNodeMouseDown: e, getStoreItems: n, onDragStart: i, onDrag: o, onDragStop: s }) {
  let u = { x: null, y: null }, l = 0, c = /* @__PURE__ */ new Map(), d = !1, h = { x: 0, y: 0 }, p = null, m = !1, g = null, y = !1, w = !1, C = null;
  function b({ noDragClassName: N, handleSelector: E, domNode: k, isSelectable: R, nodeId: M, nodeClickDistance: I = 0 }) {
    g = $n(k);
    function q({ x: ee, y: B }) {
      const { nodeLookup: T, nodeExtent: H, snapGrid: W, snapToGrid: J, nodeOrigin: D, onNodeDrag: F, onSelectionDrag: X, onError: P, updateNodePositions: U } = n();
      u = { x: ee, y: B };
      let fe = !1;
      const $ = c.size > 1, Z = $ && H ? kg(Fs(c)) : null, te = $ && J ? RI({
        dragItems: c,
        snapGrid: W,
        x: ee,
        y: B
      }) : null;
      for (const [se, Y] of c) {
        if (!T.has(se))
          continue;
        let le = { x: ee - Y.distance.x, y: B - Y.distance.y };
        J && (le = te ? {
          x: Math.round(le.x + te.x),
          y: Math.round(le.y + te.y)
        } : Bs(le, W));
        let ne = null;
        if ($ && H && !Y.extent && Z) {
          const { positionAbsolute: ve } = Y.internals, Ce = ve.x - Z.x + H[0][0], be = ve.x + Y.measured.width - Z.x2 + H[1][0], ze = ve.y - Z.y + H[0][1], Ne = ve.y + Y.measured.height - Z.y2 + H[1][1];
          ne = [
            [Ce, ze],
            [be, Ne]
          ];
        }
        const { position: de, positionAbsolute: we } = wC({
          nodeId: se,
          nextPosition: le,
          nodeLookup: T,
          nodeExtent: ne || H,
          nodeOrigin: D,
          onError: P
        });
        fe = fe || Y.position.x !== de.x || Y.position.y !== de.y, Y.position = de, Y.internals.positionAbsolute = we;
      }
      if (w = w || fe, !!fe && (U(c, !0), C && (o || F || !M && X))) {
        const [se, Y] = Uc({
          nodeId: M,
          dragItems: c,
          nodeLookup: T
        });
        o == null || o(C, c, se, Y), F == null || F(C, se, Y), M || X == null || X(C, Y);
      }
    }
    async function A() {
      if (!p)
        return;
      const { transform: ee, panBy: B, autoPanSpeed: T, autoPanOnNodeDrag: H } = n();
      if (!H) {
        d = !1, cancelAnimationFrame(l);
        return;
      }
      const [W, J] = Yg(h, p, T);
      (W !== 0 || J !== 0) && (u.x = (u.x ?? 0) - W / ee[2], u.y = (u.y ?? 0) - J / ee[2], await B({ x: W, y: J }) && q(u)), l = requestAnimationFrame(A);
    }
    function G(ee) {
      var Z, te;
      const { nodeLookup: B, multiSelectionActive: T, nodesDraggable: H, transform: W, snapGrid: J, snapToGrid: D, selectNodesOnDrag: F, onNodeDragStart: X, onSelectionDragStart: P, unselectNodesAndEdges: U } = n();
      m = !0;
      const fe = !!M && !T && !((Z = B.get(M)) != null && Z.selected);
      (!F || !R) && !T && M && ((te = B.get(M)) != null && te.selected || U()), R && F && M && (e == null || e(M));
      const $ = ks(ee.sourceEvent, { transform: W, snapGrid: J, snapToGrid: D, containerBounds: p });
      if (u = $, c = jI(B, H, $, M, fe), c.size > 0 && (i || X || !M && P)) {
        const [se, Y] = Uc({
          nodeId: M,
          dragItems: c,
          nodeLookup: B
        });
        i == null || i(ee.sourceEvent, c, se, Y), X == null || X(ee.sourceEvent, se, Y), M || P == null || P(ee.sourceEvent, Y);
      }
    }
    const z = UE().clickDistance(I).on("start", (ee) => {
      const { domNode: B, nodeDragThreshold: T, transform: H, snapGrid: W, snapToGrid: J } = n();
      p = (B == null ? void 0 : B.getBoundingClientRect()) || null, y = !1, w = !1, C = ee.sourceEvent, T === 0 && G(ee), u = ks(ee.sourceEvent, { transform: H, snapGrid: W, snapToGrid: J, containerBounds: p }), h = dr(ee.sourceEvent, p);
    }).on("drag", (ee) => {
      const { autoPanOnNodeDrag: B, transform: T, snapGrid: H, snapToGrid: W, nodeDragThreshold: J, nodeLookup: D } = n(), F = ks(ee.sourceEvent, { transform: T, snapGrid: H, snapToGrid: W, containerBounds: p });
      if (C = ee.sourceEvent, (ee.sourceEvent.type === "touchmove" && ee.sourceEvent.touches.length > 1 || // if user deletes a node while dragging, we need to abort the drag to prevent errors
      M && !D.has(M)) && (y = !0), !y) {
        if (!d && B && m && (d = !0, A()), !m) {
          const X = dr(ee.sourceEvent, p), P = X.x - h.x, U = X.y - h.y;
          Math.sqrt(P * P + U * U) > J && G(ee);
        }
        (u.x !== F.xSnapped || u.y !== F.ySnapped) && c && m && (h = dr(ee.sourceEvent, p), q(F));
      }
    }).on("end", (ee) => {
      if (!m || y) {
        y && c.size > 0 && n().updateNodePositions(c, !1);
        return;
      }
      if (d = !1, m = !1, cancelAnimationFrame(l), c.size > 0) {
        const { nodeLookup: B, updateNodePositions: T, onNodeDragStop: H, onSelectionDragStop: W } = n();
        if (w && (T(c, !1), w = !1), s || H || !M && W) {
          const [J, D] = Uc({
            nodeId: M,
            dragItems: c,
            nodeLookup: B,
            dragging: !1
          });
          s == null || s(ee.sourceEvent, c, J, D), H == null || H(ee.sourceEvent, J, D), M || W == null || W(ee.sourceEvent, D);
        }
      }
    }).filter((ee) => {
      const B = ee.target;
      return !ee.button && (!N || !E_(B, `.${N}`, k)) && (!E || E_(B, E, k));
    });
    g.call(z);
  }
  function S() {
    g == null || g.on(".drag", null);
  }
  return {
    update: b,
    destroy: S
  };
}
function TI(e, n, i) {
  const o = [], s = {
    x: e.x - i,
    y: e.y - i,
    width: i * 2,
    height: i * 2
  };
  for (const u of n.values())
    bu(s, As(u)) > 0 && o.push(u);
  return o;
}
const II = 250;
function PI(e, n, i, o) {
  var c, d;
  let s = [], u = 1 / 0;
  const l = TI(e, i, n + II);
  for (const h of l) {
    const p = [...((c = h.internals.handleBounds) == null ? void 0 : c.source) ?? [], ...((d = h.internals.handleBounds) == null ? void 0 : d.target) ?? []];
    for (const m of p) {
      if (o.nodeId === m.nodeId && o.type === m.type && o.id === m.id)
        continue;
      const { x: g, y } = Gi(h, m, m.position, !0), w = Math.sqrt(Math.pow(g - e.x, 2) + Math.pow(y - e.y, 2));
      w > n || (w < u ? (s = [{ ...m, x: g, y }], u = w) : w === u && s.push({ ...m, x: g, y }));
    }
  }
  if (!s.length)
    return null;
  if (s.length > 1) {
    const h = o.type === "source" ? "target" : "source";
    return s.find((p) => p.type === h) ?? s[0];
  }
  return s[0];
}
function zC(e, n, i, o, s, u = !1) {
  var h, p, m;
  const l = o.get(e);
  if (!l)
    return null;
  const c = s === "strict" ? (h = l.internals.handleBounds) == null ? void 0 : h[n] : [...((p = l.internals.handleBounds) == null ? void 0 : p.source) ?? [], ...((m = l.internals.handleBounds) == null ? void 0 : m.target) ?? []], d = (i ? c == null ? void 0 : c.find((g) => g.id === i) : c == null ? void 0 : c[0]) ?? null;
  return d && u ? { ...d, ...Gi(l, d, d.position, !0) } : d;
}
function FC(e, n) {
  return e || (n != null && n.classList.contains("target") ? "target" : n != null && n.classList.contains("source") ? "source" : null);
}
function AI(e, n) {
  let i = null;
  return n ? i = !0 : e && !n && (i = !1), i;
}
const BC = () => !0;
function LI(e, { connectionMode: n, connectionRadius: i, handleId: o, nodeId: s, edgeUpdaterType: u, isTarget: l, domNode: c, nodeLookup: d, lib: h, autoPanOnConnect: p, flowId: m, panBy: g, cancelConnection: y, onConnectStart: w, onConnect: C, onConnectEnd: b, isValidConnection: S = BC, onReconnectEnd: N, updateConnection: E, getTransform: k, getFromHandle: R, autoPanSpeed: M, dragThreshold: I = 1, handleDomNode: q }) {
  const A = RC(e.target);
  let G = 0, z;
  const { x: ee, y: B } = dr(e), T = FC(u, q), H = c == null ? void 0 : c.getBoundingClientRect();
  let W = !1;
  if (!H || !T)
    return;
  const J = zC(s, T, o, d, n);
  if (!J)
    return;
  let D = dr(e, H), F = !1, X = null, P = !1, U = null;
  function fe() {
    if (!p || !H)
      return;
    const [de, we] = Yg(D, H, M);
    g({ x: de, y: we }), G = requestAnimationFrame(fe);
  }
  const $ = {
    ...J,
    nodeId: s,
    type: T,
    position: J.position
  }, Z = d.get(s);
  let se = {
    inProgress: !0,
    isValid: null,
    from: Gi(Z, $, ke.Left, !0),
    fromHandle: $,
    fromPosition: $.position,
    fromNode: Z,
    to: D,
    toHandle: null,
    toPosition: d_[$.position],
    toNode: null,
    pointer: D
  };
  function Y() {
    W = !0, E(se), w == null || w(e, { nodeId: s, handleId: o, handleType: T });
  }
  I === 0 && Y();
  function le(de) {
    if (!W) {
      const { x: Ne, y: ft } = dr(de), gt = Ne - ee, Ve = ft - B;
      if (!(gt * gt + Ve * Ve > I * I))
        return;
      Y();
    }
    if (!R() || !$) {
      ne(de);
      return;
    }
    const we = k();
    D = dr(de, H), z = PI(Hs(D, we, !1, [1, 1]), i, d, $), F || (fe(), F = !0);
    const ve = HC(de, {
      handle: z,
      connectionMode: n,
      fromNodeId: s,
      fromHandleId: o,
      fromType: l ? "target" : "source",
      isValidConnection: S,
      doc: A,
      lib: h,
      flowId: m,
      nodeLookup: d
    });
    U = ve.handleDomNode, X = ve.connection, P = AI(!!z, ve.isValid);
    const Ce = d.get(s), be = Ce ? Gi(Ce, $, ke.Left, !0) : se.from, ze = {
      ...se,
      from: be,
      isValid: P,
      to: ve.toHandle && P ? Ao({ x: ve.toHandle.x, y: ve.toHandle.y }, we) : D,
      toHandle: ve.toHandle,
      toPosition: P && ve.toHandle ? ve.toHandle.position : d_[$.position],
      toNode: ve.toHandle ? d.get(ve.toHandle.nodeId) : null,
      pointer: D
    };
    E(ze), se = ze;
  }
  function ne(de) {
    if (!("touches" in de && de.touches.length > 0)) {
      if (W) {
        (z || U) && X && P && (C == null || C(X));
        const { inProgress: we, ...ve } = se, Ce = {
          ...ve,
          toPosition: se.toHandle ? se.toPosition : null
        };
        b == null || b(de, Ce), u && (N == null || N(de, Ce));
      }
      y(), cancelAnimationFrame(G), F = !1, P = !1, X = null, U = null, A.removeEventListener("mousemove", le), A.removeEventListener("mouseup", ne), A.removeEventListener("touchmove", le), A.removeEventListener("touchend", ne);
    }
  }
  A.addEventListener("mousemove", le), A.addEventListener("mouseup", ne), A.addEventListener("touchmove", le), A.addEventListener("touchend", ne);
}
function HC(e, { handle: n, connectionMode: i, fromNodeId: o, fromHandleId: s, fromType: u, doc: l, lib: c, flowId: d, isValidConnection: h = BC, nodeLookup: p }) {
  const m = u === "target", g = n ? l.querySelector(`.${c}-flow__handle[data-id="${d}-${n == null ? void 0 : n.nodeId}-${n == null ? void 0 : n.id}-${n == null ? void 0 : n.type}"]`) : null, { x: y, y: w } = dr(e), C = l.elementFromPoint(y, w), b = C != null && C.classList.contains(`${c}-flow__handle`) ? C : g, S = {
    handleDomNode: b,
    isValid: !1,
    connection: null,
    toHandle: null
  };
  if (b) {
    const N = FC(void 0, b), E = b.getAttribute("data-nodeid"), k = b.getAttribute("data-handleid"), R = b.classList.contains("connectable"), M = b.classList.contains("connectableend");
    if (!E || !N)
      return S;
    const I = {
      source: m ? E : o,
      sourceHandle: m ? k : s,
      target: m ? o : E,
      targetHandle: m ? s : k
    };
    S.connection = I;
    const A = R && M && (i === Io.Strict ? m && N === "source" || !m && N === "target" : E !== o || k !== s);
    S.isValid = A && h(I), S.toHandle = zC(E, N, k, p, i, !0);
  }
  return S;
}
const Mg = {
  onPointerDown: LI,
  isValid: HC
};
function qI({ domNode: e, panZoom: n, getTransform: i, getViewScale: o }) {
  const s = $n(e);
  function u({ translateExtent: c, width: d, height: h, zoomStep: p = 1, pannable: m = !0, zoomable: g = !0, inversePan: y = !1 }) {
    const w = (E) => {
      if (E.sourceEvent.type !== "wheel" || !n)
        return;
      const k = i(), R = E.sourceEvent.ctrlKey && Ls() ? 10 : 1, M = -E.sourceEvent.deltaY * (E.sourceEvent.deltaMode === 1 ? 0.05 : E.sourceEvent.deltaMode ? 1 : 2e-3) * p, I = k[2] * Math.pow(2, M * R);
      n.scaleTo(I);
    };
    let C = [0, 0];
    const b = (E) => {
      (E.sourceEvent.type === "mousedown" || E.sourceEvent.type === "touchstart") && (C = [
        E.sourceEvent.clientX ?? E.sourceEvent.touches[0].clientX,
        E.sourceEvent.clientY ?? E.sourceEvent.touches[0].clientY
      ]);
    }, S = (E) => {
      const k = i();
      if (E.sourceEvent.type !== "mousemove" && E.sourceEvent.type !== "touchmove" || !n)
        return;
      const R = [
        E.sourceEvent.clientX ?? E.sourceEvent.touches[0].clientX,
        E.sourceEvent.clientY ?? E.sourceEvent.touches[0].clientY
      ], M = [R[0] - C[0], R[1] - C[1]];
      C = R;
      const I = o() * Math.max(k[2], Math.log(k[2])) * (y ? -1 : 1), q = {
        x: k[0] - M[0] * I,
        y: k[1] - M[1] * I
      }, A = [
        [0, 0],
        [d, h]
      ];
      n.setViewportConstrained({
        x: q.x,
        y: q.y,
        zoom: k[2]
      }, A, c);
    }, N = gC().on("start", b).on("zoom", m ? S : null).on("zoom.wheel", g ? w : null);
    s.call(N, {});
  }
  function l() {
    s.on("zoom", null);
  }
  return {
    update: u,
    destroy: l,
    pointer: lr
  };
}
const qu = (e) => ({
  x: e.x,
  y: e.y,
  zoom: e.k
}), Gc = ({ x: e, y: n, zoom: i }) => Pu.translate(e, n).scale(i), mi = (e, n) => e.target.closest(`.${n}`), VC = (e, n) => n === 2 && Array.isArray(e) && e.includes(2), OI = (e) => ((e *= 2) <= 1 ? e * e * e : (e -= 2) * e * e + 2) / 2, Wc = (e, n = 0, i = OI, o = () => {
}) => {
  const s = typeof n == "number" && n > 0;
  return s || o(), s ? e.transition().duration(n).ease(i).on("end", o) : e;
}, UC = (e) => {
  const n = e.ctrlKey && Ls() ? 10 : 1;
  return -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 2e-3) * n;
};
function $I({ zoomPanValues: e, noWheelClassName: n, d3Selection: i, d3Zoom: o, panOnScrollMode: s, panOnScrollSpeed: u, zoomOnPinch: l, onPanZoomStart: c, onPanZoom: d, onPanZoomEnd: h }) {
  return (p) => {
    if (mi(p, n))
      return p.ctrlKey && p.preventDefault(), !1;
    p.preventDefault(), p.stopImmediatePropagation();
    const m = i.property("__zoom").k || 1;
    if (p.ctrlKey && l) {
      const b = lr(p), S = UC(p), N = m * Math.pow(2, S);
      o.scaleTo(i, N, b, p);
      return;
    }
    const g = p.deltaMode === 1 ? 20 : 1;
    let y = s === zi.Vertical ? 0 : p.deltaX * g, w = s === zi.Horizontal ? 0 : p.deltaY * g;
    !Ls() && p.shiftKey && s !== zi.Vertical && (y = p.deltaY * g, w = 0), o.translateBy(
      i,
      -(y / m) * u,
      -(w / m) * u,
      // @ts-ignore
      { internal: !0 }
    );
    const C = qu(i.property("__zoom"));
    clearTimeout(e.panScrollTimeout), e.isPanScrolling ? d == null || d(p, C) : (e.isPanScrolling = !0, c == null || c(p, C)), e.panScrollTimeout = setTimeout(() => {
      h == null || h(p, C), e.isPanScrolling = !1;
    }, 150);
  };
}
function DI({ noWheelClassName: e, preventScrolling: n, d3ZoomHandler: i }) {
  return function(o, s) {
    const u = o.type === "wheel", l = !n && u && !o.ctrlKey, c = mi(o, e);
    if (o.ctrlKey && u && c && o.preventDefault(), l || c)
      return null;
    o.preventDefault(), i.call(this, o, s);
  };
}
function zI({ zoomPanValues: e, onDraggingChange: n, onPanZoomStart: i }) {
  return (o) => {
    var u, l, c;
    if ((u = o.sourceEvent) != null && u.internal)
      return;
    const s = qu(o.transform);
    e.mouseButton = ((l = o.sourceEvent) == null ? void 0 : l.button) || 0, e.isZoomingOrPanning = !0, e.prevViewport = s, ((c = o.sourceEvent) == null ? void 0 : c.type) === "mousedown" && n(!0), i && (i == null || i(o.sourceEvent, s));
  };
}
function FI({ zoomPanValues: e, panOnDrag: n, onPaneContextMenu: i, onTransformChange: o, onPanZoom: s }) {
  return (u) => {
    var l, c;
    e.usedRightMouseButton = !!(i && VC(n, e.mouseButton ?? 0)), (l = u.sourceEvent) != null && l.sync || o([u.transform.x, u.transform.y, u.transform.k]), s && !((c = u.sourceEvent) != null && c.internal) && (s == null || s(u.sourceEvent, qu(u.transform)));
  };
}
function BI({ zoomPanValues: e, panOnDrag: n, panOnScroll: i, onDraggingChange: o, onPanZoomEnd: s, onPaneContextMenu: u }) {
  return (l) => {
    var c;
    if (!((c = l.sourceEvent) != null && c.internal) && (e.isZoomingOrPanning = !1, u && VC(n, e.mouseButton ?? 0) && !e.usedRightMouseButton && l.sourceEvent && u(l.sourceEvent), e.usedRightMouseButton = !1, o(!1), s)) {
      const d = qu(l.transform);
      e.prevViewport = d, clearTimeout(e.timerId), e.timerId = setTimeout(
        () => {
          s == null || s(l.sourceEvent, d);
        },
        // we need a setTimeout for panOnScroll to suppress multiple end events fired during scroll
        i ? 150 : 0
      );
    }
  };
}
function HI({ panActivationKeyPressed: e, zoomActivationKeyPressed: n, zoomOnScroll: i, zoomOnPinch: o, panOnDrag: s, panOnScroll: u, zoomOnDoubleClick: l, userSelectionActive: c, noWheelClassName: d, noPanClassName: h, lib: p, connectionInProgress: m }) {
  return (g) => {
    var S;
    const y = n || i, w = o && g.ctrlKey, C = g.type === "wheel";
    if (g.button === 1 && g.type === "mousedown" && (mi(g, `${p}-flow__node`) || mi(g, `${p}-flow__edge`) || mi(g, `${p}-flow__selection`) || mi(g, `${p}-flow__nodesselection`)))
      return !0;
    if (!s && !y && !u && !l && !o || c || m && !C || mi(g, d) && C || mi(g, h) && (!C || u && C && !n) || !o && g.ctrlKey && C)
      return !1;
    if (!o && g.type === "touchstart" && ((S = g.touches) == null ? void 0 : S.length) > 1)
      return g.preventDefault(), !1;
    if (!y && !u && !w && C || !s && (g.type === "mousedown" || g.type === "touchstart") || Array.isArray(s) && !s.includes(g.button) && g.type === "mousedown")
      return !1;
    const b = Array.isArray(s) && s.includes(g.button) || !g.button || g.button <= 1;
    return (!g.ctrlKey || C || e) && b;
  };
}
function VI({ domNode: e, minZoom: n, maxZoom: i, translateExtent: o, viewport: s, onPanZoom: u, onPanZoomStart: l, onPanZoomEnd: c, onDraggingChange: d }) {
  const h = {
    isZoomingOrPanning: !1,
    usedRightMouseButton: !1,
    prevViewport: {},
    mouseButton: 0,
    timerId: void 0,
    panScrollTimeout: void 0,
    isPanScrolling: !1
  }, p = e.getBoundingClientRect();
  let m = [
    [0, 0],
    [p.width, p.height]
  ];
  const g = typeof ResizeObserver < "u" ? new ResizeObserver((B) => {
    const T = B[0];
    T != null && T.contentRect && (m = [
      [0, 0],
      [T.contentRect.width, T.contentRect.height]
    ]);
  }) : null;
  g == null || g.observe(e);
  const y = gC().extent(() => m).scaleExtent([n, i]).translateExtent(o), w = $n(e).call(y);
  k({
    x: s.x,
    y: s.y,
    zoom: Po(s.zoom, n, i)
  }, [
    [0, 0],
    [p.width, p.height]
  ], o);
  const C = w.on("wheel.zoom"), b = w.on("dblclick.zoom");
  y.wheelDelta(UC);
  async function S(B, T) {
    return w ? new Promise((H) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? Ns : lu).transform(Wc(w, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => H(!0)), B);
    }) : !1;
  }
  function N({ noWheelClassName: B, noPanClassName: T, onPaneContextMenu: H, userSelectionActive: W, panOnScroll: J, panOnDrag: D, panOnScrollMode: F, panOnScrollSpeed: X, preventScrolling: P, zoomOnPinch: U, zoomOnScroll: fe, zoomOnDoubleClick: $, panActivationKeyPressed: Z = !1, zoomActivationKeyPressed: te, lib: se, onTransformChange: Y, connectionInProgress: le, paneClickDistance: ne, selectionOnDrag: de }) {
    W && !h.isZoomingOrPanning && y.on("zoom", null);
    const we = J && !te && !W;
    y.clickDistance(de ? 1 / 0 : !fr(ne) || ne < 0 ? 0 : ne);
    const ve = we ? $I({
      zoomPanValues: h,
      noWheelClassName: B,
      d3Selection: w,
      d3Zoom: y,
      panOnScrollMode: F,
      panOnScrollSpeed: X,
      zoomOnPinch: U,
      onPanZoomStart: l,
      onPanZoom: u,
      onPanZoomEnd: c
    }) : DI({
      noWheelClassName: B,
      preventScrolling: P,
      d3ZoomHandler: C
    });
    w.on("wheel.zoom", ve, { passive: !1 });
    const Ce = zI({
      zoomPanValues: h,
      onDraggingChange: d,
      onPanZoomStart: l
    });
    y.on("start", Ce);
    const be = FI({
      zoomPanValues: h,
      panOnDrag: D,
      onPaneContextMenu: !!H,
      onPanZoom: u,
      onTransformChange: Y
    });
    y.on("zoom", be);
    const ze = BI({
      zoomPanValues: h,
      panOnDrag: D,
      panOnScroll: J,
      onPaneContextMenu: H,
      onPanZoomEnd: c,
      onDraggingChange: d
    });
    y.on("end", ze);
    const Ne = HI({
      panActivationKeyPressed: Z,
      zoomActivationKeyPressed: te,
      panOnDrag: D,
      zoomOnScroll: fe,
      panOnScroll: J,
      zoomOnDoubleClick: $,
      zoomOnPinch: U,
      userSelectionActive: W,
      noPanClassName: T,
      noWheelClassName: B,
      lib: se,
      connectionInProgress: le
    });
    y.filter(Ne), $ ? w.on("dblclick.zoom", b) : w.on("dblclick.zoom", null);
  }
  function E() {
    y.on("zoom", null), g == null || g.disconnect();
  }
  async function k(B, T, H) {
    const W = Gc(B), J = y == null ? void 0 : y.constrain()(W, T, H);
    return J && await S(J), J;
  }
  async function R(B, T) {
    const H = Gc(B);
    return await S(H, T), H;
  }
  function M(B) {
    if (w) {
      const T = Gc(B), H = w.property("__zoom");
      (H.k !== B.zoom || H.x !== B.x || H.y !== B.y) && (y == null || y.transform(w, T, null, { sync: !0 }));
    }
  }
  function I() {
    const B = w ? mC(w.node()) : { x: 0, y: 0, k: 1 };
    return { x: B.x, y: B.y, zoom: B.k };
  }
  async function q(B, T) {
    return w ? new Promise((H) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? Ns : lu).scaleTo(Wc(w, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => H(!0)), B);
    }) : !1;
  }
  async function A(B, T) {
    return w ? new Promise((H) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? Ns : lu).scaleBy(Wc(w, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => H(!0)), B);
    }) : !1;
  }
  function G(B) {
    y == null || y.scaleExtent(B);
  }
  function z(B) {
    y == null || y.translateExtent(B);
  }
  function ee(B) {
    const T = !fr(B) || B < 0 ? 0 : B;
    y == null || y.clickDistance(T);
  }
  return {
    update: N,
    destroy: E,
    setViewport: R,
    setViewportConstrained: k,
    getViewport: I,
    scaleTo: q,
    scaleBy: A,
    setScaleExtent: G,
    setTranslateExtent: z,
    syncViewport: M,
    setClickDistance: ee
  };
}
var Lo;
(function(e) {
  e.Line = "line", e.Handle = "handle";
})(Lo || (Lo = {}));
function UI({ width: e, prevWidth: n, height: i, prevHeight: o, affectsX: s, affectsY: u }) {
  const l = e - n, c = i - o, d = [l > 0 ? 1 : l < 0 ? -1 : 0, c > 0 ? 1 : c < 0 ? -1 : 0];
  return l && s && (d[0] = d[0] * -1), c && u && (d[1] = d[1] * -1), d;
}
function C_(e) {
  const n = e.includes("right") || e.includes("left"), i = e.includes("bottom") || e.includes("top"), o = e.includes("left"), s = e.includes("top");
  return {
    isHorizontal: n,
    isVertical: i,
    affectsX: o,
    affectsY: s
  };
}
function hi(e, n) {
  return Math.max(0, n - e);
}
function pi(e, n) {
  return Math.max(0, e - n);
}
function ru(e, n, i) {
  return Math.max(0, n - e, e - i);
}
function N_(e, n) {
  return e ? !n : n;
}
function GI(e, n, i, o, s, u, l, c) {
  let { affectsX: d, affectsY: h } = n;
  const { isHorizontal: p, isVertical: m } = n, g = p && m, { xSnapped: y, ySnapped: w } = i, { minWidth: C, maxWidth: b, minHeight: S, maxHeight: N } = o, { x: E, y: k, width: R, height: M, aspectRatio: I } = e;
  let q = Math.floor(p ? y - e.pointerX : 0), A = Math.floor(m ? w - e.pointerY : 0);
  const G = R + (d ? -q : q), z = M + (h ? -A : A), ee = -u[0] * R, B = -u[1] * M;
  let T = ru(G, C, b), H = ru(z, S, N);
  if (l) {
    let D = 0, F = 0;
    d && q < 0 ? D = hi(E + q + ee, l[0][0]) : !d && q > 0 && (D = pi(E + G + ee, l[1][0])), h && A < 0 ? F = hi(k + A + B, l[0][1]) : !h && A > 0 && (F = pi(k + z + B, l[1][1])), T = Math.max(T, D), H = Math.max(H, F);
  }
  if (c) {
    let D = 0, F = 0;
    d && q > 0 ? D = pi(E + q, c[0][0]) : !d && q < 0 && (D = hi(E + G, c[1][0])), h && A > 0 ? F = pi(k + A, c[0][1]) : !h && A < 0 && (F = hi(k + z, c[1][1])), T = Math.max(T, D), H = Math.max(H, F);
  }
  if (s) {
    if (p) {
      const D = ru(G / I, S, N) * I;
      if (T = Math.max(T, D), l) {
        let F = 0;
        !d && !h || d && !h && g ? F = pi(k + B + G / I, l[1][1]) * I : F = hi(k + B + (d ? q : -q) / I, l[0][1]) * I, T = Math.max(T, F);
      }
      if (c) {
        let F = 0;
        !d && !h || d && !h && g ? F = hi(k + G / I, c[1][1]) * I : F = pi(k + (d ? q : -q) / I, c[0][1]) * I, T = Math.max(T, F);
      }
    }
    if (m) {
      const D = ru(z * I, C, b) / I;
      if (H = Math.max(H, D), l) {
        let F = 0;
        !d && !h || h && !d && g ? F = pi(E + z * I + ee, l[1][0]) / I : F = hi(E + (h ? A : -A) * I + ee, l[0][0]) / I, H = Math.max(H, F);
      }
      if (c) {
        let F = 0;
        !d && !h || h && !d && g ? F = hi(E + z * I, c[1][0]) / I : F = pi(E + (h ? A : -A) * I, c[0][0]) / I, H = Math.max(H, F);
      }
    }
  }
  A = A + (A < 0 ? H : -H), q = q + (q < 0 ? T : -T), s && (g ? G > z * I ? A = (N_(d, h) ? -q : q) / I : q = (N_(d, h) ? -A : A) * I : p ? (A = q / I, h = d) : (q = A * I, d = h));
  const W = d ? E + q : E, J = h ? k + A : k;
  return {
    width: R + (d ? -q : q),
    height: M + (h ? -A : A),
    x: u[0] * q * (d ? -1 : 1) + W,
    y: u[1] * A * (h ? -1 : 1) + J
  };
}
const GC = { width: 0, height: 0, x: 0, y: 0 }, WI = {
  ...GC,
  pointerX: 0,
  pointerY: 0,
  aspectRatio: 1
};
function YI(e, n, i) {
  const o = n.position.x + e.position.x, s = n.position.y + e.position.y, u = e.measured.width ?? 0, l = e.measured.height ?? 0, c = i[0] * u, d = i[1] * l;
  return [
    [o - c, s - d],
    [o + u - c, s + l - d]
  ];
}
function XI({ domNode: e, nodeId: n, getStoreItems: i, onChange: o, onEnd: s }) {
  const u = $n(e);
  let l = {
    controlDirection: C_("bottom-right"),
    boundaries: {
      minWidth: 0,
      minHeight: 0,
      maxWidth: Number.MAX_VALUE,
      maxHeight: Number.MAX_VALUE
    },
    resizeDirection: void 0,
    keepAspectRatio: !1
  };
  function c({ controlPosition: h, boundaries: p, keepAspectRatio: m, resizeDirection: g, onResizeStart: y, onResize: w, onResizeEnd: C, shouldResize: b }) {
    let S = { ...GC }, N = { ...WI };
    l = {
      boundaries: p,
      resizeDirection: g,
      keepAspectRatio: m,
      controlDirection: C_(h)
    };
    let E, k = null, R = [], M, I, q;
    const A = UE().on("start", (G) => {
      const { nodeLookup: z, transform: ee, snapGrid: B, snapToGrid: T, nodeOrigin: H, paneDomNode: W } = i();
      if (E = z.get(n), !E)
        return;
      k = (W == null ? void 0 : W.getBoundingClientRect()) ?? null;
      const { xSnapped: J, ySnapped: D } = ks(G.sourceEvent, {
        transform: ee,
        snapGrid: B,
        snapToGrid: T,
        containerBounds: k
      });
      S = {
        width: E.measured.width ?? 0,
        height: E.measured.height ?? 0,
        x: E.position.x ?? 0,
        y: E.position.y ?? 0
      }, N = {
        ...S,
        pointerX: J,
        pointerY: D,
        aspectRatio: S.width / S.height
      }, M = void 0, I = Ui(E.extent) ? E.extent : void 0, E.parentId && (E.extent === "parent" || E.expandParent) && (M = z.get(E.parentId)), M && E.extent === "parent" && (I = [
        [0, 0],
        [M.measured.width, M.measured.height]
      ]), R = [], q = void 0;
      for (const [F, X] of z)
        if (X.parentId === n && (R.push({
          id: F,
          position: { ...X.position },
          extent: X.extent
        }), X.extent === "parent" || X.expandParent)) {
          const P = YI(X, E, X.origin ?? H);
          q ? q = [
            [Math.min(P[0][0], q[0][0]), Math.min(P[0][1], q[0][1])],
            [Math.max(P[1][0], q[1][0]), Math.max(P[1][1], q[1][1])]
          ] : q = P;
        }
      y == null || y(G, { ...S });
    }).on("drag", (G) => {
      const { transform: z, snapGrid: ee, snapToGrid: B, nodeOrigin: T } = i(), H = ks(G.sourceEvent, {
        transform: z,
        snapGrid: ee,
        snapToGrid: B,
        containerBounds: k
      }), W = [];
      if (!E)
        return;
      const { x: J, y: D, width: F, height: X } = S, P = {}, U = E.origin ?? T, { width: fe, height: $, x: Z, y: te } = GI(N, l.controlDirection, H, l.boundaries, l.keepAspectRatio, U, I, q), se = fe !== F, Y = $ !== X, le = Z !== J && se, ne = te !== D && Y;
      if (!le && !ne && !se && !Y)
        return;
      const de = {
        prevValues: { ...S },
        startX: N.x,
        startY: N.y,
        childNodes: R.map((be) => ({
          ...be,
          position: { ...be.position }
        }))
      };
      if ((le || ne || U[0] === 1 || U[1] === 1) && (P.x = le ? Z : S.x, P.y = ne ? te : S.y, S.x = P.x, S.y = P.y, R.length > 0)) {
        const be = Z - J, ze = te - D;
        for (const Ne of R)
          Ne.position = {
            x: Ne.position.x - be + U[0] * (fe - F),
            y: Ne.position.y - ze + U[1] * ($ - X)
          }, W.push(Ne);
      }
      if ((se || Y) && (P.width = se && (!l.resizeDirection || l.resizeDirection === "horizontal") ? fe : S.width, P.height = Y && (!l.resizeDirection || l.resizeDirection === "vertical") ? $ : S.height, S.width = P.width, S.height = P.height), M && E.expandParent) {
        const be = U[0] * (P.width ?? 0);
        P.x && P.x < be && (S.x = be, N.x = N.x - (P.x - be));
        const ze = U[1] * (P.height ?? 0);
        P.y && P.y < ze && (S.y = ze, N.y = N.y - (P.y - ze));
      }
      const we = UI({
        width: S.width,
        prevWidth: F,
        height: S.height,
        prevHeight: X,
        affectsX: l.controlDirection.affectsX,
        affectsY: l.controlDirection.affectsY
      }), ve = { ...S, direction: we };
      if ((b == null ? void 0 : b(G, ve)) === !1) {
        S = de.prevValues, N.x = de.startX, N.y = de.startY, R.forEach((be, ze) => {
          be.position = de.childNodes[ze].position;
        });
        return;
      }
      w == null || w(G, ve), o(P, W);
    }).on("end", (G) => {
      C == null || C(G, { ...S }), s == null || s({ ...S });
    });
    u.call(A);
  }
  function d() {
    u.on(".drag", null);
  }
  return {
    update: c,
    destroy: d
  };
}
var Yc = { exports: {} }, Xc = {}, Kc = { exports: {} }, Qc = {};
/**
 * @license React
 * use-sync-external-store-shim.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var k_;
function KI() {
  if (k_) return Qc;
  k_ = 1;
  var e = Os();
  function n(m, g) {
    return m === g && (m !== 0 || 1 / m === 1 / g) || m !== m && g !== g;
  }
  var i = typeof Object.is == "function" ? Object.is : n, o = e.useState, s = e.useEffect, u = e.useLayoutEffect, l = e.useDebugValue;
  function c(m, g) {
    var y = g(), w = o({ inst: { value: y, getSnapshot: g } }), C = w[0].inst, b = w[1];
    return u(
      function() {
        C.value = y, C.getSnapshot = g, d(C) && b({ inst: C });
      },
      [m, y, g]
    ), s(
      function() {
        return d(C) && b({ inst: C }), m(function() {
          d(C) && b({ inst: C });
        });
      },
      [m]
    ), l(y), y;
  }
  function d(m) {
    var g = m.getSnapshot;
    m = m.value;
    try {
      var y = g();
      return !i(m, y);
    } catch {
      return !0;
    }
  }
  function h(m, g) {
    return g();
  }
  var p = typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u" ? h : c;
  return Qc.useSyncExternalStore = e.useSyncExternalStore !== void 0 ? e.useSyncExternalStore : p, Qc;
}
var j_;
function QI() {
  return j_ || (j_ = 1, Kc.exports = KI()), Kc.exports;
}
/**
 * @license React
 * use-sync-external-store-shim/with-selector.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var R_;
function ZI() {
  if (R_) return Xc;
  R_ = 1;
  var e = Os(), n = QI();
  function i(h, p) {
    return h === p && (h !== 0 || 1 / h === 1 / p) || h !== h && p !== p;
  }
  var o = typeof Object.is == "function" ? Object.is : i, s = n.useSyncExternalStore, u = e.useRef, l = e.useEffect, c = e.useMemo, d = e.useDebugValue;
  return Xc.useSyncExternalStoreWithSelector = function(h, p, m, g, y) {
    var w = u(null);
    if (w.current === null) {
      var C = { hasValue: !1, value: null };
      w.current = C;
    } else C = w.current;
    w = c(
      function() {
        function S(M) {
          if (!N) {
            if (N = !0, E = M, M = g(M), y !== void 0 && C.hasValue) {
              var I = C.value;
              if (y(I, M))
                return k = I;
            }
            return k = M;
          }
          if (I = k, o(E, M)) return I;
          var q = g(M);
          return y !== void 0 && y(I, q) ? (E = M, I) : (E = M, k = q);
        }
        var N = !1, E, k, R = m === void 0 ? null : m;
        return [
          function() {
            return S(p());
          },
          R === null ? void 0 : function() {
            return S(R());
          }
        ];
      },
      [p, m, g, y]
    );
    var b = s(h, w[0], w[1]);
    return l(
      function() {
        C.hasValue = !0, C.value = b;
      },
      [b]
    ), d(b), b;
  }, Xc;
}
var M_;
function JI() {
  return M_ || (M_ = 1, Yc.exports = ZI()), Yc.exports;
}
var eP = JI();
const tP = /* @__PURE__ */ Pg(eP), nP = {}, T_ = (e) => {
  let n;
  const i = /* @__PURE__ */ new Set(), o = (p, m) => {
    const g = typeof p == "function" ? p(n) : p;
    if (!Object.is(g, n)) {
      const y = n;
      n = m ?? (typeof g != "object" || g === null) ? g : Object.assign({}, n, g), i.forEach((w) => w(n, y));
    }
  }, s = () => n, d = { setState: o, getState: s, getInitialState: () => h, subscribe: (p) => (i.add(p), () => i.delete(p)), destroy: () => {
    (nP ? "production" : void 0) !== "production" && console.warn(
      "[DEPRECATED] The `destroy` method will be unsupported in a future version. Instead use unsubscribe function returned by subscribe. Everything will be garbage-collected if store is garbage-collected."
    ), i.clear();
  } }, h = n = e(o, s, d);
  return d;
}, rP = (e) => e ? T_(e) : T_, { useDebugValue: iP } = RE, { useSyncExternalStoreWithSelector: oP } = tP, sP = (e) => e;
function WC(e, n = sP, i) {
  const o = oP(
    e.subscribe,
    e.getState,
    e.getServerState || e.getInitialState,
    n,
    i
  );
  return iP(o), o;
}
const I_ = (e, n) => {
  const i = rP(e), o = (s, u = n) => WC(i, s, u);
  return Object.assign(o, i), o;
}, aP = (e, n) => e ? I_(e, n) : I_;
function Tt(e, n) {
  if (Object.is(e, n))
    return !0;
  if (typeof e != "object" || e === null || typeof n != "object" || n === null)
    return !1;
  if (e instanceof Map && n instanceof Map) {
    if (e.size !== n.size) return !1;
    for (const [o, s] of e)
      if (!Object.is(s, n.get(o)))
        return !1;
    return !0;
  }
  if (e instanceof Set && n instanceof Set) {
    if (e.size !== n.size) return !1;
    for (const o of e)
      if (!n.has(o))
        return !1;
    return !0;
  }
  const i = Object.keys(e);
  if (i.length !== Object.keys(n).length)
    return !1;
  for (const o of i)
    if (!Object.prototype.hasOwnProperty.call(n, o) || !Object.is(e[o], n[o]))
      return !1;
  return !0;
}
var uP = ME();
const Ou = K.createContext(null), lP = Ou.Provider, YC = hr.error001("react");
function Qe(e, n) {
  const i = K.useContext(Ou);
  if (i === null)
    throw new Error(YC);
  return WC(i, e, n);
}
function St() {
  const e = K.useContext(Ou);
  if (e === null)
    throw new Error(YC);
  return K.useMemo(() => ({
    getState: e.getState,
    setState: e.setState,
    subscribe: e.subscribe
  }), [e]);
}
const P_ = { display: "none" }, cP = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  border: 0,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0px, 0px, 0px, 0px)",
  clipPath: "inset(100%)"
}, XC = "react-flow__node-desc", KC = "react-flow__edge-desc", fP = "react-flow__aria-live", dP = (e) => e.ariaLiveMessage, hP = (e) => e.ariaLabelConfig;
function pP({ rfId: e }) {
  const n = Qe(dP);
  return _.jsx("div", { id: `${fP}-${e}`, "aria-live": "assertive", "aria-atomic": "true", style: cP, children: n });
}
function mP({ rfId: e, disableKeyboardA11y: n }) {
  const i = Qe(hP);
  return _.jsxs(_.Fragment, { children: [_.jsx("div", { id: `${XC}-${e}`, style: P_, children: n ? i["node.a11yDescription.default"] : i["node.a11yDescription.keyboardDisabled"] }), _.jsx("div", { id: `${KC}-${e}`, style: P_, children: i["edge.a11yDescription.default"] }), !n && _.jsx(pP, { rfId: e })] });
}
const vi = K.forwardRef(({ position: e = "top-left", children: n, className: i, style: o, ...s }, u) => {
  const l = `${e}`.split("-");
  return _.jsx("div", { className: $t(["react-flow__panel", i, ...l]), style: o, ref: u, ...s, children: n });
});
vi.displayName = "Panel";
const A_ = "https://reactflow.dev?utm_source=attribution";
function gP({ proOptions: e, position: n = "bottom-right" }) {
  return K.useEffect(() => {
  }, []), e != null && e.hideAttribution ? null : _.jsx(vi, { position: n, className: "react-flow__attribution", "data-message": `Please only hide this attribution when you are subscribed to React Flow Pro: ${A_}`, children: _.jsx("a", { href: A_, target: "_blank", rel: "noopener noreferrer", "aria-label": "React Flow attribution", children: "React Flow" }) });
}
const vP = (e) => {
  const n = [], i = [];
  for (const [, o] of e.nodeLookup)
    o.selected && n.push(o.internals.userNode);
  for (const [, o] of e.edgeLookup)
    o.selected && i.push(o);
  return { selectedNodes: n, selectedEdges: i };
}, iu = (e) => e.id;
function yP(e, n) {
  return Tt(e.selectedNodes.map(iu), n.selectedNodes.map(iu)) && Tt(e.selectedEdges.map(iu), n.selectedEdges.map(iu));
}
function _P({ onSelectionChange: e }) {
  const n = St(), { selectedNodes: i, selectedEdges: o } = Qe(vP, yP);
  return K.useEffect(() => {
    const s = { nodes: i, edges: o };
    e == null || e(s), n.getState().onSelectionChangeHandlers.forEach((u) => u(s));
  }, [i, o, e]), null;
}
const xP = (e) => !!e.onSelectionChangeHandlers;
function wP({ onSelectionChange: e }) {
  const n = Qe(xP);
  return e || n ? _.jsx(_P, { onSelectionChange: e }) : null;
}
const QC = [0, 0], bP = { x: 0, y: 0, zoom: 1 }, SP = [
  "nodes",
  "edges",
  "defaultNodes",
  "defaultEdges",
  "onConnect",
  "onConnectStart",
  "onConnectEnd",
  "onClickConnectStart",
  "onClickConnectEnd",
  "nodesDraggable",
  "autoPanOnNodeFocus",
  "nodesConnectable",
  "nodesFocusable",
  "edgesFocusable",
  "edgesReconnectable",
  "elevateNodesOnSelect",
  "elevateEdgesOnSelect",
  "minZoom",
  "maxZoom",
  "nodeExtent",
  "onNodesChange",
  "onEdgesChange",
  "elementsSelectable",
  "connectionMode",
  "snapGrid",
  "snapToGrid",
  "translateExtent",
  "connectOnClick",
  "defaultEdgeOptions",
  "fitView",
  "fitViewOptions",
  "onNodesDelete",
  "onEdgesDelete",
  "onDelete",
  "onNodeDrag",
  "onNodeDragStart",
  "onNodeDragStop",
  "onSelectionDrag",
  "onSelectionDragStart",
  "onSelectionDragStop",
  "onMoveStart",
  "onMove",
  "onMoveEnd",
  "noPanClassName",
  "nodeOrigin",
  "autoPanOnConnect",
  "autoPanOnNodeDrag",
  "onError",
  "connectionRadius",
  "isValidConnection",
  "selectNodesOnDrag",
  "nodeDragThreshold",
  "connectionDragThreshold",
  "onBeforeDelete",
  "debug",
  "autoPanSpeed",
  "ariaLabelConfig",
  "zIndexMode"
], L_ = [...SP, "rfId"], EP = (e) => ({
  setNodes: e.setNodes,
  setEdges: e.setEdges,
  setMinZoom: e.setMinZoom,
  setMaxZoom: e.setMaxZoom,
  setTranslateExtent: e.setTranslateExtent,
  setNodeExtent: e.setNodeExtent,
  reset: e.reset,
  setDefaultNodesAndEdges: e.setDefaultNodesAndEdges
}), q_ = {
  /*
   * these are values that are also passed directly to other components
   * than the StoreUpdater. We can reduce the number of setStore calls
   * by setting the same values here as prev fields.
   */
  translateExtent: Is,
  nodeOrigin: QC,
  minZoom: 0.5,
  maxZoom: 2,
  elementsSelectable: !0,
  noPanClassName: "nopan",
  rfId: "1"
};
function CP(e) {
  const { setNodes: n, setEdges: i, setMinZoom: o, setMaxZoom: s, setTranslateExtent: u, setNodeExtent: l, reset: c, setDefaultNodesAndEdges: d } = Qe(EP, Tt), h = St();
  K.useEffect(() => (d(e.defaultNodes, e.defaultEdges), () => {
    p.current = q_, c();
  }), []);
  const p = K.useRef(q_);
  return K.useEffect(
    () => {
      for (const m of L_) {
        const g = e[m], y = p.current[m];
        g !== y && (typeof e[m] > "u" || (m === "nodes" ? n(g) : m === "edges" ? i(g) : m === "minZoom" ? o(g) : m === "maxZoom" ? s(g) : m === "translateExtent" ? u(g) : m === "nodeExtent" ? l(g) : m === "ariaLabelConfig" ? h.setState({ ariaLabelConfig: aI(g) }) : m === "fitView" ? h.setState({ fitViewQueued: g }) : m === "fitViewOptions" ? h.setState({ fitViewOptions: g }) : h.setState({ [m]: g })));
      }
      p.current = e;
    },
    // Only re-run the effect if one of the fields we track changes
    L_.map((m) => e[m])
  ), null;
}
function O_() {
  return typeof window > "u" || !window.matchMedia ? null : window.matchMedia("(prefers-color-scheme: dark)");
}
function NP(e) {
  var o;
  const [n, i] = K.useState(e === "system" ? null : e);
  return K.useEffect(() => {
    if (e !== "system") {
      i(e);
      return;
    }
    const s = O_(), u = () => i(s != null && s.matches ? "dark" : "light");
    return u(), s == null || s.addEventListener("change", u), () => {
      s == null || s.removeEventListener("change", u);
    };
  }, [e]), n !== null ? n : (o = O_()) != null && o.matches ? "dark" : "light";
}
const $_ = typeof document < "u" ? document : null;
function qs(e = null, n = { target: $_, actInsideInputWithModifier: !0 }) {
  const [i, o] = K.useState(!1), s = K.useRef(!1), u = K.useRef(/* @__PURE__ */ new Set([])), [l, c] = K.useMemo(() => {
    if (e !== null) {
      const h = (Array.isArray(e) ? e : [e]).filter((m) => typeof m == "string").map((m) => m.replace(/\+/g, `
`).replace(`

`, `
+`).split(`
`)), p = h.reduce((m, g) => m.concat(...g), []);
      return [h, p];
    }
    return [[], []];
  }, [e]);
  return K.useEffect(() => {
    const d = (n == null ? void 0 : n.target) ?? $_, h = (n == null ? void 0 : n.actInsideInputWithModifier) ?? !0;
    if (e !== null) {
      const p = (y) => {
        var b, S;
        if (s.current = y.ctrlKey || y.metaKey || y.shiftKey || y.altKey, (!s.current || s.current && !h) && MC(y))
          return !1;
        const C = z_(y.code, c);
        if (u.current.add(y[C]), D_(l, u.current, !1)) {
          const N = ((S = (b = y.composedPath) == null ? void 0 : b.call(y)) == null ? void 0 : S[0]) || y.target, E = (N == null ? void 0 : N.nodeName) === "BUTTON" || (N == null ? void 0 : N.nodeName) === "A";
          n.preventDefault !== !1 && (s.current || !E) && y.preventDefault(), o(!0);
        }
      }, m = (y) => {
        const w = z_(y.code, c);
        D_(l, u.current, !0) ? (o(!1), u.current.clear()) : u.current.delete(y[w]), y.key === "Meta" && u.current.clear(), s.current = !1;
      }, g = () => {
        u.current.clear(), o(!1);
      };
      return d == null || d.addEventListener("keydown", p), d == null || d.addEventListener("keyup", m), window.addEventListener("blur", g), window.addEventListener("contextmenu", g), () => {
        d == null || d.removeEventListener("keydown", p), d == null || d.removeEventListener("keyup", m), window.removeEventListener("blur", g), window.removeEventListener("contextmenu", g);
      };
    }
  }, [e, o]), i;
}
function D_(e, n, i) {
  return e.filter((o) => i || o.length === n.size).some((o) => o.every((s) => n.has(s)));
}
function z_(e, n) {
  return n.includes(e) ? "code" : "key";
}
const kP = () => {
  const e = St();
  return K.useMemo(() => ({
    zoomIn: async (n) => {
      const { panZoom: i } = e.getState();
      return i ? i.scaleBy(1.2, n) : !1;
    },
    zoomOut: async (n) => {
      const { panZoom: i } = e.getState();
      return i ? i.scaleBy(1 / 1.2, n) : !1;
    },
    zoomTo: async (n, i) => {
      const { panZoom: o } = e.getState();
      return o ? o.scaleTo(n, i) : !1;
    },
    getZoom: () => e.getState().transform[2],
    setViewport: async (n, i) => {
      const { transform: [o, s, u], panZoom: l } = e.getState();
      return l ? (await l.setViewport({
        x: n.x ?? o,
        y: n.y ?? s,
        zoom: n.zoom ?? u
      }, i), !0) : !1;
    },
    getViewport: () => {
      const [n, i, o] = e.getState().transform;
      return { x: n, y: i, zoom: o };
    },
    setCenter: async (n, i, o) => e.getState().setCenter(n, i, o),
    fitBounds: async (n, i) => {
      const { width: o, height: s, minZoom: u, maxZoom: l, panZoom: c } = e.getState(), d = Xg(n, o, s, u, l, (i == null ? void 0 : i.padding) ?? 0.1);
      return c ? (await c.setViewport(d, {
        duration: i == null ? void 0 : i.duration,
        ease: i == null ? void 0 : i.ease,
        interpolate: i == null ? void 0 : i.interpolate
      }), !0) : !1;
    },
    screenToFlowPosition: (n, i = {}) => {
      const { transform: o, snapGrid: s, snapToGrid: u, domNode: l } = e.getState();
      if (!l)
        return n;
      const { x: c, y: d } = l.getBoundingClientRect(), h = {
        x: n.x - c,
        y: n.y - d
      }, p = i.snapGrid ?? s, m = i.snapToGrid ?? u;
      return Hs(h, o, m, p);
    },
    flowToScreenPosition: (n) => {
      const { transform: i, domNode: o } = e.getState();
      if (!o)
        return n;
      const { x: s, y: u } = o.getBoundingClientRect(), l = Ao(n, i);
      return {
        x: l.x + s,
        y: l.y + u
      };
    }
  }), []);
};
function ZC(e, n) {
  const i = [], o = /* @__PURE__ */ new Map(), s = [];
  for (const u of e)
    if (u.type === "add") {
      s.push(u);
      continue;
    } else if (u.type === "remove" || u.type === "replace")
      o.set(u.id, [u]);
    else {
      const l = o.get(u.id);
      l ? l.push(u) : o.set(u.id, [u]);
    }
  for (const u of n) {
    const l = o.get(u.id);
    if (!l) {
      i.push(u);
      continue;
    }
    if (l[0].type === "remove")
      continue;
    if (l[0].type === "replace") {
      i.push({ ...l[0].item });
      continue;
    }
    const c = { ...u };
    for (const d of l)
      jP(d, c);
    i.push(c);
  }
  return s.length && s.forEach((u) => {
    u.index !== void 0 ? i.splice(u.index, 0, { ...u.item }) : i.push({ ...u.item });
  }), i;
}
function jP(e, n) {
  switch (e.type) {
    case "select": {
      n.selected = e.selected;
      break;
    }
    case "position": {
      typeof e.position < "u" && (n.position = e.position), typeof e.dragging < "u" && (n.dragging = e.dragging);
      break;
    }
    case "dimensions": {
      typeof e.dimensions < "u" && (n.measured = {
        ...e.dimensions
      }, e.setAttributes && ((e.setAttributes === !0 || e.setAttributes === "width") && (n.width = e.dimensions.width), (e.setAttributes === !0 || e.setAttributes === "height") && (n.height = e.dimensions.height))), typeof e.resizing == "boolean" && (n.resizing = e.resizing);
      break;
    }
  }
}
function JC(e, n) {
  return ZC(e, n);
}
function RP(e, n) {
  return ZC(e, n);
}
function qi(e, n) {
  return {
    id: e,
    type: "select",
    selected: n
  };
}
function So(e, n = /* @__PURE__ */ new Set()) {
  const i = [];
  for (const [o, s] of e) {
    const u = n.has(o);
    !(s.selected === void 0 && !u) && s.selected !== u && i.push(qi(s.id, u));
  }
  return i;
}
function F_({ items: e = [], lookup: n }) {
  var s;
  const i = [], o = new Map(e.map((u) => [u.id, u]));
  for (const [u, l] of e.entries()) {
    const c = n.get(l.id), d = ((s = c == null ? void 0 : c.internals) == null ? void 0 : s.userNode) ?? c;
    d !== void 0 && d !== l && i.push({ id: l.id, item: l, type: "replace" }), d === void 0 && i.push({ item: l, type: "add", index: u });
  }
  for (const [u] of n)
    o.get(u) === void 0 && i.push({ id: u, type: "remove" });
  return i;
}
function B_(e) {
  return {
    id: e.id,
    type: "remove"
  };
}
const MP = CC();
function TP(e, n, i = {}) {
  return hI(e, n, {
    ...i,
    onError: i.onError ?? MP
  });
}
const H_ = (e) => ZT(e), IP = (e) => xC(e);
function eN(e) {
  return K.forwardRef(e);
}
const tN = typeof window < "u" ? K.useLayoutEffect : K.useEffect;
function V_(e) {
  const [n, i] = K.useState(BigInt(0)), [o] = K.useState(() => PP(() => i((s) => s + BigInt(1))));
  return tN(() => {
    const s = o.get();
    s.length && (e(s), o.reset());
  }, [n]), o;
}
function PP(e) {
  let n = [];
  return {
    get: () => n,
    reset: () => {
      n = [];
    },
    push: (i) => {
      n.push(i), e();
    }
  };
}
const nN = K.createContext(null);
function AP({ children: e }) {
  const n = St(), i = K.useCallback((c) => {
    const { nodes: d = [], setNodes: h, hasDefaultNodes: p, onNodesChange: m, nodeLookup: g, fitViewQueued: y, onNodesChangeMiddlewareMap: w } = n.getState();
    let C = d;
    for (const S of c)
      C = typeof S == "function" ? S(C) : S;
    let b = F_({
      items: C,
      lookup: g
    });
    for (const S of w.values())
      b = S(b);
    p && h(C), b.length > 0 ? m == null || m(b) : y && window.requestAnimationFrame(() => {
      const { fitViewQueued: S, nodes: N, setNodes: E } = n.getState();
      S && E(N);
    });
  }, []), o = V_(i), s = K.useCallback((c) => {
    const { edges: d = [], setEdges: h, hasDefaultEdges: p, onEdgesChange: m, edgeLookup: g } = n.getState();
    let y = d;
    for (const w of c)
      y = typeof w == "function" ? w(y) : w;
    p ? h(y) : m && m(F_({
      items: y,
      lookup: g
    }));
  }, []), u = V_(s), l = K.useMemo(() => ({ nodeQueue: o, edgeQueue: u }), []);
  return _.jsx(nN.Provider, { value: l, children: e });
}
function LP() {
  const e = K.useContext(nN);
  if (!e)
    throw new Error("useBatchContext must be used within a BatchProvider");
  return e;
}
const qP = (e) => !!e.panZoom;
function $u() {
  const e = kP(), n = St(), i = LP(), o = Qe(qP), s = K.useMemo(() => {
    const u = (m) => n.getState().nodeLookup.get(m), l = (m) => {
      i.nodeQueue.push(m);
    }, c = (m) => {
      i.edgeQueue.push(m);
    }, d = (m) => {
      var S, N;
      const { nodeLookup: g, nodeOrigin: y } = n.getState(), w = H_(m) ? m : g.get(m.id), C = w.parentId ? kC(w.position, w.measured, w.parentId, g, y) : w.position, b = {
        ...w,
        position: C,
        width: ((S = w.measured) == null ? void 0 : S.width) ?? w.width,
        height: ((N = w.measured) == null ? void 0 : N.height) ?? w.height
      };
      return As(b, w.parentId ? void 0 : y);
    }, h = (m, g, y = { replace: !1 }) => {
      l((w) => w.map((C) => {
        if (C.id === m) {
          const b = typeof g == "function" ? g(C) : g;
          return y.replace && H_(b) ? b : { ...C, ...b };
        }
        return C;
      }));
    }, p = (m, g, y = { replace: !1 }) => {
      c((w) => w.map((C) => {
        if (C.id === m) {
          const b = typeof g == "function" ? g(C) : g;
          return y.replace && IP(b) ? b : { ...C, ...b };
        }
        return C;
      }));
    };
    return {
      getNodes: () => n.getState().nodes.map((m) => ({ ...m })),
      getNode: (m) => {
        var g;
        return (g = u(m)) == null ? void 0 : g.internals.userNode;
      },
      getInternalNode: u,
      getEdges: () => {
        const { edges: m = [] } = n.getState();
        return m.map((g) => ({ ...g }));
      },
      getEdge: (m) => n.getState().edgeLookup.get(m),
      setNodes: l,
      setEdges: c,
      addNodes: (m) => {
        const g = Array.isArray(m) ? m : [m];
        i.nodeQueue.push((y) => [...y, ...g]);
      },
      addEdges: (m) => {
        const g = Array.isArray(m) ? m : [m];
        i.edgeQueue.push((y) => [...y, ...g]);
      },
      toObject: () => {
        const { nodes: m = [], edges: g = [], transform: y } = n.getState(), [w, C, b] = y;
        return {
          nodes: m.map((S) => ({ ...S })),
          edges: g.map((S) => ({ ...S })),
          viewport: {
            x: w,
            y: C,
            zoom: b
          }
        };
      },
      deleteElements: async ({ nodes: m = [], edges: g = [] }) => {
        const { nodes: y, edges: w, onNodesDelete: C, onEdgesDelete: b, triggerNodeChanges: S, triggerEdgeChanges: N, onDelete: E, onBeforeDelete: k } = n.getState(), { nodes: R, edges: M } = await rI({
          nodesToRemove: m,
          edgesToRemove: g,
          nodes: y,
          edges: w,
          onBeforeDelete: k
        }), I = M.length > 0, q = R.length > 0;
        if (I) {
          const A = M.map(B_);
          b == null || b(M), N(A);
        }
        if (q) {
          const A = R.map(B_);
          C == null || C(R), S(A);
        }
        return (q || I) && (E == null || E({ nodes: R, edges: M })), { deletedNodes: R, deletedEdges: M };
      },
      /**
       * Partial is defined as "the 2 nodes/areas are intersecting partially".
       * If a is contained in b or b is contained in a, they are both
       * considered fully intersecting.
       */
      getIntersectingNodes: (m, g = !0, y) => {
        const w = p_(m), C = w ? m : d(m), b = y !== void 0;
        if (!C)
          return [];
        const { nodeOrigin: S } = n.getState();
        return (y || n.getState().nodes).filter((N) => {
          const E = n.getState().nodeLookup.get(N.id);
          if (E && !w && (N.id === m.id || !E.internals.positionAbsolute))
            return !1;
          const k = As(b ? N : E, S), R = bu(k, C);
          return g && R > 0 || R >= k.width * k.height || R >= C.width * C.height;
        });
      },
      isNodeIntersecting: (m, g, y = !0) => {
        const C = p_(m) ? m : d(m);
        if (!C)
          return !1;
        const b = bu(C, g);
        return y && b > 0 || b >= g.width * g.height || b >= C.width * C.height;
      },
      updateNode: h,
      updateNodeData: (m, g, y = { replace: !1 }) => {
        h(m, (w) => {
          const C = typeof g == "function" ? g(w) : g;
          return y.replace ? { ...w, data: C } : { ...w, data: { ...w.data, ...C } };
        }, y);
      },
      updateEdge: p,
      updateEdgeData: (m, g, y = { replace: !1 }) => {
        p(m, (w) => {
          const C = typeof g == "function" ? g(w) : g;
          return y.replace ? { ...w, data: C } : { ...w, data: { ...w.data, ...C } };
        }, y);
      },
      getNodesBounds: (m) => {
        const { nodeLookup: g, nodeOrigin: y } = n.getState();
        return JT(m, { nodeLookup: g, nodeOrigin: y });
      },
      getHandleConnections: ({ type: m, id: g, nodeId: y }) => {
        var w;
        return Array.from(((w = n.getState().connectionLookup.get(`${y}-${m}${g ? `-${g}` : ""}`)) == null ? void 0 : w.values()) ?? []);
      },
      getNodeConnections: ({ type: m, handleId: g, nodeId: y }) => {
        var w;
        return Array.from(((w = n.getState().connectionLookup.get(`${y}${m ? g ? `-${m}-${g}` : `-${m}` : ""}`)) == null ? void 0 : w.values()) ?? []);
      },
      fitView: async (m) => {
        const g = n.getState().fitViewResolver ?? sI();
        return n.setState({ fitViewQueued: !0, fitViewOptions: m, fitViewResolver: g }), i.nodeQueue.push((y) => [...y]), g.promise;
      }
    };
  }, []);
  return K.useMemo(() => ({
    ...s,
    ...e,
    viewportInitialized: o
  }), [o]);
}
const U_ = (e) => e.selected, OP = typeof window < "u" ? window : void 0;
function $P({ deleteKeyCode: e, multiSelectionKeyCode: n }) {
  const i = St(), { deleteElements: o } = $u(), s = qs(e, { actInsideInputWithModifier: !1 }), u = qs(n, { target: OP });
  K.useEffect(() => {
    if (s) {
      const { edges: l, nodes: c } = i.getState();
      o({ nodes: c.filter(U_), edges: l.filter(U_) }), i.setState({ nodesSelectionActive: !1 });
    }
  }, [s]), K.useEffect(() => {
    i.setState({ multiSelectionActive: u });
  }, [u]);
}
function DP(e) {
  const n = St();
  K.useEffect(() => {
    const i = () => {
      var s, u, l, c;
      if (!e.current || !(((u = (s = e.current).checkVisibility) == null ? void 0 : u.call(s)) ?? !0))
        return !1;
      const o = Kg(e.current);
      (o.height === 0 || o.width === 0) && ((c = (l = n.getState()).onError) == null || c.call(l, "004", hr.error004())), n.setState({ width: o.width || 500, height: o.height || 500 });
    };
    if (e.current) {
      i(), window.addEventListener("resize", i);
      const o = new ResizeObserver(() => i());
      return o.observe(e.current), () => {
        window.removeEventListener("resize", i), o.disconnect();
      };
    }
  }, []);
}
const Du = {
  position: "absolute",
  width: "100%",
  height: "100%",
  top: 0,
  left: 0
}, zP = (e) => ({
  userSelectionActive: e.userSelectionActive,
  lib: e.lib,
  connectionInProgress: e.connection.inProgress
});
function FP({ onPaneContextMenu: e, zoomOnScroll: n = !0, zoomOnPinch: i = !0, panOnScroll: o = !1, panActivationKeyPressed: s, panOnScrollSpeed: u = 0.5, panOnScrollMode: l = zi.Free, zoomOnDoubleClick: c = !0, panOnDrag: d = !0, defaultViewport: h, translateExtent: p, minZoom: m, maxZoom: g, zoomActivationKeyCode: y, preventScrolling: w = !0, children: C, noWheelClassName: b, noPanClassName: S, onViewportChange: N, isControlledViewport: E, paneClickDistance: k, selectionOnDrag: R }) {
  const M = St(), I = K.useRef(null), { userSelectionActive: q, lib: A, connectionInProgress: G } = Qe(zP, Tt), z = qs(y), ee = K.useRef();
  DP(I);
  const B = K.useCallback((T) => {
    N == null || N({ x: T[0], y: T[1], zoom: T[2] }), E || M.setState({ transform: T });
  }, [N, E]);
  return K.useEffect(() => {
    if (I.current) {
      ee.current = VI({
        domNode: I.current,
        minZoom: m,
        maxZoom: g,
        translateExtent: p,
        viewport: h,
        onDraggingChange: (J) => M.setState((D) => D.paneDragging === J ? D : { paneDragging: J }),
        onPanZoomStart: (J, D) => {
          const { onViewportChangeStart: F, onMoveStart: X } = M.getState();
          X == null || X(J, D), F == null || F(D);
        },
        onPanZoom: (J, D) => {
          const { onViewportChange: F, onMove: X } = M.getState();
          X == null || X(J, D), F == null || F(D);
        },
        onPanZoomEnd: (J, D) => {
          const { onViewportChangeEnd: F, onMoveEnd: X } = M.getState();
          X == null || X(J, D), F == null || F(D);
        }
      });
      const { x: T, y: H, zoom: W } = ee.current.getViewport();
      return M.setState({
        panZoom: ee.current,
        transform: [T, H, W],
        domNode: I.current.closest(".react-flow")
      }), () => {
        var J;
        (J = ee.current) == null || J.destroy();
      };
    }
  }, []), K.useEffect(() => {
    var T;
    (T = ee.current) == null || T.update({
      onPaneContextMenu: e,
      zoomOnScroll: n,
      zoomOnPinch: i,
      panOnScroll: o,
      panActivationKeyPressed: s,
      panOnScrollSpeed: u,
      panOnScrollMode: l,
      zoomOnDoubleClick: c,
      panOnDrag: d,
      zoomActivationKeyPressed: z,
      preventScrolling: w,
      noPanClassName: S,
      userSelectionActive: q,
      noWheelClassName: b,
      lib: A,
      onTransformChange: B,
      connectionInProgress: G,
      selectionOnDrag: R,
      paneClickDistance: k
    });
  }, [
    e,
    n,
    i,
    o,
    s,
    u,
    l,
    c,
    d,
    z,
    w,
    S,
    q,
    b,
    A,
    B,
    G,
    R,
    k
  ]), _.jsx("div", { className: "react-flow__renderer", ref: I, style: Du, children: C });
}
const BP = (e) => ({
  userSelectionActive: e.userSelectionActive,
  userSelectionRect: e.userSelectionRect
});
function HP() {
  const { userSelectionActive: e, userSelectionRect: n } = Qe(BP, Tt);
  return e && n ? _.jsx("div", { className: "react-flow__selection react-flow__container", style: {
    width: n.width,
    height: n.height,
    transform: `translate(${n.x}px, ${n.y}px)`
  } }) : null;
}
const Zc = (e, n) => (i) => {
  i.target === n.current && (e == null || e(i));
}, VP = (e) => ({
  userSelectionActive: e.userSelectionActive,
  elementsSelectable: e.elementsSelectable,
  dragging: e.paneDragging,
  panBy: e.panBy,
  autoPanSpeed: e.autoPanSpeed
});
function UP({ isSelecting: e, selectionKeyPressed: n, selectionMode: i = Ps.Full, panOnDrag: o, autoPanOnSelection: s, paneClickDistance: u, selectionOnDrag: l, onSelectionStart: c, onSelectionEnd: d, onPaneClick: h, onPaneContextMenu: p, onPaneScroll: m, onPaneMouseEnter: g, onPaneMouseMove: y, onPaneMouseLeave: w, children: C }) {
  const b = K.useRef(0), S = St(), { userSelectionActive: N, elementsSelectable: E, dragging: k, panBy: R, autoPanSpeed: M } = Qe(VP, Tt), I = E && (e || N), q = K.useRef(null), A = K.useRef(), G = K.useRef(/* @__PURE__ */ new Set()), z = K.useRef(/* @__PURE__ */ new Set()), ee = K.useRef(!1), B = K.useRef(!1), T = K.useRef({ x: 0, y: 0 }), H = K.useRef(!1), W = (Y) => {
    if (B.current || ee.current || S.getState().connection.inProgress) {
      B.current = !1, ee.current = !1;
      return;
    }
    const { connectionClickStartHandle: le, connection: ne, onClickConnectEnd: de, resetSelectedElements: we } = S.getState();
    if (le) {
      const ve = structuredClone(ne);
      delete ve.inProgress, ve.toPosition = ve.toHandle ? ve.toHandle.position : null, de == null || de(Y.nativeEvent, ve), S.setState({ connectionClickStartHandle: null });
    }
    h == null || h(Y), we(), S.setState({ nodesSelectionActive: !1 });
  }, J = (Y) => {
    if (Array.isArray(o) && (o != null && o.includes(2))) {
      Y.preventDefault();
      return;
    }
    p == null || p(Y);
  }, D = m ? (Y) => m(Y) : void 0, F = (Y) => {
    B.current && (Y.stopPropagation(), B.current = !1);
  }, X = (Y) => {
    var Ne, ft;
    if (Y.pointerType === "touch" && o !== !1 && !n)
      return;
    const { domNode: le, transform: ne } = S.getState();
    if (A.current = le == null ? void 0 : le.getBoundingClientRect(), !A.current)
      return;
    const de = Y.target === q.current;
    if (!de && !!Y.target.closest(".nokey") || !e || !(l && de || n) || Y.button !== 0 || !Y.isPrimary)
      return;
    (ft = (Ne = Y.target) == null ? void 0 : Ne.setPointerCapture) == null || ft.call(Ne, Y.pointerId), B.current = !1;
    const { x: Ce, y: be } = dr(Y.nativeEvent, A.current), ze = Hs({ x: Ce, y: be }, ne);
    S.setState({
      userSelectionRect: {
        width: 0,
        height: 0,
        startX: ze.x,
        startY: ze.y,
        x: Ce,
        y: be
      }
    }), de || (Y.stopPropagation(), Y.preventDefault());
  };
  function P(Y, le) {
    const { userSelectionRect: ne } = S.getState();
    if (!ne)
      return;
    const { transform: de, nodeLookup: we, edgeLookup: ve, connectionLookup: Ce, triggerNodeChanges: be, triggerEdgeChanges: ze, defaultEdgeOptions: Ne } = S.getState(), ft = { x: ne.startX, y: ne.startY }, { x: gt, y: Ve } = Ao(ft, de), et = {
      startX: ft.x,
      startY: ft.y,
      x: Y < gt ? Y : gt,
      y: le < Ve ? le : Ve,
      width: Math.abs(Y - gt),
      height: Math.abs(le - Ve)
    }, ut = G.current, Ze = z.current;
    G.current = new Set(Wg(we, et, de, i === Ps.Partial, !0).map((it) => it.id)), z.current = /* @__PURE__ */ new Set();
    const tt = (Ne == null ? void 0 : Ne.selectable) ?? !0;
    for (const it of G.current) {
      const Et = Ce.get(it);
      if (Et)
        for (const { edgeId: Ct } of Et.values()) {
          const lt = ve.get(Ct);
          lt && (lt.selectable ?? tt) && z.current.add(Ct);
        }
    }
    if (!m_(ut, G.current)) {
      const it = So(we, G.current);
      be(it);
    }
    if (!m_(Ze, z.current)) {
      const it = So(ve, z.current);
      ze(it);
    }
    S.setState({
      userSelectionRect: et,
      userSelectionActive: !0,
      nodesSelectionActive: !1
    });
  }
  function U() {
    if (!s || !A.current)
      return;
    const [Y, le] = Yg(T.current, A.current, M);
    R({ x: Y, y: le }).then((ne) => {
      if (!B.current || !ne) {
        b.current = requestAnimationFrame(U);
        return;
      }
      const { x: de, y: we } = T.current;
      P(de, we), b.current = requestAnimationFrame(U);
    });
  }
  const fe = () => {
    cancelAnimationFrame(b.current), b.current = 0, H.current = !1;
  };
  K.useEffect(() => () => fe(), []);
  const $ = (Y) => {
    const { userSelectionRect: le, transform: ne, resetSelectedElements: de } = S.getState();
    if (!A.current || !le)
      return;
    const { x: we, y: ve } = dr(Y.nativeEvent, A.current);
    T.current = { x: we, y: ve };
    const Ce = Ao({ x: le.startX, y: le.startY }, ne);
    if (!B.current) {
      const be = n ? 0 : u;
      if (Math.hypot(we - Ce.x, ve - Ce.y) <= be)
        return;
      de(), c == null || c(Y);
    }
    B.current = !0, H.current || (U(), H.current = !0), P(we, ve);
  }, Z = (Y) => {
    var le, ne;
    if (!I) {
      Y.target === q.current && S.getState().connection.inProgress && (ee.current = !0);
      return;
    }
    Y.button === 0 && ((ne = (le = Y.target) == null ? void 0 : le.releasePointerCapture) == null || ne.call(le, Y.pointerId), !N && Y.target === q.current && S.getState().userSelectionRect && (W == null || W(Y)), S.setState({
      userSelectionActive: !1,
      userSelectionRect: null
    }), B.current && (d == null || d(Y), S.setState({
      nodesSelectionActive: G.current.size > 0
    })), fe());
  }, te = (Y) => {
    var le, ne;
    (ne = (le = Y.target) == null ? void 0 : le.releasePointerCapture) == null || ne.call(le, Y.pointerId), fe();
  }, se = o === !0 || Array.isArray(o) && o.includes(0);
  return _.jsxs("div", { className: $t(["react-flow__pane", { draggable: se, dragging: k, selection: e }]), onClick: I ? void 0 : Zc(W, q), onContextMenu: Zc(J, q), onWheel: Zc(D, q), onPointerEnter: I ? void 0 : g, onPointerMove: I ? $ : y, onPointerUp: Z, onPointerCancel: I ? te : void 0, onPointerDownCapture: I ? X : void 0, onClickCapture: I ? F : void 0, onPointerLeave: w, ref: q, style: Du, children: [C, _.jsx(HP, {})] });
}
function Tg({ id: e, store: n, unselect: i = !1, nodeRef: o }) {
  const { addSelectedNodes: s, unselectNodesAndEdges: u, multiSelectionActive: l, nodeLookup: c, onError: d } = n.getState(), h = c.get(e);
  if (!h) {
    d == null || d("012", hr.error012(e));
    return;
  }
  n.setState({ nodesSelectionActive: !1 }), h.selected ? (i || h.selected && l) && (u({ nodes: [h], edges: [] }), requestAnimationFrame(() => {
    var p;
    return (p = o == null ? void 0 : o.current) == null ? void 0 : p.blur();
  })) : s([e]);
}
function rN({ nodeRef: e, disabled: n = !1, noDragClassName: i, handleSelector: o, nodeId: s, isSelectable: u, nodeClickDistance: l }) {
  const c = St(), [d, h] = K.useState(!1), p = K.useRef();
  return K.useEffect(() => {
    if (!n)
      return p.current = MI({
        getStoreItems: () => c.getState(),
        onNodeMouseDown: (m) => {
          Tg({
            id: m,
            store: c,
            nodeRef: e
          });
        },
        onDragStart: () => {
          h(!0);
        },
        onDragStop: () => {
          h(!1);
        }
      }), () => {
        var m;
        (m = p.current) == null || m.destroy(), p.current = void 0;
      };
  }, [n, c, e]), K.useEffect(() => {
    n || !e.current || !p.current || p.current.update({
      noDragClassName: i,
      handleSelector: o,
      domNode: e.current,
      isSelectable: u,
      nodeId: s,
      nodeClickDistance: l
    });
  }, [i, o, n, u, e, s, l]), d;
}
const GP = (e) => (n) => n.selected && (n.draggable || e && typeof n.draggable > "u");
function iN() {
  const e = St();
  return K.useCallback((i) => {
    const { nodeExtent: o, snapToGrid: s, snapGrid: u, nodesDraggable: l, onError: c, updateNodePositions: d, nodeLookup: h, nodeOrigin: p } = e.getState(), m = /* @__PURE__ */ new Map(), g = GP(l), y = s ? u[0] : 5, w = s ? u[1] : 5, C = i.direction.x * y * i.factor, b = i.direction.y * w * i.factor;
    for (const [, S] of h) {
      if (!g(S))
        continue;
      let N = {
        x: S.internals.positionAbsolute.x + C,
        y: S.internals.positionAbsolute.y + b
      };
      s && (N = Bs(N, u));
      const { position: E, positionAbsolute: k } = wC({
        nodeId: S.id,
        nextPosition: N,
        nodeLookup: h,
        nodeExtent: o,
        nodeOrigin: p,
        onError: c
      });
      S.position = E, S.internals.positionAbsolute = k, m.set(S.id, S);
    }
    d(m);
  }, []);
}
const nv = K.createContext(null), WP = nv.Provider;
nv.Consumer;
const oN = () => K.useContext(nv), YP = (e) => ({
  connectOnClick: e.connectOnClick,
  noPanClassName: e.noPanClassName,
  rfId: e.rfId
}), sN = K.createContext(null);
function XP({ children: e }) {
  const n = Qe(YP, Tt);
  return _.jsx(sN.Provider, { value: n, children: e });
}
function KP() {
  const e = K.useContext(sN);
  if (!e)
    throw new Error("useHandleConfig must be used within a HandleConfigProvider");
  return e;
}
const QP = {
  connectingFrom: !1,
  connectingTo: !1,
  clickConnecting: !1,
  isPossibleEndHandle: !0,
  connectionInProcess: !1,
  clickConnectionInProcess: !1,
  valid: !1
}, ZP = (e, n, i) => (o) => {
  const { connectionClickStartHandle: s, connectionMode: u, connection: l } = o, { fromHandle: c, toHandle: d, isValid: h } = l;
  if (!c && !s)
    return QP;
  const p = (d == null ? void 0 : d.nodeId) === e && (d == null ? void 0 : d.id) === n && (d == null ? void 0 : d.type) === i;
  return {
    connectingFrom: (c == null ? void 0 : c.nodeId) === e && (c == null ? void 0 : c.id) === n && (c == null ? void 0 : c.type) === i,
    connectingTo: p,
    clickConnecting: (s == null ? void 0 : s.nodeId) === e && (s == null ? void 0 : s.id) === n && (s == null ? void 0 : s.type) === i,
    isPossibleEndHandle: u === Io.Strict ? (c == null ? void 0 : c.type) !== i : e !== (c == null ? void 0 : c.nodeId) || n !== (c == null ? void 0 : c.id),
    connectionInProcess: !!c,
    clickConnectionInProcess: !!s,
    valid: p && h
  };
};
function JP({ type: e = "source", position: n = ke.Top, isValidConnection: i, isConnectable: o = !0, isConnectableStart: s = !0, isConnectableEnd: u = !0, id: l, onConnect: c, children: d, className: h, onMouseDown: p, onTouchStart: m, ...g }, y) {
  var H, W;
  const w = l || null, C = e === "target", b = St(), S = oN(), { connectOnClick: N, noPanClassName: E, rfId: k } = KP(), { connectingFrom: R, connectingTo: M, clickConnecting: I, isPossibleEndHandle: q, connectionInProcess: A, clickConnectionInProcess: G, valid: z } = Qe(ZP(S, w, e), Tt);
  S || (W = (H = b.getState()).onError) == null || W.call(H, "010", hr.error010());
  const ee = (J) => {
    const { defaultEdgeOptions: D, onConnect: F, hasDefaultEdges: X } = b.getState(), P = {
      ...D,
      ...J
    };
    if (X) {
      const { edges: U, setEdges: fe, onError: $ } = b.getState();
      fe(TP(P, U, { onError: $ }));
    }
    F == null || F(P), c == null || c(P);
  }, B = (J) => {
    if (!S)
      return;
    const D = TC(J.nativeEvent);
    if (s && (D && J.button === 0 || !D)) {
      const F = b.getState();
      Mg.onPointerDown(J.nativeEvent, {
        handleDomNode: J.currentTarget,
        autoPanOnConnect: F.autoPanOnConnect,
        connectionMode: F.connectionMode,
        connectionRadius: F.connectionRadius,
        domNode: F.domNode,
        nodeLookup: F.nodeLookup,
        lib: F.lib,
        isTarget: C,
        handleId: w,
        nodeId: S,
        flowId: F.rfId,
        panBy: F.panBy,
        cancelConnection: F.cancelConnection,
        onConnectStart: F.onConnectStart,
        onConnectEnd: (...X) => {
          var P, U;
          return (U = (P = b.getState()).onConnectEnd) == null ? void 0 : U.call(P, ...X);
        },
        updateConnection: F.updateConnection,
        onConnect: ee,
        isValidConnection: i || ((...X) => {
          var P, U;
          return ((U = (P = b.getState()).isValidConnection) == null ? void 0 : U.call(P, ...X)) ?? !0;
        }),
        getTransform: () => b.getState().transform,
        getFromHandle: () => b.getState().connection.fromHandle,
        autoPanSpeed: F.autoPanSpeed,
        dragThreshold: F.connectionDragThreshold
      });
    }
    D ? p == null || p(J) : m == null || m(J);
  }, T = (J) => {
    const { onClickConnectStart: D, onClickConnectEnd: F, connectionClickStartHandle: X, connectionMode: P, isValidConnection: U, lib: fe, rfId: $, nodeLookup: Z, connection: te } = b.getState();
    if (!S || !X && !s)
      return;
    if (!X) {
      D == null || D(J.nativeEvent, { nodeId: S, handleId: w, handleType: e }), b.setState({ connectionClickStartHandle: { nodeId: S, type: e, id: w } });
      return;
    }
    const se = RC(J.target), Y = i || U, { connection: le, isValid: ne } = Mg.isValid(J.nativeEvent, {
      handle: {
        nodeId: S,
        id: w,
        type: e
      },
      connectionMode: P,
      fromNodeId: X.nodeId,
      fromHandleId: X.id || null,
      fromType: X.type,
      isValidConnection: Y,
      flowId: $,
      doc: se,
      lib: fe,
      nodeLookup: Z
    });
    ne && le && ee(le);
    const de = structuredClone(te);
    delete de.inProgress, de.toPosition = de.toHandle ? de.toHandle.position : null, F == null || F(J, de), b.setState({ connectionClickStartHandle: null });
  };
  return _.jsx("div", { "data-handleid": w, "data-nodeid": S, "data-handlepos": n, "data-id": `${k}-${S}-${w}-${e}`, className: $t([
    "react-flow__handle",
    `react-flow__handle-${n}`,
    "nodrag",
    E,
    h,
    {
      source: !C,
      target: C,
      connectable: o,
      connectablestart: s,
      connectableend: u,
      clickconnecting: I,
      connectingfrom: R,
      connectingto: M,
      valid: z,
      /*
       * shows where you can start a connection from
       * and where you can end it while connecting
       */
      connectionindicator: o && (!A || q) && (A || G ? u : s)
    }
  ]), onMouseDown: B, onTouchStart: B, onClick: N ? T : void 0, ref: y, ...g, children: d });
}
const Ot = K.memo(eN(JP));
function eA({ data: e, isConnectable: n, sourcePosition: i = ke.Bottom }) {
  return _.jsxs(_.Fragment, { children: [e == null ? void 0 : e.label, _.jsx(Ot, { type: "source", position: i, isConnectable: n })] });
}
function tA({ data: e, isConnectable: n, targetPosition: i = ke.Top, sourcePosition: o = ke.Bottom }) {
  return _.jsxs(_.Fragment, { children: [_.jsx(Ot, { type: "target", position: i, isConnectable: n }), e == null ? void 0 : e.label, _.jsx(Ot, { type: "source", position: o, isConnectable: n })] });
}
function nA() {
  return null;
}
function rA({ data: e, isConnectable: n, targetPosition: i = ke.Top }) {
  return _.jsxs(_.Fragment, { children: [_.jsx(Ot, { type: "target", position: i, isConnectable: n }), e == null ? void 0 : e.label] });
}
const Eu = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 }
}, G_ = {
  input: eA,
  default: tA,
  output: rA,
  group: nA
};
function iA(e) {
  var n, i, o, s;
  return e.internals.handleBounds === void 0 ? {
    width: e.width ?? e.initialWidth ?? ((n = e.style) == null ? void 0 : n.width),
    height: e.height ?? e.initialHeight ?? ((i = e.style) == null ? void 0 : i.height)
  } : {
    width: e.width ?? ((o = e.style) == null ? void 0 : o.width),
    height: e.height ?? ((s = e.style) == null ? void 0 : s.height)
  };
}
const oA = (e) => {
  const { width: n, height: i, x: o, y: s } = Fs(e.nodeLookup, {
    filter: (u) => !!u.selected
  });
  return {
    width: fr(n) ? n : null,
    height: fr(i) ? i : null,
    userSelectionActive: e.userSelectionActive,
    transformString: `translate(${e.transform[0]}px,${e.transform[1]}px) scale(${e.transform[2]}) translate(${o}px,${s}px)`
  };
};
function sA({ onSelectionContextMenu: e, noPanClassName: n, disableKeyboardA11y: i }) {
  const o = St(), { width: s, height: u, transformString: l, userSelectionActive: c } = Qe(oA, Tt), d = iN(), h = K.useRef(null);
  K.useEffect(() => {
    var y;
    i || (y = h.current) == null || y.focus({
      preventScroll: !0
    });
  }, [i]);
  const p = !c && s !== null && u !== null;
  if (rN({
    nodeRef: h,
    disabled: !p
  }), !p)
    return null;
  const m = e ? (y) => {
    const w = o.getState().nodes.filter((C) => C.selected);
    e(y, w);
  } : void 0, g = (y) => {
    Object.prototype.hasOwnProperty.call(Eu, y.key) && (y.preventDefault(), d({
      direction: Eu[y.key],
      factor: y.shiftKey ? 4 : 1
    }));
  };
  return _.jsx("div", { className: $t(["react-flow__nodesselection", "react-flow__container", n]), style: {
    transform: l
  }, children: _.jsx("div", { ref: h, className: "react-flow__nodesselection-rect", onContextMenu: m, tabIndex: i ? void 0 : -1, onKeyDown: i ? void 0 : g, style: {
    width: s,
    height: u
  } }) });
}
const W_ = typeof window < "u" ? window : void 0, aA = (e) => ({ nodesSelectionActive: e.nodesSelectionActive, userSelectionActive: e.userSelectionActive });
function aN({ children: e, onPaneClick: n, onPaneMouseEnter: i, onPaneMouseMove: o, onPaneMouseLeave: s, onPaneContextMenu: u, onPaneScroll: l, paneClickDistance: c, deleteKeyCode: d, selectionKeyCode: h, selectionOnDrag: p, selectionMode: m, onSelectionStart: g, onSelectionEnd: y, multiSelectionKeyCode: w, panActivationKeyCode: C, zoomActivationKeyCode: b, elementsSelectable: S, zoomOnScroll: N, zoomOnPinch: E, panOnScroll: k, panOnScrollSpeed: R, panOnScrollMode: M, zoomOnDoubleClick: I, panOnDrag: q, autoPanOnSelection: A, defaultViewport: G, translateExtent: z, minZoom: ee, maxZoom: B, preventScrolling: T, onSelectionContextMenu: H, noWheelClassName: W, noPanClassName: J, disableKeyboardA11y: D, onViewportChange: F, isControlledViewport: X }) {
  const { nodesSelectionActive: P, userSelectionActive: U } = Qe(aA, Tt), fe = qs(h, { target: W_ }), $ = qs(C, { target: W_ }), Z = $ || q, te = $ || k, se = p && Z !== !0, Y = fe || U || se;
  return $P({ deleteKeyCode: d, multiSelectionKeyCode: w }), _.jsx(FP, { onPaneContextMenu: u, elementsSelectable: S, zoomOnScroll: N, zoomOnPinch: E, panOnScroll: te, panActivationKeyPressed: $, panOnScrollSpeed: R, panOnScrollMode: M, zoomOnDoubleClick: I, panOnDrag: !fe && Z, defaultViewport: G, translateExtent: z, minZoom: ee, maxZoom: B, zoomActivationKeyCode: b, preventScrolling: T, noWheelClassName: W, noPanClassName: J, onViewportChange: F, isControlledViewport: X, paneClickDistance: c, selectionOnDrag: se, children: _.jsxs(UP, { onSelectionStart: g, onSelectionEnd: y, onPaneClick: n, onPaneMouseEnter: i, onPaneMouseMove: o, onPaneMouseLeave: s, onPaneContextMenu: u, onPaneScroll: l, panOnDrag: Z, autoPanOnSelection: A, isSelecting: !!Y, selectionMode: m, selectionKeyPressed: fe, paneClickDistance: c, selectionOnDrag: se, children: [e, P && _.jsx(sA, { onSelectionContextMenu: H, noPanClassName: J, disableKeyboardA11y: D })] }) });
}
aN.displayName = "FlowRenderer";
const uA = K.memo(aN), lA = (e) => (n) => e ? Wg(n.nodeLookup, { x: 0, y: 0, width: n.width, height: n.height }, n.transform, !0).map((i) => i.id) : Array.from(n.nodeLookup.keys());
function cA(e) {
  return Qe(K.useCallback(lA(e), [e]), Tt);
}
const fA = (e) => e.updateNodeInternals;
function dA() {
  const e = Qe(fA), [n] = K.useState(() => typeof ResizeObserver > "u" ? null : new ResizeObserver((i) => {
    const o = /* @__PURE__ */ new Map();
    i.forEach((s) => {
      const u = s.target.getAttribute("data-id");
      o.set(u, {
        id: u,
        nodeElement: s.target,
        force: !0
      });
    }), e(o);
  }));
  return K.useEffect(() => () => {
    n == null || n.disconnect();
  }, [n]), n;
}
function hA({ node: e, nodeType: n, hasDimensions: i, resizeObserver: o }) {
  const s = St(), u = K.useRef(null), l = K.useRef(null), c = K.useRef(e.sourcePosition), d = K.useRef(e.targetPosition), h = K.useRef(n), p = i && !!e.internals.handleBounds;
  return K.useEffect(() => {
    u.current && !e.hidden && (!p || l.current !== u.current) && (l.current && (o == null || o.unobserve(l.current)), o == null || o.observe(u.current), l.current = u.current);
  }, [p, e.hidden]), K.useEffect(() => () => {
    l.current && (o == null || o.unobserve(l.current), l.current = null);
  }, []), K.useEffect(() => {
    if (u.current) {
      const m = h.current !== n, g = c.current !== e.sourcePosition, y = d.current !== e.targetPosition;
      (m || g || y) && (h.current = n, c.current = e.sourcePosition, d.current = e.targetPosition, s.getState().updateNodeInternals(/* @__PURE__ */ new Map([[e.id, { id: e.id, nodeElement: u.current, force: !0 }]])));
    }
  }, [e.id, n, e.sourcePosition, e.targetPosition]), u;
}
function pA({ id: e, onClick: n, onMouseEnter: i, onMouseMove: o, onMouseLeave: s, onContextMenu: u, onDoubleClick: l, nodesDraggable: c, elementsSelectable: d, nodesConnectable: h, nodesFocusable: p, resizeObserver: m, noDragClassName: g, noPanClassName: y, disableKeyboardA11y: w, rfId: C, nodeTypes: b, nodeClickDistance: S, onError: N }) {
  const { node: E, internals: k, isParent: R } = Qe((Y) => {
    const le = Y.nodeLookup.get(e), ne = Y.parentLookup.has(e);
    return {
      node: le,
      internals: le.internals,
      isParent: ne
    };
  }, Tt);
  let M = E.type || "default", I = (b == null ? void 0 : b[M]) || G_[M];
  I === void 0 && (N == null || N("003", hr.error003(M)), M = "default", I = (b == null ? void 0 : b.default) || G_.default);
  const q = !!(E.draggable || c && typeof E.draggable > "u"), A = !!(E.selectable || d && typeof E.selectable > "u"), G = !!(E.connectable || h && typeof E.connectable > "u"), z = !!(E.focusable || p && typeof E.focusable > "u"), ee = St(), B = NC(E), T = hA({ node: E, nodeType: M, hasDimensions: B, resizeObserver: m }), H = rN({
    nodeRef: T,
    disabled: E.hidden || !q,
    noDragClassName: g,
    handleSelector: E.dragHandle,
    nodeId: e,
    isSelectable: A,
    nodeClickDistance: S
  }), W = iN();
  if (E.hidden)
    return null;
  const J = gr(E), D = iA(E), F = A || q || n || i || o || s, X = i ? (Y) => i(Y, { ...k.userNode }) : void 0, P = o ? (Y) => o(Y, { ...k.userNode }) : void 0, U = s ? (Y) => s(Y, { ...k.userNode }) : void 0, fe = u ? (Y) => u(Y, { ...k.userNode }) : void 0, $ = l ? (Y) => l(Y, { ...k.userNode }) : void 0, Z = (Y) => {
    const { selectNodesOnDrag: le, nodeDragThreshold: ne } = ee.getState();
    A && (!le || !q || ne > 0) && Tg({
      id: e,
      store: ee,
      nodeRef: T
    }), n && n(Y, { ...k.userNode });
  }, te = (Y) => {
    if (!(MC(Y.nativeEvent) || w)) {
      if (vC.includes(Y.key) && A) {
        const le = Y.key === "Escape";
        Tg({
          id: e,
          store: ee,
          unselect: le,
          nodeRef: T
        });
      } else if (q && E.selected && Object.prototype.hasOwnProperty.call(Eu, Y.key)) {
        Y.preventDefault();
        const { ariaLabelConfig: le } = ee.getState();
        ee.setState({
          ariaLiveMessage: le["node.a11yDescription.ariaLiveMessage"]({
            direction: Y.key.replace("Arrow", "").toLowerCase(),
            x: ~~k.positionAbsolute.x,
            y: ~~k.positionAbsolute.y
          })
        }), W({
          direction: Eu[Y.key],
          factor: Y.shiftKey ? 4 : 1
        });
      }
    }
  }, se = () => {
    var Ce;
    if (w || !((Ce = T.current) != null && Ce.matches(":focus-visible")))
      return;
    const { transform: Y, width: le, height: ne, autoPanOnNodeFocus: de, setCenter: we } = ee.getState();
    if (!de)
      return;
    Wg(/* @__PURE__ */ new Map([[e, E]]), { x: 0, y: 0, width: le, height: ne }, Y, !0).length > 0 || we(E.position.x + J.width / 2, E.position.y + J.height / 2, {
      zoom: Y[2]
    });
  };
  return _.jsx("div", { className: $t([
    "react-flow__node",
    `react-flow__node-${M}`,
    {
      // this is overwritable by passing `nopan` as a class name
      [y]: q
    },
    E.className,
    {
      selected: E.selected,
      selectable: A,
      parent: R,
      draggable: q,
      dragging: H
    }
  ]), ref: T, style: {
    zIndex: k.z,
    transform: `translate(${k.positionAbsolute.x}px,${k.positionAbsolute.y}px)`,
    pointerEvents: F ? "all" : "none",
    visibility: B ? "visible" : "hidden",
    ...E.style,
    ...D
  }, "data-id": e, "data-testid": `rf__node-${e}`, onMouseEnter: X, onMouseMove: P, onMouseLeave: U, onContextMenu: fe, onClick: Z, onDoubleClick: $, onKeyDown: z ? te : void 0, tabIndex: z ? 0 : void 0, onFocus: z ? se : void 0, role: E.ariaRole ?? (z ? "group" : void 0), "aria-roledescription": "node", "aria-describedby": w ? void 0 : `${XC}-${C}`, "aria-label": E.ariaLabel, ...E.domAttributes, children: _.jsx(WP, { value: e, children: _.jsx(I, { id: e, data: E.data, type: M, positionAbsoluteX: k.positionAbsolute.x, positionAbsoluteY: k.positionAbsolute.y, selected: E.selected ?? !1, selectable: A, draggable: q, deletable: E.deletable ?? !0, isConnectable: G, sourcePosition: E.sourcePosition, targetPosition: E.targetPosition, dragging: H, dragHandle: E.dragHandle, zIndex: k.z, parentId: E.parentId, ...J }) }) });
}
var mA = K.memo(pA);
const gA = (e) => ({
  nodesConnectable: e.nodesConnectable,
  nodesFocusable: e.nodesFocusable,
  elementsSelectable: e.elementsSelectable,
  onError: e.onError
});
function uN(e) {
  const { nodesConnectable: n, nodesFocusable: i, elementsSelectable: o, onError: s } = Qe(gA, Tt), u = cA(e.onlyRenderVisibleElements), l = dA();
  return _.jsx("div", { className: "react-flow__nodes", style: Du, children: u.map((c) => (
    /*
     * The split of responsibilities between NodeRenderer and
     * NodeComponentWrapper may appear weird. However, it’s designed to
     * minimize the cost of updates when individual nodes change.
     *
     * For example, when you’re dragging a single node, that node gets
     * updated multiple times per second. If `NodeRenderer` were to update
     * every time, it would have to re-run the `nodes.map()` loop every
     * time. This gets pricey with hundreds of nodes, especially if every
     * loop cycle does more than just rendering a JSX element!
     *
     * As a result of this choice, we took the following implementation
     * decisions:
     * - NodeRenderer subscribes *only* to node IDs – and therefore
     *   rerender *only* when visible nodes are added or removed.
     * - NodeRenderer performs all operations the result of which can be
     *   shared between nodes (such as creating the `ResizeObserver`
     *   instance, or subscribing to `selector`). This means extra prop
     *   drilling into `NodeComponentWrapper`, but it means we need to run
     *   these operations only once – instead of once per node.
     * - Any operations that you’d normally write inside `nodes.map` are
     *   moved into `NodeComponentWrapper`. This ensures they are
     *   memorized – so if `NodeRenderer` *has* to rerender, it only
     *   needs to regenerate the list of nodes, nothing else.
     */
    _.jsx(mA, { id: c, nodeTypes: e.nodeTypes, nodeExtent: e.nodeExtent, onClick: e.onNodeClick, onMouseEnter: e.onNodeMouseEnter, onMouseMove: e.onNodeMouseMove, onMouseLeave: e.onNodeMouseLeave, onContextMenu: e.onNodeContextMenu, onDoubleClick: e.onNodeDoubleClick, noDragClassName: e.noDragClassName, noPanClassName: e.noPanClassName, rfId: e.rfId, disableKeyboardA11y: e.disableKeyboardA11y, resizeObserver: l, nodesDraggable: e.nodesDraggable ?? !0, nodesConnectable: n, nodesFocusable: i, elementsSelectable: o, nodeClickDistance: e.nodeClickDistance, onError: s }, c)
  )) });
}
uN.displayName = "NodeRenderer";
const vA = K.memo(uN);
function yA(e) {
  return Qe(K.useCallback((i) => {
    if (!e)
      return i.edges.map((s) => s.id);
    const o = [];
    if (i.width && i.height)
      for (const s of i.edges) {
        const u = i.nodeLookup.get(s.source), l = i.nodeLookup.get(s.target);
        u && l && cI({
          sourceNode: u,
          targetNode: l,
          width: i.width,
          height: i.height,
          transform: i.transform
        }) && o.push(s.id);
      }
    return o;
  }, [e]), Tt);
}
const _A = ({ color: e = "none", strokeWidth: n = 1 }) => {
  const i = {
    strokeWidth: n,
    ...e && { stroke: e }
  };
  return _.jsx("polyline", { className: "arrow", style: i, strokeLinecap: "round", fill: "none", strokeLinejoin: "round", points: "-5,-4 0,0 -5,4" });
}, xA = ({ color: e = "none", strokeWidth: n = 1 }) => {
  const i = {
    strokeWidth: n,
    ...e && { stroke: e, fill: e }
  };
  return _.jsx("polyline", { className: "arrowclosed", style: i, strokeLinecap: "round", strokeLinejoin: "round", points: "-5,-4 0,0 -5,4 -5,-4" });
}, Y_ = {
  [On.Arrow]: _A,
  [On.ArrowClosed]: xA
};
function wA(e) {
  const n = St();
  return K.useMemo(() => {
    var s, u;
    return Object.prototype.hasOwnProperty.call(Y_, e) ? Y_[e] : ((u = (s = n.getState()).onError) == null || u.call(s, "009", hr.error009(e)), null);
  }, [e]);
}
const bA = ({ id: e, type: n, color: i, width: o = 12.5, height: s = 12.5, markerUnits: u = "strokeWidth", strokeWidth: l, orient: c = "auto-start-reverse" }) => {
  const d = wA(n);
  return d ? _.jsx("marker", { className: "react-flow__arrowhead", id: e, markerWidth: `${o}`, markerHeight: `${s}`, viewBox: "-10 -10 20 20", markerUnits: u, orient: c, refX: "0", refY: "0", children: _.jsx(d, { color: i, strokeWidth: l }) }) : null;
}, lN = ({ defaultColor: e, rfId: n }) => {
  const i = Qe((u) => u.edges), o = Qe((u) => u.defaultEdgeOptions), s = K.useMemo(() => _I(i, {
    id: n,
    defaultColor: e,
    defaultMarkerStart: o == null ? void 0 : o.markerStart,
    defaultMarkerEnd: o == null ? void 0 : o.markerEnd
  }), [i, o, n, e]);
  return s.length ? _.jsx("svg", { className: "react-flow__marker", "aria-hidden": "true", children: _.jsx("defs", { children: s.map((u) => _.jsx(bA, { id: u.id, type: u.type, color: u.color, width: u.width, height: u.height, markerUnits: u.markerUnits, strokeWidth: u.strokeWidth, orient: u.orient }, u.id)) }) }) : null;
};
lN.displayName = "MarkerDefinitions";
var SA = K.memo(lN);
function cN({ x: e, y: n, label: i, labelStyle: o, labelShowBg: s = !0, labelBgStyle: u, labelBgPadding: l = [2, 4], labelBgBorderRadius: c = 2, children: d, className: h, ...p }) {
  const [m, g] = K.useState({ x: 1, y: 0, width: 0, height: 0 }), y = $t(["react-flow__edge-textwrapper", h]), w = K.useRef(null);
  return K.useEffect(() => {
    if (w.current) {
      const C = w.current.getBBox();
      g({
        x: C.x,
        y: C.y,
        width: C.width,
        height: C.height
      });
    }
  }, [i]), i ? _.jsxs("g", { transform: `translate(${e - m.width / 2} ${n - m.height / 2})`, className: y, visibility: m.width ? "visible" : "hidden", ...p, children: [s && _.jsx("rect", { width: m.width + 2 * l[0], x: -l[0], y: -l[1], height: m.height + 2 * l[1], className: "react-flow__edge-textbg", style: u, rx: c, ry: c }), _.jsx("text", { className: "react-flow__edge-text", y: m.height / 2, dy: "0.3em", ref: w, style: o, children: i }), d] }) : null;
}
cN.displayName = "EdgeText";
const EA = K.memo(cN);
function Vs({ path: e, labelX: n, labelY: i, label: o, labelStyle: s, labelShowBg: u, labelBgStyle: l, labelBgPadding: c, labelBgBorderRadius: d, interactionWidth: h = 20, ...p }) {
  return _.jsxs(_.Fragment, { children: [_.jsx("path", { ...p, d: e, fill: "none", className: $t(["react-flow__edge-path", p.className]) }), h ? _.jsx("path", { d: e, fill: "none", strokeOpacity: 0, strokeWidth: h, className: "react-flow__edge-interaction" }) : null, o && fr(n) && fr(i) ? _.jsx(EA, { x: n, y: i, label: o, labelStyle: s, labelShowBg: u, labelBgStyle: l, labelBgPadding: c, labelBgBorderRadius: d }) : null] });
}
function X_({ pos: e, x1: n, y1: i, x2: o, y2: s }) {
  return e === ke.Left || e === ke.Right ? [0.5 * (n + o), i] : [n, 0.5 * (i + s)];
}
function fN({ sourceX: e, sourceY: n, sourcePosition: i = ke.Bottom, targetX: o, targetY: s, targetPosition: u = ke.Top }) {
  const [l, c] = X_({
    pos: i,
    x1: e,
    y1: n,
    x2: o,
    y2: s
  }), [d, h] = X_({
    pos: u,
    x1: o,
    y1: s,
    x2: e,
    y2: n
  }), [p, m, g, y] = IC({
    sourceX: e,
    sourceY: n,
    targetX: o,
    targetY: s,
    sourceControlX: l,
    sourceControlY: c,
    targetControlX: d,
    targetControlY: h
  });
  return [
    `M${e},${n} C${l},${c} ${d},${h} ${o},${s}`,
    p,
    m,
    g,
    y
  ];
}
function dN(e) {
  return K.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l, targetPosition: c, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: m, labelBgPadding: g, labelBgBorderRadius: y, style: w, markerEnd: C, markerStart: b, interactionWidth: S }) => {
    const [N, E, k] = fN({
      sourceX: i,
      sourceY: o,
      sourcePosition: l,
      targetX: s,
      targetY: u,
      targetPosition: c
    }), R = e.isInternal ? void 0 : n;
    return _.jsx(Vs, { id: R, path: N, labelX: E, labelY: k, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: m, labelBgPadding: g, labelBgBorderRadius: y, style: w, markerEnd: C, markerStart: b, interactionWidth: S });
  });
}
const CA = dN({ isInternal: !1 }), hN = dN({ isInternal: !0 });
CA.displayName = "SimpleBezierEdge";
hN.displayName = "SimpleBezierEdgeInternal";
function pN(e) {
  return K.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: m, style: g, sourcePosition: y = ke.Bottom, targetPosition: w = ke.Top, markerEnd: C, markerStart: b, pathOptions: S, interactionWidth: N }) => {
    const [E, k, R] = Su({
      sourceX: i,
      sourceY: o,
      sourcePosition: y,
      targetX: s,
      targetY: u,
      targetPosition: w,
      borderRadius: S == null ? void 0 : S.borderRadius,
      offset: S == null ? void 0 : S.offset,
      stepPosition: S == null ? void 0 : S.stepPosition
    }), M = e.isInternal ? void 0 : n;
    return _.jsx(Vs, { id: M, path: E, labelX: k, labelY: R, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: m, style: g, markerEnd: C, markerStart: b, interactionWidth: N });
  });
}
const mN = pN({ isInternal: !1 }), gN = pN({ isInternal: !0 });
mN.displayName = "SmoothStepEdge";
gN.displayName = "SmoothStepEdgeInternal";
function vN(e) {
  return K.memo(({ id: n, ...i }) => {
    var s;
    const o = e.isInternal ? void 0 : n;
    return _.jsx(mN, { ...i, id: o, pathOptions: K.useMemo(() => {
      var u;
      return { borderRadius: 0, offset: (u = i.pathOptions) == null ? void 0 : u.offset };
    }, [(s = i.pathOptions) == null ? void 0 : s.offset]) });
  });
}
const NA = vN({ isInternal: !1 }), yN = vN({ isInternal: !0 });
NA.displayName = "StepEdge";
yN.displayName = "StepEdgeInternal";
function _N(e) {
  return K.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: m, style: g, markerEnd: y, markerStart: w, interactionWidth: C }) => {
    const [b, S, N] = LC({ sourceX: i, sourceY: o, targetX: s, targetY: u }), E = e.isInternal ? void 0 : n;
    return _.jsx(Vs, { id: E, path: b, labelX: S, labelY: N, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: m, style: g, markerEnd: y, markerStart: w, interactionWidth: C });
  });
}
const kA = _N({ isInternal: !1 }), xN = _N({ isInternal: !0 });
kA.displayName = "StraightEdge";
xN.displayName = "StraightEdgeInternal";
function wN(e) {
  return K.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l = ke.Bottom, targetPosition: c = ke.Top, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: m, labelBgPadding: g, labelBgBorderRadius: y, style: w, markerEnd: C, markerStart: b, pathOptions: S, interactionWidth: N }) => {
    const [E, k, R] = PC({
      sourceX: i,
      sourceY: o,
      sourcePosition: l,
      targetX: s,
      targetY: u,
      targetPosition: c,
      curvature: S == null ? void 0 : S.curvature
    }), M = e.isInternal ? void 0 : n;
    return _.jsx(Vs, { id: M, path: E, labelX: k, labelY: R, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: m, labelBgPadding: g, labelBgBorderRadius: y, style: w, markerEnd: C, markerStart: b, interactionWidth: N });
  });
}
const jA = wN({ isInternal: !1 }), bN = wN({ isInternal: !0 });
jA.displayName = "BezierEdge";
bN.displayName = "BezierEdgeInternal";
const K_ = {
  default: bN,
  straight: xN,
  step: yN,
  smoothstep: gN,
  simplebezier: hN
}, Q_ = {
  sourceX: null,
  sourceY: null,
  targetX: null,
  targetY: null,
  sourcePosition: null,
  targetPosition: null,
  zIndex: void 0
}, RA = (e, n, i) => i === ke.Left ? e - n : i === ke.Right ? e + n : e, MA = (e, n, i) => i === ke.Top ? e - n : i === ke.Bottom ? e + n : e, Z_ = "react-flow__edgeupdater";
function J_({ position: e, centerX: n, centerY: i, radius: o = 10, onMouseDown: s, onMouseEnter: u, onMouseOut: l, type: c }) {
  return _.jsx("circle", { onMouseDown: s, onMouseEnter: u, onMouseOut: l, className: $t([Z_, `${Z_}-${c}`]), cx: RA(n, o, e), cy: MA(i, o, e), r: o, stroke: "transparent", fill: "transparent" });
}
function TA({ isReconnectable: e, reconnectRadius: n, edge: i, sourceX: o, sourceY: s, targetX: u, targetY: l, sourcePosition: c, targetPosition: d, onReconnect: h, onReconnectStart: p, onReconnectEnd: m, setReconnecting: g, setUpdateHover: y }) {
  const w = St(), C = (k, R) => {
    if (k.button !== 0)
      return;
    const { autoPanOnConnect: M, domNode: I, connectionMode: q, connectionRadius: A, lib: G, onConnectStart: z, cancelConnection: ee, nodeLookup: B, rfId: T, panBy: H, updateConnection: W } = w.getState(), J = R.type === "target", D = (P, U) => {
      g(!1), m == null || m(P, i, R.type, U);
    }, F = (P) => h == null ? void 0 : h(i, P), X = (P, U) => {
      g(!0), p == null || p(k, i, R.type), z == null || z(P, U);
    };
    Mg.onPointerDown(k.nativeEvent, {
      autoPanOnConnect: M,
      connectionMode: q,
      connectionRadius: A,
      domNode: I,
      handleId: R.id,
      nodeId: R.nodeId,
      nodeLookup: B,
      isTarget: J,
      edgeUpdaterType: R.type,
      lib: G,
      flowId: T,
      cancelConnection: ee,
      panBy: H,
      isValidConnection: (...P) => {
        var U, fe;
        return ((fe = (U = w.getState()).isValidConnection) == null ? void 0 : fe.call(U, ...P)) ?? !0;
      },
      onConnect: F,
      onConnectStart: X,
      onConnectEnd: (...P) => {
        var U, fe;
        return (fe = (U = w.getState()).onConnectEnd) == null ? void 0 : fe.call(U, ...P);
      },
      onReconnectEnd: D,
      updateConnection: W,
      getTransform: () => w.getState().transform,
      getFromHandle: () => w.getState().connection.fromHandle,
      dragThreshold: w.getState().connectionDragThreshold,
      handleDomNode: k.currentTarget
    });
  }, b = (k) => C(k, { nodeId: i.target, id: i.targetHandle ?? null, type: "target" }), S = (k) => C(k, { nodeId: i.source, id: i.sourceHandle ?? null, type: "source" }), N = () => y(!0), E = () => y(!1);
  return _.jsxs(_.Fragment, { children: [(e === !0 || e === "source") && _.jsx(J_, { position: c, centerX: o, centerY: s, radius: n, onMouseDown: b, onMouseEnter: N, onMouseOut: E, type: "source" }), (e === !0 || e === "target") && _.jsx(J_, { position: d, centerX: u, centerY: l, radius: n, onMouseDown: S, onMouseEnter: N, onMouseOut: E, type: "target" })] });
}
function IA({ id: e, edgesFocusable: n, edgesReconnectable: i, elementsSelectable: o, onClick: s, onDoubleClick: u, onContextMenu: l, onMouseEnter: c, onMouseMove: d, onMouseLeave: h, reconnectRadius: p, onReconnect: m, onReconnectStart: g, onReconnectEnd: y, rfId: w, edgeTypes: C, noPanClassName: b, onError: S, disableKeyboardA11y: N }) {
  let E = Qe((we) => we.edgeLookup.get(e));
  const k = Qe((we) => we.defaultEdgeOptions);
  E = k ? { ...k, ...E } : E;
  let R = E.type || "default", M = (C == null ? void 0 : C[R]) || K_[R];
  M === void 0 && (S == null || S("011", hr.error011(R)), R = "default", M = (C == null ? void 0 : C.default) || K_.default);
  const I = !!(E.focusable || n && typeof E.focusable > "u"), q = typeof m < "u" && (E.reconnectable || i && typeof E.reconnectable > "u"), A = !!(E.selectable || o && typeof E.selectable > "u"), G = K.useRef(null), [z, ee] = K.useState(!1), [B, T] = K.useState(!1), H = St(), { zIndex: W = E.zIndex, sourceX: J, sourceY: D, targetX: F, targetY: X, sourcePosition: P, targetPosition: U } = Qe(K.useCallback((we) => {
    const ve = we.nodeLookup.get(E.source), Ce = we.nodeLookup.get(E.target);
    if (!ve || !Ce)
      return Q_;
    const be = yI({
      id: e,
      sourceNode: ve,
      targetNode: Ce,
      sourceHandle: E.sourceHandle || null,
      targetHandle: E.targetHandle || null,
      connectionMode: we.connectionMode,
      onError: S
    }), ze = lI({
      selected: E.selected,
      zIndex: E.zIndex,
      sourceNode: ve,
      targetNode: Ce,
      elevateOnSelect: we.elevateEdgesOnSelect,
      zIndexMode: we.zIndexMode
    });
    return {
      ...be || Q_,
      zIndex: ze
    };
  }, [E.source, E.target, E.sourceHandle, E.targetHandle, E.selected, E.zIndex, S]), Tt), fe = K.useMemo(() => E.markerStart ? `url('#${jg(E.markerStart, w)}')` : void 0, [E.markerStart, w]), $ = K.useMemo(() => E.markerEnd ? `url('#${jg(E.markerEnd, w)}')` : void 0, [E.markerEnd, w]);
  if (E.hidden || J === null || D === null || F === null || X === null)
    return null;
  const Z = (we) => {
    var ze;
    const { addSelectedEdges: ve, unselectNodesAndEdges: Ce, multiSelectionActive: be } = H.getState();
    A && (H.setState({ nodesSelectionActive: !1 }), E.selected && be ? (Ce({ nodes: [], edges: [E] }), (ze = G.current) == null || ze.blur()) : ve([e])), s && s(we, E);
  }, te = u ? (we) => {
    u(we, { ...E });
  } : void 0, se = l ? (we) => {
    l(we, { ...E });
  } : void 0, Y = c ? (we) => {
    c(we, { ...E });
  } : void 0, le = d ? (we) => {
    d(we, { ...E });
  } : void 0, ne = h ? (we) => {
    h(we, { ...E });
  } : void 0, de = (we) => {
    var ve;
    if (!N && vC.includes(we.key) && A) {
      const { unselectNodesAndEdges: Ce, addSelectedEdges: be } = H.getState();
      we.key === "Escape" ? ((ve = G.current) == null || ve.blur(), Ce({ edges: [E] })) : be([e]);
    }
  };
  return _.jsx("svg", { style: { zIndex: W }, children: _.jsxs("g", { className: $t([
    "react-flow__edge",
    `react-flow__edge-${R}`,
    E.className,
    b,
    {
      selected: E.selected,
      animated: E.animated,
      inactive: !A && !s,
      updating: z,
      selectable: A
    }
  ]), onClick: Z, onDoubleClick: te, onContextMenu: se, onMouseEnter: Y, onMouseMove: le, onMouseLeave: ne, onKeyDown: I ? de : void 0, tabIndex: I ? 0 : void 0, role: E.ariaRole ?? (I ? "group" : "img"), "aria-roledescription": "edge", "data-id": e, "data-testid": `rf__edge-${e}`, "aria-label": E.ariaLabel === null ? void 0 : E.ariaLabel || `Edge from ${E.source} to ${E.target}`, "aria-describedby": I ? `${KC}-${w}` : void 0, ref: G, ...E.domAttributes, children: [!B && _.jsx(M, { id: e, source: E.source, target: E.target, type: E.type, selected: E.selected, animated: E.animated, selectable: A, deletable: E.deletable ?? !0, label: E.label, labelStyle: E.labelStyle, labelShowBg: E.labelShowBg, labelBgStyle: E.labelBgStyle, labelBgPadding: E.labelBgPadding, labelBgBorderRadius: E.labelBgBorderRadius, sourceX: J, sourceY: D, targetX: F, targetY: X, sourcePosition: P, targetPosition: U, data: E.data, style: E.style, sourceHandleId: E.sourceHandle, targetHandleId: E.targetHandle, markerStart: fe, markerEnd: $, pathOptions: "pathOptions" in E ? E.pathOptions : void 0, interactionWidth: E.interactionWidth }), q && _.jsx(TA, { edge: E, isReconnectable: q, reconnectRadius: p, onReconnect: m, onReconnectStart: g, onReconnectEnd: y, sourceX: J, sourceY: D, targetX: F, targetY: X, sourcePosition: P, targetPosition: U, setUpdateHover: ee, setReconnecting: T })] }) });
}
var PA = K.memo(IA);
const AA = (e) => ({
  edgesFocusable: e.edgesFocusable,
  edgesReconnectable: e.edgesReconnectable,
  elementsSelectable: e.elementsSelectable,
  connectionMode: e.connectionMode,
  onError: e.onError
});
function SN({ defaultMarkerColor: e, onlyRenderVisibleElements: n, rfId: i, edgeTypes: o, noPanClassName: s, onReconnect: u, onEdgeContextMenu: l, onEdgeMouseEnter: c, onEdgeMouseMove: d, onEdgeMouseLeave: h, onEdgeClick: p, reconnectRadius: m, onEdgeDoubleClick: g, onReconnectStart: y, onReconnectEnd: w, disableKeyboardA11y: C }) {
  const { edgesFocusable: b, edgesReconnectable: S, elementsSelectable: N, onError: E } = Qe(AA, Tt), k = yA(n);
  return _.jsxs("div", { className: "react-flow__edges", children: [_.jsx(SA, { defaultColor: e, rfId: i }), k.map((R) => _.jsx(PA, { id: R, edgesFocusable: b, edgesReconnectable: S, elementsSelectable: N, noPanClassName: s, onReconnect: u, onContextMenu: l, onMouseEnter: c, onMouseMove: d, onMouseLeave: h, onClick: p, reconnectRadius: m, onDoubleClick: g, onReconnectStart: y, onReconnectEnd: w, rfId: i, onError: E, edgeTypes: o, disableKeyboardA11y: C }, R))] });
}
SN.displayName = "EdgeRenderer";
const LA = K.memo(SN), e1 = (e) => `translate(${e[0]}px,${e[1]}px) scale(${e[2]})`;
function qA({ children: e }) {
  const n = St(), i = K.useRef(null), [o] = K.useState(() => n.getState().transform);
  return tN(() => {
    let s = null;
    const u = () => {
      const l = n.getState().transform;
      s && l[0] === s[0] && l[1] === s[1] && l[2] === s[2] || (s = l, i.current && (i.current.style.transform = e1(l)));
    };
    return u(), n.subscribe(u);
  }, [n]), _.jsx("div", { ref: i, className: "react-flow__viewport xyflow__viewport react-flow__container", style: { transform: e1(o) }, children: e });
}
function OA(e) {
  const n = $u(), i = K.useRef(!1);
  K.useEffect(() => {
    !i.current && n.viewportInitialized && e && (setTimeout(() => e(n), 1), i.current = !0);
  }, [e, n.viewportInitialized]);
}
const $A = (e) => {
  var n;
  return (n = e.panZoom) == null ? void 0 : n.syncViewport;
};
function DA(e) {
  const n = Qe($A), i = St();
  return K.useEffect(() => {
    e && (n == null || n(e), i.setState({ transform: [e.x, e.y, e.zoom] }));
  }, [e, n]), null;
}
function zA(e) {
  return e.connection.inProgress ? { ...e.connection, to: Hs(e.connection.to, e.transform) } : { ...e.connection };
}
function FA(e) {
  return zA;
}
function BA(e) {
  const n = FA();
  return Qe(n, Tt);
}
const HA = (e) => ({
  nodesConnectable: e.nodesConnectable,
  isValid: e.connection.isValid,
  inProgress: e.connection.inProgress,
  width: e.width,
  height: e.height
});
function VA({ containerStyle: e, style: n, type: i, component: o }) {
  const { nodesConnectable: s, width: u, height: l, isValid: c, inProgress: d } = Qe(HA, Tt);
  return !(u && s && d) ? null : _.jsx("svg", { style: e, width: u, height: l, className: "react-flow__connectionline react-flow__container", children: _.jsx("g", { className: $t(["react-flow__connection", jC(c)]), children: _.jsx(EN, { style: n, type: i, CustomComponent: o, isValid: c }) }) });
}
const EN = ({ style: e, type: n = gi.Bezier, CustomComponent: i, isValid: o }) => {
  const { inProgress: s, from: u, fromNode: l, fromHandle: c, fromPosition: d, to: h, toNode: p, toHandle: m, toPosition: g, pointer: y } = BA();
  if (!s)
    return;
  if (i)
    return _.jsx(i, { connectionLineType: n, connectionLineStyle: e, fromNode: l, fromHandle: c, fromX: u.x, fromY: u.y, toX: h.x, toY: h.y, fromPosition: d, toPosition: g, connectionStatus: jC(o), toNode: p, toHandle: m, pointer: y });
  let w = "";
  const C = {
    sourceX: u.x,
    sourceY: u.y,
    sourcePosition: d,
    targetX: h.x,
    targetY: h.y,
    targetPosition: g
  };
  switch (n) {
    case gi.Bezier:
      [w] = PC(C);
      break;
    case gi.SimpleBezier:
      [w] = fN(C);
      break;
    case gi.Step:
      [w] = Su({
        ...C,
        borderRadius: 0
      });
      break;
    case gi.SmoothStep:
      [w] = Su(C);
      break;
    default:
      [w] = LC(C);
  }
  return _.jsx("path", { d: w, fill: "none", className: "react-flow__connection-path", style: e });
};
EN.displayName = "ConnectionLine";
const UA = {};
function t1(e = UA) {
  K.useRef(e), St(), K.useEffect(() => {
  }, [e]);
}
function GA() {
  St(), K.useRef(!1), K.useEffect(() => {
  }, []);
}
function CN({ nodeTypes: e, edgeTypes: n, onInit: i, onNodeClick: o, onEdgeClick: s, onNodeDoubleClick: u, onEdgeDoubleClick: l, onNodeMouseEnter: c, onNodeMouseMove: d, onNodeMouseLeave: h, onNodeContextMenu: p, onSelectionContextMenu: m, onSelectionStart: g, onSelectionEnd: y, connectionLineType: w, connectionLineStyle: C, connectionLineComponent: b, connectionLineContainerStyle: S, selectionKeyCode: N, selectionOnDrag: E, selectionMode: k, multiSelectionKeyCode: R, panActivationKeyCode: M, zoomActivationKeyCode: I, deleteKeyCode: q, onlyRenderVisibleElements: A, elementsSelectable: G, defaultViewport: z, translateExtent: ee, minZoom: B, maxZoom: T, preventScrolling: H, defaultMarkerColor: W, zoomOnScroll: J, zoomOnPinch: D, panOnScroll: F, panOnScrollSpeed: X, panOnScrollMode: P, zoomOnDoubleClick: U, panOnDrag: fe, autoPanOnSelection: $, onPaneClick: Z, onPaneMouseEnter: te, onPaneMouseMove: se, onPaneMouseLeave: Y, onPaneScroll: le, onPaneContextMenu: ne, paneClickDistance: de, nodeClickDistance: we, onEdgeContextMenu: ve, onEdgeMouseEnter: Ce, onEdgeMouseMove: be, onEdgeMouseLeave: ze, reconnectRadius: Ne, onReconnect: ft, onReconnectStart: gt, onReconnectEnd: Ve, noDragClassName: et, noWheelClassName: ut, noPanClassName: Ze, disableKeyboardA11y: tt, nodeExtent: it, rfId: Et, viewport: Ct, onViewportChange: lt, nodesDraggable: zt }) {
  return t1(e), t1(n), GA(), OA(i), DA(Ct), _.jsx(uA, { onPaneClick: Z, onPaneMouseEnter: te, onPaneMouseMove: se, onPaneMouseLeave: Y, onPaneContextMenu: ne, onPaneScroll: le, paneClickDistance: de, deleteKeyCode: q, selectionKeyCode: N, selectionOnDrag: E, selectionMode: k, onSelectionStart: g, onSelectionEnd: y, multiSelectionKeyCode: R, panActivationKeyCode: M, zoomActivationKeyCode: I, elementsSelectable: G, zoomOnScroll: J, zoomOnPinch: D, zoomOnDoubleClick: U, panOnScroll: F, panOnScrollSpeed: X, panOnScrollMode: P, panOnDrag: fe, autoPanOnSelection: $, defaultViewport: z, translateExtent: ee, minZoom: B, maxZoom: T, onSelectionContextMenu: m, preventScrolling: H, noDragClassName: et, noWheelClassName: ut, noPanClassName: Ze, disableKeyboardA11y: tt, onViewportChange: lt, isControlledViewport: !!Ct, children: _.jsxs(qA, { children: [_.jsx(LA, { edgeTypes: n, onEdgeClick: s, onEdgeDoubleClick: l, onReconnect: ft, onReconnectStart: gt, onReconnectEnd: Ve, onlyRenderVisibleElements: A, onEdgeContextMenu: ve, onEdgeMouseEnter: Ce, onEdgeMouseMove: be, onEdgeMouseLeave: ze, reconnectRadius: Ne, defaultMarkerColor: W, noPanClassName: Ze, disableKeyboardA11y: tt, rfId: Et }), _.jsx(VA, { style: C, type: w, component: b, containerStyle: S }), _.jsx("div", { className: "react-flow__edgelabel-renderer" }), _.jsx(vA, { nodeTypes: e, onNodeClick: o, onNodeDoubleClick: u, onNodeMouseEnter: c, onNodeMouseMove: d, onNodeMouseLeave: h, onNodeContextMenu: p, nodeClickDistance: we, onlyRenderVisibleElements: A, noPanClassName: Ze, noDragClassName: et, disableKeyboardA11y: tt, nodeExtent: it, rfId: Et, nodesDraggable: zt }), _.jsx("div", { className: "react-flow__viewport-portal" })] }) });
}
CN.displayName = "GraphView";
const WA = K.memo(CN), YA = CC(), n1 = ({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, width: s, height: u, fitView: l, fitViewOptions: c, minZoom: d = 0.5, maxZoom: h = 2, nodeOrigin: p, nodeExtent: m, zIndexMode: g = "basic" } = {}) => {
  const y = /* @__PURE__ */ new Map(), w = /* @__PURE__ */ new Map(), C = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map(), S = o ?? n ?? [], N = i ?? e ?? [], E = p ?? [0, 0], k = m ?? Is;
  $C(C, b, S);
  const { nodesInitialized: R } = Rg(N, y, w, {
    nodeOrigin: E,
    nodeExtent: k,
    zIndexMode: g
  });
  let M = [0, 0, 1];
  if (l && s && u) {
    const I = Fs(y, {
      filter: (z) => !!((z.width || z.initialWidth) && (z.height || z.initialHeight))
    }), { x: q, y: A, zoom: G } = Xg(I, s, u, d, h, (c == null ? void 0 : c.padding) ?? 0.1);
    M = [q, A, G];
  }
  return {
    rfId: "1",
    width: s ?? 0,
    height: u ?? 0,
    transform: M,
    nodes: N,
    nodesInitialized: R,
    nodeLookup: y,
    parentLookup: w,
    edges: S,
    edgeLookup: b,
    connectionLookup: C,
    onNodesChange: null,
    onEdgesChange: null,
    hasDefaultNodes: i !== void 0,
    hasDefaultEdges: o !== void 0,
    panZoom: null,
    minZoom: d,
    maxZoom: h,
    translateExtent: Is,
    nodeExtent: k,
    nodesSelectionActive: !1,
    userSelectionActive: !1,
    userSelectionRect: null,
    connectionMode: Io.Strict,
    domNode: null,
    paneDragging: !1,
    noPanClassName: "nopan",
    nodeOrigin: E,
    nodeDragThreshold: 1,
    connectionDragThreshold: 1,
    snapGrid: [15, 15],
    snapToGrid: !1,
    nodesDraggable: !0,
    nodesConnectable: !0,
    nodesFocusable: !0,
    edgesFocusable: !0,
    edgesReconnectable: !0,
    elementsSelectable: !0,
    elevateNodesOnSelect: !0,
    elevateEdgesOnSelect: !0,
    selectNodesOnDrag: !0,
    multiSelectionActive: !1,
    fitViewQueued: l ?? !1,
    fitViewOptions: c,
    fitViewResolver: null,
    connection: { ..._C },
    connectionClickStartHandle: null,
    connectOnClick: !0,
    ariaLiveMessage: "",
    autoPanOnConnect: !0,
    autoPanOnNodeDrag: !0,
    autoPanOnNodeFocus: !0,
    autoPanSpeed: 15,
    connectionRadius: 20,
    onError: YA,
    isValidConnection: void 0,
    onSelectionChangeHandlers: [],
    lib: "react",
    debug: !1,
    ariaLabelConfig: yC,
    zIndexMode: g,
    defaultEdgeOptions: void 0,
    onNodesChangeMiddlewareMap: /* @__PURE__ */ new Map(),
    onEdgesChangeMiddlewareMap: /* @__PURE__ */ new Map(),
    onNodesDelete: void 0,
    onEdgesDelete: void 0,
    onDelete: void 0,
    onBeforeDelete: void 0,
    onViewportChangeStart: void 0,
    onViewportChange: void 0,
    onViewportChangeEnd: void 0,
    onNodeDragStart: void 0,
    onNodeDrag: void 0,
    onNodeDragStop: void 0,
    onSelectionDragStart: void 0,
    onSelectionDrag: void 0,
    onSelectionDragStop: void 0,
    onMoveStart: void 0,
    onMove: void 0,
    onMoveEnd: void 0,
    onConnect: void 0,
    onConnectStart: void 0,
    onConnectEnd: void 0,
    onClickConnectStart: void 0,
    onClickConnectEnd: void 0
  };
}, XA = ({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, width: s, height: u, fitView: l, fitViewOptions: c, minZoom: d, maxZoom: h, nodeOrigin: p, nodeExtent: m, zIndexMode: g }) => aP((y, w) => {
  async function C() {
    const { nodeLookup: b, panZoom: S, fitViewOptions: N, fitViewResolver: E, width: k, height: R, minZoom: M, maxZoom: I } = w();
    S && (await nI({
      nodes: b,
      width: k,
      height: R,
      panZoom: S,
      minZoom: M,
      maxZoom: I
    }, N), E == null || E.resolve(!0), y({ fitViewResolver: null }));
  }
  return {
    ...n1({
      nodes: e,
      edges: n,
      width: s,
      height: u,
      fitView: l,
      fitViewOptions: c,
      minZoom: d,
      maxZoom: h,
      nodeOrigin: p,
      nodeExtent: m,
      defaultNodes: i,
      defaultEdges: o,
      zIndexMode: g
    }),
    setNodes: (b) => {
      const { nodeLookup: S, parentLookup: N, nodeOrigin: E, nodeExtent: k, elevateNodesOnSelect: R, fitViewQueued: M, zIndexMode: I, nodesSelectionActive: q } = w(), { nodesInitialized: A, hasSelectedNodes: G } = Rg(b, S, N, {
        nodeOrigin: E,
        nodeExtent: k,
        elevateNodesOnSelect: R,
        checkEquality: !0,
        zIndexMode: I
      }), z = q && G;
      M && A ? (C(), y({
        nodes: b,
        nodesInitialized: A,
        fitViewQueued: !1,
        fitViewOptions: void 0,
        nodesSelectionActive: z
      })) : y({ nodes: b, nodesInitialized: A, nodesSelectionActive: z });
    },
    setEdges: (b) => {
      const { connectionLookup: S, edgeLookup: N } = w();
      $C(S, N, b), y({ edges: b });
    },
    setDefaultNodesAndEdges: (b, S) => {
      if (b) {
        const { setNodes: N } = w();
        N(b), y({ hasDefaultNodes: !0 });
      }
      if (S) {
        const { setEdges: N } = w();
        N(S), y({ hasDefaultEdges: !0 });
      }
    },
    /*
     * Every node gets registered at a ResizeObserver. Whenever a node
     * changes its dimensions, this function is called to measure the
     * new dimensions and update the nodes.
     */
    updateNodeInternals: (b) => {
      const { triggerNodeChanges: S, nodeLookup: N, parentLookup: E, domNode: k, nodeOrigin: R, nodeExtent: M, debug: I, fitViewQueued: q, zIndexMode: A } = w(), { changes: G, updatedInternals: z } = NI(b, N, E, k, R, M, A);
      z && (bI(N, E, { nodeOrigin: R, nodeExtent: M, zIndexMode: A }), q ? (C(), y({ fitViewQueued: !1, fitViewOptions: void 0 })) : y({}), (G == null ? void 0 : G.length) > 0 && (I && console.log("React Flow: trigger node changes", G), S == null || S(G)));
    },
    updateNodePositions: (b, S = !1) => {
      const N = [];
      let E = [];
      const { nodeLookup: k, triggerNodeChanges: R, connection: M, updateConnection: I, onNodesChangeMiddlewareMap: q } = w();
      for (const [A, G] of b) {
        const z = k.get(A), ee = !!(z != null && z.expandParent && (z != null && z.parentId) && (G != null && G.position)), B = {
          id: A,
          type: "position",
          position: ee ? {
            x: Math.max(0, G.position.x),
            y: Math.max(0, G.position.y)
          } : G.position,
          dragging: S
        };
        if (z && M.inProgress && M.fromNode.id === z.id) {
          const T = Gi(z, M.fromHandle, ke.Left, !0);
          I({ ...M, from: T });
        }
        ee && z.parentId && N.push({
          id: A,
          parentId: z.parentId,
          rect: {
            ...G.internals.positionAbsolute,
            width: G.measured.width ?? 0,
            height: G.measured.height ?? 0
          }
        }), E.push(B);
      }
      if (N.length > 0) {
        const { parentLookup: A, nodeOrigin: G } = w(), z = tv(N, k, A, G);
        E.push(...z);
      }
      for (const A of q.values())
        E = A(E);
      R(E);
    },
    triggerNodeChanges: (b) => {
      const { onNodesChange: S, setNodes: N, nodes: E, hasDefaultNodes: k, debug: R } = w();
      if (b != null && b.length) {
        if (k) {
          const M = JC(b, E);
          N(M);
        }
        R && console.log("React Flow: trigger node changes", b), S == null || S(b);
      }
    },
    triggerEdgeChanges: (b) => {
      const { onEdgesChange: S, setEdges: N, edges: E, hasDefaultEdges: k, debug: R } = w();
      if (b != null && b.length) {
        if (k) {
          const M = RP(b, E);
          N(M);
        }
        R && console.log("React Flow: trigger edge changes", b), S == null || S(b);
      }
    },
    addSelectedNodes: (b) => {
      const { multiSelectionActive: S, edgeLookup: N, nodeLookup: E, triggerNodeChanges: k, triggerEdgeChanges: R } = w();
      if (S) {
        const M = b.map((I) => qi(I, !0));
        k(M);
        return;
      }
      k(So(E, /* @__PURE__ */ new Set([...b]))), R(So(N));
    },
    addSelectedEdges: (b) => {
      const { multiSelectionActive: S, edgeLookup: N, nodeLookup: E, triggerNodeChanges: k, triggerEdgeChanges: R } = w();
      if (S) {
        const M = b.map((I) => qi(I, !0));
        R(M);
        return;
      }
      R(So(N, /* @__PURE__ */ new Set([...b]))), k(So(E, /* @__PURE__ */ new Set()));
    },
    unselectNodesAndEdges: ({ nodes: b, edges: S } = {}) => {
      const { edges: N, nodes: E, nodeLookup: k, triggerNodeChanges: R, triggerEdgeChanges: M } = w(), I = b || E, q = S || N, A = [];
      for (const z of I)
        z.selected && A.push(qi(z.id, !1));
      const G = [];
      for (const z of q)
        z.selected && G.push(qi(z.id, !1));
      R(A), M(G);
    },
    setMinZoom: (b) => {
      const { panZoom: S, maxZoom: N } = w();
      S == null || S.setScaleExtent([b, N]), y({ minZoom: b });
    },
    setMaxZoom: (b) => {
      const { panZoom: S, minZoom: N } = w();
      S == null || S.setScaleExtent([N, b]), y({ maxZoom: b });
    },
    setTranslateExtent: (b) => {
      var S;
      (S = w().panZoom) == null || S.setTranslateExtent(b), y({ translateExtent: b });
    },
    resetSelectedElements: () => {
      const { edges: b, nodes: S, triggerNodeChanges: N, triggerEdgeChanges: E, elementsSelectable: k } = w();
      if (!k)
        return;
      const R = S.reduce((I, q) => q.selected ? [...I, qi(q.id, !1)] : I, []), M = b.reduce((I, q) => q.selected ? [...I, qi(q.id, !1)] : I, []);
      N(R), E(M);
    },
    setNodeExtent: (b) => {
      const { nodes: S, nodeLookup: N, parentLookup: E, nodeOrigin: k, elevateNodesOnSelect: R, nodeExtent: M, zIndexMode: I } = w();
      b[0][0] === M[0][0] && b[0][1] === M[0][1] && b[1][0] === M[1][0] && b[1][1] === M[1][1] || (Rg(S, N, E, {
        nodeOrigin: k,
        nodeExtent: b,
        elevateNodesOnSelect: R,
        checkEquality: !1,
        zIndexMode: I
      }), y({ nodeExtent: b }));
    },
    panBy: (b) => {
      const { transform: S, width: N, height: E, panZoom: k, translateExtent: R } = w();
      return kI({ delta: b, panZoom: k, transform: S, translateExtent: R, width: N, height: E });
    },
    setCenter: async (b, S, N) => {
      const { width: E, height: k, maxZoom: R, panZoom: M } = w();
      if (!M)
        return !1;
      const I = typeof (N == null ? void 0 : N.zoom) < "u" ? N.zoom : R;
      return await M.setViewport({
        x: E / 2 - b * I,
        y: k / 2 - S * I,
        zoom: I
      }, { duration: N == null ? void 0 : N.duration, ease: N == null ? void 0 : N.ease, interpolate: N == null ? void 0 : N.interpolate }), !0;
    },
    cancelConnection: () => {
      y({
        connection: { ..._C }
      });
    },
    updateConnection: (b) => {
      y({ connection: b });
    },
    reset: () => y({ ...n1() })
  };
}, Object.is);
function NN({ initialNodes: e, initialEdges: n, defaultNodes: i, defaultEdges: o, initialWidth: s, initialHeight: u, initialMinZoom: l, initialMaxZoom: c, initialFitViewOptions: d, fitView: h, nodeOrigin: p, nodeExtent: m, zIndexMode: g, children: y }) {
  const [w] = K.useState(() => XA({
    nodes: e,
    edges: n,
    defaultNodes: i,
    defaultEdges: o,
    width: s,
    height: u,
    fitView: h,
    minZoom: l,
    maxZoom: c,
    fitViewOptions: d,
    nodeOrigin: p,
    nodeExtent: m,
    zIndexMode: g
  }));
  return _.jsx(lP, { value: w, children: _.jsx(AP, { children: _.jsx(XP, { children: y }) }) });
}
function KA({ children: e, nodes: n, edges: i, defaultNodes: o, defaultEdges: s, width: u, height: l, fitView: c, fitViewOptions: d, minZoom: h, maxZoom: p, nodeOrigin: m, nodeExtent: g, zIndexMode: y }) {
  return K.useContext(Ou) ? _.jsx(_.Fragment, { children: e }) : _.jsx(NN, { initialNodes: n, initialEdges: i, defaultNodes: o, defaultEdges: s, initialWidth: u, initialHeight: l, fitView: c, initialFitViewOptions: d, initialMinZoom: h, initialMaxZoom: p, nodeOrigin: m, nodeExtent: g, zIndexMode: y, children: e });
}
const QA = {
  width: "100%",
  height: "100%",
  overflow: "hidden",
  position: "relative",
  zIndex: 0
};
function ZA({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, className: s, nodeTypes: u, edgeTypes: l, onNodeClick: c, onEdgeClick: d, onInit: h, onMove: p, onMoveStart: m, onMoveEnd: g, onConnect: y, onConnectStart: w, onConnectEnd: C, onClickConnectStart: b, onClickConnectEnd: S, onNodeMouseEnter: N, onNodeMouseMove: E, onNodeMouseLeave: k, onNodeContextMenu: R, onNodeDoubleClick: M, onNodeDragStart: I, onNodeDrag: q, onNodeDragStop: A, onNodesDelete: G, onEdgesDelete: z, onDelete: ee, onSelectionChange: B, onSelectionDragStart: T, onSelectionDrag: H, onSelectionDragStop: W, onSelectionContextMenu: J, onSelectionStart: D, onSelectionEnd: F, onBeforeDelete: X, connectionMode: P, connectionLineType: U = gi.Bezier, connectionLineStyle: fe, connectionLineComponent: $, connectionLineContainerStyle: Z, deleteKeyCode: te = "Backspace", selectionKeyCode: se = "Shift", selectionOnDrag: Y = !1, selectionMode: le = Ps.Full, panActivationKeyCode: ne = "Space", multiSelectionKeyCode: de = Ls() ? "Meta" : "Control", zoomActivationKeyCode: we = Ls() ? "Meta" : "Control", snapToGrid: ve, snapGrid: Ce, onlyRenderVisibleElements: be = !1, selectNodesOnDrag: ze, nodesDraggable: Ne, autoPanOnNodeFocus: ft, nodesConnectable: gt, nodesFocusable: Ve, nodeOrigin: et = QC, edgesFocusable: ut, edgesReconnectable: Ze, elementsSelectable: tt = !0, defaultViewport: it = bP, minZoom: Et = 0.5, maxZoom: Ct = 2, translateExtent: lt = Is, preventScrolling: zt = !0, nodeExtent: Qt, defaultMarkerColor: Zt = "#b1b1b7", zoomOnScroll: kn = !0, zoomOnPinch: jt = !0, panOnScroll: Xe = !1, panOnScrollSpeed: pn = 0.5, panOnScrollMode: ot = zi.Free, zoomOnDoubleClick: It = !0, panOnDrag: nn = !0, onPaneClick: Gt, onPaneMouseEnter: Ke, onPaneMouseMove: Fe, onPaneMouseLeave: Ge, onPaneScroll: st, onPaneContextMenu: dt, paneClickDistance: _n = 1, nodeClickDistance: je = 0, children: ht, onReconnect: pt, onReconnectStart: xt, onReconnectEnd: Ft, onEdgeContextMenu: rn, onEdgeDoubleClick: Jt, onEdgeMouseEnter: Zn, onEdgeMouseMove: mn, onEdgeMouseLeave: zn, reconnectRadius: Fn = 10, onNodesChange: yr, onEdgesChange: Mr, noDragClassName: Tr = "nodrag", noWheelClassName: Yr = "nowheel", noPanClassName: on = "nopan", fitView: Bn, fitViewOptions: O, connectOnClick: ce, attributionPosition: Ue, proOptions: Le, defaultEdgeOptions: We, elevateNodesOnSelect: Lt = !0, elevateEdgesOnSelect: ye = !1, disableKeyboardA11y: at = !1, autoPanOnConnect: Ee, autoPanOnNodeDrag: sn, autoPanOnSelection: an = !0, autoPanSpeed: jn, connectionRadius: un, isValidConnection: xe, onError: ge, style: Me, id: ae, nodeDragThreshold: nt, connectionDragThreshold: mt, viewport: Hn, onViewportChange: gn, width: Bo, height: Xr, colorMode: Kr = "light", debug: Ir, onScroll: Jn, ariaLabelConfig: Qi, zIndexMode: wi = "basic", ...bi }, Zi) {
  const Pr = ae || "1", oe = NP(Kr), Se = K.useCallback((Oe) => {
    Oe.currentTarget.scrollTo({ top: 0, left: 0, behavior: "instant" }), Jn == null || Jn(Oe);
  }, [Jn]);
  return _.jsx("div", { "data-testid": "rf__wrapper", ...bi, onScroll: Se, style: { ...Me, ...QA }, ref: Zi, className: $t(["react-flow", s, oe]), id: ae, role: "application", children: _.jsxs(KA, { nodes: e, edges: n, width: Bo, height: Xr, fitView: Bn, fitViewOptions: O, minZoom: Et, maxZoom: Ct, nodeOrigin: et, nodeExtent: Qt, zIndexMode: wi, children: [_.jsx(CP, { nodes: e, edges: n, defaultNodes: i, defaultEdges: o, onConnect: y, onConnectStart: w, onConnectEnd: C, onClickConnectStart: b, onClickConnectEnd: S, nodesDraggable: Ne, autoPanOnNodeFocus: ft, nodesConnectable: gt, nodesFocusable: Ve, edgesFocusable: ut, edgesReconnectable: Ze, elementsSelectable: tt, elevateNodesOnSelect: Lt, elevateEdgesOnSelect: ye, minZoom: Et, maxZoom: Ct, nodeExtent: Qt, onNodesChange: yr, onEdgesChange: Mr, snapToGrid: ve, snapGrid: Ce, connectionMode: P, translateExtent: lt, connectOnClick: ce, defaultEdgeOptions: We, fitView: Bn, fitViewOptions: O, onNodesDelete: G, onEdgesDelete: z, onDelete: ee, onNodeDragStart: I, onNodeDrag: q, onNodeDragStop: A, onSelectionDrag: H, onSelectionDragStart: T, onSelectionDragStop: W, onMove: p, onMoveStart: m, onMoveEnd: g, noPanClassName: on, nodeOrigin: et, rfId: Pr, autoPanOnConnect: Ee, autoPanOnNodeDrag: sn, autoPanSpeed: jn, onError: ge, connectionRadius: un, isValidConnection: xe, selectNodesOnDrag: ze, nodeDragThreshold: nt, connectionDragThreshold: mt, onBeforeDelete: X, debug: Ir, ariaLabelConfig: Qi, zIndexMode: wi }), _.jsx(WA, { onInit: h, onNodeClick: c, onEdgeClick: d, onNodeMouseEnter: N, onNodeMouseMove: E, onNodeMouseLeave: k, onNodeContextMenu: R, onNodeDoubleClick: M, nodeTypes: u, edgeTypes: l, connectionLineType: U, connectionLineStyle: fe, connectionLineComponent: $, connectionLineContainerStyle: Z, selectionKeyCode: se, selectionOnDrag: Y, selectionMode: le, deleteKeyCode: te, multiSelectionKeyCode: de, panActivationKeyCode: ne, zoomActivationKeyCode: we, onlyRenderVisibleElements: be, defaultViewport: it, translateExtent: lt, minZoom: Et, maxZoom: Ct, preventScrolling: zt, zoomOnScroll: kn, zoomOnPinch: jt, zoomOnDoubleClick: It, panOnScroll: Xe, panOnScrollSpeed: pn, panOnScrollMode: ot, panOnDrag: nn, autoPanOnSelection: an, onPaneClick: Gt, onPaneMouseEnter: Ke, onPaneMouseMove: Fe, onPaneMouseLeave: Ge, onPaneScroll: st, onPaneContextMenu: dt, paneClickDistance: _n, nodeClickDistance: je, onSelectionContextMenu: J, onSelectionStart: D, onSelectionEnd: F, onReconnect: pt, onReconnectStart: xt, onReconnectEnd: Ft, onEdgeContextMenu: rn, onEdgeDoubleClick: Jt, onEdgeMouseEnter: Zn, onEdgeMouseMove: mn, onEdgeMouseLeave: zn, reconnectRadius: Fn, defaultMarkerColor: Zt, noDragClassName: Tr, noWheelClassName: Yr, noPanClassName: on, rfId: Pr, disableKeyboardA11y: at, nodeExtent: Qt, viewport: Hn, onViewportChange: gn, nodesDraggable: Ne }), _.jsx(wP, { onSelectionChange: B }), ht, _.jsx(gP, { proOptions: Le, position: Ue }), _.jsx(mP, { rfId: Pr, disableKeyboardA11y: at })] }) });
}
var JA = eN(ZA);
const eL = (e) => {
  var n;
  return (n = e.domNode) == null ? void 0 : n.querySelector(".react-flow__edgelabel-renderer");
};
function tL({ children: e }) {
  const n = Qe(eL);
  return n ? uP.createPortal(e, n) : null;
}
function nL(e) {
  const [n, i] = K.useState(e), o = K.useCallback((s) => i((u) => JC(s, u)), []);
  return [n, i, o];
}
function rL({ dimensions: e, lineWidth: n, variant: i, className: o }) {
  return _.jsx("path", { strokeWidth: n, d: `M${e[0] / 2} 0 V${e[1]} M0 ${e[1] / 2} H${e[0]}`, className: $t(["react-flow__background-pattern", i, o]) });
}
function iL({ radius: e, className: n }) {
  return _.jsx("circle", { cx: e, cy: e, r: e, className: $t(["react-flow__background-pattern", "dots", n]) });
}
var yi;
(function(e) {
  e.Lines = "lines", e.Dots = "dots", e.Cross = "cross";
})(yi || (yi = {}));
const oL = {
  [yi.Dots]: 1,
  [yi.Lines]: 1,
  [yi.Cross]: 6
}, sL = (e) => ({ transform: e.transform, patternId: `pattern-${e.rfId}` });
function kN({
  id: e,
  variant: n = yi.Dots,
  // only used for dots and cross
  gap: i = 20,
  // only used for lines and cross
  size: o,
  lineWidth: s = 1,
  offset: u = 0,
  color: l,
  bgColor: c,
  style: d,
  className: h,
  patternClassName: p
}) {
  const m = K.useRef(null), { transform: g, patternId: y } = Qe(sL, Tt), w = o || oL[n], C = n === yi.Dots, b = n === yi.Cross, S = Array.isArray(i) ? i : [i, i], N = [S[0] * g[2] || 1, S[1] * g[2] || 1], E = w * g[2], k = Array.isArray(u) ? u : [u, u], R = b ? [E, E] : N, M = [
    k[0] * g[2] + R[0] / 2,
    k[1] * g[2] + R[1] / 2
  ], I = `${y}${e || ""}`;
  return _.jsxs("svg", { className: $t(["react-flow__background", h]), style: {
    ...d,
    ...Du,
    "--xy-background-color-props": c,
    "--xy-background-pattern-color-props": l
  }, ref: m, "data-testid": "rf__background", children: [_.jsx("pattern", { id: I, x: g[0] % N[0], y: g[1] % N[1], width: N[0], height: N[1], patternUnits: "userSpaceOnUse", patternTransform: `translate(-${M[0]},-${M[1]})`, children: C ? _.jsx(iL, { radius: E / 2, className: p }) : _.jsx(rL, { dimensions: R, lineWidth: s, variant: n, className: p }) }), _.jsx("rect", { x: "0", y: "0", width: "100%", height: "100%", fill: `url(#${I})` })] });
}
kN.displayName = "Background";
const aL = K.memo(kN);
function uL() {
  return _.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 32", children: _.jsx("path", { d: "M32 18.133H18.133V32h-4.266V18.133H0v-4.266h13.867V0h4.266v13.867H32z" }) });
}
function lL() {
  return _.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 5", children: _.jsx("path", { d: "M0 0h32v4.2H0z" }) });
}
function cL() {
  return _.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 30", children: _.jsx("path", { d: "M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0027.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94c-.531 0-.939-.4-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z" }) });
}
function fL() {
  return _.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 25 32", children: _.jsx("path", { d: "M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0 8 0 4.571 3.429 4.571 7.619v3.048H3.048A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047zm4.724-13.866H7.467V7.619c0-2.59 2.133-4.724 4.723-4.724 2.591 0 4.724 2.133 4.724 4.724v3.048z" }) });
}
function dL() {
  return _.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 25 32", children: _.jsx("path", { d: "M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0c-4.114 1.828-1.37 2.133.305 2.438 1.676.305 4.42 2.59 4.42 5.181v3.048H3.047A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047z" }) });
}
function ou({ children: e, className: n, ...i }) {
  return _.jsx("button", { type: "button", className: $t(["react-flow__controls-button", n]), ...i, children: e });
}
const hL = (e) => ({
  isInteractive: e.nodesDraggable || e.nodesConnectable || e.elementsSelectable,
  minZoomReached: e.transform[2] <= e.minZoom,
  maxZoomReached: e.transform[2] >= e.maxZoom,
  ariaLabelConfig: e.ariaLabelConfig
});
function jN({ style: e, showZoom: n = !0, showFitView: i = !0, showInteractive: o = !0, fitViewOptions: s, onZoomIn: u, onZoomOut: l, onFitView: c, onInteractiveChange: d, className: h, children: p, position: m = "bottom-left", orientation: g = "vertical", "aria-label": y }) {
  const w = St(), { isInteractive: C, minZoomReached: b, maxZoomReached: S, ariaLabelConfig: N } = Qe(hL, Tt), { zoomIn: E, zoomOut: k, fitView: R } = $u(), M = () => {
    E(), u == null || u();
  }, I = () => {
    k(), l == null || l();
  }, q = () => {
    R(s), c == null || c();
  }, A = () => {
    w.setState({
      nodesDraggable: !C,
      nodesConnectable: !C,
      elementsSelectable: !C
    }), d == null || d(!C);
  }, G = g === "horizontal" ? "horizontal" : "vertical";
  return _.jsxs(vi, { className: $t(["react-flow__controls", G, h]), position: m, style: e, "data-testid": "rf__controls", "aria-label": y ?? N["controls.ariaLabel"], children: [n && _.jsxs(_.Fragment, { children: [_.jsx(ou, { onClick: M, className: "react-flow__controls-zoomin", title: N["controls.zoomIn.ariaLabel"], "aria-label": N["controls.zoomIn.ariaLabel"], disabled: S, children: _.jsx(uL, {}) }), _.jsx(ou, { onClick: I, className: "react-flow__controls-zoomout", title: N["controls.zoomOut.ariaLabel"], "aria-label": N["controls.zoomOut.ariaLabel"], disabled: b, children: _.jsx(lL, {}) })] }), i && _.jsx(ou, { className: "react-flow__controls-fitview", onClick: q, title: N["controls.fitView.ariaLabel"], "aria-label": N["controls.fitView.ariaLabel"], children: _.jsx(cL, {}) }), o && _.jsx(ou, { className: "react-flow__controls-interactive", onClick: A, title: N["controls.interactive.ariaLabel"], "aria-label": N["controls.interactive.ariaLabel"], children: C ? _.jsx(dL, {}) : _.jsx(fL, {}) }), p] });
}
jN.displayName = "Controls";
const pL = K.memo(jN);
function mL({ id: e, x: n, y: i, width: o, height: s, style: u, color: l, strokeColor: c, strokeWidth: d, className: h, borderRadius: p, shapeRendering: m, selected: g, onClick: y }) {
  const { background: w, backgroundColor: C } = u || {}, b = l || w || C;
  return _.jsx("rect", { className: $t(["react-flow__minimap-node", { selected: g }, h]), x: n, y: i, rx: p, ry: p, width: o, height: s, style: {
    fill: b,
    stroke: c,
    strokeWidth: d
  }, shapeRendering: m, onClick: y ? (S) => y(S, e) : void 0 });
}
const gL = K.memo(mL), vL = (e) => e.nodes.map((n) => n.id), Jc = (e) => e instanceof Function ? e : () => e;
function yL({
  nodeStrokeColor: e,
  nodeColor: n,
  nodeClassName: i = "",
  nodeBorderRadius: o = 5,
  nodeStrokeWidth: s,
  /*
   * We need to rename the prop to be `CapitalCase` so that JSX will render it as
   * a component properly.
   */
  nodeComponent: u = gL,
  onClick: l
}) {
  const c = Qe(vL, Tt), d = Jc(n), h = Jc(e), p = Jc(i), m = typeof window > "u" || window.chrome ? "crispEdges" : "geometricPrecision";
  return _.jsx(_.Fragment, { children: c.map((g) => (
    /*
     * The split of responsibilities between MiniMapNodes and
     * NodeComponentWrapper may appear weird. However, it’s designed to
     * minimize the cost of updates when individual nodes change.
     *
     * For more details, see a similar commit in `NodeRenderer/index.tsx`.
     */
    _.jsx(xL, { id: g, nodeColorFunc: d, nodeStrokeColorFunc: h, nodeClassNameFunc: p, nodeBorderRadius: o, nodeStrokeWidth: s, NodeComponent: u, onClick: l, shapeRendering: m }, g)
  )) });
}
function _L({ id: e, nodeColorFunc: n, nodeStrokeColorFunc: i, nodeClassNameFunc: o, nodeBorderRadius: s, nodeStrokeWidth: u, shapeRendering: l, NodeComponent: c, onClick: d }) {
  const { node: h, x: p, y: m, width: g, height: y } = Qe((w) => {
    const C = w.nodeLookup.get(e);
    if (!C)
      return { node: void 0, x: 0, y: 0, width: 0, height: 0 };
    const b = C.internals.userNode, { x: S, y: N } = C.internals.positionAbsolute, { width: E, height: k } = gr(b);
    return {
      node: b,
      x: S,
      y: N,
      width: E,
      height: k
    };
  }, Tt);
  return !h || h.hidden || !NC(h) ? null : _.jsx(c, { x: p, y: m, width: g, height: y, style: h.style, selected: !!h.selected, className: o(h), color: n(h), borderRadius: s, strokeColor: i(h), strokeWidth: u, shapeRendering: l, onClick: d, id: h.id });
}
const xL = K.memo(_L);
var wL = K.memo(yL);
const bL = 200, SL = 150, EL = (e) => !e.hidden, CL = (e) => {
  const n = {
    x: -e.transform[0] / e.transform[2],
    y: -e.transform[1] / e.transform[2],
    width: e.width / e.transform[2],
    height: e.height / e.transform[2]
  };
  let i = !1;
  for (const o of e.nodeLookup.values())
    if (!o.hidden) {
      i = !0;
      break;
    }
  return {
    viewBB: n,
    boundingRect: i ? SC(Fs(e.nodeLookup, { filter: EL }), n) : n,
    rfId: e.rfId,
    panZoom: e.panZoom,
    translateExtent: e.translateExtent,
    flowWidth: e.width,
    flowHeight: e.height,
    ariaLabelConfig: e.ariaLabelConfig
  };
}, r1 = (e, n) => e.x === n.x && e.y === n.y && e.width === n.width && e.height === n.height, NL = (e, n) => r1(e.viewBB, n.viewBB) && r1(e.boundingRect, n.boundingRect) && e.rfId === n.rfId && e.panZoom === n.panZoom && e.translateExtent === n.translateExtent && e.flowWidth === n.flowWidth && e.flowHeight === n.flowHeight && e.ariaLabelConfig === n.ariaLabelConfig, kL = "react-flow__minimap-desc";
function RN({
  style: e,
  className: n,
  nodeStrokeColor: i,
  nodeColor: o,
  nodeClassName: s = "",
  nodeBorderRadius: u = 5,
  nodeStrokeWidth: l,
  /*
   * We need to rename the prop to be `CapitalCase` so that JSX will render it as
   * a component properly.
   */
  nodeComponent: c,
  bgColor: d,
  maskColor: h,
  maskStrokeColor: p,
  maskStrokeWidth: m,
  position: g = "bottom-right",
  onClick: y,
  onNodeClick: w,
  pannable: C = !1,
  zoomable: b = !1,
  ariaLabel: S,
  inversePan: N,
  zoomStep: E = 1,
  offsetScale: k = 5
}) {
  const R = St(), M = K.useRef(null), { boundingRect: I, panZoom: q, viewBB: A, rfId: G, translateExtent: z, flowWidth: ee, flowHeight: B, ariaLabelConfig: T } = Qe(CL, NL), H = (e == null ? void 0 : e.width) ?? bL, W = (e == null ? void 0 : e.height) ?? SL, J = I.width / H, D = I.height / W, F = Math.max(J, D), X = F * H, P = F * W, U = k * F, fe = I.x - (X - I.width) / 2 - U, $ = I.y - (P - I.height) / 2 - U, Z = X + U * 2, te = P + U * 2, se = `${kL}-${G}`, Y = K.useRef(0), le = K.useRef();
  Y.current = F, K.useEffect(() => {
    const Ce = R.getState().panZoom;
    if (M.current && Ce)
      return le.current = qI({
        domNode: M.current,
        panZoom: Ce,
        getTransform: () => R.getState().transform,
        getViewScale: () => Y.current
      }), () => {
        var be;
        (be = le.current) == null || be.destroy();
      };
  }, [q]), K.useEffect(() => {
    var Ce;
    (Ce = le.current) == null || Ce.update({
      translateExtent: z,
      width: ee,
      height: B,
      inversePan: N,
      pannable: C,
      zoomStep: E,
      zoomable: b
    });
  }, [C, b, N, E, z, ee, B]);
  const ne = y ? (Ce) => {
    var Ne;
    const [be, ze] = ((Ne = le.current) == null ? void 0 : Ne.pointer(Ce)) || [0, 0];
    y(Ce, { x: be, y: ze });
  } : void 0, de = K.useCallback((Ce, be) => {
    const ze = R.getState().nodeLookup.get(be).internals.userNode;
    w == null || w(Ce, ze);
  }, [w]), we = w ? de : void 0, ve = S ?? T["minimap.ariaLabel"];
  return _.jsx(vi, { position: g, style: {
    ...e,
    "--xy-minimap-background-color-props": typeof d == "string" ? d : void 0,
    "--xy-minimap-mask-background-color-props": typeof h == "string" ? h : void 0,
    "--xy-minimap-mask-stroke-color-props": typeof p == "string" ? p : void 0,
    "--xy-minimap-mask-stroke-width-props": typeof m == "number" ? m * F : void 0,
    "--xy-minimap-node-background-color-props": typeof o == "string" ? o : void 0,
    "--xy-minimap-node-stroke-color-props": typeof i == "string" ? i : void 0,
    "--xy-minimap-node-stroke-width-props": typeof l == "number" ? l : void 0
  }, className: $t(["react-flow__minimap", n]), "data-testid": "rf__minimap", children: _.jsxs("svg", { width: H, height: W, viewBox: `${fe} ${$} ${Z} ${te}`, className: "react-flow__minimap-svg", role: "img", "aria-labelledby": se, ref: M, onClick: ne, children: [ve && _.jsx("title", { id: se, children: ve }), _.jsx(wL, { onClick: we, nodeColor: o, nodeStrokeColor: i, nodeBorderRadius: u, nodeClassName: s, nodeStrokeWidth: l, nodeComponent: c }), _.jsx("path", { className: "react-flow__minimap-mask", d: `M${fe - U},${$ - U}h${Z + U * 2}v${te + U * 2}h${-Z - U * 2}z
        M${A.x},${A.y}h${A.width}v${A.height}h${-A.width}z`, fillRule: "evenodd", pointerEvents: "none" })] }) });
}
RN.displayName = "MiniMap";
const jL = K.memo(RN), RL = (e) => (n) => e ? `${Math.max(1 / n.transform[2], 1)}` : void 0, ML = {
  [Lo.Line]: "right",
  [Lo.Handle]: "bottom-right"
};
function TL({ nodeId: e, position: n, variant: i = Lo.Handle, className: o, style: s = void 0, children: u, color: l, minWidth: c = 10, minHeight: d = 10, maxWidth: h = Number.MAX_VALUE, maxHeight: p = Number.MAX_VALUE, keepAspectRatio: m = !1, resizeDirection: g, autoScale: y = !0, shouldResize: w, onResizeStart: C, onResize: b, onResizeEnd: S }) {
  const N = oN(), E = typeof e == "string" ? e : N, k = St(), R = K.useRef(null), M = i === Lo.Handle, I = Qe(K.useCallback(RL(M && y), [M, y]), Tt), q = K.useRef(null), A = n ?? ML[i];
  K.useEffect(() => {
    if (!(!R.current || !E))
      return q.current || (q.current = XI({
        domNode: R.current,
        nodeId: E,
        getStoreItems: () => {
          const { nodeLookup: z, transform: ee, snapGrid: B, snapToGrid: T, nodeOrigin: H, domNode: W } = k.getState();
          return {
            nodeLookup: z,
            transform: ee,
            snapGrid: B,
            snapToGrid: T,
            nodeOrigin: H,
            paneDomNode: W
          };
        },
        onChange: (z, ee) => {
          const { triggerNodeChanges: B, nodeLookup: T, parentLookup: H, nodeOrigin: W } = k.getState(), J = [], D = { x: z.x, y: z.y }, F = T.get(E);
          if (F && F.expandParent && F.parentId) {
            const X = F.origin ?? W, P = z.width ?? F.measured.width ?? 0, U = z.height ?? F.measured.height ?? 0, fe = {
              id: F.id,
              parentId: F.parentId,
              rect: {
                width: P,
                height: U,
                ...kC({
                  x: z.x ?? F.position.x,
                  y: z.y ?? F.position.y
                }, { width: P, height: U }, F.parentId, T, X)
              }
            }, $ = tv([fe], T, H, W);
            J.push(...$), D.x = z.x ? Math.max(X[0] * P, z.x) : void 0, D.y = z.y ? Math.max(X[1] * U, z.y) : void 0;
          }
          if (D.x !== void 0 && D.y !== void 0) {
            const X = {
              id: E,
              type: "position",
              position: { ...D }
            };
            J.push(X);
          }
          if (z.width !== void 0 && z.height !== void 0) {
            const P = {
              id: E,
              type: "dimensions",
              resizing: !0,
              setAttributes: g ? g === "horizontal" ? "width" : "height" : !0,
              dimensions: {
                width: z.width,
                height: z.height
              }
            };
            J.push(P);
          }
          for (const X of ee) {
            const P = {
              ...X,
              type: "position"
            };
            J.push(P);
          }
          B(J);
        },
        onEnd: ({ width: z, height: ee }) => {
          const B = {
            id: E,
            type: "dimensions",
            resizing: !1,
            dimensions: {
              width: z,
              height: ee
            }
          };
          k.getState().triggerNodeChanges([B]);
        }
      })), q.current.update({
        controlPosition: A,
        boundaries: {
          minWidth: c,
          minHeight: d,
          maxWidth: h,
          maxHeight: p
        },
        keepAspectRatio: m,
        resizeDirection: g,
        onResizeStart: C,
        onResize: b,
        onResizeEnd: S,
        shouldResize: w
      }), () => {
        var z;
        (z = q.current) == null || z.destroy();
      };
  }, [
    A,
    c,
    d,
    h,
    p,
    m,
    C,
    b,
    S,
    w
  ]);
  const G = A.split("-");
  return _.jsx("div", { className: $t(["react-flow__resize-control", "nodrag", ...G, i, o]), ref: R, style: {
    ...s,
    scale: I,
    ...l && { [M ? "backgroundColor" : "borderColor"]: l }
  }, children: u });
}
K.memo(TL);
function rv(e) {
  throw new Error('Could not dynamically require "' + e + '". Please configure the dynamicRequireTargets or/and ignoreDynamicRequires option of @rollup/plugin-commonjs appropriately for this require call to work.');
}
var ef, i1;
function IL() {
  if (i1) return ef;
  i1 = 1;
  function e() {
    this.__data__ = [], this.size = 0;
  }
  return ef = e, ef;
}
var tf, o1;
function Oo() {
  if (o1) return tf;
  o1 = 1;
  function e(n, i) {
    return n === i || n !== n && i !== i;
  }
  return tf = e, tf;
}
var nf, s1;
function zu() {
  if (s1) return nf;
  s1 = 1;
  var e = Oo();
  function n(i, o) {
    for (var s = i.length; s--; )
      if (e(i[s][0], o))
        return s;
    return -1;
  }
  return nf = n, nf;
}
var rf, a1;
function PL() {
  if (a1) return rf;
  a1 = 1;
  var e = zu(), n = Array.prototype, i = n.splice;
  function o(s) {
    var u = this.__data__, l = e(u, s);
    if (l < 0)
      return !1;
    var c = u.length - 1;
    return l == c ? u.pop() : i.call(u, l, 1), --this.size, !0;
  }
  return rf = o, rf;
}
var of, u1;
function AL() {
  if (u1) return of;
  u1 = 1;
  var e = zu();
  function n(i) {
    var o = this.__data__, s = e(o, i);
    return s < 0 ? void 0 : o[s][1];
  }
  return of = n, of;
}
var sf, l1;
function LL() {
  if (l1) return sf;
  l1 = 1;
  var e = zu();
  function n(i) {
    return e(this.__data__, i) > -1;
  }
  return sf = n, sf;
}
var af, c1;
function qL() {
  if (c1) return af;
  c1 = 1;
  var e = zu();
  function n(i, o) {
    var s = this.__data__, u = e(s, i);
    return u < 0 ? (++this.size, s.push([i, o])) : s[u][1] = o, this;
  }
  return af = n, af;
}
var uf, f1;
function Fu() {
  if (f1) return uf;
  f1 = 1;
  var e = IL(), n = PL(), i = AL(), o = LL(), s = qL();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, uf = u, uf;
}
var lf, d1;
function OL() {
  if (d1) return lf;
  d1 = 1;
  var e = Fu();
  function n() {
    this.__data__ = new e(), this.size = 0;
  }
  return lf = n, lf;
}
var cf, h1;
function $L() {
  if (h1) return cf;
  h1 = 1;
  function e(n) {
    var i = this.__data__, o = i.delete(n);
    return this.size = i.size, o;
  }
  return cf = e, cf;
}
var ff, p1;
function DL() {
  if (p1) return ff;
  p1 = 1;
  function e(n) {
    return this.__data__.get(n);
  }
  return ff = e, ff;
}
var df, m1;
function zL() {
  if (m1) return df;
  m1 = 1;
  function e(n) {
    return this.__data__.has(n);
  }
  return df = e, df;
}
var hf, g1;
function MN() {
  if (g1) return hf;
  g1 = 1;
  var e = typeof Xa == "object" && Xa && Xa.Object === Object && Xa;
  return hf = e, hf;
}
var pf, v1;
function vr() {
  if (v1) return pf;
  v1 = 1;
  var e = MN(), n = typeof self == "object" && self && self.Object === Object && self, i = e || n || Function("return this")();
  return pf = i, pf;
}
var mf, y1;
function $o() {
  if (y1) return mf;
  y1 = 1;
  var e = vr(), n = e.Symbol;
  return mf = n, mf;
}
var gf, _1;
function FL() {
  if (_1) return gf;
  _1 = 1;
  var e = $o(), n = Object.prototype, i = n.hasOwnProperty, o = n.toString, s = e ? e.toStringTag : void 0;
  function u(l) {
    var c = i.call(l, s), d = l[s];
    try {
      l[s] = void 0;
      var h = !0;
    } catch {
    }
    var p = o.call(l);
    return h && (c ? l[s] = d : delete l[s]), p;
  }
  return gf = u, gf;
}
var vf, x1;
function BL() {
  if (x1) return vf;
  x1 = 1;
  var e = Object.prototype, n = e.toString;
  function i(o) {
    return n.call(o);
  }
  return vf = i, vf;
}
var yf, w1;
function Wi() {
  if (w1) return yf;
  w1 = 1;
  var e = $o(), n = FL(), i = BL(), o = "[object Null]", s = "[object Undefined]", u = e ? e.toStringTag : void 0;
  function l(c) {
    return c == null ? c === void 0 ? s : o : u && u in Object(c) ? n(c) : i(c);
  }
  return yf = l, yf;
}
var _f, b1;
function Kn() {
  if (b1) return _f;
  b1 = 1;
  function e(n) {
    var i = typeof n;
    return n != null && (i == "object" || i == "function");
  }
  return _f = e, _f;
}
var xf, S1;
function Us() {
  if (S1) return xf;
  S1 = 1;
  var e = Wi(), n = Kn(), i = "[object AsyncFunction]", o = "[object Function]", s = "[object GeneratorFunction]", u = "[object Proxy]";
  function l(c) {
    if (!n(c))
      return !1;
    var d = e(c);
    return d == o || d == s || d == i || d == u;
  }
  return xf = l, xf;
}
var wf, E1;
function HL() {
  if (E1) return wf;
  E1 = 1;
  var e = vr(), n = e["__core-js_shared__"];
  return wf = n, wf;
}
var bf, C1;
function VL() {
  if (C1) return bf;
  C1 = 1;
  var e = HL(), n = (function() {
    var o = /[^.]+$/.exec(e && e.keys && e.keys.IE_PROTO || "");
    return o ? "Symbol(src)_1." + o : "";
  })();
  function i(o) {
    return !!n && n in o;
  }
  return bf = i, bf;
}
var Sf, N1;
function TN() {
  if (N1) return Sf;
  N1 = 1;
  var e = Function.prototype, n = e.toString;
  function i(o) {
    if (o != null) {
      try {
        return n.call(o);
      } catch {
      }
      try {
        return o + "";
      } catch {
      }
    }
    return "";
  }
  return Sf = i, Sf;
}
var Ef, k1;
function UL() {
  if (k1) return Ef;
  k1 = 1;
  var e = Us(), n = VL(), i = Kn(), o = TN(), s = /[\\^$.*+?()[\]{}|]/g, u = /^\[object .+?Constructor\]$/, l = Function.prototype, c = Object.prototype, d = l.toString, h = c.hasOwnProperty, p = RegExp(
    "^" + d.call(h).replace(s, "\\$&").replace(/hasOwnProperty|(function).*?(?=\\\()| for .+?(?=\\\])/g, "$1.*?") + "$"
  );
  function m(g) {
    if (!i(g) || n(g))
      return !1;
    var y = e(g) ? p : u;
    return y.test(o(g));
  }
  return Ef = m, Ef;
}
var Cf, j1;
function GL() {
  if (j1) return Cf;
  j1 = 1;
  function e(n, i) {
    return n == null ? void 0 : n[i];
  }
  return Cf = e, Cf;
}
var Nf, R1;
function Yi() {
  if (R1) return Nf;
  R1 = 1;
  var e = UL(), n = GL();
  function i(o, s) {
    var u = n(o, s);
    return e(u) ? u : void 0;
  }
  return Nf = i, Nf;
}
var kf, M1;
function iv() {
  if (M1) return kf;
  M1 = 1;
  var e = Yi(), n = vr(), i = e(n, "Map");
  return kf = i, kf;
}
var jf, T1;
function Bu() {
  if (T1) return jf;
  T1 = 1;
  var e = Yi(), n = e(Object, "create");
  return jf = n, jf;
}
var Rf, I1;
function WL() {
  if (I1) return Rf;
  I1 = 1;
  var e = Bu();
  function n() {
    this.__data__ = e ? e(null) : {}, this.size = 0;
  }
  return Rf = n, Rf;
}
var Mf, P1;
function YL() {
  if (P1) return Mf;
  P1 = 1;
  function e(n) {
    var i = this.has(n) && delete this.__data__[n];
    return this.size -= i ? 1 : 0, i;
  }
  return Mf = e, Mf;
}
var Tf, A1;
function XL() {
  if (A1) return Tf;
  A1 = 1;
  var e = Bu(), n = "__lodash_hash_undefined__", i = Object.prototype, o = i.hasOwnProperty;
  function s(u) {
    var l = this.__data__;
    if (e) {
      var c = l[u];
      return c === n ? void 0 : c;
    }
    return o.call(l, u) ? l[u] : void 0;
  }
  return Tf = s, Tf;
}
var If, L1;
function KL() {
  if (L1) return If;
  L1 = 1;
  var e = Bu(), n = Object.prototype, i = n.hasOwnProperty;
  function o(s) {
    var u = this.__data__;
    return e ? u[s] !== void 0 : i.call(u, s);
  }
  return If = o, If;
}
var Pf, q1;
function QL() {
  if (q1) return Pf;
  q1 = 1;
  var e = Bu(), n = "__lodash_hash_undefined__";
  function i(o, s) {
    var u = this.__data__;
    return this.size += this.has(o) ? 0 : 1, u[o] = e && s === void 0 ? n : s, this;
  }
  return Pf = i, Pf;
}
var Af, O1;
function ZL() {
  if (O1) return Af;
  O1 = 1;
  var e = WL(), n = YL(), i = XL(), o = KL(), s = QL();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, Af = u, Af;
}
var Lf, $1;
function JL() {
  if ($1) return Lf;
  $1 = 1;
  var e = ZL(), n = Fu(), i = iv();
  function o() {
    this.size = 0, this.__data__ = {
      hash: new e(),
      map: new (i || n)(),
      string: new e()
    };
  }
  return Lf = o, Lf;
}
var qf, D1;
function eq() {
  if (D1) return qf;
  D1 = 1;
  function e(n) {
    var i = typeof n;
    return i == "string" || i == "number" || i == "symbol" || i == "boolean" ? n !== "__proto__" : n === null;
  }
  return qf = e, qf;
}
var Of, z1;
function Hu() {
  if (z1) return Of;
  z1 = 1;
  var e = eq();
  function n(i, o) {
    var s = i.__data__;
    return e(o) ? s[typeof o == "string" ? "string" : "hash"] : s.map;
  }
  return Of = n, Of;
}
var $f, F1;
function tq() {
  if (F1) return $f;
  F1 = 1;
  var e = Hu();
  function n(i) {
    var o = e(this, i).delete(i);
    return this.size -= o ? 1 : 0, o;
  }
  return $f = n, $f;
}
var Df, B1;
function nq() {
  if (B1) return Df;
  B1 = 1;
  var e = Hu();
  function n(i) {
    return e(this, i).get(i);
  }
  return Df = n, Df;
}
var zf, H1;
function rq() {
  if (H1) return zf;
  H1 = 1;
  var e = Hu();
  function n(i) {
    return e(this, i).has(i);
  }
  return zf = n, zf;
}
var Ff, V1;
function iq() {
  if (V1) return Ff;
  V1 = 1;
  var e = Hu();
  function n(i, o) {
    var s = e(this, i), u = s.size;
    return s.set(i, o), this.size += s.size == u ? 0 : 1, this;
  }
  return Ff = n, Ff;
}
var Bf, U1;
function ov() {
  if (U1) return Bf;
  U1 = 1;
  var e = JL(), n = tq(), i = nq(), o = rq(), s = iq();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, Bf = u, Bf;
}
var Hf, G1;
function oq() {
  if (G1) return Hf;
  G1 = 1;
  var e = Fu(), n = iv(), i = ov(), o = 200;
  function s(u, l) {
    var c = this.__data__;
    if (c instanceof e) {
      var d = c.__data__;
      if (!n || d.length < o - 1)
        return d.push([u, l]), this.size = ++c.size, this;
      c = this.__data__ = new i(d);
    }
    return c.set(u, l), this.size = c.size, this;
  }
  return Hf = s, Hf;
}
var Vf, W1;
function Vu() {
  if (W1) return Vf;
  W1 = 1;
  var e = Fu(), n = OL(), i = $L(), o = DL(), s = zL(), u = oq();
  function l(c) {
    var d = this.__data__ = new e(c);
    this.size = d.size;
  }
  return l.prototype.clear = n, l.prototype.delete = i, l.prototype.get = o, l.prototype.has = s, l.prototype.set = u, Vf = l, Vf;
}
var Uf, Y1;
function sv() {
  if (Y1) return Uf;
  Y1 = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length; ++o < s && i(n[o], o, n) !== !1; )
      ;
    return n;
  }
  return Uf = e, Uf;
}
var Gf, X1;
function IN() {
  if (X1) return Gf;
  X1 = 1;
  var e = Yi(), n = (function() {
    try {
      var i = e(Object, "defineProperty");
      return i({}, "", {}), i;
    } catch {
    }
  })();
  return Gf = n, Gf;
}
var Wf, K1;
function Uu() {
  if (K1) return Wf;
  K1 = 1;
  var e = IN();
  function n(i, o, s) {
    o == "__proto__" && e ? e(i, o, {
      configurable: !0,
      enumerable: !0,
      value: s,
      writable: !0
    }) : i[o] = s;
  }
  return Wf = n, Wf;
}
var Yf, Q1;
function Gu() {
  if (Q1) return Yf;
  Q1 = 1;
  var e = Uu(), n = Oo(), i = Object.prototype, o = i.hasOwnProperty;
  function s(u, l, c) {
    var d = u[l];
    (!(o.call(u, l) && n(d, c)) || c === void 0 && !(l in u)) && e(u, l, c);
  }
  return Yf = s, Yf;
}
var Xf, Z1;
function Gs() {
  if (Z1) return Xf;
  Z1 = 1;
  var e = Gu(), n = Uu();
  function i(o, s, u, l) {
    var c = !u;
    u || (u = {});
    for (var d = -1, h = s.length; ++d < h; ) {
      var p = s[d], m = l ? l(u[p], o[p], p, u, o) : void 0;
      m === void 0 && (m = o[p]), c ? n(u, p, m) : e(u, p, m);
    }
    return u;
  }
  return Xf = i, Xf;
}
var Kf, J1;
function sq() {
  if (J1) return Kf;
  J1 = 1;
  function e(n, i) {
    for (var o = -1, s = Array(n); ++o < n; )
      s[o] = i(o);
    return s;
  }
  return Kf = e, Kf;
}
var Qf, ex;
function Rr() {
  if (ex) return Qf;
  ex = 1;
  function e(n) {
    return n != null && typeof n == "object";
  }
  return Qf = e, Qf;
}
var Zf, tx;
function aq() {
  if (tx) return Zf;
  tx = 1;
  var e = Wi(), n = Rr(), i = "[object Arguments]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return Zf = o, Zf;
}
var Jf, nx;
function Ws() {
  if (nx) return Jf;
  nx = 1;
  var e = aq(), n = Rr(), i = Object.prototype, o = i.hasOwnProperty, s = i.propertyIsEnumerable, u = e(/* @__PURE__ */ (function() {
    return arguments;
  })()) ? e : function(l) {
    return n(l) && o.call(l, "callee") && !s.call(l, "callee");
  };
  return Jf = u, Jf;
}
var ed, rx;
function Dt() {
  if (rx) return ed;
  rx = 1;
  var e = Array.isArray;
  return ed = e, ed;
}
var bs = { exports: {} }, td, ix;
function uq() {
  if (ix) return td;
  ix = 1;
  function e() {
    return !1;
  }
  return td = e, td;
}
bs.exports;
var ox;
function Do() {
  return ox || (ox = 1, (function(e, n) {
    var i = vr(), o = uq(), s = n && !n.nodeType && n, u = s && !0 && e && !e.nodeType && e, l = u && u.exports === s, c = l ? i.Buffer : void 0, d = c ? c.isBuffer : void 0, h = d || o;
    e.exports = h;
  })(bs, bs.exports)), bs.exports;
}
var nd, sx;
function Wu() {
  if (sx) return nd;
  sx = 1;
  var e = 9007199254740991, n = /^(?:0|[1-9]\d*)$/;
  function i(o, s) {
    var u = typeof o;
    return s = s ?? e, !!s && (u == "number" || u != "symbol" && n.test(o)) && o > -1 && o % 1 == 0 && o < s;
  }
  return nd = i, nd;
}
var rd, ax;
function av() {
  if (ax) return rd;
  ax = 1;
  var e = 9007199254740991;
  function n(i) {
    return typeof i == "number" && i > -1 && i % 1 == 0 && i <= e;
  }
  return rd = n, rd;
}
var id, ux;
function lq() {
  if (ux) return id;
  ux = 1;
  var e = Wi(), n = av(), i = Rr(), o = "[object Arguments]", s = "[object Array]", u = "[object Boolean]", l = "[object Date]", c = "[object Error]", d = "[object Function]", h = "[object Map]", p = "[object Number]", m = "[object Object]", g = "[object RegExp]", y = "[object Set]", w = "[object String]", C = "[object WeakMap]", b = "[object ArrayBuffer]", S = "[object DataView]", N = "[object Float32Array]", E = "[object Float64Array]", k = "[object Int8Array]", R = "[object Int16Array]", M = "[object Int32Array]", I = "[object Uint8Array]", q = "[object Uint8ClampedArray]", A = "[object Uint16Array]", G = "[object Uint32Array]", z = {};
  z[N] = z[E] = z[k] = z[R] = z[M] = z[I] = z[q] = z[A] = z[G] = !0, z[o] = z[s] = z[b] = z[u] = z[S] = z[l] = z[c] = z[d] = z[h] = z[p] = z[m] = z[g] = z[y] = z[w] = z[C] = !1;
  function ee(B) {
    return i(B) && n(B.length) && !!z[e(B)];
  }
  return id = ee, id;
}
var od, lx;
function Yu() {
  if (lx) return od;
  lx = 1;
  function e(n) {
    return function(i) {
      return n(i);
    };
  }
  return od = e, od;
}
var Ss = { exports: {} };
Ss.exports;
var cx;
function uv() {
  return cx || (cx = 1, (function(e, n) {
    var i = MN(), o = n && !n.nodeType && n, s = o && !0 && e && !e.nodeType && e, u = s && s.exports === o, l = u && i.process, c = (function() {
      try {
        var d = s && s.require && s.require("util").types;
        return d || l && l.binding && l.binding("util");
      } catch {
      }
    })();
    e.exports = c;
  })(Ss, Ss.exports)), Ss.exports;
}
var sd, fx;
function Ys() {
  if (fx) return sd;
  fx = 1;
  var e = lq(), n = Yu(), i = uv(), o = i && i.isTypedArray, s = o ? n(o) : e;
  return sd = s, sd;
}
var ad, dx;
function PN() {
  if (dx) return ad;
  dx = 1;
  var e = sq(), n = Ws(), i = Dt(), o = Do(), s = Wu(), u = Ys(), l = Object.prototype, c = l.hasOwnProperty;
  function d(h, p) {
    var m = i(h), g = !m && n(h), y = !m && !g && o(h), w = !m && !g && !y && u(h), C = m || g || y || w, b = C ? e(h.length, String) : [], S = b.length;
    for (var N in h)
      (p || c.call(h, N)) && !(C && // Safari 9 has enumerable `arguments.length` in strict mode.
      (N == "length" || // Node.js 0.10 has enumerable non-index properties on buffers.
      y && (N == "offset" || N == "parent") || // PhantomJS 2 has enumerable non-index properties on typed arrays.
      w && (N == "buffer" || N == "byteLength" || N == "byteOffset") || // Skip index properties.
      s(N, S))) && b.push(N);
    return b;
  }
  return ad = d, ad;
}
var ud, hx;
function Xu() {
  if (hx) return ud;
  hx = 1;
  var e = Object.prototype;
  function n(i) {
    var o = i && i.constructor, s = typeof o == "function" && o.prototype || e;
    return i === s;
  }
  return ud = n, ud;
}
var ld, px;
function AN() {
  if (px) return ld;
  px = 1;
  function e(n, i) {
    return function(o) {
      return n(i(o));
    };
  }
  return ld = e, ld;
}
var cd, mx;
function cq() {
  if (mx) return cd;
  mx = 1;
  var e = AN(), n = e(Object.keys, Object);
  return cd = n, cd;
}
var fd, gx;
function lv() {
  if (gx) return fd;
  gx = 1;
  var e = Xu(), n = cq(), i = Object.prototype, o = i.hasOwnProperty;
  function s(u) {
    if (!e(u))
      return n(u);
    var l = [];
    for (var c in Object(u))
      o.call(u, c) && c != "constructor" && l.push(c);
    return l;
  }
  return fd = s, fd;
}
var dd, vx;
function Gr() {
  if (vx) return dd;
  vx = 1;
  var e = Us(), n = av();
  function i(o) {
    return o != null && n(o.length) && !e(o);
  }
  return dd = i, dd;
}
var hd, yx;
function xi() {
  if (yx) return hd;
  yx = 1;
  var e = PN(), n = lv(), i = Gr();
  function o(s) {
    return i(s) ? e(s) : n(s);
  }
  return hd = o, hd;
}
var pd, _x;
function fq() {
  if (_x) return pd;
  _x = 1;
  var e = Gs(), n = xi();
  function i(o, s) {
    return o && e(s, n(s), o);
  }
  return pd = i, pd;
}
var md, xx;
function dq() {
  if (xx) return md;
  xx = 1;
  function e(n) {
    var i = [];
    if (n != null)
      for (var o in Object(n))
        i.push(o);
    return i;
  }
  return md = e, md;
}
var gd, wx;
function hq() {
  if (wx) return gd;
  wx = 1;
  var e = Kn(), n = Xu(), i = dq(), o = Object.prototype, s = o.hasOwnProperty;
  function u(l) {
    if (!e(l))
      return i(l);
    var c = n(l), d = [];
    for (var h in l)
      h == "constructor" && (c || !s.call(l, h)) || d.push(h);
    return d;
  }
  return gd = u, gd;
}
var vd, bx;
function Xi() {
  if (bx) return vd;
  bx = 1;
  var e = PN(), n = hq(), i = Gr();
  function o(s) {
    return i(s) ? e(s, !0) : n(s);
  }
  return vd = o, vd;
}
var yd, Sx;
function pq() {
  if (Sx) return yd;
  Sx = 1;
  var e = Gs(), n = Xi();
  function i(o, s) {
    return o && e(s, n(s), o);
  }
  return yd = i, yd;
}
var Es = { exports: {} };
Es.exports;
var Ex;
function LN() {
  return Ex || (Ex = 1, (function(e, n) {
    var i = vr(), o = n && !n.nodeType && n, s = o && !0 && e && !e.nodeType && e, u = s && s.exports === o, l = u ? i.Buffer : void 0, c = l ? l.allocUnsafe : void 0;
    function d(h, p) {
      if (p)
        return h.slice();
      var m = h.length, g = c ? c(m) : new h.constructor(m);
      return h.copy(g), g;
    }
    e.exports = d;
  })(Es, Es.exports)), Es.exports;
}
var _d, Cx;
function qN() {
  if (Cx) return _d;
  Cx = 1;
  function e(n, i) {
    var o = -1, s = n.length;
    for (i || (i = Array(s)); ++o < s; )
      i[o] = n[o];
    return i;
  }
  return _d = e, _d;
}
var xd, Nx;
function ON() {
  if (Nx) return xd;
  Nx = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length, u = 0, l = []; ++o < s; ) {
      var c = n[o];
      i(c, o, n) && (l[u++] = c);
    }
    return l;
  }
  return xd = e, xd;
}
var wd, kx;
function $N() {
  if (kx) return wd;
  kx = 1;
  function e() {
    return [];
  }
  return wd = e, wd;
}
var bd, jx;
function cv() {
  if (jx) return bd;
  jx = 1;
  var e = ON(), n = $N(), i = Object.prototype, o = i.propertyIsEnumerable, s = Object.getOwnPropertySymbols, u = s ? function(l) {
    return l == null ? [] : (l = Object(l), e(s(l), function(c) {
      return o.call(l, c);
    }));
  } : n;
  return bd = u, bd;
}
var Sd, Rx;
function mq() {
  if (Rx) return Sd;
  Rx = 1;
  var e = Gs(), n = cv();
  function i(o, s) {
    return e(o, n(o), s);
  }
  return Sd = i, Sd;
}
var Ed, Mx;
function fv() {
  if (Mx) return Ed;
  Mx = 1;
  function e(n, i) {
    for (var o = -1, s = i.length, u = n.length; ++o < s; )
      n[u + o] = i[o];
    return n;
  }
  return Ed = e, Ed;
}
var Cd, Tx;
function Ku() {
  if (Tx) return Cd;
  Tx = 1;
  var e = AN(), n = e(Object.getPrototypeOf, Object);
  return Cd = n, Cd;
}
var Nd, Ix;
function DN() {
  if (Ix) return Nd;
  Ix = 1;
  var e = fv(), n = Ku(), i = cv(), o = $N(), s = Object.getOwnPropertySymbols, u = s ? function(l) {
    for (var c = []; l; )
      e(c, i(l)), l = n(l);
    return c;
  } : o;
  return Nd = u, Nd;
}
var kd, Px;
function gq() {
  if (Px) return kd;
  Px = 1;
  var e = Gs(), n = DN();
  function i(o, s) {
    return e(o, n(o), s);
  }
  return kd = i, kd;
}
var jd, Ax;
function zN() {
  if (Ax) return jd;
  Ax = 1;
  var e = fv(), n = Dt();
  function i(o, s, u) {
    var l = s(o);
    return n(o) ? l : e(l, u(o));
  }
  return jd = i, jd;
}
var Rd, Lx;
function FN() {
  if (Lx) return Rd;
  Lx = 1;
  var e = zN(), n = cv(), i = xi();
  function o(s) {
    return e(s, i, n);
  }
  return Rd = o, Rd;
}
var Md, qx;
function vq() {
  if (qx) return Md;
  qx = 1;
  var e = zN(), n = DN(), i = Xi();
  function o(s) {
    return e(s, i, n);
  }
  return Md = o, Md;
}
var Td, Ox;
function yq() {
  if (Ox) return Td;
  Ox = 1;
  var e = Yi(), n = vr(), i = e(n, "DataView");
  return Td = i, Td;
}
var Id, $x;
function _q() {
  if ($x) return Id;
  $x = 1;
  var e = Yi(), n = vr(), i = e(n, "Promise");
  return Id = i, Id;
}
var Pd, Dx;
function BN() {
  if (Dx) return Pd;
  Dx = 1;
  var e = Yi(), n = vr(), i = e(n, "Set");
  return Pd = i, Pd;
}
var Ad, zx;
function xq() {
  if (zx) return Ad;
  zx = 1;
  var e = Yi(), n = vr(), i = e(n, "WeakMap");
  return Ad = i, Ad;
}
var Ld, Fx;
function zo() {
  if (Fx) return Ld;
  Fx = 1;
  var e = yq(), n = iv(), i = _q(), o = BN(), s = xq(), u = Wi(), l = TN(), c = "[object Map]", d = "[object Object]", h = "[object Promise]", p = "[object Set]", m = "[object WeakMap]", g = "[object DataView]", y = l(e), w = l(n), C = l(i), b = l(o), S = l(s), N = u;
  return (e && N(new e(new ArrayBuffer(1))) != g || n && N(new n()) != c || i && N(i.resolve()) != h || o && N(new o()) != p || s && N(new s()) != m) && (N = function(E) {
    var k = u(E), R = k == d ? E.constructor : void 0, M = R ? l(R) : "";
    if (M)
      switch (M) {
        case y:
          return g;
        case w:
          return c;
        case C:
          return h;
        case b:
          return p;
        case S:
          return m;
      }
    return k;
  }), Ld = N, Ld;
}
var qd, Bx;
function wq() {
  if (Bx) return qd;
  Bx = 1;
  var e = Object.prototype, n = e.hasOwnProperty;
  function i(o) {
    var s = o.length, u = new o.constructor(s);
    return s && typeof o[0] == "string" && n.call(o, "index") && (u.index = o.index, u.input = o.input), u;
  }
  return qd = i, qd;
}
var Od, Hx;
function HN() {
  if (Hx) return Od;
  Hx = 1;
  var e = vr(), n = e.Uint8Array;
  return Od = n, Od;
}
var $d, Vx;
function dv() {
  if (Vx) return $d;
  Vx = 1;
  var e = HN();
  function n(i) {
    var o = new i.constructor(i.byteLength);
    return new e(o).set(new e(i)), o;
  }
  return $d = n, $d;
}
var Dd, Ux;
function bq() {
  if (Ux) return Dd;
  Ux = 1;
  var e = dv();
  function n(i, o) {
    var s = o ? e(i.buffer) : i.buffer;
    return new i.constructor(s, i.byteOffset, i.byteLength);
  }
  return Dd = n, Dd;
}
var zd, Gx;
function Sq() {
  if (Gx) return zd;
  Gx = 1;
  var e = /\w*$/;
  function n(i) {
    var o = new i.constructor(i.source, e.exec(i));
    return o.lastIndex = i.lastIndex, o;
  }
  return zd = n, zd;
}
var Fd, Wx;
function Eq() {
  if (Wx) return Fd;
  Wx = 1;
  var e = $o(), n = e ? e.prototype : void 0, i = n ? n.valueOf : void 0;
  function o(s) {
    return i ? Object(i.call(s)) : {};
  }
  return Fd = o, Fd;
}
var Bd, Yx;
function VN() {
  if (Yx) return Bd;
  Yx = 1;
  var e = dv();
  function n(i, o) {
    var s = o ? e(i.buffer) : i.buffer;
    return new i.constructor(s, i.byteOffset, i.length);
  }
  return Bd = n, Bd;
}
var Hd, Xx;
function Cq() {
  if (Xx) return Hd;
  Xx = 1;
  var e = dv(), n = bq(), i = Sq(), o = Eq(), s = VN(), u = "[object Boolean]", l = "[object Date]", c = "[object Map]", d = "[object Number]", h = "[object RegExp]", p = "[object Set]", m = "[object String]", g = "[object Symbol]", y = "[object ArrayBuffer]", w = "[object DataView]", C = "[object Float32Array]", b = "[object Float64Array]", S = "[object Int8Array]", N = "[object Int16Array]", E = "[object Int32Array]", k = "[object Uint8Array]", R = "[object Uint8ClampedArray]", M = "[object Uint16Array]", I = "[object Uint32Array]";
  function q(A, G, z) {
    var ee = A.constructor;
    switch (G) {
      case y:
        return e(A);
      case u:
      case l:
        return new ee(+A);
      case w:
        return n(A, z);
      case C:
      case b:
      case S:
      case N:
      case E:
      case k:
      case R:
      case M:
      case I:
        return s(A, z);
      case c:
        return new ee();
      case d:
      case m:
        return new ee(A);
      case h:
        return i(A);
      case p:
        return new ee();
      case g:
        return o(A);
    }
  }
  return Hd = q, Hd;
}
var Vd, Kx;
function UN() {
  if (Kx) return Vd;
  Kx = 1;
  var e = Kn(), n = Object.create, i = /* @__PURE__ */ (function() {
    function o() {
    }
    return function(s) {
      if (!e(s))
        return {};
      if (n)
        return n(s);
      o.prototype = s;
      var u = new o();
      return o.prototype = void 0, u;
    };
  })();
  return Vd = i, Vd;
}
var Ud, Qx;
function GN() {
  if (Qx) return Ud;
  Qx = 1;
  var e = UN(), n = Ku(), i = Xu();
  function o(s) {
    return typeof s.constructor == "function" && !i(s) ? e(n(s)) : {};
  }
  return Ud = o, Ud;
}
var Gd, Zx;
function Nq() {
  if (Zx) return Gd;
  Zx = 1;
  var e = zo(), n = Rr(), i = "[object Map]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return Gd = o, Gd;
}
var Wd, Jx;
function kq() {
  if (Jx) return Wd;
  Jx = 1;
  var e = Nq(), n = Yu(), i = uv(), o = i && i.isMap, s = o ? n(o) : e;
  return Wd = s, Wd;
}
var Yd, ew;
function jq() {
  if (ew) return Yd;
  ew = 1;
  var e = zo(), n = Rr(), i = "[object Set]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return Yd = o, Yd;
}
var Xd, tw;
function Rq() {
  if (tw) return Xd;
  tw = 1;
  var e = jq(), n = Yu(), i = uv(), o = i && i.isSet, s = o ? n(o) : e;
  return Xd = s, Xd;
}
var Kd, nw;
function WN() {
  if (nw) return Kd;
  nw = 1;
  var e = Vu(), n = sv(), i = Gu(), o = fq(), s = pq(), u = LN(), l = qN(), c = mq(), d = gq(), h = FN(), p = vq(), m = zo(), g = wq(), y = Cq(), w = GN(), C = Dt(), b = Do(), S = kq(), N = Kn(), E = Rq(), k = xi(), R = Xi(), M = 1, I = 2, q = 4, A = "[object Arguments]", G = "[object Array]", z = "[object Boolean]", ee = "[object Date]", B = "[object Error]", T = "[object Function]", H = "[object GeneratorFunction]", W = "[object Map]", J = "[object Number]", D = "[object Object]", F = "[object RegExp]", X = "[object Set]", P = "[object String]", U = "[object Symbol]", fe = "[object WeakMap]", $ = "[object ArrayBuffer]", Z = "[object DataView]", te = "[object Float32Array]", se = "[object Float64Array]", Y = "[object Int8Array]", le = "[object Int16Array]", ne = "[object Int32Array]", de = "[object Uint8Array]", we = "[object Uint8ClampedArray]", ve = "[object Uint16Array]", Ce = "[object Uint32Array]", be = {};
  be[A] = be[G] = be[$] = be[Z] = be[z] = be[ee] = be[te] = be[se] = be[Y] = be[le] = be[ne] = be[W] = be[J] = be[D] = be[F] = be[X] = be[P] = be[U] = be[de] = be[we] = be[ve] = be[Ce] = !0, be[B] = be[T] = be[fe] = !1;
  function ze(Ne, ft, gt, Ve, et, ut) {
    var Ze, tt = ft & M, it = ft & I, Et = ft & q;
    if (gt && (Ze = et ? gt(Ne, Ve, et, ut) : gt(Ne)), Ze !== void 0)
      return Ze;
    if (!N(Ne))
      return Ne;
    var Ct = C(Ne);
    if (Ct) {
      if (Ze = g(Ne), !tt)
        return l(Ne, Ze);
    } else {
      var lt = m(Ne), zt = lt == T || lt == H;
      if (b(Ne))
        return u(Ne, tt);
      if (lt == D || lt == A || zt && !et) {
        if (Ze = it || zt ? {} : w(Ne), !tt)
          return it ? d(Ne, s(Ze, Ne)) : c(Ne, o(Ze, Ne));
      } else {
        if (!be[lt])
          return et ? Ne : {};
        Ze = y(Ne, lt, tt);
      }
    }
    ut || (ut = new e());
    var Qt = ut.get(Ne);
    if (Qt)
      return Qt;
    ut.set(Ne, Ze), E(Ne) ? Ne.forEach(function(jt) {
      Ze.add(ze(jt, ft, gt, jt, Ne, ut));
    }) : S(Ne) && Ne.forEach(function(jt, Xe) {
      Ze.set(Xe, ze(jt, ft, gt, Xe, Ne, ut));
    });
    var Zt = Et ? it ? p : h : it ? R : k, kn = Ct ? void 0 : Zt(Ne);
    return n(kn || Ne, function(jt, Xe) {
      kn && (Xe = jt, jt = Ne[Xe]), i(Ze, Xe, ze(jt, ft, gt, Xe, Ne, ut));
    }), Ze;
  }
  return Kd = ze, Kd;
}
var Qd, rw;
function Mq() {
  if (rw) return Qd;
  rw = 1;
  var e = WN(), n = 4;
  function i(o) {
    return e(o, n);
  }
  return Qd = i, Qd;
}
var Zd, iw;
function hv() {
  if (iw) return Zd;
  iw = 1;
  function e(n) {
    return function() {
      return n;
    };
  }
  return Zd = e, Zd;
}
var Jd, ow;
function Tq() {
  if (ow) return Jd;
  ow = 1;
  function e(n) {
    return function(i, o, s) {
      for (var u = -1, l = Object(i), c = s(i), d = c.length; d--; ) {
        var h = c[n ? d : ++u];
        if (o(l[h], h, l) === !1)
          break;
      }
      return i;
    };
  }
  return Jd = e, Jd;
}
var eh, sw;
function pv() {
  if (sw) return eh;
  sw = 1;
  var e = Tq(), n = e();
  return eh = n, eh;
}
var th, aw;
function mv() {
  if (aw) return th;
  aw = 1;
  var e = pv(), n = xi();
  function i(o, s) {
    return o && e(o, s, n);
  }
  return th = i, th;
}
var nh, uw;
function Iq() {
  if (uw) return nh;
  uw = 1;
  var e = Gr();
  function n(i, o) {
    return function(s, u) {
      if (s == null)
        return s;
      if (!e(s))
        return i(s, u);
      for (var l = s.length, c = o ? l : -1, d = Object(s); (o ? c-- : ++c < l) && u(d[c], c, d) !== !1; )
        ;
      return s;
    };
  }
  return nh = n, nh;
}
var rh, lw;
function Qu() {
  if (lw) return rh;
  lw = 1;
  var e = mv(), n = Iq(), i = n(e);
  return rh = i, rh;
}
var ih, cw;
function Ki() {
  if (cw) return ih;
  cw = 1;
  function e(n) {
    return n;
  }
  return ih = e, ih;
}
var oh, fw;
function YN() {
  if (fw) return oh;
  fw = 1;
  var e = Ki();
  function n(i) {
    return typeof i == "function" ? i : e;
  }
  return oh = n, oh;
}
var sh, dw;
function XN() {
  if (dw) return sh;
  dw = 1;
  var e = sv(), n = Qu(), i = YN(), o = Dt();
  function s(u, l) {
    var c = o(u) ? e : n;
    return c(u, i(l));
  }
  return sh = s, sh;
}
var ah, hw;
function KN() {
  return hw || (hw = 1, ah = XN()), ah;
}
var uh, pw;
function Pq() {
  if (pw) return uh;
  pw = 1;
  var e = Qu();
  function n(i, o) {
    var s = [];
    return e(i, function(u, l, c) {
      o(u, l, c) && s.push(u);
    }), s;
  }
  return uh = n, uh;
}
var lh, mw;
function Aq() {
  if (mw) return lh;
  mw = 1;
  var e = "__lodash_hash_undefined__";
  function n(i) {
    return this.__data__.set(i, e), this;
  }
  return lh = n, lh;
}
var ch, gw;
function Lq() {
  if (gw) return ch;
  gw = 1;
  function e(n) {
    return this.__data__.has(n);
  }
  return ch = e, ch;
}
var fh, vw;
function QN() {
  if (vw) return fh;
  vw = 1;
  var e = ov(), n = Aq(), i = Lq();
  function o(s) {
    var u = -1, l = s == null ? 0 : s.length;
    for (this.__data__ = new e(); ++u < l; )
      this.add(s[u]);
  }
  return o.prototype.add = o.prototype.push = n, o.prototype.has = i, fh = o, fh;
}
var dh, yw;
function qq() {
  if (yw) return dh;
  yw = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length; ++o < s; )
      if (i(n[o], o, n))
        return !0;
    return !1;
  }
  return dh = e, dh;
}
var hh, _w;
function ZN() {
  if (_w) return hh;
  _w = 1;
  function e(n, i) {
    return n.has(i);
  }
  return hh = e, hh;
}
var ph, xw;
function JN() {
  if (xw) return ph;
  xw = 1;
  var e = QN(), n = qq(), i = ZN(), o = 1, s = 2;
  function u(l, c, d, h, p, m) {
    var g = d & o, y = l.length, w = c.length;
    if (y != w && !(g && w > y))
      return !1;
    var C = m.get(l), b = m.get(c);
    if (C && b)
      return C == c && b == l;
    var S = -1, N = !0, E = d & s ? new e() : void 0;
    for (m.set(l, c), m.set(c, l); ++S < y; ) {
      var k = l[S], R = c[S];
      if (h)
        var M = g ? h(R, k, S, c, l, m) : h(k, R, S, l, c, m);
      if (M !== void 0) {
        if (M)
          continue;
        N = !1;
        break;
      }
      if (E) {
        if (!n(c, function(I, q) {
          if (!i(E, q) && (k === I || p(k, I, d, h, m)))
            return E.push(q);
        })) {
          N = !1;
          break;
        }
      } else if (!(k === R || p(k, R, d, h, m))) {
        N = !1;
        break;
      }
    }
    return m.delete(l), m.delete(c), N;
  }
  return ph = u, ph;
}
var mh, ww;
function Oq() {
  if (ww) return mh;
  ww = 1;
  function e(n) {
    var i = -1, o = Array(n.size);
    return n.forEach(function(s, u) {
      o[++i] = [u, s];
    }), o;
  }
  return mh = e, mh;
}
var gh, bw;
function gv() {
  if (bw) return gh;
  bw = 1;
  function e(n) {
    var i = -1, o = Array(n.size);
    return n.forEach(function(s) {
      o[++i] = s;
    }), o;
  }
  return gh = e, gh;
}
var vh, Sw;
function $q() {
  if (Sw) return vh;
  Sw = 1;
  var e = $o(), n = HN(), i = Oo(), o = JN(), s = Oq(), u = gv(), l = 1, c = 2, d = "[object Boolean]", h = "[object Date]", p = "[object Error]", m = "[object Map]", g = "[object Number]", y = "[object RegExp]", w = "[object Set]", C = "[object String]", b = "[object Symbol]", S = "[object ArrayBuffer]", N = "[object DataView]", E = e ? e.prototype : void 0, k = E ? E.valueOf : void 0;
  function R(M, I, q, A, G, z, ee) {
    switch (q) {
      case N:
        if (M.byteLength != I.byteLength || M.byteOffset != I.byteOffset)
          return !1;
        M = M.buffer, I = I.buffer;
      case S:
        return !(M.byteLength != I.byteLength || !z(new n(M), new n(I)));
      case d:
      case h:
      case g:
        return i(+M, +I);
      case p:
        return M.name == I.name && M.message == I.message;
      case y:
      case C:
        return M == I + "";
      case m:
        var B = s;
      case w:
        var T = A & l;
        if (B || (B = u), M.size != I.size && !T)
          return !1;
        var H = ee.get(M);
        if (H)
          return H == I;
        A |= c, ee.set(M, I);
        var W = o(B(M), B(I), A, G, z, ee);
        return ee.delete(M), W;
      case b:
        if (k)
          return k.call(M) == k.call(I);
    }
    return !1;
  }
  return vh = R, vh;
}
var yh, Ew;
function Dq() {
  if (Ew) return yh;
  Ew = 1;
  var e = FN(), n = 1, i = Object.prototype, o = i.hasOwnProperty;
  function s(u, l, c, d, h, p) {
    var m = c & n, g = e(u), y = g.length, w = e(l), C = w.length;
    if (y != C && !m)
      return !1;
    for (var b = y; b--; ) {
      var S = g[b];
      if (!(m ? S in l : o.call(l, S)))
        return !1;
    }
    var N = p.get(u), E = p.get(l);
    if (N && E)
      return N == l && E == u;
    var k = !0;
    p.set(u, l), p.set(l, u);
    for (var R = m; ++b < y; ) {
      S = g[b];
      var M = u[S], I = l[S];
      if (d)
        var q = m ? d(I, M, S, l, u, p) : d(M, I, S, u, l, p);
      if (!(q === void 0 ? M === I || h(M, I, c, d, p) : q)) {
        k = !1;
        break;
      }
      R || (R = S == "constructor");
    }
    if (k && !R) {
      var A = u.constructor, G = l.constructor;
      A != G && "constructor" in u && "constructor" in l && !(typeof A == "function" && A instanceof A && typeof G == "function" && G instanceof G) && (k = !1);
    }
    return p.delete(u), p.delete(l), k;
  }
  return yh = s, yh;
}
var _h, Cw;
function zq() {
  if (Cw) return _h;
  Cw = 1;
  var e = Vu(), n = JN(), i = $q(), o = Dq(), s = zo(), u = Dt(), l = Do(), c = Ys(), d = 1, h = "[object Arguments]", p = "[object Array]", m = "[object Object]", g = Object.prototype, y = g.hasOwnProperty;
  function w(C, b, S, N, E, k) {
    var R = u(C), M = u(b), I = R ? p : s(C), q = M ? p : s(b);
    I = I == h ? m : I, q = q == h ? m : q;
    var A = I == m, G = q == m, z = I == q;
    if (z && l(C)) {
      if (!l(b))
        return !1;
      R = !0, A = !1;
    }
    if (z && !A)
      return k || (k = new e()), R || c(C) ? n(C, b, S, N, E, k) : i(C, b, I, S, N, E, k);
    if (!(S & d)) {
      var ee = A && y.call(C, "__wrapped__"), B = G && y.call(b, "__wrapped__");
      if (ee || B) {
        var T = ee ? C.value() : C, H = B ? b.value() : b;
        return k || (k = new e()), E(T, H, S, N, k);
      }
    }
    return z ? (k || (k = new e()), o(C, b, S, N, E, k)) : !1;
  }
  return _h = w, _h;
}
var xh, Nw;
function ek() {
  if (Nw) return xh;
  Nw = 1;
  var e = zq(), n = Rr();
  function i(o, s, u, l, c) {
    return o === s ? !0 : o == null || s == null || !n(o) && !n(s) ? o !== o && s !== s : e(o, s, u, l, i, c);
  }
  return xh = i, xh;
}
var wh, kw;
function Fq() {
  if (kw) return wh;
  kw = 1;
  var e = Vu(), n = ek(), i = 1, o = 2;
  function s(u, l, c, d) {
    var h = c.length, p = h, m = !d;
    if (u == null)
      return !p;
    for (u = Object(u); h--; ) {
      var g = c[h];
      if (m && g[2] ? g[1] !== u[g[0]] : !(g[0] in u))
        return !1;
    }
    for (; ++h < p; ) {
      g = c[h];
      var y = g[0], w = u[y], C = g[1];
      if (m && g[2]) {
        if (w === void 0 && !(y in u))
          return !1;
      } else {
        var b = new e();
        if (d)
          var S = d(w, C, y, u, l, b);
        if (!(S === void 0 ? n(C, w, i | o, d, b) : S))
          return !1;
      }
    }
    return !0;
  }
  return wh = s, wh;
}
var bh, jw;
function tk() {
  if (jw) return bh;
  jw = 1;
  var e = Kn();
  function n(i) {
    return i === i && !e(i);
  }
  return bh = n, bh;
}
var Sh, Rw;
function Bq() {
  if (Rw) return Sh;
  Rw = 1;
  var e = tk(), n = xi();
  function i(o) {
    for (var s = n(o), u = s.length; u--; ) {
      var l = s[u], c = o[l];
      s[u] = [l, c, e(c)];
    }
    return s;
  }
  return Sh = i, Sh;
}
var Eh, Mw;
function nk() {
  if (Mw) return Eh;
  Mw = 1;
  function e(n, i) {
    return function(o) {
      return o == null ? !1 : o[n] === i && (i !== void 0 || n in Object(o));
    };
  }
  return Eh = e, Eh;
}
var Ch, Tw;
function Hq() {
  if (Tw) return Ch;
  Tw = 1;
  var e = Fq(), n = Bq(), i = nk();
  function o(s) {
    var u = n(s);
    return u.length == 1 && u[0][2] ? i(u[0][0], u[0][1]) : function(l) {
      return l === s || e(l, s, u);
    };
  }
  return Ch = o, Ch;
}
var Nh, Iw;
function Fo() {
  if (Iw) return Nh;
  Iw = 1;
  var e = Wi(), n = Rr(), i = "[object Symbol]";
  function o(s) {
    return typeof s == "symbol" || n(s) && e(s) == i;
  }
  return Nh = o, Nh;
}
var kh, Pw;
function vv() {
  if (Pw) return kh;
  Pw = 1;
  var e = Dt(), n = Fo(), i = /\.|\[(?:[^[\]]*|(["'])(?:(?!\1)[^\\]|\\.)*?\1)\]/, o = /^\w*$/;
  function s(u, l) {
    if (e(u))
      return !1;
    var c = typeof u;
    return c == "number" || c == "symbol" || c == "boolean" || u == null || n(u) ? !0 : o.test(u) || !i.test(u) || l != null && u in Object(l);
  }
  return kh = s, kh;
}
var jh, Aw;
function Vq() {
  if (Aw) return jh;
  Aw = 1;
  var e = ov(), n = "Expected a function";
  function i(o, s) {
    if (typeof o != "function" || s != null && typeof s != "function")
      throw new TypeError(n);
    var u = function() {
      var l = arguments, c = s ? s.apply(this, l) : l[0], d = u.cache;
      if (d.has(c))
        return d.get(c);
      var h = o.apply(this, l);
      return u.cache = d.set(c, h) || d, h;
    };
    return u.cache = new (i.Cache || e)(), u;
  }
  return i.Cache = e, jh = i, jh;
}
var Rh, Lw;
function Uq() {
  if (Lw) return Rh;
  Lw = 1;
  var e = Vq(), n = 500;
  function i(o) {
    var s = e(o, function(l) {
      return u.size === n && u.clear(), l;
    }), u = s.cache;
    return s;
  }
  return Rh = i, Rh;
}
var Mh, qw;
function Gq() {
  if (qw) return Mh;
  qw = 1;
  var e = Uq(), n = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g, i = /\\(\\)?/g, o = e(function(s) {
    var u = [];
    return s.charCodeAt(0) === 46 && u.push(""), s.replace(n, function(l, c, d, h) {
      u.push(d ? h.replace(i, "$1") : c || l);
    }), u;
  });
  return Mh = o, Mh;
}
var Th, Ow;
function Zu() {
  if (Ow) return Th;
  Ow = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length, u = Array(s); ++o < s; )
      u[o] = i(n[o], o, n);
    return u;
  }
  return Th = e, Th;
}
var Ih, $w;
function Wq() {
  if ($w) return Ih;
  $w = 1;
  var e = $o(), n = Zu(), i = Dt(), o = Fo(), s = e ? e.prototype : void 0, u = s ? s.toString : void 0;
  function l(c) {
    if (typeof c == "string")
      return c;
    if (i(c))
      return n(c, l) + "";
    if (o(c))
      return u ? u.call(c) : "";
    var d = c + "";
    return d == "0" && 1 / c == -1 / 0 ? "-0" : d;
  }
  return Ih = l, Ih;
}
var Ph, Dw;
function rk() {
  if (Dw) return Ph;
  Dw = 1;
  var e = Wq();
  function n(i) {
    return i == null ? "" : e(i);
  }
  return Ph = n, Ph;
}
var Ah, zw;
function Ju() {
  if (zw) return Ah;
  zw = 1;
  var e = Dt(), n = vv(), i = Gq(), o = rk();
  function s(u, l) {
    return e(u) ? u : n(u, l) ? [u] : i(o(u));
  }
  return Ah = s, Ah;
}
var Lh, Fw;
function Xs() {
  if (Fw) return Lh;
  Fw = 1;
  var e = Fo();
  function n(i) {
    if (typeof i == "string" || e(i))
      return i;
    var o = i + "";
    return o == "0" && 1 / i == -1 / 0 ? "-0" : o;
  }
  return Lh = n, Lh;
}
var qh, Bw;
function el() {
  if (Bw) return qh;
  Bw = 1;
  var e = Ju(), n = Xs();
  function i(o, s) {
    s = e(s, o);
    for (var u = 0, l = s.length; o != null && u < l; )
      o = o[n(s[u++])];
    return u && u == l ? o : void 0;
  }
  return qh = i, qh;
}
var Oh, Hw;
function Yq() {
  if (Hw) return Oh;
  Hw = 1;
  var e = el();
  function n(i, o, s) {
    var u = i == null ? void 0 : e(i, o);
    return u === void 0 ? s : u;
  }
  return Oh = n, Oh;
}
var $h, Vw;
function Xq() {
  if (Vw) return $h;
  Vw = 1;
  function e(n, i) {
    return n != null && i in Object(n);
  }
  return $h = e, $h;
}
var Dh, Uw;
function ik() {
  if (Uw) return Dh;
  Uw = 1;
  var e = Ju(), n = Ws(), i = Dt(), o = Wu(), s = av(), u = Xs();
  function l(c, d, h) {
    d = e(d, c);
    for (var p = -1, m = d.length, g = !1; ++p < m; ) {
      var y = u(d[p]);
      if (!(g = c != null && h(c, y)))
        break;
      c = c[y];
    }
    return g || ++p != m ? g : (m = c == null ? 0 : c.length, !!m && s(m) && o(y, m) && (i(c) || n(c)));
  }
  return Dh = l, Dh;
}
var zh, Gw;
function ok() {
  if (Gw) return zh;
  Gw = 1;
  var e = Xq(), n = ik();
  function i(o, s) {
    return o != null && n(o, s, e);
  }
  return zh = i, zh;
}
var Fh, Ww;
function Kq() {
  if (Ww) return Fh;
  Ww = 1;
  var e = ek(), n = Yq(), i = ok(), o = vv(), s = tk(), u = nk(), l = Xs(), c = 1, d = 2;
  function h(p, m) {
    return o(p) && s(m) ? u(l(p), m) : function(g) {
      var y = n(g, p);
      return y === void 0 && y === m ? i(g, p) : e(m, y, c | d);
    };
  }
  return Fh = h, Fh;
}
var Bh, Yw;
function sk() {
  if (Yw) return Bh;
  Yw = 1;
  function e(n) {
    return function(i) {
      return i == null ? void 0 : i[n];
    };
  }
  return Bh = e, Bh;
}
var Hh, Xw;
function Qq() {
  if (Xw) return Hh;
  Xw = 1;
  var e = el();
  function n(i) {
    return function(o) {
      return e(o, i);
    };
  }
  return Hh = n, Hh;
}
var Vh, Kw;
function Zq() {
  if (Kw) return Vh;
  Kw = 1;
  var e = sk(), n = Qq(), i = vv(), o = Xs();
  function s(u) {
    return i(u) ? e(o(u)) : n(u);
  }
  return Vh = s, Vh;
}
var Uh, Qw;
function Wr() {
  if (Qw) return Uh;
  Qw = 1;
  var e = Hq(), n = Kq(), i = Ki(), o = Dt(), s = Zq();
  function u(l) {
    return typeof l == "function" ? l : l == null ? i : typeof l == "object" ? o(l) ? n(l[0], l[1]) : e(l) : s(l);
  }
  return Uh = u, Uh;
}
var Gh, Zw;
function ak() {
  if (Zw) return Gh;
  Zw = 1;
  var e = ON(), n = Pq(), i = Wr(), o = Dt();
  function s(u, l) {
    var c = o(u) ? e : n;
    return c(u, i(l, 3));
  }
  return Gh = s, Gh;
}
var Wh, Jw;
function Jq() {
  if (Jw) return Wh;
  Jw = 1;
  var e = Object.prototype, n = e.hasOwnProperty;
  function i(o, s) {
    return o != null && n.call(o, s);
  }
  return Wh = i, Wh;
}
var Yh, eb;
function uk() {
  if (eb) return Yh;
  eb = 1;
  var e = Jq(), n = ik();
  function i(o, s) {
    return o != null && n(o, s, e);
  }
  return Yh = i, Yh;
}
var Xh, tb;
function eO() {
  if (tb) return Xh;
  tb = 1;
  var e = lv(), n = zo(), i = Ws(), o = Dt(), s = Gr(), u = Do(), l = Xu(), c = Ys(), d = "[object Map]", h = "[object Set]", p = Object.prototype, m = p.hasOwnProperty;
  function g(y) {
    if (y == null)
      return !0;
    if (s(y) && (o(y) || typeof y == "string" || typeof y.splice == "function" || u(y) || c(y) || i(y)))
      return !y.length;
    var w = n(y);
    if (w == d || w == h)
      return !y.size;
    if (l(y))
      return !e(y).length;
    for (var C in y)
      if (m.call(y, C))
        return !1;
    return !0;
  }
  return Xh = g, Xh;
}
var Kh, nb;
function lk() {
  if (nb) return Kh;
  nb = 1;
  function e(n) {
    return n === void 0;
  }
  return Kh = e, Kh;
}
var Qh, rb;
function ck() {
  if (rb) return Qh;
  rb = 1;
  var e = Qu(), n = Gr();
  function i(o, s) {
    var u = -1, l = n(o) ? Array(o.length) : [];
    return e(o, function(c, d, h) {
      l[++u] = s(c, d, h);
    }), l;
  }
  return Qh = i, Qh;
}
var Zh, ib;
function fk() {
  if (ib) return Zh;
  ib = 1;
  var e = Zu(), n = Wr(), i = ck(), o = Dt();
  function s(u, l) {
    var c = o(u) ? e : i;
    return c(u, n(l, 3));
  }
  return Zh = s, Zh;
}
var Jh, ob;
function tO() {
  if (ob) return Jh;
  ob = 1;
  function e(n, i, o, s) {
    var u = -1, l = n == null ? 0 : n.length;
    for (s && l && (o = n[++u]); ++u < l; )
      o = i(o, n[u], u, n);
    return o;
  }
  return Jh = e, Jh;
}
var ep, sb;
function nO() {
  if (sb) return ep;
  sb = 1;
  function e(n, i, o, s, u) {
    return u(n, function(l, c, d) {
      o = s ? (s = !1, l) : i(o, l, c, d);
    }), o;
  }
  return ep = e, ep;
}
var tp, ab;
function dk() {
  if (ab) return tp;
  ab = 1;
  var e = tO(), n = Qu(), i = Wr(), o = nO(), s = Dt();
  function u(l, c, d) {
    var h = s(l) ? e : o, p = arguments.length < 3;
    return h(l, i(c, 4), d, p, n);
  }
  return tp = u, tp;
}
var np, ub;
function rO() {
  if (ub) return np;
  ub = 1;
  var e = Wi(), n = Dt(), i = Rr(), o = "[object String]";
  function s(u) {
    return typeof u == "string" || !n(u) && i(u) && e(u) == o;
  }
  return np = s, np;
}
var rp, lb;
function iO() {
  if (lb) return rp;
  lb = 1;
  var e = sk(), n = e("length");
  return rp = n, rp;
}
var ip, cb;
function oO() {
  if (cb) return ip;
  cb = 1;
  var e = "\\ud800-\\udfff", n = "\\u0300-\\u036f", i = "\\ufe20-\\ufe2f", o = "\\u20d0-\\u20ff", s = n + i + o, u = "\\ufe0e\\ufe0f", l = "\\u200d", c = RegExp("[" + l + e + s + u + "]");
  function d(h) {
    return c.test(h);
  }
  return ip = d, ip;
}
var op, fb;
function sO() {
  if (fb) return op;
  fb = 1;
  var e = "\\ud800-\\udfff", n = "\\u0300-\\u036f", i = "\\ufe20-\\ufe2f", o = "\\u20d0-\\u20ff", s = n + i + o, u = "\\ufe0e\\ufe0f", l = "[" + e + "]", c = "[" + s + "]", d = "\\ud83c[\\udffb-\\udfff]", h = "(?:" + c + "|" + d + ")", p = "[^" + e + "]", m = "(?:\\ud83c[\\udde6-\\uddff]){2}", g = "[\\ud800-\\udbff][\\udc00-\\udfff]", y = "\\u200d", w = h + "?", C = "[" + u + "]?", b = "(?:" + y + "(?:" + [p, m, g].join("|") + ")" + C + w + ")*", S = C + w + b, N = "(?:" + [p + c + "?", c, m, g, l].join("|") + ")", E = RegExp(d + "(?=" + d + ")|" + N + S, "g");
  function k(R) {
    for (var M = E.lastIndex = 0; E.test(R); )
      ++M;
    return M;
  }
  return op = k, op;
}
var sp, db;
function aO() {
  if (db) return sp;
  db = 1;
  var e = iO(), n = oO(), i = sO();
  function o(s) {
    return n(s) ? i(s) : e(s);
  }
  return sp = o, sp;
}
var ap, hb;
function uO() {
  if (hb) return ap;
  hb = 1;
  var e = lv(), n = zo(), i = Gr(), o = rO(), s = aO(), u = "[object Map]", l = "[object Set]";
  function c(d) {
    if (d == null)
      return 0;
    if (i(d))
      return o(d) ? s(d) : d.length;
    var h = n(d);
    return h == u || h == l ? d.size : e(d).length;
  }
  return ap = c, ap;
}
var up, pb;
function lO() {
  if (pb) return up;
  pb = 1;
  var e = sv(), n = UN(), i = mv(), o = Wr(), s = Ku(), u = Dt(), l = Do(), c = Us(), d = Kn(), h = Ys();
  function p(m, g, y) {
    var w = u(m), C = w || l(m) || h(m);
    if (g = o(g, 4), y == null) {
      var b = m && m.constructor;
      C ? y = w ? new b() : [] : d(m) ? y = c(b) ? n(s(m)) : {} : y = {};
    }
    return (C ? e : i)(m, function(S, N, E) {
      return g(y, S, N, E);
    }), y;
  }
  return up = p, up;
}
var lp, mb;
function cO() {
  if (mb) return lp;
  mb = 1;
  var e = $o(), n = Ws(), i = Dt(), o = e ? e.isConcatSpreadable : void 0;
  function s(u) {
    return i(u) || n(u) || !!(o && u && u[o]);
  }
  return lp = s, lp;
}
var cp, gb;
function yv() {
  if (gb) return cp;
  gb = 1;
  var e = fv(), n = cO();
  function i(o, s, u, l, c) {
    var d = -1, h = o.length;
    for (u || (u = n), c || (c = []); ++d < h; ) {
      var p = o[d];
      s > 0 && u(p) ? s > 1 ? i(p, s - 1, u, l, c) : e(c, p) : l || (c[c.length] = p);
    }
    return c;
  }
  return cp = i, cp;
}
var fp, vb;
function fO() {
  if (vb) return fp;
  vb = 1;
  function e(n, i, o) {
    switch (o.length) {
      case 0:
        return n.call(i);
      case 1:
        return n.call(i, o[0]);
      case 2:
        return n.call(i, o[0], o[1]);
      case 3:
        return n.call(i, o[0], o[1], o[2]);
    }
    return n.apply(i, o);
  }
  return fp = e, fp;
}
var dp, yb;
function hk() {
  if (yb) return dp;
  yb = 1;
  var e = fO(), n = Math.max;
  function i(o, s, u) {
    return s = n(s === void 0 ? o.length - 1 : s, 0), function() {
      for (var l = arguments, c = -1, d = n(l.length - s, 0), h = Array(d); ++c < d; )
        h[c] = l[s + c];
      c = -1;
      for (var p = Array(s + 1); ++c < s; )
        p[c] = l[c];
      return p[s] = u(h), e(o, this, p);
    };
  }
  return dp = i, dp;
}
var hp, _b;
function dO() {
  if (_b) return hp;
  _b = 1;
  var e = hv(), n = IN(), i = Ki(), o = n ? function(s, u) {
    return n(s, "toString", {
      configurable: !0,
      enumerable: !1,
      value: e(u),
      writable: !0
    });
  } : i;
  return hp = o, hp;
}
var pp, xb;
function hO() {
  if (xb) return pp;
  xb = 1;
  var e = 800, n = 16, i = Date.now;
  function o(s) {
    var u = 0, l = 0;
    return function() {
      var c = i(), d = n - (c - l);
      if (l = c, d > 0) {
        if (++u >= e)
          return arguments[0];
      } else
        u = 0;
      return s.apply(void 0, arguments);
    };
  }
  return pp = o, pp;
}
var mp, wb;
function pk() {
  if (wb) return mp;
  wb = 1;
  var e = dO(), n = hO(), i = n(e);
  return mp = i, mp;
}
var gp, bb;
function tl() {
  if (bb) return gp;
  bb = 1;
  var e = Ki(), n = hk(), i = pk();
  function o(s, u) {
    return i(n(s, u, e), s + "");
  }
  return gp = o, gp;
}
var vp, Sb;
function mk() {
  if (Sb) return vp;
  Sb = 1;
  function e(n, i, o, s) {
    for (var u = n.length, l = o + (s ? 1 : -1); s ? l-- : ++l < u; )
      if (i(n[l], l, n))
        return l;
    return -1;
  }
  return vp = e, vp;
}
var yp, Eb;
function pO() {
  if (Eb) return yp;
  Eb = 1;
  function e(n) {
    return n !== n;
  }
  return yp = e, yp;
}
var _p, Cb;
function mO() {
  if (Cb) return _p;
  Cb = 1;
  function e(n, i, o) {
    for (var s = o - 1, u = n.length; ++s < u; )
      if (n[s] === i)
        return s;
    return -1;
  }
  return _p = e, _p;
}
var xp, Nb;
function gO() {
  if (Nb) return xp;
  Nb = 1;
  var e = mk(), n = pO(), i = mO();
  function o(s, u, l) {
    return u === u ? i(s, u, l) : e(s, n, l);
  }
  return xp = o, xp;
}
var wp, kb;
function vO() {
  if (kb) return wp;
  kb = 1;
  var e = gO();
  function n(i, o) {
    var s = i == null ? 0 : i.length;
    return !!s && e(i, o, 0) > -1;
  }
  return wp = n, wp;
}
var bp, jb;
function yO() {
  if (jb) return bp;
  jb = 1;
  function e(n, i, o) {
    for (var s = -1, u = n == null ? 0 : n.length; ++s < u; )
      if (o(i, n[s]))
        return !0;
    return !1;
  }
  return bp = e, bp;
}
var Sp, Rb;
function _O() {
  if (Rb) return Sp;
  Rb = 1;
  function e() {
  }
  return Sp = e, Sp;
}
var Ep, Mb;
function xO() {
  if (Mb) return Ep;
  Mb = 1;
  var e = BN(), n = _O(), i = gv(), o = 1 / 0, s = e && 1 / i(new e([, -0]))[1] == o ? function(u) {
    return new e(u);
  } : n;
  return Ep = s, Ep;
}
var Cp, Tb;
function wO() {
  if (Tb) return Cp;
  Tb = 1;
  var e = QN(), n = vO(), i = yO(), o = ZN(), s = xO(), u = gv(), l = 200;
  function c(d, h, p) {
    var m = -1, g = n, y = d.length, w = !0, C = [], b = C;
    if (p)
      w = !1, g = i;
    else if (y >= l) {
      var S = h ? null : s(d);
      if (S)
        return u(S);
      w = !1, g = o, b = new e();
    } else
      b = h ? [] : C;
    e:
      for (; ++m < y; ) {
        var N = d[m], E = h ? h(N) : N;
        if (N = p || N !== 0 ? N : 0, w && E === E) {
          for (var k = b.length; k--; )
            if (b[k] === E)
              continue e;
          h && b.push(E), C.push(N);
        } else g(b, E, p) || (b !== C && b.push(E), C.push(N));
      }
    return C;
  }
  return Cp = c, Cp;
}
var Np, Ib;
function gk() {
  if (Ib) return Np;
  Ib = 1;
  var e = Gr(), n = Rr();
  function i(o) {
    return n(o) && e(o);
  }
  return Np = i, Np;
}
var kp, Pb;
function bO() {
  if (Pb) return kp;
  Pb = 1;
  var e = yv(), n = tl(), i = wO(), o = gk(), s = n(function(u) {
    return i(e(u, 1, o, !0));
  });
  return kp = s, kp;
}
var jp, Ab;
function SO() {
  if (Ab) return jp;
  Ab = 1;
  var e = Zu();
  function n(i, o) {
    return e(o, function(s) {
      return i[s];
    });
  }
  return jp = n, jp;
}
var Rp, Lb;
function vk() {
  if (Lb) return Rp;
  Lb = 1;
  var e = SO(), n = xi();
  function i(o) {
    return o == null ? [] : e(o, n(o));
  }
  return Rp = i, Rp;
}
var Mp, qb;
function Qn() {
  if (qb) return Mp;
  qb = 1;
  var e;
  if (typeof rv == "function")
    try {
      e = {
        clone: Mq(),
        constant: hv(),
        each: KN(),
        filter: ak(),
        has: uk(),
        isArray: Dt(),
        isEmpty: eO(),
        isFunction: Us(),
        isUndefined: lk(),
        keys: xi(),
        map: fk(),
        reduce: dk(),
        size: uO(),
        transform: lO(),
        union: bO(),
        values: vk()
      };
    } catch {
    }
  return e || (e = window._), Mp = e, Mp;
}
var Tp, Ob;
function _v() {
  if (Ob) return Tp;
  Ob = 1;
  var e = Qn();
  Tp = s;
  var n = "\0", i = "\0", o = "";
  function s(p) {
    this._isDirected = e.has(p, "directed") ? p.directed : !0, this._isMultigraph = e.has(p, "multigraph") ? p.multigraph : !1, this._isCompound = e.has(p, "compound") ? p.compound : !1, this._label = void 0, this._defaultNodeLabelFn = e.constant(void 0), this._defaultEdgeLabelFn = e.constant(void 0), this._nodes = {}, this._isCompound && (this._parent = {}, this._children = {}, this._children[i] = {}), this._in = {}, this._preds = {}, this._out = {}, this._sucs = {}, this._edgeObjs = {}, this._edgeLabels = {};
  }
  s.prototype._nodeCount = 0, s.prototype._edgeCount = 0, s.prototype.isDirected = function() {
    return this._isDirected;
  }, s.prototype.isMultigraph = function() {
    return this._isMultigraph;
  }, s.prototype.isCompound = function() {
    return this._isCompound;
  }, s.prototype.setGraph = function(p) {
    return this._label = p, this;
  }, s.prototype.graph = function() {
    return this._label;
  }, s.prototype.setDefaultNodeLabel = function(p) {
    return e.isFunction(p) || (p = e.constant(p)), this._defaultNodeLabelFn = p, this;
  }, s.prototype.nodeCount = function() {
    return this._nodeCount;
  }, s.prototype.nodes = function() {
    return e.keys(this._nodes);
  }, s.prototype.sources = function() {
    var p = this;
    return e.filter(this.nodes(), function(m) {
      return e.isEmpty(p._in[m]);
    });
  }, s.prototype.sinks = function() {
    var p = this;
    return e.filter(this.nodes(), function(m) {
      return e.isEmpty(p._out[m]);
    });
  }, s.prototype.setNodes = function(p, m) {
    var g = arguments, y = this;
    return e.each(p, function(w) {
      g.length > 1 ? y.setNode(w, m) : y.setNode(w);
    }), this;
  }, s.prototype.setNode = function(p, m) {
    return e.has(this._nodes, p) ? (arguments.length > 1 && (this._nodes[p] = m), this) : (this._nodes[p] = arguments.length > 1 ? m : this._defaultNodeLabelFn(p), this._isCompound && (this._parent[p] = i, this._children[p] = {}, this._children[i][p] = !0), this._in[p] = {}, this._preds[p] = {}, this._out[p] = {}, this._sucs[p] = {}, ++this._nodeCount, this);
  }, s.prototype.node = function(p) {
    return this._nodes[p];
  }, s.prototype.hasNode = function(p) {
    return e.has(this._nodes, p);
  }, s.prototype.removeNode = function(p) {
    var m = this;
    if (e.has(this._nodes, p)) {
      var g = function(y) {
        m.removeEdge(m._edgeObjs[y]);
      };
      delete this._nodes[p], this._isCompound && (this._removeFromParentsChildList(p), delete this._parent[p], e.each(this.children(p), function(y) {
        m.setParent(y);
      }), delete this._children[p]), e.each(e.keys(this._in[p]), g), delete this._in[p], delete this._preds[p], e.each(e.keys(this._out[p]), g), delete this._out[p], delete this._sucs[p], --this._nodeCount;
    }
    return this;
  }, s.prototype.setParent = function(p, m) {
    if (!this._isCompound)
      throw new Error("Cannot set parent in a non-compound graph");
    if (e.isUndefined(m))
      m = i;
    else {
      m += "";
      for (var g = m; !e.isUndefined(g); g = this.parent(g))
        if (g === p)
          throw new Error("Setting " + m + " as parent of " + p + " would create a cycle");
      this.setNode(m);
    }
    return this.setNode(p), this._removeFromParentsChildList(p), this._parent[p] = m, this._children[m][p] = !0, this;
  }, s.prototype._removeFromParentsChildList = function(p) {
    delete this._children[this._parent[p]][p];
  }, s.prototype.parent = function(p) {
    if (this._isCompound) {
      var m = this._parent[p];
      if (m !== i)
        return m;
    }
  }, s.prototype.children = function(p) {
    if (e.isUndefined(p) && (p = i), this._isCompound) {
      var m = this._children[p];
      if (m)
        return e.keys(m);
    } else {
      if (p === i)
        return this.nodes();
      if (this.hasNode(p))
        return [];
    }
  }, s.prototype.predecessors = function(p) {
    var m = this._preds[p];
    if (m)
      return e.keys(m);
  }, s.prototype.successors = function(p) {
    var m = this._sucs[p];
    if (m)
      return e.keys(m);
  }, s.prototype.neighbors = function(p) {
    var m = this.predecessors(p);
    if (m)
      return e.union(m, this.successors(p));
  }, s.prototype.isLeaf = function(p) {
    var m;
    return this.isDirected() ? m = this.successors(p) : m = this.neighbors(p), m.length === 0;
  }, s.prototype.filterNodes = function(p) {
    var m = new this.constructor({
      directed: this._isDirected,
      multigraph: this._isMultigraph,
      compound: this._isCompound
    });
    m.setGraph(this.graph());
    var g = this;
    e.each(this._nodes, function(C, b) {
      p(b) && m.setNode(b, C);
    }), e.each(this._edgeObjs, function(C) {
      m.hasNode(C.v) && m.hasNode(C.w) && m.setEdge(C, g.edge(C));
    });
    var y = {};
    function w(C) {
      var b = g.parent(C);
      return b === void 0 || m.hasNode(b) ? (y[C] = b, b) : b in y ? y[b] : w(b);
    }
    return this._isCompound && e.each(m.nodes(), function(C) {
      m.setParent(C, w(C));
    }), m;
  }, s.prototype.setDefaultEdgeLabel = function(p) {
    return e.isFunction(p) || (p = e.constant(p)), this._defaultEdgeLabelFn = p, this;
  }, s.prototype.edgeCount = function() {
    return this._edgeCount;
  }, s.prototype.edges = function() {
    return e.values(this._edgeObjs);
  }, s.prototype.setPath = function(p, m) {
    var g = this, y = arguments;
    return e.reduce(p, function(w, C) {
      return y.length > 1 ? g.setEdge(w, C, m) : g.setEdge(w, C), C;
    }), this;
  }, s.prototype.setEdge = function() {
    var p, m, g, y, w = !1, C = arguments[0];
    typeof C == "object" && C !== null && "v" in C ? (p = C.v, m = C.w, g = C.name, arguments.length === 2 && (y = arguments[1], w = !0)) : (p = C, m = arguments[1], g = arguments[3], arguments.length > 2 && (y = arguments[2], w = !0)), p = "" + p, m = "" + m, e.isUndefined(g) || (g = "" + g);
    var b = c(this._isDirected, p, m, g);
    if (e.has(this._edgeLabels, b))
      return w && (this._edgeLabels[b] = y), this;
    if (!e.isUndefined(g) && !this._isMultigraph)
      throw new Error("Cannot set a named edge when isMultigraph = false");
    this.setNode(p), this.setNode(m), this._edgeLabels[b] = w ? y : this._defaultEdgeLabelFn(p, m, g);
    var S = d(this._isDirected, p, m, g);
    return p = S.v, m = S.w, Object.freeze(S), this._edgeObjs[b] = S, u(this._preds[m], p), u(this._sucs[p], m), this._in[m][b] = S, this._out[p][b] = S, this._edgeCount++, this;
  }, s.prototype.edge = function(p, m, g) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, m, g);
    return this._edgeLabels[y];
  }, s.prototype.hasEdge = function(p, m, g) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, m, g);
    return e.has(this._edgeLabels, y);
  }, s.prototype.removeEdge = function(p, m, g) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, m, g), w = this._edgeObjs[y];
    return w && (p = w.v, m = w.w, delete this._edgeLabels[y], delete this._edgeObjs[y], l(this._preds[m], p), l(this._sucs[p], m), delete this._in[m][y], delete this._out[p][y], this._edgeCount--), this;
  }, s.prototype.inEdges = function(p, m) {
    var g = this._in[p];
    if (g) {
      var y = e.values(g);
      return m ? e.filter(y, function(w) {
        return w.v === m;
      }) : y;
    }
  }, s.prototype.outEdges = function(p, m) {
    var g = this._out[p];
    if (g) {
      var y = e.values(g);
      return m ? e.filter(y, function(w) {
        return w.w === m;
      }) : y;
    }
  }, s.prototype.nodeEdges = function(p, m) {
    var g = this.inEdges(p, m);
    if (g)
      return g.concat(this.outEdges(p, m));
  };
  function u(p, m) {
    p[m] ? p[m]++ : p[m] = 1;
  }
  function l(p, m) {
    --p[m] || delete p[m];
  }
  function c(p, m, g, y) {
    var w = "" + m, C = "" + g;
    if (!p && w > C) {
      var b = w;
      w = C, C = b;
    }
    return w + o + C + o + (e.isUndefined(y) ? n : y);
  }
  function d(p, m, g, y) {
    var w = "" + m, C = "" + g;
    if (!p && w > C) {
      var b = w;
      w = C, C = b;
    }
    var S = { v: w, w: C };
    return y && (S.name = y), S;
  }
  function h(p, m) {
    return c(p, m.v, m.w, m.name);
  }
  return Tp;
}
var Ip, $b;
function EO() {
  return $b || ($b = 1, Ip = "2.1.8"), Ip;
}
var Pp, Db;
function CO() {
  return Db || (Db = 1, Pp = {
    Graph: _v(),
    version: EO()
  }), Pp;
}
var Ap, zb;
function NO() {
  if (zb) return Ap;
  zb = 1;
  var e = Qn(), n = _v();
  Ap = {
    write: i,
    read: u
  };
  function i(l) {
    var c = {
      options: {
        directed: l.isDirected(),
        multigraph: l.isMultigraph(),
        compound: l.isCompound()
      },
      nodes: o(l),
      edges: s(l)
    };
    return e.isUndefined(l.graph()) || (c.value = e.clone(l.graph())), c;
  }
  function o(l) {
    return e.map(l.nodes(), function(c) {
      var d = l.node(c), h = l.parent(c), p = { v: c };
      return e.isUndefined(d) || (p.value = d), e.isUndefined(h) || (p.parent = h), p;
    });
  }
  function s(l) {
    return e.map(l.edges(), function(c) {
      var d = l.edge(c), h = { v: c.v, w: c.w };
      return e.isUndefined(c.name) || (h.name = c.name), e.isUndefined(d) || (h.value = d), h;
    });
  }
  function u(l) {
    var c = new n(l.options).setGraph(l.value);
    return e.each(l.nodes, function(d) {
      c.setNode(d.v, d.value), d.parent && c.setParent(d.v, d.parent);
    }), e.each(l.edges, function(d) {
      c.setEdge({ v: d.v, w: d.w, name: d.name }, d.value);
    }), c;
  }
  return Ap;
}
var Lp, Fb;
function kO() {
  if (Fb) return Lp;
  Fb = 1;
  var e = Qn();
  Lp = n;
  function n(i) {
    var o = {}, s = [], u;
    function l(c) {
      e.has(o, c) || (o[c] = !0, u.push(c), e.each(i.successors(c), l), e.each(i.predecessors(c), l));
    }
    return e.each(i.nodes(), function(c) {
      u = [], l(c), u.length && s.push(u);
    }), s;
  }
  return Lp;
}
var qp, Bb;
function yk() {
  if (Bb) return qp;
  Bb = 1;
  var e = Qn();
  qp = n;
  function n() {
    this._arr = [], this._keyIndices = {};
  }
  return n.prototype.size = function() {
    return this._arr.length;
  }, n.prototype.keys = function() {
    return this._arr.map(function(i) {
      return i.key;
    });
  }, n.prototype.has = function(i) {
    return e.has(this._keyIndices, i);
  }, n.prototype.priority = function(i) {
    var o = this._keyIndices[i];
    if (o !== void 0)
      return this._arr[o].priority;
  }, n.prototype.min = function() {
    if (this.size() === 0)
      throw new Error("Queue underflow");
    return this._arr[0].key;
  }, n.prototype.add = function(i, o) {
    var s = this._keyIndices;
    if (i = String(i), !e.has(s, i)) {
      var u = this._arr, l = u.length;
      return s[i] = l, u.push({ key: i, priority: o }), this._decrease(l), !0;
    }
    return !1;
  }, n.prototype.removeMin = function() {
    this._swap(0, this._arr.length - 1);
    var i = this._arr.pop();
    return delete this._keyIndices[i.key], this._heapify(0), i.key;
  }, n.prototype.decrease = function(i, o) {
    var s = this._keyIndices[i];
    if (o > this._arr[s].priority)
      throw new Error("New priority is greater than current priority. Key: " + i + " Old: " + this._arr[s].priority + " New: " + o);
    this._arr[s].priority = o, this._decrease(s);
  }, n.prototype._heapify = function(i) {
    var o = this._arr, s = 2 * i, u = s + 1, l = i;
    s < o.length && (l = o[s].priority < o[l].priority ? s : l, u < o.length && (l = o[u].priority < o[l].priority ? u : l), l !== i && (this._swap(i, l), this._heapify(l)));
  }, n.prototype._decrease = function(i) {
    for (var o = this._arr, s = o[i].priority, u; i !== 0 && (u = i >> 1, !(o[u].priority < s)); )
      this._swap(i, u), i = u;
  }, n.prototype._swap = function(i, o) {
    var s = this._arr, u = this._keyIndices, l = s[i], c = s[o];
    s[i] = c, s[o] = l, u[c.key] = i, u[l.key] = o;
  }, qp;
}
var Op, Hb;
function _k() {
  if (Hb) return Op;
  Hb = 1;
  var e = Qn(), n = yk();
  Op = o;
  var i = e.constant(1);
  function o(u, l, c, d) {
    return s(
      u,
      String(l),
      c || i,
      d || function(h) {
        return u.outEdges(h);
      }
    );
  }
  function s(u, l, c, d) {
    var h = {}, p = new n(), m, g, y = function(w) {
      var C = w.v !== m ? w.v : w.w, b = h[C], S = c(w), N = g.distance + S;
      if (S < 0)
        throw new Error("dijkstra does not allow negative edge weights. Bad edge: " + w + " Weight: " + S);
      N < b.distance && (b.distance = N, b.predecessor = m, p.decrease(C, N));
    };
    for (u.nodes().forEach(function(w) {
      var C = w === l ? 0 : Number.POSITIVE_INFINITY;
      h[w] = { distance: C }, p.add(w, C);
    }); p.size() > 0 && (m = p.removeMin(), g = h[m], g.distance !== Number.POSITIVE_INFINITY); )
      d(m).forEach(y);
    return h;
  }
  return Op;
}
var $p, Vb;
function jO() {
  if (Vb) return $p;
  Vb = 1;
  var e = _k(), n = Qn();
  $p = i;
  function i(o, s, u) {
    return n.transform(o.nodes(), function(l, c) {
      l[c] = e(o, c, s, u);
    }, {});
  }
  return $p;
}
var Dp, Ub;
function xk() {
  if (Ub) return Dp;
  Ub = 1;
  var e = Qn();
  Dp = n;
  function n(i) {
    var o = 0, s = [], u = {}, l = [];
    function c(d) {
      var h = u[d] = {
        onStack: !0,
        lowlink: o,
        index: o++
      };
      if (s.push(d), i.successors(d).forEach(function(g) {
        e.has(u, g) ? u[g].onStack && (h.lowlink = Math.min(h.lowlink, u[g].index)) : (c(g), h.lowlink = Math.min(h.lowlink, u[g].lowlink));
      }), h.lowlink === h.index) {
        var p = [], m;
        do
          m = s.pop(), u[m].onStack = !1, p.push(m);
        while (d !== m);
        l.push(p);
      }
    }
    return i.nodes().forEach(function(d) {
      e.has(u, d) || c(d);
    }), l;
  }
  return Dp;
}
var zp, Gb;
function RO() {
  if (Gb) return zp;
  Gb = 1;
  var e = Qn(), n = xk();
  zp = i;
  function i(o) {
    return e.filter(n(o), function(s) {
      return s.length > 1 || s.length === 1 && o.hasEdge(s[0], s[0]);
    });
  }
  return zp;
}
var Fp, Wb;
function MO() {
  if (Wb) return Fp;
  Wb = 1;
  var e = Qn();
  Fp = i;
  var n = e.constant(1);
  function i(s, u, l) {
    return o(
      s,
      u || n,
      l || function(c) {
        return s.outEdges(c);
      }
    );
  }
  function o(s, u, l) {
    var c = {}, d = s.nodes();
    return d.forEach(function(h) {
      c[h] = {}, c[h][h] = { distance: 0 }, d.forEach(function(p) {
        h !== p && (c[h][p] = { distance: Number.POSITIVE_INFINITY });
      }), l(h).forEach(function(p) {
        var m = p.v === h ? p.w : p.v, g = u(p);
        c[h][m] = { distance: g, predecessor: h };
      });
    }), d.forEach(function(h) {
      var p = c[h];
      d.forEach(function(m) {
        var g = c[m];
        d.forEach(function(y) {
          var w = g[h], C = p[y], b = g[y], S = w.distance + C.distance;
          S < b.distance && (b.distance = S, b.predecessor = C.predecessor);
        });
      });
    }), c;
  }
  return Fp;
}
var Bp, Yb;
function wk() {
  if (Yb) return Bp;
  Yb = 1;
  var e = Qn();
  Bp = n, n.CycleException = i;
  function n(o) {
    var s = {}, u = {}, l = [];
    function c(d) {
      if (e.has(u, d))
        throw new i();
      e.has(s, d) || (u[d] = !0, s[d] = !0, e.each(o.predecessors(d), c), delete u[d], l.push(d));
    }
    if (e.each(o.sinks(), c), e.size(s) !== o.nodeCount())
      throw new i();
    return l;
  }
  function i() {
  }
  return i.prototype = new Error(), Bp;
}
var Hp, Xb;
function TO() {
  if (Xb) return Hp;
  Xb = 1;
  var e = wk();
  Hp = n;
  function n(i) {
    try {
      e(i);
    } catch (o) {
      if (o instanceof e.CycleException)
        return !1;
      throw o;
    }
    return !0;
  }
  return Hp;
}
var Vp, Kb;
function bk() {
  if (Kb) return Vp;
  Kb = 1;
  var e = Qn();
  Vp = n;
  function n(o, s, u) {
    e.isArray(s) || (s = [s]);
    var l = (o.isDirected() ? o.successors : o.neighbors).bind(o), c = [], d = {};
    return e.each(s, function(h) {
      if (!o.hasNode(h))
        throw new Error("Graph does not have node: " + h);
      i(o, h, u === "post", d, l, c);
    }), c;
  }
  function i(o, s, u, l, c, d) {
    e.has(l, s) || (l[s] = !0, u || d.push(s), e.each(c(s), function(h) {
      i(o, h, u, l, c, d);
    }), u && d.push(s));
  }
  return Vp;
}
var Up, Qb;
function IO() {
  if (Qb) return Up;
  Qb = 1;
  var e = bk();
  Up = n;
  function n(i, o) {
    return e(i, o, "post");
  }
  return Up;
}
var Gp, Zb;
function PO() {
  if (Zb) return Gp;
  Zb = 1;
  var e = bk();
  Gp = n;
  function n(i, o) {
    return e(i, o, "pre");
  }
  return Gp;
}
var Wp, Jb;
function AO() {
  if (Jb) return Wp;
  Jb = 1;
  var e = Qn(), n = _v(), i = yk();
  Wp = o;
  function o(s, u) {
    var l = new n(), c = {}, d = new i(), h;
    function p(g) {
      var y = g.v === h ? g.w : g.v, w = d.priority(y);
      if (w !== void 0) {
        var C = u(g);
        C < w && (c[y] = h, d.decrease(y, C));
      }
    }
    if (s.nodeCount() === 0)
      return l;
    e.each(s.nodes(), function(g) {
      d.add(g, Number.POSITIVE_INFINITY), l.setNode(g);
    }), d.decrease(s.nodes()[0], 0);
    for (var m = !1; d.size() > 0; ) {
      if (h = d.removeMin(), e.has(c, h))
        l.setEdge(h, c[h]);
      else {
        if (m)
          throw new Error("Input graph is not connected: " + s);
        m = !0;
      }
      s.nodeEdges(h).forEach(p);
    }
    return l;
  }
  return Wp;
}
var Yp, eS;
function LO() {
  return eS || (eS = 1, Yp = {
    components: kO(),
    dijkstra: _k(),
    dijkstraAll: jO(),
    findCycles: RO(),
    floydWarshall: MO(),
    isAcyclic: TO(),
    postorder: IO(),
    preorder: PO(),
    prim: AO(),
    tarjan: xk(),
    topsort: wk()
  }), Yp;
}
var Xp, tS;
function qO() {
  if (tS) return Xp;
  tS = 1;
  var e = CO();
  return Xp = {
    Graph: e.Graph,
    json: NO(),
    alg: LO(),
    version: e.version
  }, Xp;
}
var Kp, nS;
function pr() {
  if (nS) return Kp;
  nS = 1;
  var e;
  if (typeof rv == "function")
    try {
      e = qO();
    } catch {
    }
  return e || (e = window.graphlib), Kp = e, Kp;
}
var Qp, rS;
function OO() {
  if (rS) return Qp;
  rS = 1;
  var e = WN(), n = 1, i = 4;
  function o(s) {
    return e(s, n | i);
  }
  return Qp = o, Qp;
}
var Zp, iS;
function nl() {
  if (iS) return Zp;
  iS = 1;
  var e = Oo(), n = Gr(), i = Wu(), o = Kn();
  function s(u, l, c) {
    if (!o(c))
      return !1;
    var d = typeof l;
    return (d == "number" ? n(c) && i(l, c.length) : d == "string" && l in c) ? e(c[l], u) : !1;
  }
  return Zp = s, Zp;
}
var Jp, oS;
function $O() {
  if (oS) return Jp;
  oS = 1;
  var e = tl(), n = Oo(), i = nl(), o = Xi(), s = Object.prototype, u = s.hasOwnProperty, l = e(function(c, d) {
    c = Object(c);
    var h = -1, p = d.length, m = p > 2 ? d[2] : void 0;
    for (m && i(d[0], d[1], m) && (p = 1); ++h < p; )
      for (var g = d[h], y = o(g), w = -1, C = y.length; ++w < C; ) {
        var b = y[w], S = c[b];
        (S === void 0 || n(S, s[b]) && !u.call(c, b)) && (c[b] = g[b]);
      }
    return c;
  });
  return Jp = l, Jp;
}
var em, sS;
function DO() {
  if (sS) return em;
  sS = 1;
  var e = Wr(), n = Gr(), i = xi();
  function o(s) {
    return function(u, l, c) {
      var d = Object(u);
      if (!n(u)) {
        var h = e(l, 3);
        u = i(u), l = function(m) {
          return h(d[m], m, d);
        };
      }
      var p = s(u, l, c);
      return p > -1 ? d[h ? u[p] : p] : void 0;
    };
  }
  return em = o, em;
}
var tm, aS;
function zO() {
  if (aS) return tm;
  aS = 1;
  var e = /\s/;
  function n(i) {
    for (var o = i.length; o-- && e.test(i.charAt(o)); )
      ;
    return o;
  }
  return tm = n, tm;
}
var nm, uS;
function FO() {
  if (uS) return nm;
  uS = 1;
  var e = zO(), n = /^\s+/;
  function i(o) {
    return o && o.slice(0, e(o) + 1).replace(n, "");
  }
  return nm = i, nm;
}
var rm, lS;
function BO() {
  if (lS) return rm;
  lS = 1;
  var e = FO(), n = Kn(), i = Fo(), o = NaN, s = /^[-+]0x[0-9a-f]+$/i, u = /^0b[01]+$/i, l = /^0o[0-7]+$/i, c = parseInt;
  function d(h) {
    if (typeof h == "number")
      return h;
    if (i(h))
      return o;
    if (n(h)) {
      var p = typeof h.valueOf == "function" ? h.valueOf() : h;
      h = n(p) ? p + "" : p;
    }
    if (typeof h != "string")
      return h === 0 ? h : +h;
    h = e(h);
    var m = u.test(h);
    return m || l.test(h) ? c(h.slice(2), m ? 2 : 8) : s.test(h) ? o : +h;
  }
  return rm = d, rm;
}
var im, cS;
function Sk() {
  if (cS) return im;
  cS = 1;
  var e = BO(), n = 1 / 0, i = 17976931348623157e292;
  function o(s) {
    if (!s)
      return s === 0 ? s : 0;
    if (s = e(s), s === n || s === -n) {
      var u = s < 0 ? -1 : 1;
      return u * i;
    }
    return s === s ? s : 0;
  }
  return im = o, im;
}
var om, fS;
function HO() {
  if (fS) return om;
  fS = 1;
  var e = Sk();
  function n(i) {
    var o = e(i), s = o % 1;
    return o === o ? s ? o - s : o : 0;
  }
  return om = n, om;
}
var sm, dS;
function VO() {
  if (dS) return sm;
  dS = 1;
  var e = mk(), n = Wr(), i = HO(), o = Math.max;
  function s(u, l, c) {
    var d = u == null ? 0 : u.length;
    if (!d)
      return -1;
    var h = c == null ? 0 : i(c);
    return h < 0 && (h = o(d + h, 0)), e(u, n(l, 3), h);
  }
  return sm = s, sm;
}
var am, hS;
function UO() {
  if (hS) return am;
  hS = 1;
  var e = DO(), n = VO(), i = e(n);
  return am = i, am;
}
var um, pS;
function Ek() {
  if (pS) return um;
  pS = 1;
  var e = yv();
  function n(i) {
    var o = i == null ? 0 : i.length;
    return o ? e(i, 1) : [];
  }
  return um = n, um;
}
var lm, mS;
function GO() {
  if (mS) return lm;
  mS = 1;
  var e = pv(), n = YN(), i = Xi();
  function o(s, u) {
    return s == null ? s : e(s, n(u), i);
  }
  return lm = o, lm;
}
var cm, gS;
function WO() {
  if (gS) return cm;
  gS = 1;
  function e(n) {
    var i = n == null ? 0 : n.length;
    return i ? n[i - 1] : void 0;
  }
  return cm = e, cm;
}
var fm, vS;
function YO() {
  if (vS) return fm;
  vS = 1;
  var e = Uu(), n = mv(), i = Wr();
  function o(s, u) {
    var l = {};
    return u = i(u, 3), n(s, function(c, d, h) {
      e(l, d, u(c, d, h));
    }), l;
  }
  return fm = o, fm;
}
var dm, yS;
function xv() {
  if (yS) return dm;
  yS = 1;
  var e = Fo();
  function n(i, o, s) {
    for (var u = -1, l = i.length; ++u < l; ) {
      var c = i[u], d = o(c);
      if (d != null && (h === void 0 ? d === d && !e(d) : s(d, h)))
        var h = d, p = c;
    }
    return p;
  }
  return dm = n, dm;
}
var hm, _S;
function XO() {
  if (_S) return hm;
  _S = 1;
  function e(n, i) {
    return n > i;
  }
  return hm = e, hm;
}
var pm, xS;
function KO() {
  if (xS) return pm;
  xS = 1;
  var e = xv(), n = XO(), i = Ki();
  function o(s) {
    return s && s.length ? e(s, i, n) : void 0;
  }
  return pm = o, pm;
}
var mm, wS;
function Ck() {
  if (wS) return mm;
  wS = 1;
  var e = Uu(), n = Oo();
  function i(o, s, u) {
    (u !== void 0 && !n(o[s], u) || u === void 0 && !(s in o)) && e(o, s, u);
  }
  return mm = i, mm;
}
var gm, bS;
function QO() {
  if (bS) return gm;
  bS = 1;
  var e = Wi(), n = Ku(), i = Rr(), o = "[object Object]", s = Function.prototype, u = Object.prototype, l = s.toString, c = u.hasOwnProperty, d = l.call(Object);
  function h(p) {
    if (!i(p) || e(p) != o)
      return !1;
    var m = n(p);
    if (m === null)
      return !0;
    var g = c.call(m, "constructor") && m.constructor;
    return typeof g == "function" && g instanceof g && l.call(g) == d;
  }
  return gm = h, gm;
}
var vm, SS;
function Nk() {
  if (SS) return vm;
  SS = 1;
  function e(n, i) {
    if (!(i === "constructor" && typeof n[i] == "function") && i != "__proto__")
      return n[i];
  }
  return vm = e, vm;
}
var ym, ES;
function ZO() {
  if (ES) return ym;
  ES = 1;
  var e = Gs(), n = Xi();
  function i(o) {
    return e(o, n(o));
  }
  return ym = i, ym;
}
var _m, CS;
function JO() {
  if (CS) return _m;
  CS = 1;
  var e = Ck(), n = LN(), i = VN(), o = qN(), s = GN(), u = Ws(), l = Dt(), c = gk(), d = Do(), h = Us(), p = Kn(), m = QO(), g = Ys(), y = Nk(), w = ZO();
  function C(b, S, N, E, k, R, M) {
    var I = y(b, N), q = y(S, N), A = M.get(q);
    if (A) {
      e(b, N, A);
      return;
    }
    var G = R ? R(I, q, N + "", b, S, M) : void 0, z = G === void 0;
    if (z) {
      var ee = l(q), B = !ee && d(q), T = !ee && !B && g(q);
      G = q, ee || B || T ? l(I) ? G = I : c(I) ? G = o(I) : B ? (z = !1, G = n(q, !0)) : T ? (z = !1, G = i(q, !0)) : G = [] : m(q) || u(q) ? (G = I, u(I) ? G = w(I) : (!p(I) || h(I)) && (G = s(q))) : z = !1;
    }
    z && (M.set(q, G), k(G, q, E, R, M), M.delete(q)), e(b, N, G);
  }
  return _m = C, _m;
}
var xm, NS;
function e3() {
  if (NS) return xm;
  NS = 1;
  var e = Vu(), n = Ck(), i = pv(), o = JO(), s = Kn(), u = Xi(), l = Nk();
  function c(d, h, p, m, g) {
    d !== h && i(h, function(y, w) {
      if (g || (g = new e()), s(y))
        o(d, h, w, p, c, m, g);
      else {
        var C = m ? m(l(d, w), y, w + "", d, h, g) : void 0;
        C === void 0 && (C = y), n(d, w, C);
      }
    }, u);
  }
  return xm = c, xm;
}
var wm, kS;
function t3() {
  if (kS) return wm;
  kS = 1;
  var e = tl(), n = nl();
  function i(o) {
    return e(function(s, u) {
      var l = -1, c = u.length, d = c > 1 ? u[c - 1] : void 0, h = c > 2 ? u[2] : void 0;
      for (d = o.length > 3 && typeof d == "function" ? (c--, d) : void 0, h && n(u[0], u[1], h) && (d = c < 3 ? void 0 : d, c = 1), s = Object(s); ++l < c; ) {
        var p = u[l];
        p && o(s, p, l, d);
      }
      return s;
    });
  }
  return wm = i, wm;
}
var bm, jS;
function n3() {
  if (jS) return bm;
  jS = 1;
  var e = e3(), n = t3(), i = n(function(o, s, u) {
    e(o, s, u);
  });
  return bm = i, bm;
}
var Sm, RS;
function kk() {
  if (RS) return Sm;
  RS = 1;
  function e(n, i) {
    return n < i;
  }
  return Sm = e, Sm;
}
var Em, MS;
function r3() {
  if (MS) return Em;
  MS = 1;
  var e = xv(), n = kk(), i = Ki();
  function o(s) {
    return s && s.length ? e(s, i, n) : void 0;
  }
  return Em = o, Em;
}
var Cm, TS;
function i3() {
  if (TS) return Cm;
  TS = 1;
  var e = xv(), n = Wr(), i = kk();
  function o(s, u) {
    return s && s.length ? e(s, n(u, 2), i) : void 0;
  }
  return Cm = o, Cm;
}
var Nm, IS;
function o3() {
  if (IS) return Nm;
  IS = 1;
  var e = vr(), n = function() {
    return e.Date.now();
  };
  return Nm = n, Nm;
}
var km, PS;
function s3() {
  if (PS) return km;
  PS = 1;
  var e = Gu(), n = Ju(), i = Wu(), o = Kn(), s = Xs();
  function u(l, c, d, h) {
    if (!o(l))
      return l;
    c = n(c, l);
    for (var p = -1, m = c.length, g = m - 1, y = l; y != null && ++p < m; ) {
      var w = s(c[p]), C = d;
      if (w === "__proto__" || w === "constructor" || w === "prototype")
        return l;
      if (p != g) {
        var b = y[w];
        C = h ? h(b, w, y) : void 0, C === void 0 && (C = o(b) ? b : i(c[p + 1]) ? [] : {});
      }
      e(y, w, C), y = y[w];
    }
    return l;
  }
  return km = u, km;
}
var jm, AS;
function a3() {
  if (AS) return jm;
  AS = 1;
  var e = el(), n = s3(), i = Ju();
  function o(s, u, l) {
    for (var c = -1, d = u.length, h = {}; ++c < d; ) {
      var p = u[c], m = e(s, p);
      l(m, p) && n(h, i(p, s), m);
    }
    return h;
  }
  return jm = o, jm;
}
var Rm, LS;
function u3() {
  if (LS) return Rm;
  LS = 1;
  var e = a3(), n = ok();
  function i(o, s) {
    return e(o, s, function(u, l) {
      return n(o, l);
    });
  }
  return Rm = i, Rm;
}
var Mm, qS;
function l3() {
  if (qS) return Mm;
  qS = 1;
  var e = Ek(), n = hk(), i = pk();
  function o(s) {
    return i(n(s, void 0, e), s + "");
  }
  return Mm = o, Mm;
}
var Tm, OS;
function c3() {
  if (OS) return Tm;
  OS = 1;
  var e = u3(), n = l3(), i = n(function(o, s) {
    return o == null ? {} : e(o, s);
  });
  return Tm = i, Tm;
}
var Im, $S;
function f3() {
  if ($S) return Im;
  $S = 1;
  var e = Math.ceil, n = Math.max;
  function i(o, s, u, l) {
    for (var c = -1, d = n(e((s - o) / (u || 1)), 0), h = Array(d); d--; )
      h[l ? d : ++c] = o, o += u;
    return h;
  }
  return Im = i, Im;
}
var Pm, DS;
function d3() {
  if (DS) return Pm;
  DS = 1;
  var e = f3(), n = nl(), i = Sk();
  function o(s) {
    return function(u, l, c) {
      return c && typeof c != "number" && n(u, l, c) && (l = c = void 0), u = i(u), l === void 0 ? (l = u, u = 0) : l = i(l), c = c === void 0 ? u < l ? 1 : -1 : i(c), e(u, l, c, s);
    };
  }
  return Pm = o, Pm;
}
var Am, zS;
function h3() {
  if (zS) return Am;
  zS = 1;
  var e = d3(), n = e();
  return Am = n, Am;
}
var Lm, FS;
function p3() {
  if (FS) return Lm;
  FS = 1;
  function e(n, i) {
    var o = n.length;
    for (n.sort(i); o--; )
      n[o] = n[o].value;
    return n;
  }
  return Lm = e, Lm;
}
var qm, BS;
function m3() {
  if (BS) return qm;
  BS = 1;
  var e = Fo();
  function n(i, o) {
    if (i !== o) {
      var s = i !== void 0, u = i === null, l = i === i, c = e(i), d = o !== void 0, h = o === null, p = o === o, m = e(o);
      if (!h && !m && !c && i > o || c && d && p && !h && !m || u && d && p || !s && p || !l)
        return 1;
      if (!u && !c && !m && i < o || m && s && l && !u && !c || h && s && l || !d && l || !p)
        return -1;
    }
    return 0;
  }
  return qm = n, qm;
}
var Om, HS;
function g3() {
  if (HS) return Om;
  HS = 1;
  var e = m3();
  function n(i, o, s) {
    for (var u = -1, l = i.criteria, c = o.criteria, d = l.length, h = s.length; ++u < d; ) {
      var p = e(l[u], c[u]);
      if (p) {
        if (u >= h)
          return p;
        var m = s[u];
        return p * (m == "desc" ? -1 : 1);
      }
    }
    return i.index - o.index;
  }
  return Om = n, Om;
}
var $m, VS;
function v3() {
  if (VS) return $m;
  VS = 1;
  var e = Zu(), n = el(), i = Wr(), o = ck(), s = p3(), u = Yu(), l = g3(), c = Ki(), d = Dt();
  function h(p, m, g) {
    m.length ? m = e(m, function(C) {
      return d(C) ? function(b) {
        return n(b, C.length === 1 ? C[0] : C);
      } : C;
    }) : m = [c];
    var y = -1;
    m = e(m, u(i));
    var w = o(p, function(C, b, S) {
      var N = e(m, function(E) {
        return E(C);
      });
      return { criteria: N, index: ++y, value: C };
    });
    return s(w, function(C, b) {
      return l(C, b, g);
    });
  }
  return $m = h, $m;
}
var Dm, US;
function y3() {
  if (US) return Dm;
  US = 1;
  var e = yv(), n = v3(), i = tl(), o = nl(), s = i(function(u, l) {
    if (u == null)
      return [];
    var c = l.length;
    return c > 1 && o(u, l[0], l[1]) ? l = [] : c > 2 && o(l[0], l[1], l[2]) && (l = [l[0]]), n(u, e(l, 1), []);
  });
  return Dm = s, Dm;
}
var zm, GS;
function _3() {
  if (GS) return zm;
  GS = 1;
  var e = rk(), n = 0;
  function i(o) {
    var s = ++n;
    return e(o) + s;
  }
  return zm = i, zm;
}
var Fm, WS;
function x3() {
  if (WS) return Fm;
  WS = 1;
  function e(n, i, o) {
    for (var s = -1, u = n.length, l = i.length, c = {}; ++s < u; ) {
      var d = s < l ? i[s] : void 0;
      o(c, n[s], d);
    }
    return c;
  }
  return Fm = e, Fm;
}
var Bm, YS;
function w3() {
  if (YS) return Bm;
  YS = 1;
  var e = Gu(), n = x3();
  function i(o, s) {
    return n(o || [], s || [], e);
  }
  return Bm = i, Bm;
}
var Hm, XS;
function kt() {
  if (XS) return Hm;
  XS = 1;
  var e;
  if (typeof rv == "function")
    try {
      e = {
        cloneDeep: OO(),
        constant: hv(),
        defaults: $O(),
        each: KN(),
        filter: ak(),
        find: UO(),
        flatten: Ek(),
        forEach: XN(),
        forIn: GO(),
        has: uk(),
        isUndefined: lk(),
        last: WO(),
        map: fk(),
        mapValues: YO(),
        max: KO(),
        merge: n3(),
        min: r3(),
        minBy: i3(),
        now: o3(),
        pick: c3(),
        range: h3(),
        reduce: dk(),
        sortBy: y3(),
        uniqueId: _3(),
        values: vk(),
        zipObject: w3()
      };
    } catch {
    }
  return e || (e = window._), Hm = e, Hm;
}
var Vm, KS;
function b3() {
  if (KS) return Vm;
  KS = 1, Vm = e;
  function e() {
    var o = {};
    o._next = o._prev = o, this._sentinel = o;
  }
  e.prototype.dequeue = function() {
    var o = this._sentinel, s = o._prev;
    if (s !== o)
      return n(s), s;
  }, e.prototype.enqueue = function(o) {
    var s = this._sentinel;
    o._prev && o._next && n(o), o._next = s._next, s._next._prev = o, s._next = o, o._prev = s;
  }, e.prototype.toString = function() {
    for (var o = [], s = this._sentinel, u = s._prev; u !== s; )
      o.push(JSON.stringify(u, i)), u = u._prev;
    return "[" + o.join(", ") + "]";
  };
  function n(o) {
    o._prev._next = o._next, o._next._prev = o._prev, delete o._next, delete o._prev;
  }
  function i(o, s) {
    if (o !== "_next" && o !== "_prev")
      return s;
  }
  return Vm;
}
var Um, QS;
function S3() {
  if (QS) return Um;
  QS = 1;
  var e = kt(), n = pr().Graph, i = b3();
  Um = s;
  var o = e.constant(1);
  function s(h, p) {
    if (h.nodeCount() <= 1)
      return [];
    var m = c(h, p || o), g = u(m.graph, m.buckets, m.zeroIdx);
    return e.flatten(e.map(g, function(y) {
      return h.outEdges(y.v, y.w);
    }), !0);
  }
  function u(h, p, m) {
    for (var g = [], y = p[p.length - 1], w = p[0], C; h.nodeCount(); ) {
      for (; C = w.dequeue(); )
        l(h, p, m, C);
      for (; C = y.dequeue(); )
        l(h, p, m, C);
      if (h.nodeCount()) {
        for (var b = p.length - 2; b > 0; --b)
          if (C = p[b].dequeue(), C) {
            g = g.concat(l(h, p, m, C, !0));
            break;
          }
      }
    }
    return g;
  }
  function l(h, p, m, g, y) {
    var w = y ? [] : void 0;
    return e.forEach(h.inEdges(g.v), function(C) {
      var b = h.edge(C), S = h.node(C.v);
      y && w.push({ v: C.v, w: C.w }), S.out -= b, d(p, m, S);
    }), e.forEach(h.outEdges(g.v), function(C) {
      var b = h.edge(C), S = C.w, N = h.node(S);
      N.in -= b, d(p, m, N);
    }), h.removeNode(g.v), w;
  }
  function c(h, p) {
    var m = new n(), g = 0, y = 0;
    e.forEach(h.nodes(), function(b) {
      m.setNode(b, { v: b, in: 0, out: 0 });
    }), e.forEach(h.edges(), function(b) {
      var S = m.edge(b.v, b.w) || 0, N = p(b), E = S + N;
      m.setEdge(b.v, b.w, E), y = Math.max(y, m.node(b.v).out += N), g = Math.max(g, m.node(b.w).in += N);
    });
    var w = e.range(y + g + 3).map(function() {
      return new i();
    }), C = g + 1;
    return e.forEach(m.nodes(), function(b) {
      d(w, C, m.node(b));
    }), { graph: m, buckets: w, zeroIdx: C };
  }
  function d(h, p, m) {
    m.out ? m.in ? h[m.out - m.in + p].enqueue(m) : h[h.length - 1].enqueue(m) : h[0].enqueue(m);
  }
  return Um;
}
var Gm, ZS;
function E3() {
  if (ZS) return Gm;
  ZS = 1;
  var e = kt(), n = S3();
  Gm = {
    run: i,
    undo: s
  };
  function i(u) {
    var l = u.graph().acyclicer === "greedy" ? n(u, c(u)) : o(u);
    e.forEach(l, function(d) {
      var h = u.edge(d);
      u.removeEdge(d), h.forwardName = d.name, h.reversed = !0, u.setEdge(d.w, d.v, h, e.uniqueId("rev"));
    });
    function c(d) {
      return function(h) {
        return d.edge(h).weight;
      };
    }
  }
  function o(u) {
    var l = [], c = {}, d = {};
    function h(p) {
      e.has(d, p) || (d[p] = !0, c[p] = !0, e.forEach(u.outEdges(p), function(m) {
        e.has(c, m.w) ? l.push(m) : h(m.w);
      }), delete c[p]);
    }
    return e.forEach(u.nodes(), h), l;
  }
  function s(u) {
    e.forEach(u.edges(), function(l) {
      var c = u.edge(l);
      if (c.reversed) {
        u.removeEdge(l);
        var d = c.forwardName;
        delete c.reversed, delete c.forwardName, u.setEdge(l.w, l.v, c, d);
      }
    });
  }
  return Gm;
}
var Wm, JS;
function Nn() {
  if (JS) return Wm;
  JS = 1;
  var e = kt(), n = pr().Graph;
  Wm = {
    addDummyNode: i,
    simplify: o,
    asNonCompoundGraph: s,
    successorWeights: u,
    predecessorWeights: l,
    intersectRect: c,
    buildLayerMatrix: d,
    normalizeRanks: h,
    removeEmptyRanks: p,
    addBorderNode: m,
    maxRank: g,
    partition: y,
    time: w,
    notime: C
  };
  function i(b, S, N, E) {
    var k;
    do
      k = e.uniqueId(E);
    while (b.hasNode(k));
    return N.dummy = S, b.setNode(k, N), k;
  }
  function o(b) {
    var S = new n().setGraph(b.graph());
    return e.forEach(b.nodes(), function(N) {
      S.setNode(N, b.node(N));
    }), e.forEach(b.edges(), function(N) {
      var E = S.edge(N.v, N.w) || { weight: 0, minlen: 1 }, k = b.edge(N);
      S.setEdge(N.v, N.w, {
        weight: E.weight + k.weight,
        minlen: Math.max(E.minlen, k.minlen)
      });
    }), S;
  }
  function s(b) {
    var S = new n({ multigraph: b.isMultigraph() }).setGraph(b.graph());
    return e.forEach(b.nodes(), function(N) {
      b.children(N).length || S.setNode(N, b.node(N));
    }), e.forEach(b.edges(), function(N) {
      S.setEdge(N, b.edge(N));
    }), S;
  }
  function u(b) {
    var S = e.map(b.nodes(), function(N) {
      var E = {};
      return e.forEach(b.outEdges(N), function(k) {
        E[k.w] = (E[k.w] || 0) + b.edge(k).weight;
      }), E;
    });
    return e.zipObject(b.nodes(), S);
  }
  function l(b) {
    var S = e.map(b.nodes(), function(N) {
      var E = {};
      return e.forEach(b.inEdges(N), function(k) {
        E[k.v] = (E[k.v] || 0) + b.edge(k).weight;
      }), E;
    });
    return e.zipObject(b.nodes(), S);
  }
  function c(b, S) {
    var N = b.x, E = b.y, k = S.x - N, R = S.y - E, M = b.width / 2, I = b.height / 2;
    if (!k && !R)
      throw new Error("Not possible to find intersection inside of the rectangle");
    var q, A;
    return Math.abs(R) * M > Math.abs(k) * I ? (R < 0 && (I = -I), q = I * k / R, A = I) : (k < 0 && (M = -M), q = M, A = M * R / k), { x: N + q, y: E + A };
  }
  function d(b) {
    var S = e.map(e.range(g(b) + 1), function() {
      return [];
    });
    return e.forEach(b.nodes(), function(N) {
      var E = b.node(N), k = E.rank;
      e.isUndefined(k) || (S[k][E.order] = N);
    }), S;
  }
  function h(b) {
    var S = e.min(e.map(b.nodes(), function(N) {
      return b.node(N).rank;
    }));
    e.forEach(b.nodes(), function(N) {
      var E = b.node(N);
      e.has(E, "rank") && (E.rank -= S);
    });
  }
  function p(b) {
    var S = e.min(e.map(b.nodes(), function(R) {
      return b.node(R).rank;
    })), N = [];
    e.forEach(b.nodes(), function(R) {
      var M = b.node(R).rank - S;
      N[M] || (N[M] = []), N[M].push(R);
    });
    var E = 0, k = b.graph().nodeRankFactor;
    e.forEach(N, function(R, M) {
      e.isUndefined(R) && M % k !== 0 ? --E : E && e.forEach(R, function(I) {
        b.node(I).rank += E;
      });
    });
  }
  function m(b, S, N, E) {
    var k = {
      width: 0,
      height: 0
    };
    return arguments.length >= 4 && (k.rank = N, k.order = E), i(b, "border", k, S);
  }
  function g(b) {
    return e.max(e.map(b.nodes(), function(S) {
      var N = b.node(S).rank;
      if (!e.isUndefined(N))
        return N;
    }));
  }
  function y(b, S) {
    var N = { lhs: [], rhs: [] };
    return e.forEach(b, function(E) {
      S(E) ? N.lhs.push(E) : N.rhs.push(E);
    }), N;
  }
  function w(b, S) {
    var N = e.now();
    try {
      return S();
    } finally {
      console.log(b + " time: " + (e.now() - N) + "ms");
    }
  }
  function C(b, S) {
    return S();
  }
  return Wm;
}
var Ym, eE;
function C3() {
  if (eE) return Ym;
  eE = 1;
  var e = kt(), n = Nn();
  Ym = {
    run: i,
    undo: s
  };
  function i(u) {
    u.graph().dummyChains = [], e.forEach(u.edges(), function(l) {
      o(u, l);
    });
  }
  function o(u, l) {
    var c = l.v, d = u.node(c).rank, h = l.w, p = u.node(h).rank, m = l.name, g = u.edge(l), y = g.labelRank;
    if (p !== d + 1) {
      u.removeEdge(l);
      var w, C, b;
      for (b = 0, ++d; d < p; ++b, ++d)
        g.points = [], C = {
          width: 0,
          height: 0,
          edgeLabel: g,
          edgeObj: l,
          rank: d
        }, w = n.addDummyNode(u, "edge", C, "_d"), d === y && (C.width = g.width, C.height = g.height, C.dummy = "edge-label", C.labelpos = g.labelpos), u.setEdge(c, w, { weight: g.weight }, m), b === 0 && u.graph().dummyChains.push(w), c = w;
      u.setEdge(c, h, { weight: g.weight }, m);
    }
  }
  function s(u) {
    e.forEach(u.graph().dummyChains, function(l) {
      var c = u.node(l), d = c.edgeLabel, h;
      for (u.setEdge(c.edgeObj, d); c.dummy; )
        h = u.successors(l)[0], u.removeNode(l), d.points.push({ x: c.x, y: c.y }), c.dummy === "edge-label" && (d.x = c.x, d.y = c.y, d.width = c.width, d.height = c.height), l = h, c = u.node(l);
    });
  }
  return Ym;
}
var Xm, tE;
function Cu() {
  if (tE) return Xm;
  tE = 1;
  var e = kt();
  Xm = {
    longestPath: n,
    slack: i
  };
  function n(o) {
    var s = {};
    function u(l) {
      var c = o.node(l);
      if (e.has(s, l))
        return c.rank;
      s[l] = !0;
      var d = e.min(e.map(o.outEdges(l), function(h) {
        return u(h.w) - o.edge(h).minlen;
      }));
      return (d === Number.POSITIVE_INFINITY || // return value of _.map([]) for Lodash 3
      d === void 0 || // return value of _.map([]) for Lodash 4
      d === null) && (d = 0), c.rank = d;
    }
    e.forEach(o.sources(), u);
  }
  function i(o, s) {
    return o.node(s.w).rank - o.node(s.v).rank - o.edge(s).minlen;
  }
  return Xm;
}
var Km, nE;
function jk() {
  if (nE) return Km;
  nE = 1;
  var e = kt(), n = pr().Graph, i = Cu().slack;
  Km = o;
  function o(c) {
    var d = new n({ directed: !1 }), h = c.nodes()[0], p = c.nodeCount();
    d.setNode(h, {});
    for (var m, g; s(d, c) < p; )
      m = u(d, c), g = d.hasNode(m.v) ? i(c, m) : -i(c, m), l(d, c, g);
    return d;
  }
  function s(c, d) {
    function h(p) {
      e.forEach(d.nodeEdges(p), function(m) {
        var g = m.v, y = p === g ? m.w : g;
        !c.hasNode(y) && !i(d, m) && (c.setNode(y, {}), c.setEdge(p, y, {}), h(y));
      });
    }
    return e.forEach(c.nodes(), h), c.nodeCount();
  }
  function u(c, d) {
    return e.minBy(d.edges(), function(h) {
      if (c.hasNode(h.v) !== c.hasNode(h.w))
        return i(d, h);
    });
  }
  function l(c, d, h) {
    e.forEach(c.nodes(), function(p) {
      d.node(p).rank += h;
    });
  }
  return Km;
}
var Qm, rE;
function N3() {
  if (rE) return Qm;
  rE = 1;
  var e = kt(), n = jk(), i = Cu().slack, o = Cu().longestPath, s = pr().alg.preorder, u = pr().alg.postorder, l = Nn().simplify;
  Qm = c, c.initLowLimValues = m, c.initCutValues = d, c.calcCutValue = p, c.leaveEdge = y, c.enterEdge = w, c.exchangeEdges = C;
  function c(E) {
    E = l(E), o(E);
    var k = n(E);
    m(k), d(k, E);
    for (var R, M; R = y(k); )
      M = w(k, E, R), C(k, E, R, M);
  }
  function d(E, k) {
    var R = u(E, E.nodes());
    R = R.slice(0, R.length - 1), e.forEach(R, function(M) {
      h(E, k, M);
    });
  }
  function h(E, k, R) {
    var M = E.node(R), I = M.parent;
    E.edge(R, I).cutvalue = p(E, k, R);
  }
  function p(E, k, R) {
    var M = E.node(R), I = M.parent, q = !0, A = k.edge(R, I), G = 0;
    return A || (q = !1, A = k.edge(I, R)), G = A.weight, e.forEach(k.nodeEdges(R), function(z) {
      var ee = z.v === R, B = ee ? z.w : z.v;
      if (B !== I) {
        var T = ee === q, H = k.edge(z).weight;
        if (G += T ? H : -H, S(E, R, B)) {
          var W = E.edge(R, B).cutvalue;
          G += T ? -W : W;
        }
      }
    }), G;
  }
  function m(E, k) {
    arguments.length < 2 && (k = E.nodes()[0]), g(E, {}, 1, k);
  }
  function g(E, k, R, M, I) {
    var q = R, A = E.node(M);
    return k[M] = !0, e.forEach(E.neighbors(M), function(G) {
      e.has(k, G) || (R = g(E, k, R, G, M));
    }), A.low = q, A.lim = R++, I ? A.parent = I : delete A.parent, R;
  }
  function y(E) {
    return e.find(E.edges(), function(k) {
      return E.edge(k).cutvalue < 0;
    });
  }
  function w(E, k, R) {
    var M = R.v, I = R.w;
    k.hasEdge(M, I) || (M = R.w, I = R.v);
    var q = E.node(M), A = E.node(I), G = q, z = !1;
    q.lim > A.lim && (G = A, z = !0);
    var ee = e.filter(k.edges(), function(B) {
      return z === N(E, E.node(B.v), G) && z !== N(E, E.node(B.w), G);
    });
    return e.minBy(ee, function(B) {
      return i(k, B);
    });
  }
  function C(E, k, R, M) {
    var I = R.v, q = R.w;
    E.removeEdge(I, q), E.setEdge(M.v, M.w, {}), m(E), d(E, k), b(E, k);
  }
  function b(E, k) {
    var R = e.find(E.nodes(), function(I) {
      return !k.node(I).parent;
    }), M = s(E, R);
    M = M.slice(1), e.forEach(M, function(I) {
      var q = E.node(I).parent, A = k.edge(I, q), G = !1;
      A || (A = k.edge(q, I), G = !0), k.node(I).rank = k.node(q).rank + (G ? A.minlen : -A.minlen);
    });
  }
  function S(E, k, R) {
    return E.hasEdge(k, R);
  }
  function N(E, k, R) {
    return R.low <= k.lim && k.lim <= R.lim;
  }
  return Qm;
}
var Zm, iE;
function k3() {
  if (iE) return Zm;
  iE = 1;
  var e = Cu(), n = e.longestPath, i = jk(), o = N3();
  Zm = s;
  function s(d) {
    switch (d.graph().ranker) {
      case "network-simplex":
        c(d);
        break;
      case "tight-tree":
        l(d);
        break;
      case "longest-path":
        u(d);
        break;
      default:
        c(d);
    }
  }
  var u = n;
  function l(d) {
    n(d), i(d);
  }
  function c(d) {
    o(d);
  }
  return Zm;
}
var Jm, oE;
function j3() {
  if (oE) return Jm;
  oE = 1;
  var e = kt();
  Jm = n;
  function n(s) {
    var u = o(s);
    e.forEach(s.graph().dummyChains, function(l) {
      for (var c = s.node(l), d = c.edgeObj, h = i(s, u, d.v, d.w), p = h.path, m = h.lca, g = 0, y = p[g], w = !0; l !== d.w; ) {
        if (c = s.node(l), w) {
          for (; (y = p[g]) !== m && s.node(y).maxRank < c.rank; )
            g++;
          y === m && (w = !1);
        }
        if (!w) {
          for (; g < p.length - 1 && s.node(y = p[g + 1]).minRank <= c.rank; )
            g++;
          y = p[g];
        }
        s.setParent(l, y), l = s.successors(l)[0];
      }
    });
  }
  function i(s, u, l, c) {
    var d = [], h = [], p = Math.min(u[l].low, u[c].low), m = Math.max(u[l].lim, u[c].lim), g, y;
    g = l;
    do
      g = s.parent(g), d.push(g);
    while (g && (u[g].low > p || m > u[g].lim));
    for (y = g, g = c; (g = s.parent(g)) !== y; )
      h.push(g);
    return { path: d.concat(h.reverse()), lca: y };
  }
  function o(s) {
    var u = {}, l = 0;
    function c(d) {
      var h = l;
      e.forEach(s.children(d), c), u[d] = { low: h, lim: l++ };
    }
    return e.forEach(s.children(), c), u;
  }
  return Jm;
}
var eg, sE;
function R3() {
  if (sE) return eg;
  sE = 1;
  var e = kt(), n = Nn();
  eg = {
    run: i,
    cleanup: l
  };
  function i(c) {
    var d = n.addDummyNode(c, "root", {}, "_root"), h = s(c), p = e.max(e.values(h)) - 1, m = 2 * p + 1;
    c.graph().nestingRoot = d, e.forEach(c.edges(), function(y) {
      c.edge(y).minlen *= m;
    });
    var g = u(c) + 1;
    e.forEach(c.children(), function(y) {
      o(c, d, m, g, p, h, y);
    }), c.graph().nodeRankFactor = m;
  }
  function o(c, d, h, p, m, g, y) {
    var w = c.children(y);
    if (!w.length) {
      y !== d && c.setEdge(d, y, { weight: 0, minlen: h });
      return;
    }
    var C = n.addBorderNode(c, "_bt"), b = n.addBorderNode(c, "_bb"), S = c.node(y);
    c.setParent(C, y), S.borderTop = C, c.setParent(b, y), S.borderBottom = b, e.forEach(w, function(N) {
      o(c, d, h, p, m, g, N);
      var E = c.node(N), k = E.borderTop ? E.borderTop : N, R = E.borderBottom ? E.borderBottom : N, M = E.borderTop ? p : 2 * p, I = k !== R ? 1 : m - g[y] + 1;
      c.setEdge(C, k, {
        weight: M,
        minlen: I,
        nestingEdge: !0
      }), c.setEdge(R, b, {
        weight: M,
        minlen: I,
        nestingEdge: !0
      });
    }), c.parent(y) || c.setEdge(d, C, { weight: 0, minlen: m + g[y] });
  }
  function s(c) {
    var d = {};
    function h(p, m) {
      var g = c.children(p);
      g && g.length && e.forEach(g, function(y) {
        h(y, m + 1);
      }), d[p] = m;
    }
    return e.forEach(c.children(), function(p) {
      h(p, 1);
    }), d;
  }
  function u(c) {
    return e.reduce(c.edges(), function(d, h) {
      return d + c.edge(h).weight;
    }, 0);
  }
  function l(c) {
    var d = c.graph();
    c.removeNode(d.nestingRoot), delete d.nestingRoot, e.forEach(c.edges(), function(h) {
      var p = c.edge(h);
      p.nestingEdge && c.removeEdge(h);
    });
  }
  return eg;
}
var tg, aE;
function M3() {
  if (aE) return tg;
  aE = 1;
  var e = kt(), n = Nn();
  tg = i;
  function i(s) {
    function u(l) {
      var c = s.children(l), d = s.node(l);
      if (c.length && e.forEach(c, u), e.has(d, "minRank")) {
        d.borderLeft = [], d.borderRight = [];
        for (var h = d.minRank, p = d.maxRank + 1; h < p; ++h)
          o(s, "borderLeft", "_bl", l, d, h), o(s, "borderRight", "_br", l, d, h);
      }
    }
    e.forEach(s.children(), u);
  }
  function o(s, u, l, c, d, h) {
    var p = { width: 0, height: 0, rank: h, borderType: u }, m = d[u][h - 1], g = n.addDummyNode(s, "border", p, l);
    d[u][h] = g, s.setParent(g, c), m && s.setEdge(m, g, { weight: 1 });
  }
  return tg;
}
var ng, uE;
function T3() {
  if (uE) return ng;
  uE = 1;
  var e = kt();
  ng = {
    adjust: n,
    undo: i
  };
  function n(h) {
    var p = h.graph().rankdir.toLowerCase();
    (p === "lr" || p === "rl") && o(h);
  }
  function i(h) {
    var p = h.graph().rankdir.toLowerCase();
    (p === "bt" || p === "rl") && u(h), (p === "lr" || p === "rl") && (c(h), o(h));
  }
  function o(h) {
    e.forEach(h.nodes(), function(p) {
      s(h.node(p));
    }), e.forEach(h.edges(), function(p) {
      s(h.edge(p));
    });
  }
  function s(h) {
    var p = h.width;
    h.width = h.height, h.height = p;
  }
  function u(h) {
    e.forEach(h.nodes(), function(p) {
      l(h.node(p));
    }), e.forEach(h.edges(), function(p) {
      var m = h.edge(p);
      e.forEach(m.points, l), e.has(m, "y") && l(m);
    });
  }
  function l(h) {
    h.y = -h.y;
  }
  function c(h) {
    e.forEach(h.nodes(), function(p) {
      d(h.node(p));
    }), e.forEach(h.edges(), function(p) {
      var m = h.edge(p);
      e.forEach(m.points, d), e.has(m, "x") && d(m);
    });
  }
  function d(h) {
    var p = h.x;
    h.x = h.y, h.y = p;
  }
  return ng;
}
var rg, lE;
function I3() {
  if (lE) return rg;
  lE = 1;
  var e = kt();
  rg = n;
  function n(i) {
    var o = {}, s = e.filter(i.nodes(), function(h) {
      return !i.children(h).length;
    }), u = e.max(e.map(s, function(h) {
      return i.node(h).rank;
    })), l = e.map(e.range(u + 1), function() {
      return [];
    });
    function c(h) {
      if (!e.has(o, h)) {
        o[h] = !0;
        var p = i.node(h);
        l[p.rank].push(h), e.forEach(i.successors(h), c);
      }
    }
    var d = e.sortBy(s, function(h) {
      return i.node(h).rank;
    });
    return e.forEach(d, c), l;
  }
  return rg;
}
var ig, cE;
function P3() {
  if (cE) return ig;
  cE = 1;
  var e = kt();
  ig = n;
  function n(o, s) {
    for (var u = 0, l = 1; l < s.length; ++l)
      u += i(o, s[l - 1], s[l]);
    return u;
  }
  function i(o, s, u) {
    for (var l = e.zipObject(
      u,
      e.map(u, function(g, y) {
        return y;
      })
    ), c = e.flatten(e.map(s, function(g) {
      return e.sortBy(e.map(o.outEdges(g), function(y) {
        return { pos: l[y.w], weight: o.edge(y).weight };
      }), "pos");
    }), !0), d = 1; d < u.length; ) d <<= 1;
    var h = 2 * d - 1;
    d -= 1;
    var p = e.map(new Array(h), function() {
      return 0;
    }), m = 0;
    return e.forEach(c.forEach(function(g) {
      var y = g.pos + d;
      p[y] += g.weight;
      for (var w = 0; y > 0; )
        y % 2 && (w += p[y + 1]), y = y - 1 >> 1, p[y] += g.weight;
      m += g.weight * w;
    })), m;
  }
  return ig;
}
var og, fE;
function A3() {
  if (fE) return og;
  fE = 1;
  var e = kt();
  og = n;
  function n(i, o) {
    return e.map(o, function(s) {
      var u = i.inEdges(s);
      if (u.length) {
        var l = e.reduce(u, function(c, d) {
          var h = i.edge(d), p = i.node(d.v);
          return {
            sum: c.sum + h.weight * p.order,
            weight: c.weight + h.weight
          };
        }, { sum: 0, weight: 0 });
        return {
          v: s,
          barycenter: l.sum / l.weight,
          weight: l.weight
        };
      } else
        return { v: s };
    });
  }
  return og;
}
var sg, dE;
function L3() {
  if (dE) return sg;
  dE = 1;
  var e = kt();
  sg = n;
  function n(s, u) {
    var l = {};
    e.forEach(s, function(d, h) {
      var p = l[d.v] = {
        indegree: 0,
        in: [],
        out: [],
        vs: [d.v],
        i: h
      };
      e.isUndefined(d.barycenter) || (p.barycenter = d.barycenter, p.weight = d.weight);
    }), e.forEach(u.edges(), function(d) {
      var h = l[d.v], p = l[d.w];
      !e.isUndefined(h) && !e.isUndefined(p) && (p.indegree++, h.out.push(l[d.w]));
    });
    var c = e.filter(l, function(d) {
      return !d.indegree;
    });
    return i(c);
  }
  function i(s) {
    var u = [];
    function l(h) {
      return function(p) {
        p.merged || (e.isUndefined(p.barycenter) || e.isUndefined(h.barycenter) || p.barycenter >= h.barycenter) && o(h, p);
      };
    }
    function c(h) {
      return function(p) {
        p.in.push(h), --p.indegree === 0 && s.push(p);
      };
    }
    for (; s.length; ) {
      var d = s.pop();
      u.push(d), e.forEach(d.in.reverse(), l(d)), e.forEach(d.out, c(d));
    }
    return e.map(
      e.filter(u, function(h) {
        return !h.merged;
      }),
      function(h) {
        return e.pick(h, ["vs", "i", "barycenter", "weight"]);
      }
    );
  }
  function o(s, u) {
    var l = 0, c = 0;
    s.weight && (l += s.barycenter * s.weight, c += s.weight), u.weight && (l += u.barycenter * u.weight, c += u.weight), s.vs = u.vs.concat(s.vs), s.barycenter = l / c, s.weight = c, s.i = Math.min(u.i, s.i), u.merged = !0;
  }
  return sg;
}
var ag, hE;
function q3() {
  if (hE) return ag;
  hE = 1;
  var e = kt(), n = Nn();
  ag = i;
  function i(u, l) {
    var c = n.partition(u, function(C) {
      return e.has(C, "barycenter");
    }), d = c.lhs, h = e.sortBy(c.rhs, function(C) {
      return -C.i;
    }), p = [], m = 0, g = 0, y = 0;
    d.sort(s(!!l)), y = o(p, h, y), e.forEach(d, function(C) {
      y += C.vs.length, p.push(C.vs), m += C.barycenter * C.weight, g += C.weight, y = o(p, h, y);
    });
    var w = { vs: e.flatten(p, !0) };
    return g && (w.barycenter = m / g, w.weight = g), w;
  }
  function o(u, l, c) {
    for (var d; l.length && (d = e.last(l)).i <= c; )
      l.pop(), u.push(d.vs), c++;
    return c;
  }
  function s(u) {
    return function(l, c) {
      return l.barycenter < c.barycenter ? -1 : l.barycenter > c.barycenter ? 1 : u ? c.i - l.i : l.i - c.i;
    };
  }
  return ag;
}
var ug, pE;
function O3() {
  if (pE) return ug;
  pE = 1;
  var e = kt(), n = A3(), i = L3(), o = q3();
  ug = s;
  function s(c, d, h, p) {
    var m = c.children(d), g = c.node(d), y = g ? g.borderLeft : void 0, w = g ? g.borderRight : void 0, C = {};
    y && (m = e.filter(m, function(R) {
      return R !== y && R !== w;
    }));
    var b = n(c, m);
    e.forEach(b, function(R) {
      if (c.children(R.v).length) {
        var M = s(c, R.v, h, p);
        C[R.v] = M, e.has(M, "barycenter") && l(R, M);
      }
    });
    var S = i(b, h);
    u(S, C);
    var N = o(S, p);
    if (y && (N.vs = e.flatten([y, N.vs, w], !0), c.predecessors(y).length)) {
      var E = c.node(c.predecessors(y)[0]), k = c.node(c.predecessors(w)[0]);
      e.has(N, "barycenter") || (N.barycenter = 0, N.weight = 0), N.barycenter = (N.barycenter * N.weight + E.order + k.order) / (N.weight + 2), N.weight += 2;
    }
    return N;
  }
  function u(c, d) {
    e.forEach(c, function(h) {
      h.vs = e.flatten(h.vs.map(function(p) {
        return d[p] ? d[p].vs : p;
      }), !0);
    });
  }
  function l(c, d) {
    e.isUndefined(c.barycenter) ? (c.barycenter = d.barycenter, c.weight = d.weight) : (c.barycenter = (c.barycenter * c.weight + d.barycenter * d.weight) / (c.weight + d.weight), c.weight += d.weight);
  }
  return ug;
}
var lg, mE;
function $3() {
  if (mE) return lg;
  mE = 1;
  var e = kt(), n = pr().Graph;
  lg = i;
  function i(s, u, l) {
    var c = o(s), d = new n({ compound: !0 }).setGraph({ root: c }).setDefaultNodeLabel(function(h) {
      return s.node(h);
    });
    return e.forEach(s.nodes(), function(h) {
      var p = s.node(h), m = s.parent(h);
      (p.rank === u || p.minRank <= u && u <= p.maxRank) && (d.setNode(h), d.setParent(h, m || c), e.forEach(s[l](h), function(g) {
        var y = g.v === h ? g.w : g.v, w = d.edge(y, h), C = e.isUndefined(w) ? 0 : w.weight;
        d.setEdge(y, h, { weight: s.edge(g).weight + C });
      }), e.has(p, "minRank") && d.setNode(h, {
        borderLeft: p.borderLeft[u],
        borderRight: p.borderRight[u]
      }));
    }), d;
  }
  function o(s) {
    for (var u; s.hasNode(u = e.uniqueId("_root")); ) ;
    return u;
  }
  return lg;
}
var cg, gE;
function D3() {
  if (gE) return cg;
  gE = 1;
  var e = kt();
  cg = n;
  function n(i, o, s) {
    var u = {}, l;
    e.forEach(s, function(c) {
      for (var d = i.parent(c), h, p; d; ) {
        if (h = i.parent(d), h ? (p = u[h], u[h] = d) : (p = l, l = d), p && p !== d) {
          o.setEdge(p, d);
          return;
        }
        d = h;
      }
    });
  }
  return cg;
}
var fg, vE;
function z3() {
  if (vE) return fg;
  vE = 1;
  var e = kt(), n = I3(), i = P3(), o = O3(), s = $3(), u = D3(), l = pr().Graph, c = Nn();
  fg = d;
  function d(g) {
    var y = c.maxRank(g), w = h(g, e.range(1, y + 1), "inEdges"), C = h(g, e.range(y - 1, -1, -1), "outEdges"), b = n(g);
    m(g, b);
    for (var S = Number.POSITIVE_INFINITY, N, E = 0, k = 0; k < 4; ++E, ++k) {
      p(E % 2 ? w : C, E % 4 >= 2), b = c.buildLayerMatrix(g);
      var R = i(g, b);
      R < S && (k = 0, N = e.cloneDeep(b), S = R);
    }
    m(g, N);
  }
  function h(g, y, w) {
    return e.map(y, function(C) {
      return s(g, C, w);
    });
  }
  function p(g, y) {
    var w = new l();
    e.forEach(g, function(C) {
      var b = C.graph().root, S = o(C, b, w, y);
      e.forEach(S.vs, function(N, E) {
        C.node(N).order = E;
      }), u(C, w, S.vs);
    });
  }
  function m(g, y) {
    e.forEach(y, function(w) {
      e.forEach(w, function(C, b) {
        g.node(C).order = b;
      });
    });
  }
  return fg;
}
var dg, yE;
function F3() {
  if (yE) return dg;
  yE = 1;
  var e = kt(), n = pr().Graph, i = Nn();
  dg = {
    positionX: w,
    findType1Conflicts: o,
    findType2Conflicts: s,
    addConflict: l,
    hasConflict: c,
    verticalAlignment: d,
    horizontalCompaction: h,
    alignCoordinates: g,
    findSmallestWidthAlignment: m,
    balance: y
  };
  function o(S, N) {
    var E = {};
    function k(R, M) {
      var I = 0, q = 0, A = R.length, G = e.last(M);
      return e.forEach(M, function(z, ee) {
        var B = u(S, z), T = B ? S.node(B).order : A;
        (B || z === G) && (e.forEach(M.slice(q, ee + 1), function(H) {
          e.forEach(S.predecessors(H), function(W) {
            var J = S.node(W), D = J.order;
            (D < I || T < D) && !(J.dummy && S.node(H).dummy) && l(E, W, H);
          });
        }), q = ee + 1, I = T);
      }), M;
    }
    return e.reduce(N, k), E;
  }
  function s(S, N) {
    var E = {};
    function k(M, I, q, A, G) {
      var z;
      e.forEach(e.range(I, q), function(ee) {
        z = M[ee], S.node(z).dummy && e.forEach(S.predecessors(z), function(B) {
          var T = S.node(B);
          T.dummy && (T.order < A || T.order > G) && l(E, B, z);
        });
      });
    }
    function R(M, I) {
      var q = -1, A, G = 0;
      return e.forEach(I, function(z, ee) {
        if (S.node(z).dummy === "border") {
          var B = S.predecessors(z);
          B.length && (A = S.node(B[0]).order, k(I, G, ee, q, A), G = ee, q = A);
        }
        k(I, G, I.length, A, M.length);
      }), I;
    }
    return e.reduce(N, R), E;
  }
  function u(S, N) {
    if (S.node(N).dummy)
      return e.find(S.predecessors(N), function(E) {
        return S.node(E).dummy;
      });
  }
  function l(S, N, E) {
    if (N > E) {
      var k = N;
      N = E, E = k;
    }
    var R = S[N];
    R || (S[N] = R = {}), R[E] = !0;
  }
  function c(S, N, E) {
    if (N > E) {
      var k = N;
      N = E, E = k;
    }
    return e.has(S[N], E);
  }
  function d(S, N, E, k) {
    var R = {}, M = {}, I = {};
    return e.forEach(N, function(q) {
      e.forEach(q, function(A, G) {
        R[A] = A, M[A] = A, I[A] = G;
      });
    }), e.forEach(N, function(q) {
      var A = -1;
      e.forEach(q, function(G) {
        var z = k(G);
        if (z.length) {
          z = e.sortBy(z, function(W) {
            return I[W];
          });
          for (var ee = (z.length - 1) / 2, B = Math.floor(ee), T = Math.ceil(ee); B <= T; ++B) {
            var H = z[B];
            M[G] === G && A < I[H] && !c(E, G, H) && (M[H] = G, M[G] = R[G] = R[H], A = I[H]);
          }
        }
      });
    }), { root: R, align: M };
  }
  function h(S, N, E, k, R) {
    var M = {}, I = p(S, N, E, R), q = R ? "borderLeft" : "borderRight";
    function A(ee, B) {
      for (var T = I.nodes(), H = T.pop(), W = {}; H; )
        W[H] ? ee(H) : (W[H] = !0, T.push(H), T = T.concat(B(H))), H = T.pop();
    }
    function G(ee) {
      M[ee] = I.inEdges(ee).reduce(function(B, T) {
        return Math.max(B, M[T.v] + I.edge(T));
      }, 0);
    }
    function z(ee) {
      var B = I.outEdges(ee).reduce(function(H, W) {
        return Math.min(H, M[W.w] - I.edge(W));
      }, Number.POSITIVE_INFINITY), T = S.node(ee);
      B !== Number.POSITIVE_INFINITY && T.borderType !== q && (M[ee] = Math.max(M[ee], B));
    }
    return A(G, I.predecessors.bind(I)), A(z, I.successors.bind(I)), e.forEach(k, function(ee) {
      M[ee] = M[E[ee]];
    }), M;
  }
  function p(S, N, E, k) {
    var R = new n(), M = S.graph(), I = C(M.nodesep, M.edgesep, k);
    return e.forEach(N, function(q) {
      var A;
      e.forEach(q, function(G) {
        var z = E[G];
        if (R.setNode(z), A) {
          var ee = E[A], B = R.edge(ee, z);
          R.setEdge(ee, z, Math.max(I(S, G, A), B || 0));
        }
        A = G;
      });
    }), R;
  }
  function m(S, N) {
    return e.minBy(e.values(N), function(E) {
      var k = Number.NEGATIVE_INFINITY, R = Number.POSITIVE_INFINITY;
      return e.forIn(E, function(M, I) {
        var q = b(S, I) / 2;
        k = Math.max(M + q, k), R = Math.min(M - q, R);
      }), k - R;
    });
  }
  function g(S, N) {
    var E = e.values(N), k = e.min(E), R = e.max(E);
    e.forEach(["u", "d"], function(M) {
      e.forEach(["l", "r"], function(I) {
        var q = M + I, A = S[q], G;
        if (A !== N) {
          var z = e.values(A);
          G = I === "l" ? k - e.min(z) : R - e.max(z), G && (S[q] = e.mapValues(A, function(ee) {
            return ee + G;
          }));
        }
      });
    });
  }
  function y(S, N) {
    return e.mapValues(S.ul, function(E, k) {
      if (N)
        return S[N.toLowerCase()][k];
      var R = e.sortBy(e.map(S, k));
      return (R[1] + R[2]) / 2;
    });
  }
  function w(S) {
    var N = i.buildLayerMatrix(S), E = e.merge(
      o(S, N),
      s(S, N)
    ), k = {}, R;
    e.forEach(["u", "d"], function(I) {
      R = I === "u" ? N : e.values(N).reverse(), e.forEach(["l", "r"], function(q) {
        q === "r" && (R = e.map(R, function(ee) {
          return e.values(ee).reverse();
        }));
        var A = (I === "u" ? S.predecessors : S.successors).bind(S), G = d(S, R, E, A), z = h(
          S,
          R,
          G.root,
          G.align,
          q === "r"
        );
        q === "r" && (z = e.mapValues(z, function(ee) {
          return -ee;
        })), k[I + q] = z;
      });
    });
    var M = m(S, k);
    return g(k, M), y(k, S.graph().align);
  }
  function C(S, N, E) {
    return function(k, R, M) {
      var I = k.node(R), q = k.node(M), A = 0, G;
      if (A += I.width / 2, e.has(I, "labelpos"))
        switch (I.labelpos.toLowerCase()) {
          case "l":
            G = -I.width / 2;
            break;
          case "r":
            G = I.width / 2;
            break;
        }
      if (G && (A += E ? G : -G), G = 0, A += (I.dummy ? N : S) / 2, A += (q.dummy ? N : S) / 2, A += q.width / 2, e.has(q, "labelpos"))
        switch (q.labelpos.toLowerCase()) {
          case "l":
            G = q.width / 2;
            break;
          case "r":
            G = -q.width / 2;
            break;
        }
      return G && (A += E ? G : -G), G = 0, A;
    };
  }
  function b(S, N) {
    return S.node(N).width;
  }
  return dg;
}
var hg, _E;
function B3() {
  if (_E) return hg;
  _E = 1;
  var e = kt(), n = Nn(), i = F3().positionX;
  hg = o;
  function o(u) {
    u = n.asNonCompoundGraph(u), s(u), e.forEach(i(u), function(l, c) {
      u.node(c).x = l;
    });
  }
  function s(u) {
    var l = n.buildLayerMatrix(u), c = u.graph().ranksep, d = 0;
    e.forEach(l, function(h) {
      var p = e.max(e.map(h, function(m) {
        return u.node(m).height;
      }));
      e.forEach(h, function(m) {
        u.node(m).y = d + p / 2;
      }), d += p + c;
    });
  }
  return hg;
}
var pg, xE;
function H3() {
  if (xE) return pg;
  xE = 1;
  var e = kt(), n = E3(), i = C3(), o = k3(), s = Nn().normalizeRanks, u = j3(), l = Nn().removeEmptyRanks, c = R3(), d = M3(), h = T3(), p = z3(), m = B3(), g = Nn(), y = pr().Graph;
  pg = w;
  function w($, Z) {
    var te = Z && Z.debugTiming ? g.time : g.notime;
    te("layout", function() {
      var se = te("  buildLayoutGraph", function() {
        return A($);
      });
      te("  runLayout", function() {
        C(se, te);
      }), te("  updateInputGraph", function() {
        b($, se);
      });
    });
  }
  function C($, Z) {
    Z("    makeSpaceForEdgeLabels", function() {
      G($);
    }), Z("    removeSelfEdges", function() {
      F($);
    }), Z("    acyclic", function() {
      n.run($);
    }), Z("    nestingGraph.run", function() {
      c.run($);
    }), Z("    rank", function() {
      o(g.asNonCompoundGraph($));
    }), Z("    injectEdgeLabelProxies", function() {
      z($);
    }), Z("    removeEmptyRanks", function() {
      l($);
    }), Z("    nestingGraph.cleanup", function() {
      c.cleanup($);
    }), Z("    normalizeRanks", function() {
      s($);
    }), Z("    assignRankMinMax", function() {
      ee($);
    }), Z("    removeEdgeLabelProxies", function() {
      B($);
    }), Z("    normalize.run", function() {
      i.run($);
    }), Z("    parentDummyChains", function() {
      u($);
    }), Z("    addBorderSegments", function() {
      d($);
    }), Z("    order", function() {
      p($);
    }), Z("    insertSelfEdges", function() {
      X($);
    }), Z("    adjustCoordinateSystem", function() {
      h.adjust($);
    }), Z("    position", function() {
      m($);
    }), Z("    positionSelfEdges", function() {
      P($);
    }), Z("    removeBorderNodes", function() {
      D($);
    }), Z("    normalize.undo", function() {
      i.undo($);
    }), Z("    fixupEdgeLabelCoords", function() {
      W($);
    }), Z("    undoCoordinateSystem", function() {
      h.undo($);
    }), Z("    translateGraph", function() {
      T($);
    }), Z("    assignNodeIntersects", function() {
      H($);
    }), Z("    reversePoints", function() {
      J($);
    }), Z("    acyclic.undo", function() {
      n.undo($);
    });
  }
  function b($, Z) {
    e.forEach($.nodes(), function(te) {
      var se = $.node(te), Y = Z.node(te);
      se && (se.x = Y.x, se.y = Y.y, Z.children(te).length && (se.width = Y.width, se.height = Y.height));
    }), e.forEach($.edges(), function(te) {
      var se = $.edge(te), Y = Z.edge(te);
      se.points = Y.points, e.has(Y, "x") && (se.x = Y.x, se.y = Y.y);
    }), $.graph().width = Z.graph().width, $.graph().height = Z.graph().height;
  }
  var S = ["nodesep", "edgesep", "ranksep", "marginx", "marginy"], N = { ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "tb" }, E = ["acyclicer", "ranker", "rankdir", "align"], k = ["width", "height"], R = { width: 0, height: 0 }, M = ["minlen", "weight", "width", "height", "labeloffset"], I = {
    minlen: 1,
    weight: 1,
    width: 0,
    height: 0,
    labeloffset: 10,
    labelpos: "r"
  }, q = ["labelpos"];
  function A($) {
    var Z = new y({ multigraph: !0, compound: !0 }), te = fe($.graph());
    return Z.setGraph(e.merge(
      {},
      N,
      U(te, S),
      e.pick(te, E)
    )), e.forEach($.nodes(), function(se) {
      var Y = fe($.node(se));
      Z.setNode(se, e.defaults(U(Y, k), R)), Z.setParent(se, $.parent(se));
    }), e.forEach($.edges(), function(se) {
      var Y = fe($.edge(se));
      Z.setEdge(se, e.merge(
        {},
        I,
        U(Y, M),
        e.pick(Y, q)
      ));
    }), Z;
  }
  function G($) {
    var Z = $.graph();
    Z.ranksep /= 2, e.forEach($.edges(), function(te) {
      var se = $.edge(te);
      se.minlen *= 2, se.labelpos.toLowerCase() !== "c" && (Z.rankdir === "TB" || Z.rankdir === "BT" ? se.width += se.labeloffset : se.height += se.labeloffset);
    });
  }
  function z($) {
    e.forEach($.edges(), function(Z) {
      var te = $.edge(Z);
      if (te.width && te.height) {
        var se = $.node(Z.v), Y = $.node(Z.w), le = { rank: (Y.rank - se.rank) / 2 + se.rank, e: Z };
        g.addDummyNode($, "edge-proxy", le, "_ep");
      }
    });
  }
  function ee($) {
    var Z = 0;
    e.forEach($.nodes(), function(te) {
      var se = $.node(te);
      se.borderTop && (se.minRank = $.node(se.borderTop).rank, se.maxRank = $.node(se.borderBottom).rank, Z = e.max(Z, se.maxRank));
    }), $.graph().maxRank = Z;
  }
  function B($) {
    e.forEach($.nodes(), function(Z) {
      var te = $.node(Z);
      te.dummy === "edge-proxy" && ($.edge(te.e).labelRank = te.rank, $.removeNode(Z));
    });
  }
  function T($) {
    var Z = Number.POSITIVE_INFINITY, te = 0, se = Number.POSITIVE_INFINITY, Y = 0, le = $.graph(), ne = le.marginx || 0, de = le.marginy || 0;
    function we(ve) {
      var Ce = ve.x, be = ve.y, ze = ve.width, Ne = ve.height;
      Z = Math.min(Z, Ce - ze / 2), te = Math.max(te, Ce + ze / 2), se = Math.min(se, be - Ne / 2), Y = Math.max(Y, be + Ne / 2);
    }
    e.forEach($.nodes(), function(ve) {
      we($.node(ve));
    }), e.forEach($.edges(), function(ve) {
      var Ce = $.edge(ve);
      e.has(Ce, "x") && we(Ce);
    }), Z -= ne, se -= de, e.forEach($.nodes(), function(ve) {
      var Ce = $.node(ve);
      Ce.x -= Z, Ce.y -= se;
    }), e.forEach($.edges(), function(ve) {
      var Ce = $.edge(ve);
      e.forEach(Ce.points, function(be) {
        be.x -= Z, be.y -= se;
      }), e.has(Ce, "x") && (Ce.x -= Z), e.has(Ce, "y") && (Ce.y -= se);
    }), le.width = te - Z + ne, le.height = Y - se + de;
  }
  function H($) {
    e.forEach($.edges(), function(Z) {
      var te = $.edge(Z), se = $.node(Z.v), Y = $.node(Z.w), le, ne;
      te.points ? (le = te.points[0], ne = te.points[te.points.length - 1]) : (te.points = [], le = Y, ne = se), te.points.unshift(g.intersectRect(se, le)), te.points.push(g.intersectRect(Y, ne));
    });
  }
  function W($) {
    e.forEach($.edges(), function(Z) {
      var te = $.edge(Z);
      if (e.has(te, "x"))
        switch ((te.labelpos === "l" || te.labelpos === "r") && (te.width -= te.labeloffset), te.labelpos) {
          case "l":
            te.x -= te.width / 2 + te.labeloffset;
            break;
          case "r":
            te.x += te.width / 2 + te.labeloffset;
            break;
        }
    });
  }
  function J($) {
    e.forEach($.edges(), function(Z) {
      var te = $.edge(Z);
      te.reversed && te.points.reverse();
    });
  }
  function D($) {
    e.forEach($.nodes(), function(Z) {
      if ($.children(Z).length) {
        var te = $.node(Z), se = $.node(te.borderTop), Y = $.node(te.borderBottom), le = $.node(e.last(te.borderLeft)), ne = $.node(e.last(te.borderRight));
        te.width = Math.abs(ne.x - le.x), te.height = Math.abs(Y.y - se.y), te.x = le.x + te.width / 2, te.y = se.y + te.height / 2;
      }
    }), e.forEach($.nodes(), function(Z) {
      $.node(Z).dummy === "border" && $.removeNode(Z);
    });
  }
  function F($) {
    e.forEach($.edges(), function(Z) {
      if (Z.v === Z.w) {
        var te = $.node(Z.v);
        te.selfEdges || (te.selfEdges = []), te.selfEdges.push({ e: Z, label: $.edge(Z) }), $.removeEdge(Z);
      }
    });
  }
  function X($) {
    var Z = g.buildLayerMatrix($);
    e.forEach(Z, function(te) {
      var se = 0;
      e.forEach(te, function(Y, le) {
        var ne = $.node(Y);
        ne.order = le + se, e.forEach(ne.selfEdges, function(de) {
          g.addDummyNode($, "selfedge", {
            width: de.label.width,
            height: de.label.height,
            rank: ne.rank,
            order: le + ++se,
            e: de.e,
            label: de.label
          }, "_se");
        }), delete ne.selfEdges;
      });
    });
  }
  function P($) {
    e.forEach($.nodes(), function(Z) {
      var te = $.node(Z);
      if (te.dummy === "selfedge") {
        var se = $.node(te.e.v), Y = se.x + se.width / 2, le = se.y, ne = te.x - Y, de = se.height / 2;
        $.setEdge(te.e, te.label), $.removeNode(Z), te.label.points = [
          { x: Y + 2 * ne / 3, y: le - de },
          { x: Y + 5 * ne / 6, y: le - de },
          { x: Y + ne, y: le },
          { x: Y + 5 * ne / 6, y: le + de },
          { x: Y + 2 * ne / 3, y: le + de }
        ], te.label.x = te.x, te.label.y = te.y;
      }
    });
  }
  function U($, Z) {
    return e.mapValues(e.pick($, Z), Number);
  }
  function fe($) {
    var Z = {};
    return e.forEach($, function(te, se) {
      Z[se.toLowerCase()] = te;
    }), Z;
  }
  return pg;
}
var mg, wE;
function V3() {
  if (wE) return mg;
  wE = 1;
  var e = kt(), n = Nn(), i = pr().Graph;
  mg = {
    debugOrdering: o
  };
  function o(s) {
    var u = n.buildLayerMatrix(s), l = new i({ compound: !0, multigraph: !0 }).setGraph({});
    return e.forEach(s.nodes(), function(c) {
      l.setNode(c, { label: c }), l.setParent(c, "layer" + s.node(c).rank);
    }), e.forEach(s.edges(), function(c) {
      l.setEdge(c.v, c.w, {}, c.name);
    }), e.forEach(u, function(c, d) {
      var h = "layer" + d;
      l.setNode(h, { rank: "same" }), e.reduce(c, function(p, m) {
        return l.setEdge(p, m, { style: "invis" }), m;
      });
    }), l;
  }
  return mg;
}
var gg, bE;
function U3() {
  return bE || (bE = 1, gg = "0.8.5"), gg;
}
var vg, SE;
function G3() {
  return SE || (SE = 1, vg = {
    graphlib: pr(),
    layout: H3(),
    debug: V3(),
    util: {
      time: Nn().time,
      notime: Nn().notime
    },
    version: U3()
  }), vg;
}
var W3 = G3();
const EE = /* @__PURE__ */ Pg(W3), su = {
  object: { label: "业务对象", color: "#2563eb" },
  role: { label: "业务角色", color: "#7c3aed" },
  action: { label: "业务行为", color: "#059669" },
  event: { label: "业务事件", color: "#d97706" },
  rule: { label: "业务规则", color: "#dc2626" },
  state: { label: "业务状态", color: "#0891b2" }
}, CE = [
  "#2563eb",
  "#0d9488",
  "#4f46e5",
  "#d97706",
  "#0284c7",
  "#7c3aed",
  "#dc2626",
  "#059669",
  "#0f766e",
  "#475569"
], au = [
  "#2563eb",
  "#0d9488",
  "#7c3aed",
  "#d97706",
  "#0284c7",
  "#db2777",
  "#059669",
  "#475569"
], Y3 = {
  projects: "项目与立项",
  contracts: "合同与分包",
  baseline_plans: "基线与计划",
  cost_and_cash_ledger: "成本与资金",
  settlement_and_closeout: "验收与决算",
  change_and_risk_records: "变更与风险",
  timesheet_entries: "工时与人工",
  labor_allocations: "工时与人工",
  process_settlements: "结算与开票",
  invoice_trackings: "结算与开票",
  evidence_items: "凭据与专项",
  ontology_rules: "制度依据"
}, X3 = {
  项目与立项: "#2563eb",
  合同与分包: "#0d9488",
  基线与计划: "#4f46e5",
  成本与资金: "#d97706",
  验收与决算: "#059669",
  变更与风险: "#dc2626",
  工时与人工: "#7c3aed",
  结算与开票: "#0284c7",
  凭据与专项: "#475569",
  制度依据: "#64748b"
};
function Rk(e) {
  return e && Y3[e] || "其他对象";
}
function Cs(e) {
  const n = Number(e || 0);
  return !Number.isFinite(n) || Math.abs(n) < 1 ? "¥0" : `¥${(n / 1e4).toFixed(2)}万`;
}
function Ig(e) {
  const n = (e.color || "gray").toLowerCase();
  return n === "red" ? {
    label: e.inversion_count > 0 ? "流程倒挂" : e.status || e.state || "严重阻塞",
    tone: "red"
  } : n === "orange" || n === "yellow" ? { label: e.status || e.state || "异常预警", tone: "amber" } : n === "green" ? { label: e.status || e.state || "已完成", tone: "green" } : { label: e.status || e.state || "待前置", tone: "gray" };
}
function K3(e) {
  return !e || !e.length ? [] : e.map((n) => typeof n == "string" ? n : n.code || (n.no ? `附件${n.no}` : "")).filter(Boolean);
}
function Q3({ data: e }) {
  const n = e.orientation === "TB";
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-terminal ${e.kind === "start" ? "is-start" : "is-end"}${n ? "" : " is-circle"}`,
      style: { opacity: e.dim ? 0.25 : 1 },
      children: [
        /* @__PURE__ */ _.jsx(
          Ot,
          {
            id: "in",
            type: "target",
            position: n ? ke.Top : ke.Left,
            className: "rfpm-handle"
          }
        ),
        n && /* @__PURE__ */ _.jsx("span", { className: "rfpm-terminal-dot" }),
        /* @__PURE__ */ _.jsx("span", { children: e.label }),
        /* @__PURE__ */ _.jsx(
          Ot,
          {
            id: "out",
            type: "source",
            position: n ? ke.Bottom : ke.Right,
            className: "rfpm-handle"
          }
        )
      ]
    }
  );
}
function Z3({ data: e }) {
  const n = e.direction === "up";
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-portal ${n ? "is-up" : "is-down"}`,
      style: { opacity: e.dim ? 0.22 : 1 },
      title: `点击进入${n ? "上游" : "下游"}流程：${e.processName}`,
      onClick: (i) => {
        i.stopPropagation(), e.onOpenProcess(e.processId);
      },
      children: [
        !n && /* @__PURE__ */ _.jsx(Ot, { id: "in", type: "target", position: ke.Left, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-portal-head", children: [
          /* @__PURE__ */ _.jsx("span", { children: n ? "← 上游流程" : "下游流程 →" }),
          /* @__PURE__ */ _.jsx("span", { children: e.boundLabel })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-portal-body", children: [
          /* @__PURE__ */ _.jsx("div", { className: "rfpm-portal-title", children: e.processName }),
          /* @__PURE__ */ _.jsx("div", { className: "rfpm-portal-sub", title: e.subtitle, children: e.subtitle })
        ] }),
        n && /* @__PURE__ */ _.jsx(Ot, { id: "out", type: "source", position: ke.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function J3({ data: e, selected: n }) {
  const { index: i, proc: o, color: s, relation: u, dim: l } = e;
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-card${n ? " is-selected" : ""}`,
      style: { borderColor: s, opacity: l ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ _.jsx(Ot, { id: "in", type: "target", position: ke.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "back-in", type: "target", position: ke.Right, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-head", style: { background: s }, children: [
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-card-head-left", children: [
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-card-pill", children: String(i + 1).padStart(2, "0") }),
            /* @__PURE__ */ _.jsx("span", { children: "业务流程" })
          ] }),
          u ? /* @__PURE__ */ _.jsx("span", { className: `rfpm-rel-tag is-${u}`, children: u === "up" ? "上游" : u === "down" ? "下游" : "上下游" }) : /* @__PURE__ */ _.jsx("span", { className: "rfpm-card-pill", children: o.version })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-body", children: [
          /* @__PURE__ */ _.jsx("div", { className: "rfpm-card-title", title: o.name, children: o.name }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-meta", children: [
            /* @__PURE__ */ _.jsxs("span", { className: "rfpm-card-tag", children: [
              o.step_count,
              " 个活动"
            ] }),
            /* @__PURE__ */ _.jsxs("span", { children: [
              "上游 ",
              o.incoming_count,
              " · 下游 ",
              o.outgoing_count
            ] })
          ] })
        ] }),
        /* @__PURE__ */ _.jsx(Ot, { id: "out", type: "source", position: ke.Bottom, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "back-out", type: "source", position: ke.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function NE(e) {
  return e.length <= 2 ? e.map((n) => n.name).join("、") : `${e.slice(0, 2).map((n) => n.name).join("、")} +${e.length - 2}`;
}
function kE(e, n, i, o = !1) {
  const u = Math.max(1, Math.ceil(e.name.length / 13)), l = (e.inputs.length > 0 ? 1 : 0) + (e.outputs.length > 0 ? 1 : 0), c = Math.max(1, l) * 20, d = o ? 24 : 0, h = i > 0 ? 24 + Math.min(2, i) * 18 + (i > 2 ? 14 : 0) : 0, p = n > 0 ? 8 + n * 26 : 0;
  return Math.max(108, 50 + u * 20 + c + d + h + p + 12);
}
function e4({ data: e, selected: n }) {
  const {
    step: i,
    color: o,
    rules: s,
    handoffs: u,
    onOpenProcess: l,
    dim: c,
    runtimeStage: d,
    runtimeAlertCount: h,
    runtimeOverrunAmount: p,
    runtimeGapCount: m,
    runtimeOverdueDays: g
  } = e, y = i.inputs.length > 0 || i.outputs.length > 0, w = d ? Ig(d) : null, C = !!(w || (h || 0) > 0 || (p || 0) > 0 || (m || 0) > 0 || (g || 0) > 0), b = (w == null ? void 0 : w.tone) === "red" || (g || 0) > 0 ? " is-runtime-red" : (w == null ? void 0 : w.tone) === "amber" || (m || 0) > 0 ? " is-runtime-amber" : (w == null ? void 0 : w.tone) === "green" ? " is-runtime-green" : "";
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-card is-step${n ? " is-selected" : ""}${b}`,
      style: { borderLeftColor: (w == null ? void 0 : w.tone) === "red" ? "#dc2626" : o, opacity: c ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ _.jsx(Ot, { id: "in", type: "target", position: ke.Left, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "top-in", type: "target", position: ke.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "top-out", type: "source", position: ke.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "bottom-in", type: "target", position: ke.Bottom, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsx(Ot, { id: "bottom-out", type: "source", position: ke.Bottom, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-head", children: [
          /* @__PURE__ */ _.jsx("span", { className: "rfpm-step-code", style: { background: `${o}18`, color: o }, children: i.code }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-step-badges", children: [
            i.co_roles.length > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-step-pill", title: `协同角色：${i.co_roles.join("、")}`, children: [
              "协同 ",
              i.co_roles.length
            ] }),
            i.rule_ids.length > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-step-pill is-rule", children: [
              i.rule_ids.length,
              "规则"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ _.jsx("div", { className: "rfpm-step-title", children: i.name }),
        C && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-runtime", children: [
          w && /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill is-${w.tone}`, children: w.label }),
          (g || 0) > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-runtime-pill is-red", children: [
            "超时 ",
            g,
            "天"
          ] }),
          (m || 0) > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-runtime-pill is-amber", children: [
            "缺",
            m,
            "项"
          ] }),
          (h || 0) > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-runtime-pill is-red", children: [
            h,
            "违规"
          ] }),
          (p || 0) > 0 && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-runtime-pill is-amber", children: [
            "超支 ",
            Cs(p)
          ] })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-io-list", children: [
          i.inputs.length > 0 && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-io", title: `输入：${i.inputs.map((S) => S.name).join("、")}`, children: [
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-io-tag is-in", children: "入" }),
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-io-text", children: NE(i.inputs) })
          ] }),
          i.outputs.length > 0 && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-io", title: `输出：${i.outputs.map((S) => S.name).join("、")}`, children: [
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-io-tag is-out", children: "出" }),
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-io-text", children: NE(i.outputs) })
          ] }),
          !y && /* @__PURE__ */ _.jsx("div", { className: "rfpm-step-io is-empty", children: "无显式输入/输出" })
        ] }),
        s.length > 0 && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-rules", title: s.map((S) => S.name).join(`
`), children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-rule-head", children: [
            "业务规则 (",
            s.length,
            ")"
          ] }),
          s.slice(0, 2).map((S) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-rule-item", title: S.name, children: [
            "· ",
            S.name
          ] }, S.id)),
          s.length > 2 && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-step-rule-more", children: [
            "+",
            s.length - 2,
            " 条规则"
          ] })
        ] }),
        u.length > 0 && /* @__PURE__ */ _.jsx("div", { className: "rfpm-card-handoffs nodrag nopan", children: u.map((S, N) => /* @__PURE__ */ _.jsxs(
          "button",
          {
            type: "button",
            className: "rfpm-handoff-chip nodrag nopan",
            title: `跳转至下游流程：${S.target_name}`,
            onClick: (E) => {
              E.stopPropagation(), l(S.target_model_id);
            },
            children: [
              "→ ",
              S.target_name
            ]
          },
          `${S.target_model_id}-${N}`
        )) }),
        /* @__PURE__ */ _.jsx(Ot, { id: "out", type: "source", position: ke.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function t4({ data: e }) {
  return /* @__PURE__ */ _.jsx("div", { className: `rfpm-lane-band${e.alt ? " is-alt" : ""}`, children: /* @__PURE__ */ _.jsxs("div", { className: "rfpm-lane-label", children: [
    e.color && /* @__PURE__ */ _.jsx("span", { className: "rfpm-lane-dot", style: { background: e.color } }),
    /* @__PURE__ */ _.jsx("span", { children: e.label })
  ] }) });
}
function n4({ data: e, selected: n }) {
  const { obj: i, group: o, color: s, dim: u } = e;
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-card${n ? " is-selected" : ""}`,
      style: { borderColor: s, opacity: u ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ _.jsx(Ot, { id: "in", type: "target", position: ke.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-head", style: { background: s }, children: [
          /* @__PURE__ */ _.jsx("span", { className: "rfpm-card-head-left", children: o }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-card-pill", children: [
            i.fields.length,
            " 字段"
          ] })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-body", children: [
          /* @__PURE__ */ _.jsx("div", { className: "rfpm-card-title", title: i.name, children: i.name }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-card-meta", children: [
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-card-tag", children: i.primary_table || "语义对象" }),
            /* @__PURE__ */ _.jsxs("span", { children: [
              i.producers.length,
              "产 · ",
              i.consumers.length,
              "用"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ _.jsx(Ot, { id: "out", type: "source", position: ke.Bottom, className: "rfpm-handle" })
      ]
    }
  );
}
function r4(e, n, i, o, s) {
  const u = o > n ? 1 : -1, l = Math.min(10, Math.abs(o - n) / 2, Math.max(2, s - e), Math.max(2, s - i));
  return `M${e},${n} L${s - l},${n} Q${s},${n} ${s},${n + l * u} L${s},${o - l * u} Q${s},${o} ${s - l},${o} L${i},${o}`;
}
function i4(e, n, i, o, s) {
  const u = i - e;
  if (Math.abs(u) < 4)
    return [`M${e},${n} L${i},${o}`, (e + i) / 2, (n + o) / 2];
  const l = u > 0 ? 1 : -1, c = s - n, d = o - s, h = c >= 0 ? 1 : -1, p = d >= 0 ? 1 : -1, m = Math.min(10, Math.abs(c), Math.abs(u) / 2), g = Math.min(10, Math.abs(d), Math.abs(u) / 2);
  return [`M${e},${n} L${e},${s - m * h} Q${e},${s} ${e + m * l},${s} L${i - g * l},${s} Q${i},${s} ${i},${s + g * p} L${i},${o}`, (e + i) / 2, s];
}
function o4(e) {
  var M, I;
  const { id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l, targetPosition: c, data: d, selected: h, markerEnd: p } = e, m = d == null ? void 0 : d.lane, g = (d == null ? void 0 : d.detourGap) !== void 0 ? d.detourGap < 0 ? Math.min(o, u) + d.detourGap : Math.max(o, u) + d.detourGap : void 0, [y, w, C] = g !== void 0 ? i4(i, o, s, u, g) : m ? [r4(i, o, s, u, m.x), m.x, m.labelY] : Su({
    sourceX: i,
    sourceY: o,
    sourcePosition: l,
    targetX: s,
    targetY: u,
    targetPosition: c,
    borderRadius: 12
  }), b = w + (((M = d == null ? void 0 : d.labelOffset) == null ? void 0 : M.dx) ?? 0), S = C + (((I = d == null ? void 0 : d.labelOffset) == null ? void 0 : I.dy) ?? 0), N = (d == null ? void 0 : d.color) || "#64748b", E = !!(d != null && d.dim), k = !!(d != null && d.label && (d != null && d.showLabel || h)), R = d != null && d.variant ? ` is-${d.variant}` : "";
  return /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
    /* @__PURE__ */ _.jsx(
      Vs,
      {
        id: n,
        path: y,
        markerEnd: p,
        style: {
          stroke: N,
          strokeWidth: h ? 2.8 : E ? 1.2 : 1.8,
          strokeDasharray: d != null && d.dashed ? "6 4" : void 0,
          opacity: E ? 0.16 : 1
        }
      }
    ),
    k && /* @__PURE__ */ _.jsx(tL, { children: /* @__PURE__ */ _.jsx(
      "div",
      {
        className: `rfpm-edge-label${R}${h ? " is-selected" : ""}${E ? " is-dim" : ""}`,
        style: {
          position: "absolute",
          transform: `translate(-50%, -50%) translate(${b}px, ${S}px)`,
          borderColor: h ? N : void 0
        },
        title: d == null ? void 0 : d.label,
        children: d == null ? void 0 : d.label
      }
    ) })
  ] });
}
const s4 = {
  terminal: Q3,
  portal: Z3,
  process: J3,
  step: e4,
  lane: t4,
  obj: n4
}, a4 = { smart: o4 };
function jE(e, n, i = 60, o = 74) {
  const s = new EE.graphlib.Graph();
  s.setGraph({ rankdir: "TB", nodesep: i, ranksep: o, marginx: 24, marginy: 24 }), s.setDefaultEdgeLabel(() => ({}));
  const u = /* @__PURE__ */ new Map();
  return e.forEach((l) => {
    s.setNode(l.id, { width: l.width, height: l.height }), u.set(l.id, { w: l.width, h: l.height });
  }), n.forEach(([l, c]) => {
    s.hasNode(l) && s.hasNode(c) && l !== c && s.setEdge(l, c);
  }), EE.layout(s), (l) => {
    const c = s.node(l), d = u.get(l) || { w: 200, h: 80 };
    return { x: ((c == null ? void 0 : c.x) ?? 0) - d.w / 2, y: ((c == null ? void 0 : c.y) ?? 0) - d.h / 2 };
  };
}
function u4(e, n, i, o, s) {
  const u = [...new Set(e.map((p) => Math.round(n(p).y)))].sort((p, m) => p - m), l = (p) => u.indexOf(Math.round(n(p).y)), c = /* @__PURE__ */ new Map();
  i.forEach(([p, m]) => {
    const g = l(p) - l(m);
    if (Math.abs(g) > 1 || g > 0) {
      const y = `${p}|${m}`;
      c.has(y) || c.set(y, c.size);
    }
  });
  const d = (e.length ? Math.max(...e.map((p) => n(p).x)) : 0) + o + 44, h = [...c.entries()].map(([p, m]) => {
    const [g, y] = p.split("|"), w = n(g).y + s / 2, C = n(y).y + s / 2;
    return {
      key: p,
      x: d + m * 26,
      y: (w + C) / 2,
      lo: Math.min(w, C) + 12,
      hi: Math.max(w, C) - 12
    };
  }).sort((p, m) => p.y - m.y || p.x - m.x);
  return h.forEach((p, m) => {
    for (let g = 0; g < m; g++) {
      const y = h[g];
      Math.abs(p.x - y.x) >= 145 || Math.abs(p.y - y.y) >= 30 || (p.y = Math.min(p.hi, y.y + 30), Math.abs(p.y - y.y) < 30 && (p.y = Math.max(p.lo, y.y - 30)));
    }
  }), new Map(h.map((p) => [p.key, { x: p.x, labelY: p.y }]));
}
function l4(e) {
  const {
    catalog: n,
    mode: i,
    selectedProcessId: o,
    selectedHandoffIdx: s,
    selectedStepCode: u,
    selectedObjectId: l,
    highlightedStepCodes: c,
    showEdgeLabels: d,
    isZen: h,
    inspectorOpen: p,
    rightTab: m,
    drawerOpen: g,
    overlayEvidence: y,
    onSelectProcess: w,
    onOpenProcessFlow: C,
    onSelectHandoff: b,
    onSelectStep: S,
    onSelectObject: N,
    onClearHighlight: E,
    onCloseInspector: k,
    onToggleEdgeLabels: R,
    onToggleInspector: M,
    onToggleLedger: I,
    onToggleDrawer: q,
    onToggleZen: A
  } = e, G = $u(), z = K.useRef(null), ee = K.useMemo(
    () => new Map(n.rules.map((ne) => [ne.id, ne])),
    [n.rules]
  ), B = K.useMemo(
    () => n.processes.find((ne) => ne.id === o) || n.processes[0] || null,
    [n.processes, o]
  ), { nodes: T, edges: H } = K.useMemo(() => {
    if (i === "network") {
      const tt = "__net_start__", it = "__net_end__", Et = n.processes.filter((je) => je.incoming_count === 0), Ct = Et.length ? Et : n.processes.slice(0, 1), lt = n.processes.filter(
        (je) => je.outgoing_count === 0 || /关闭|决算/.test(je.name)
      ), zt = lt.length ? lt : n.processes.slice(-1), Qt = [
        { id: tt, width: 140, height: 40 },
        ...n.processes.map((je) => ({ id: je.id, width: 220, height: 92 })),
        { id: it, width: 140, height: 40 }
      ], Zt = n.handoffs.map(
        (je) => [je.source_model_id, je.target_model_id]
      ), kn = [
        ...Ct.map((je) => [tt, je.id]),
        ...Zt,
        ...zt.map((je) => [je.id, it])
      ], jt = jE(Qt, kn, 56, 74), Xe = n.processes.map((je) => je.id), pn = u4(Xe, jt, Zt, 220, 92), ot = /* @__PURE__ */ new Set(), It = /* @__PURE__ */ new Set(), nn = /* @__PURE__ */ new Set(), Gt = /* @__PURE__ */ new Set();
      let Ke = !1;
      if (o)
        Ke = !0, ot.add(o), Ct.some((je) => je.id === o) && (ot.add(tt), It.add(`start-${o}`)), zt.some((je) => je.id === o) && (ot.add(it), It.add(`end-${o}`)), n.handoffs.forEach((je, ht) => {
          je.target_model_id === o && (It.add(`h-${ht}`), ot.add(je.source_model_id), nn.add(je.source_model_id)), je.source_model_id === o && (It.add(`h-${ht}`), ot.add(je.target_model_id), Gt.add(je.target_model_id));
        });
      else if (s !== null && n.handoffs[s]) {
        Ke = !0;
        const je = n.handoffs[s];
        It.add(`h-${s}`), ot.add(je.source_model_id), ot.add(je.target_model_id), nn.add(je.source_model_id), Gt.add(je.target_model_id);
      }
      const Fe = [
        {
          id: tt,
          type: "terminal",
          position: jt(tt),
          style: { width: 140, height: 40 },
          selectable: !1,
          data: {
            kind: "start",
            label: "开始 · 业务起点",
            orientation: "TB",
            dim: Ke && !ot.has(tt)
          }
        },
        {
          id: it,
          type: "terminal",
          position: jt(it),
          style: { width: 140, height: 40 },
          selectable: !1,
          data: {
            kind: "end",
            label: "结束 · 归档关闭",
            orientation: "TB",
            dim: Ke && !ot.has(it)
          }
        }
      ], Ge = n.processes.map((je, ht) => {
        const pt = nn.has(je.id), xt = Gt.has(je.id), Ft = je.id === o ? null : pt && xt ? "both" : pt ? "up" : xt ? "down" : null;
        return {
          id: je.id,
          type: "process",
          position: jt(je.id),
          style: { width: 220, height: 92 },
          selected: je.id === o,
          data: {
            index: ht,
            proc: je,
            color: CE[ht % CE.length],
            relation: Ft,
            dim: Ke && !ot.has(je.id)
          }
        };
      }), st = Ct.map((je) => {
        const ht = `start-${je.id}`, pt = Ke && !It.has(ht);
        return {
          id: ht,
          source: tt,
          target: je.id,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: On.ArrowClosed, color: "#059669", width: 16, height: 16 },
          data: { label: "项目启动", color: "#059669", dim: pt, showLabel: d }
        };
      }), dt = zt.map((je) => {
        const ht = `end-${je.id}`, pt = Ke && !It.has(ht);
        return {
          id: ht,
          source: je.id,
          target: it,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: On.ArrowClosed, color: "#334155", width: 16, height: 16 },
          data: { label: "结项关闭", color: "#334155", dim: pt, showLabel: d }
        };
      }), _n = n.handoffs.map((je, ht) => {
        const pt = `h-${ht}`, xt = pn.get(`${je.source_model_id}|${je.target_model_id}`), Ft = s === ht, rn = Ke && !It.has(pt);
        let Jt = je.bound ? je.required ? "#2563eb" : "#0d9488" : "#94a3b8";
        o && !rn && (je.target_model_id === o ? Jt = "#059669" : je.source_model_id === o && (Jt = "#7c3aed"));
        const Zn = (je.payload || []).slice(0, 2).join("、");
        return {
          id: pt,
          source: je.source_model_id,
          target: je.target_model_id,
          sourceHandle: xt ? "back-out" : "out",
          targetHandle: xt ? "back-in" : "in",
          type: "smart",
          selected: Ft,
          animated: !!(o && !rn),
          markerEnd: { type: On.ArrowClosed, color: Jt, width: 16, height: 16 },
          data: {
            label: Zn || je.kind,
            color: Jt,
            dashed: !je.bound,
            dim: rn,
            showLabel: d || Ke && !rn,
            lane: xt
          }
        };
      });
      return {
        nodes: [...Fe, ...Ge],
        edges: [...st, ..._n, ...dt]
      };
    }
    if (i === "flow" && B) {
      const pn = n.handoffs.filter((oe) => oe.target_model_id === B.id), ot = n.handoffs.filter((oe) => oe.source_model_id === B.id), It = /* @__PURE__ */ new Map();
      pn.forEach((oe) => {
        const Se = It.get(oe.source_model_id) || [];
        Se.push(oe), It.set(oe.source_model_id, Se);
      });
      const nn = /* @__PURE__ */ new Map();
      ot.forEach((oe) => {
        const Se = nn.get(oe.target_model_id) || [];
        Se.push(oe), nn.set(oe.target_model_id, Se);
      });
      const Gt = /* @__PURE__ */ new Map(), Ke = /* @__PURE__ */ new Map();
      for (const oe of B.external_handoffs || []) {
        if (!oe.activity) continue;
        Gt.has(oe.activity) || Gt.set(oe.activity, []), Gt.get(oe.activity).push({
          target_model_id: oe.target_model_id,
          target_name: oe.target_name
        });
        const Se = Ke.get(oe.target_model_id) || [];
        Se.includes(oe.activity) || Se.push(oe.activity), Ke.set(oe.target_model_id, Se);
      }
      const Fe = B.routes.filter((oe) => oe.kind !== "return" && oe.kind !== "withdraw"), Ge = /* @__PURE__ */ new Map(), st = /* @__PURE__ */ new Map();
      B.nodes.forEach((oe) => {
        Ge.set(oe.code, 0), st.set(oe.code, 0);
      }), Fe.forEach((oe) => {
        Ge.has(oe.target) && Ge.set(oe.target, (Ge.get(oe.target) || 0) + 1), st.has(oe.source) && st.set(oe.source, (st.get(oe.source) || 0) + 1);
      });
      const dt = B.nodes.filter((oe) => (Ge.get(oe.code) || 0) === 0).map((oe) => oe.code), _n = B.nodes.filter((oe) => (st.get(oe.code) || 0) === 0).map((oe) => oe.code), je = dt.length ? dt : B.nodes.slice(0, 1).map((oe) => oe.code), ht = _n.length ? _n : B.nodes.slice(-1).map((oe) => oe.code), pt = /* @__PURE__ */ new Map();
      for (const oe of B.nodes) {
        const Se = `${oe.lane_index}:${oe.col_index}`;
        pt.has(Se) || pt.set(Se, []), pt.get(Se).push(oe);
      }
      const xt = /* @__PURE__ */ new Map();
      if (y) {
        for (const oe of y.stage_states || []) {
          if (!oe.activity_code) continue;
          const Se = xt.get(oe.activity_code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0
          };
          Se.stage = oe, oe.alert_count && oe.alert_count > Se.alertCount && (Se.alertCount = oe.alert_count), xt.set(oe.activity_code, Se);
        }
        for (const oe of y.abnormal_stages || []) {
          if (!oe.activity_code) continue;
          const Se = xt.get(oe.activity_code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0
          };
          Se.stage || (Se.stage = {
            activity_code: oe.activity_code,
            state: oe.state || "",
            status: oe.status || "",
            color: oe.color || "orange",
            missing_count: Number(oe.missing_count || 0),
            inversion_count: Number(oe.inversion_count || 0),
            alert_count: (oe.triggered_alerts || []).length
          }), xt.set(oe.activity_code, Se);
        }
        for (const oe of y.rule_alerts || []) {
          const Se = oe.activity_code || "";
          if (!Se) continue;
          const Oe = xt.get(Se) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0
          };
          Oe.alertCount += 1, xt.set(Se, Oe);
        }
        for (const oe of y.cost_attributions || []) {
          const Se = oe.activity_code || "";
          if (!Se || !oe.is_overrun || (oe.variance || 0) <= 0) continue;
          const Oe = xt.get(Se) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0
          };
          Oe.overrun += Number(oe.variance || 0), xt.set(Se, Oe);
        }
        for (const oe of y.field_gaps || []) {
          const Se = oe.activity_code || "";
          if (!Se) continue;
          const Oe = xt.get(Se) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0
          };
          Oe.gapCount += 1, oe.is_overdue && oe.overdue_days > Oe.maxOverdueDays && (Oe.maxOverdueDays = oe.overdue_days), xt.set(Se, Oe);
        }
      }
      const Ft = (oe) => oe.reduce(
        (Se, Oe, qe) => {
          var ct;
          const vt = xt.get(Oe.code), Bt = !!(vt && (vt.stage || vt.alertCount > 0 || vt.overrun > 0 || vt.gapCount > 0 || vt.maxOverdueDays > 0));
          return Se + kE(Oe, ((ct = Gt.get(Oe.code)) == null ? void 0 : ct.length) || 0, Oe.rule_ids.length, Bt) + (qe > 0 ? 28 : 0);
        },
        0
      ), rn = B.lanes.map((oe, Se) => {
        let Oe = 108;
        for (let qe = 0; qe < B.column_count; qe++) {
          const vt = pt.get(`${Se}:${qe}`) || [];
          if (!vt.length) continue;
          const Bt = Ft(vt);
          Bt > Oe && (Oe = Bt);
        }
        return Oe + 76;
      }), Jt = It.size > 0, Zn = 20, mn = Jt ? Zn + 216 + 188 : 20, zn = mn + 128 + 28, Fn = zn + 54 + 72, yr = B.column_count * 248 + Math.max(0, B.column_count - 1) * 148, Mr = Fn + yr + 72, Tr = Mr + 54 + 28 - mn, Yr = mn + Tr + 188, on = [];
      let Bn = 24;
      const O = B.lanes.map((oe, Se) => {
        const Oe = Bn;
        on.push(Oe);
        const qe = rn[Se];
        return Bn += qe + 0, {
          id: `lane-${Se}`,
          type: "lane",
          position: { x: mn, y: Oe },
          style: { width: Tr, height: qe, zIndex: -1 },
          selectable: !1,
          draggable: !1,
          focusable: !1,
          data: { label: oe, color: au[Se % au.length], alt: Se % 2 === 1 }
        };
      }), Ue = 24 + Math.max(120, Bn - 0 - 24) / 2, Le = /* @__PURE__ */ new Set(), We = /* @__PURE__ */ new Set(), Lt = c.length > 0 && !u, ye = !!u || Lt;
      u ? (Le.add(u), B.routes.forEach((oe, Se) => {
        (oe.source === u || oe.target === u) && (We.add(`r-${Se}`), Le.add(oe.source), Le.add(oe.target));
      })) : Lt && (c.forEach((oe) => Le.add(oe)), B.routes.forEach((oe, Se) => {
        Le.has(oe.source) && Le.has(oe.target) ? We.add(`r-${Se}`) : c.length === 1 && (Le.has(oe.source) || Le.has(oe.target)) && (We.add(`r-${Se}`), Le.add(oe.source), Le.add(oe.target));
      }));
      const at = /* @__PURE__ */ new Map(), Ee = [], sn = /* @__PURE__ */ new Map();
      for (let oe = 0; oe < B.lanes.length; oe++)
        for (let Se = 0; Se < B.column_count; Se++) {
          const Oe = pt.get(`${oe}:${Se}`) || [];
          if (!Oe.length) continue;
          const qe = Ft(Oe);
          let vt = on[oe] + (rn[oe] - qe) / 2;
          const Bt = Fn + Se * 396;
          for (const ct of Oe) {
            const yt = Gt.get(ct.code) || [], Be = xt.get(ct.code), er = !!(Be && (Be.stage || Be.alertCount > 0 || Be.overrun > 0 || Be.gapCount > 0 || Be.maxOverdueDays > 0)), Rn = ct.rule_ids.map((Ht) => ee.get(Ht)).filter((Ht) => !!Ht).map((Ht) => ({ id: Ht.id, name: Ht.name, executable: Ht.executable })), Mn = kE(ct, yt.length, Rn.length, er);
            sn.set(ct.code, vt + Mn / 2), at.set(ct.code, { x: Bt, y: vt, w: 248, h: Mn, col: Se, row: oe }), Ee.push({
              id: ct.code,
              type: "step",
              position: { x: Bt, y: vt },
              style: { width: 248, minHeight: Mn },
              selected: ct.code === u || Lt && c.includes(ct.code),
              data: {
                step: ct,
                color: au[oe % au.length],
                rules: Rn,
                handoffs: yt,
                onOpenProcess: C,
                dim: ye && !Le.has(ct.code),
                runtimeStage: Be == null ? void 0 : Be.stage,
                runtimeAlertCount: Be == null ? void 0 : Be.alertCount,
                runtimeOverrunAmount: Be == null ? void 0 : Be.overrun,
                runtimeGapCount: Be == null ? void 0 : Be.gapCount,
                runtimeOverdueDays: Be == null ? void 0 : Be.maxOverdueDays
              }
            }), vt += Mn + 28;
          }
        }
      const an = (oe) => {
        const Se = oe.map((Oe) => sn.get(Oe)).filter((Oe) => Oe !== void 0);
        return Se.length ? Se.reduce((Oe, qe) => Oe + qe, 0) / Se.length : Ue;
      }, jn = an(je) - 54 / 2, un = an(ht) - 54 / 2, xe = "__flow_start__", ge = "__flow_end__", Me = [
        {
          id: xe,
          type: "terminal",
          position: { x: zn, y: jn },
          style: { width: 54, height: 54 },
          selectable: !1,
          data: { kind: "start", label: "开始", orientation: "LR", dim: ye && !je.includes(u || "") }
        },
        {
          id: ge,
          type: "terminal",
          position: { x: Mr, y: un },
          style: { width: 54, height: 54 },
          selectable: !1,
          data: { kind: "end", label: "结束", orientation: "LR", dim: ye && !ht.includes(u || "") }
        }
      ], ae = [...It.entries()], nt = ae.length * 82 + Math.max(0, ae.length - 1) * 16, mt = Math.max(24, Ue - nt / 2), Hn = ae.map(([oe, Se], Oe) => {
        const qe = [...new Set(Se.flatMap((ct) => ct.payload || []))].slice(0, 2).join("、"), vt = Se.some((ct) => ct.bound), Bt = Se.some((ct) => ct.required);
        return {
          id: `up-${oe}`,
          type: "portal",
          position: { x: Zn, y: mt + Oe * 98 },
          style: { width: 216, height: 82 },
          selectable: !1,
          data: {
            direction: "up",
            processId: oe,
            processName: Se[0].source_name,
            subtitle: qe ? `输入：${qe}` : Se[0].condition || "触发本流程",
            boundLabel: vt ? Bt ? "强制卡控" : "已绑定" : "数据流",
            onOpenProcess: C,
            dim: ye
          }
        };
      }), gn = [...nn.entries()], Bo = gn.length * 82 + Math.max(0, gn.length - 1) * 16, Xr = Math.max(24, Ue - Bo / 2), Kr = gn.map(([oe, Se], Oe) => {
        const qe = [...new Set(Se.flatMap((Be) => Be.payload || []))].slice(0, 2).join("、"), vt = Se.some((Be) => Be.bound), Bt = Se.some((Be) => Be.required), ct = Ke.get(oe) || [], yt = !!(u && ct.includes(u));
        return {
          id: `down-${oe}`,
          type: "portal",
          position: { x: Yr, y: Xr + Oe * 98 },
          style: { width: 216, height: 82 },
          selectable: !1,
          data: {
            direction: "down",
            processId: oe,
            processName: Se[0].target_name,
            subtitle: qe ? `交付：${qe}` : Se[0].condition || "流转至下游",
            boundLabel: vt ? Bt ? "强制卡控" : "已绑定" : "数据流",
            onOpenProcess: C,
            dim: ye && !yt
          }
        };
      }), Ir = ae.map(([oe, Se]) => {
        const Oe = [...new Set(Se.flatMap((qe) => qe.payload || []))].slice(0, 2).join("、");
        return {
          id: `e-up-${oe}`,
          source: `up-${oe}`,
          target: xe,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: On.ArrowClosed, color: "#059669", width: 15, height: 15 },
          data: {
            label: Oe || "",
            color: "#059669",
            dashed: !0,
            dim: ye,
            showLabel: !!(Oe && d),
            variant: "up"
          }
        };
      }), Jn = je.map((oe) => ({
        id: `e-start-${oe}`,
        source: xe,
        target: oe,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: On.ArrowClosed, color: "#059669", width: 15, height: 15 },
        data: {
          color: "#059669",
          dim: ye && !Le.has(oe)
        }
      })), Qi = [], wi = [], bi = B.routes.map((oe, Se) => {
        var Ht;
        const Oe = `r-${Se}`, qe = oe.kind === "return" || oe.kind === "withdraw", vt = qe ? "#d97706" : "#2563eb", Bt = ye && !We.has(Oe), ct = !!(oe.condition && (d || ye && !Bt)), yt = at.get(oe.source), Be = at.get(oe.target);
        let er = "out", Rn = "in", Mn;
        if (yt && Be) {
          const tr = yt.x + yt.w / 2, nr = Be.x + Be.w / 2, _r = Math.min(tr, nr), xr = Math.max(tr, nr);
          if (qe || Be.col < yt.col) {
            er = "top-out", Rn = "top-in";
            let ln = Math.min(yt.y, Be.y) - 24;
            for (; Qi.some(
              (Tn) => Tn.maxX >= _r - 20 && Tn.minX <= xr + 20 && Math.abs(Tn.y - ln) < 24
            ); )
              ln -= 26;
            Qi.push({ minX: _r, maxX: xr, y: ln }), Mn = ln - Math.min(yt.y, Be.y);
          } else if (Be.col === yt.col)
            Be.y >= yt.y ? (er = "bottom-out", Rn = "top-in") : (er = "top-out", Rn = "bottom-in");
          else {
            let ln = !1;
            if (Be.col - yt.col > 1 && Be.row === yt.row) {
              for (let Tn = yt.col + 1; Tn < Be.col; Tn++)
                if ((((Ht = pt.get(`${yt.row}:${Tn}`)) == null ? void 0 : Ht.length) || 0) > 0) {
                  ln = !0;
                  break;
                }
            }
            if (ln) {
              er = "bottom-out", Rn = "bottom-in";
              let Tn = Math.max(yt.y + yt.h, Be.y + Be.h);
              for (let In = yt.col + 1; In < Be.col; In++)
                for (const rl of pt.get(`${yt.row}:${In}`) || []) {
                  const Qr = at.get(rl.code);
                  Qr && Qr.y + Qr.h > Tn && (Tn = Qr.y + Qr.h);
                }
              let Si = Tn + 24;
              for (; wi.some(
                (In) => In.maxX >= _r - 20 && In.minX <= xr + 20 && Math.abs(In.y - Si) < 24
              ); )
                Si += 26;
              wi.push({ minX: _r, maxX: xr, y: Si }), Mn = Si - Math.max(yt.y + yt.h, Be.y + Be.h);
            } else
              er = "out", Rn = "in";
          }
        }
        return {
          id: Oe,
          source: oe.source,
          target: oe.target,
          sourceHandle: er,
          targetHandle: Rn,
          type: "smart",
          markerEnd: { type: On.ArrowClosed, color: vt, width: 16, height: 16 },
          data: {
            label: oe.condition || "",
            color: vt,
            dashed: qe,
            dim: Bt,
            showLabel: ct,
            detourGap: Mn,
            variant: qe ? "return" : "forward"
          }
        };
      }), Zi = ht.map((oe) => ({
        id: `e-end-${oe}`,
        source: oe,
        target: ge,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: On.ArrowClosed, color: "#334155", width: 15, height: 15 },
        data: {
          color: "#334155",
          dim: ye && !Le.has(oe)
        }
      })), Pr = gn.map(([oe, Se]) => {
        const Oe = [...new Set(Se.flatMap((Bt) => Bt.payload || []))].slice(0, 2).join("、"), qe = Ke.get(oe) || [], vt = !!(u && qe.includes(u));
        return {
          id: `e-down-${oe}`,
          source: ge,
          target: `down-${oe}`,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: On.ArrowClosed, color: "#7c3aed", width: 15, height: 15 },
          data: {
            label: Oe || "",
            color: "#7c3aed",
            dashed: !0,
            dim: ye && !vt,
            showLabel: !!(Oe && d),
            variant: "down"
          }
        };
      });
      return {
        nodes: [...O, ...Hn, ...Me, ...Ee, ...Kr],
        edges: [...Ir, ...Jn, ...bi, ...Zi, ...Pr]
      };
    }
    const ne = 200, de = 84, we = n.objects.map((Ve) => ({ id: Ve.id, width: ne, height: de })), ve = n.relationships.map((Ve) => [Ve.source, Ve.target]), Ce = jE(we, ve, 42, 74), be = /* @__PURE__ */ new Set(), ze = /* @__PURE__ */ new Set(), Ne = !!l;
    l && (be.add(l), n.relationships.forEach((Ve, et) => {
      (Ve.source === l || Ve.target === l) && (ze.add(`rel-${et}`), be.add(Ve.source), be.add(Ve.target));
    }));
    const ft = n.objects.map((Ve) => {
      const et = Rk(Ve.primary_table);
      return {
        id: Ve.id,
        type: "obj",
        position: Ce(Ve.id),
        style: { width: ne, height: de },
        selected: Ve.id === l,
        data: {
          obj: Ve,
          group: et,
          color: X3[et] || "#475569",
          dim: Ne && !be.has(Ve.id)
        }
      };
    }), gt = n.relationships.map((Ve, et) => {
      const ut = `rel-${et}`, Ze = Ne && !ze.has(ut), tt = Ne && !Ze ? "#2563eb" : "#94a3b8";
      return {
        id: ut,
        source: Ve.source,
        target: Ve.target,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: On.ArrowClosed, color: tt, width: 15, height: 15 },
        data: {
          label: Ve.type,
          color: tt,
          dim: Ze,
          showLabel: d || Ne && !Ze
        }
      };
    });
    return { nodes: ft, edges: gt };
  }, [
    n,
    ee,
    i,
    B,
    o,
    s,
    u,
    c,
    l,
    d,
    y,
    C
  ]), [W, J] = K.useState(0), [D, F] = K.useState(null), [X, P, U] = nL(T), fe = `${i}:${(B == null ? void 0 : B.id) || ""}:${W}`, $ = K.useRef(fe);
  K.useEffect(() => {
    const ne = $.current !== fe;
    if ($.current = fe, ne) {
      F(null), P(T);
      return;
    }
    P((de) => {
      const we = new Map(de.map((ve) => [ve.id, ve.position]));
      return T.map((ve) => ({
        ...ve,
        position: we.get(ve.id) || ve.position
      }));
    });
  }, [T, fe, P]);
  const Z = K.useMemo(
    () => i === "flow" && D ? H.map((ne) => ({ ...ne, selected: ne.selected || ne.id === D })) : H,
    [H, i, D]
  ), te = K.useCallback(() => {
    G.fitView({ padding: 0.14, duration: 280 });
  }, [G]), se = K.useCallback(() => {
    J((ne) => ne + 1);
  }, []);
  K.useEffect(() => {
    const ne = window.setTimeout(te, 60);
    return () => window.clearTimeout(ne);
  }, [i, B == null ? void 0 : B.id, h, W, te]);
  const Y = K.useMemo(() => {
    var ne, de;
    if (i === "network") {
      if (o) return ((ne = n.processes.find((we) => we.id === o)) == null ? void 0 : ne.name) || null;
      if (s !== null && n.handoffs[s]) {
        const we = n.handoffs[s];
        return `${we.source_name} → ${we.target_name}`;
      }
    } else if (i === "flow" && B && u) {
      const we = B.nodes.find((ve) => ve.code === u);
      return we ? `${we.code} ${we.name}` : null;
    } else {
      if (i === "flow" && B && c.length > 0)
        return `要素联动 · ${c.length} 个活动`;
      if (i === "objects" && l)
        return ((de = n.objects.find((we) => we.id === l)) == null ? void 0 : de.name) || null;
    }
    return null;
  }, [
    i,
    n,
    B,
    o,
    s,
    u,
    c,
    l
  ]), le = () => {
    F(null), E(), i === "network" ? (w(null), b(null)) : i === "flow" ? S(null) : N(null), k();
  };
  return /* @__PURE__ */ _.jsx("div", { className: "rfpm-canvas-wrap", ref: z, children: /* @__PURE__ */ _.jsxs(
    JA,
    {
      nodes: X,
      edges: Z,
      nodeTypes: s4,
      edgeTypes: a4,
      onNodesChange: U,
      onNodeClick: (ne, de) => {
        if (de.type === "lane") {
          le();
          return;
        }
        de.type === "terminal" || de.type === "portal" || (F(null), i === "network" ? (b(null), w(o === de.id ? null : de.id)) : i === "flow" ? S(u === de.id ? null : de.id) : N(l === de.id ? null : de.id));
      },
      onNodeDoubleClick: (ne, de) => {
        i === "network" && de.type === "process" && C(de.id);
      },
      onEdgeClick: (ne, de) => {
        if (i === "network" && de.id.startsWith("h-")) {
          const we = Number(de.id.slice(2));
          w(null), b(s === we ? null : we);
        } else i === "flow" && F((we) => we === de.id ? null : de.id);
      },
      onPaneClick: le,
      nodesDraggable: !0,
      nodesConnectable: !1,
      elementsSelectable: !0,
      fitView: !0,
      minZoom: 0.14,
      maxZoom: 1.8,
      deleteKeyCode: null,
      proOptions: { hideAttribution: !0 },
      children: [
        /* @__PURE__ */ _.jsx(aL, { gap: 22, size: 1, color: "#dfe3ec" }),
        /* @__PURE__ */ _.jsx(pL, { showInteractive: !1 }),
        /* @__PURE__ */ _.jsx(
          jL,
          {
            pannable: !0,
            zoomable: !0,
            nodeStrokeWidth: 2,
            style: { width: 148, height: 96, border: "1px solid #e2e8f0", borderRadius: 6 }
          }
        ),
        /* @__PURE__ */ _.jsx(vi, { position: "top-left", children: /* @__PURE__ */ _.jsxs("div", { className: "rfpm-canvas-hint", children: [
          i === "network" && "单击流程卡按绿(上游)/紫(下游)高亮关联 · 双击进入角色泳道图",
          i === "flow" && `${(B == null ? void 0 : B.name) || ""} · 含「开始/结束」与左右「上游/下游流程」直达卡片`,
          i === "objects" && "25 个领域对象与 22 条语义关系 · 点击节点高亮相邻对象与关联流程"
        ] }) }),
        /* @__PURE__ */ _.jsx(vi, { position: "top-right", children: /* @__PURE__ */ _.jsxs("div", { className: "rfpm-chrome", children: [
          Y && /* @__PURE__ */ _.jsxs("span", { className: "rfpm-focus-pill", title: Y, children: [
            /* @__PURE__ */ _.jsx("span", { children: Y }),
            /* @__PURE__ */ _.jsx("button", { type: "button", onClick: le, title: "清除聚焦", children: "✕" })
          ] }),
          /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: se, title: "恢复默认排版并适配画布", children: "重置排版" }),
          /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: te, title: "适配画布", children: "适配画布" }),
          /* @__PURE__ */ _.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${d ? " is-active" : " is-ghost"}`,
              onClick: R,
              children: "边标签"
            }
          ),
          i === "network" && /* @__PURE__ */ _.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${g ? " is-active" : " is-ghost"}`,
              onClick: q,
              children: "交接表"
            }
          ),
          /* @__PURE__ */ _.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${p && m === "inspector" ? " is-active" : " is-ghost"}`,
              onClick: M,
              children: "详情"
            }
          ),
          /* @__PURE__ */ _.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${p && m === "ledger" ? " is-active" : " is-ghost"}`,
              onClick: I,
              children: "六要素台账"
            }
          ),
          /* @__PURE__ */ _.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${h ? " is-primary" : ""}`,
              onClick: A,
              children: h ? "退出全屏" : "全屏"
            }
          )
        ] }) }),
        i === "network" && /* @__PURE__ */ _.jsx(vi, { position: "bottom-center", children: /* @__PURE__ */ _.jsxs("div", { className: "rfpm-legend", children: [
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line", style: { background: "#059669" } }),
            "上游流入 / 起点"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line", style: { background: "#2563eb" } }),
            "强制卡控交接"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line", style: { background: "#7c3aed" } }),
            "下游流出"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line is-dashed" }),
            "扩展数据流"
          ] })
        ] }) }),
        i === "flow" && /* @__PURE__ */ _.jsx(vi, { position: "bottom-center", children: /* @__PURE__ */ _.jsxs("div", { className: "rfpm-legend", children: [
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line", style: { background: "#059669" } }),
            "上游触发 / 开始"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line", style: { background: "#2563eb" } }),
            "正向流转"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line is-dashed", style: { borderTopColor: "#d97706" } }),
            "退回 / 撤回"
          ] }),
          /* @__PURE__ */ _.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ _.jsx("i", { className: "rfpm-legend-line is-dashed", style: { borderTopColor: "#7c3aed" } }),
            "下游交接"
          ] })
        ] }) })
      ]
    }
  ) });
}
function c4({
  catalog: e,
  embeddedProjectId: n = null,
  focusActivityCode: i = null,
  initialMode: o,
  compactHeight: s
}) {
  var Jt, Zn, mn, zn, Fn, yr, Mr, Tr, Yr, on, Bn;
  const u = n != null, [l, c] = K.useState("flow"), [d, h] = K.useState(!u), [p, m] = K.useState(!1), [g, y] = K.useState("inspector"), [w, C] = K.useState("all"), [b, S] = K.useState("current"), [N, E] = K.useState(""), [k, R] = K.useState([]), [M, I] = K.useState(!1), [q, A] = K.useState(!1), [G, z] = K.useState(!0), [ee, B] = K.useState(!1), [T, H] = K.useState(""), [W, J] = K.useState("all"), [D, F] = K.useState(
    e.processes[0] ? e.processes[0].id : null
  ), [X, P] = K.useState(null), [U, fe] = K.useState(i || null), [$, Z] = K.useState(null), [te, se] = K.useState([]), [Y, le] = K.useState(
    u ? Number(n) : null
  ), [ne, de] = K.useState(null), [we, ve] = K.useState(!1), [Ce, be] = K.useState(""), [ze, Ne] = K.useState(!1), [ft, gt] = K.useState(!1), [Ve, et] = K.useState([]), [ut, Ze] = K.useState([]), tt = K.useMemo(() => new Map(e.rules.map((O) => [O.id, O])), [e.rules]), it = K.useMemo(
    () => new Map(e.objects.map((O) => [O.id, O])),
    [e.objects]
  ), Et = K.useMemo(() => {
    const O = /* @__PURE__ */ new Map();
    for (const ce of e.processes)
      for (const Ue of ce.nodes)
        O.set(Ue.code, ce.id);
    return O;
  }, [e.processes]), Ct = K.useCallback((O) => {
    O && (A(!1), window.location.hash = O);
  }, []), lt = K.useCallback(async () => {
    try {
      const [O, ce] = await Promise.all([
        fetch("/api/graph/lineage/attachments"),
        fetch("/api/graph/lineage/fields?limit=100")
      ]);
      if (O.ok) {
        const Ue = await O.json();
        et(Array.isArray(Ue.attachments) ? Ue.attachments : []);
      }
      if (ce.ok) {
        const Ue = await ce.json();
        Ze(Array.isArray(Ue.fields) ? Ue.fields : []);
      }
    } catch {
    }
  }, []);
  K.useEffect(() => {
    let O = !1;
    return u || fetch("/api/projects").then((ce) => ce.ok ? ce.json() : null).then((ce) => {
      if (O || !ce || !Array.isArray(ce.items)) return;
      const Ue = ce.items.map((Le) => {
        var Lt, ye;
        const We = (Le == null ? void 0 : Le.project) || Le;
        return !We || typeof We.id != "number" ? null : {
          id: We.id,
          project_code: String(We.project_code || ""),
          name: String(We.name || ""),
          branch: String(We.branch || ""),
          project_manager: String(We.project_manager || ""),
          status: String(We.status || ""),
          overall_alert_level: ((Lt = Le == null ? void 0 : Le.metrics) == null ? void 0 : Lt.overall_alert_level) || "",
          eac_overrun_pct: (ye = Le == null ? void 0 : Le.metrics) == null ? void 0 : ye.eac_overrun_pct
        };
      }).filter(Boolean);
      se(Ue);
    }).catch(() => {
    }), lt(), () => {
      O = !0;
    };
  }, [lt, u]), K.useEffect(() => {
    u && le(Number(n));
  }, [u, n]), K.useEffect(() => {
    if (!i) return;
    const O = Et.get(i);
    O && (c("flow"), F(O), Z(null), fe(i), R([]), y("inspector"), m(!0));
  }, [i, Et]), K.useEffect(() => {
    var Ue, Le, We, Lt, ye, at;
    if (!u || !ne || i || U) return;
    const O = ((Le = (Ue = ne.field_gaps) == null ? void 0 : Ue.find((Ee) => Ee.is_overdue)) == null ? void 0 : Le.activity_code) || ((Lt = (We = ne.abnormal_stages) == null ? void 0 : We[0]) == null ? void 0 : Lt.activity_code) || ((at = (ye = ne.field_gaps) == null ? void 0 : ye[0]) == null ? void 0 : at.activity_code) || "";
    if (!O) return;
    const ce = Et.get(O);
    ce && (F(ce), fe(O));
  }, [u, ne, i, U, Et]);
  const zt = K.useCallback(async (O) => {
    ve(!0), be("");
    try {
      const ce = await fetch(`/api/graph/projects/${O}/evidence`);
      if (!ce.ok) {
        const Le = await ce.text();
        throw new Error(Le || `HTTP ${ce.status}`);
      }
      const Ue = await ce.json();
      de(Ue);
    } catch (ce) {
      de(null), be((ce == null ? void 0 : ce.message) || "图谱运行态加载失败");
    } finally {
      ve(!1);
    }
  }, []);
  K.useEffect(() => {
    if (Y === null) {
      de(null), be(""), ve(!1);
      return;
    }
    zt(Y);
  }, [Y, zt]);
  const Qt = K.useCallback(async () => {
    Ne(!0), be("");
    try {
      const O = Y !== null ? `/api/graph/sync/${Y}` : "/api/graph/sync", ce = await fetch(O, { method: "POST" });
      if (!ce.ok) {
        const Ue = await ce.text();
        throw new Error(Ue || `HTTP ${ce.status}`);
      }
      Y !== null ? await zt(Y) : await lt();
    } catch (O) {
      be((O == null ? void 0 : O.message) || "同步失败");
    } finally {
      Ne(!1);
    }
  }, [Y, zt, lt]), Zt = K.useMemo(() => {
    const O = /* @__PURE__ */ new Map();
    for (const ce of Ve)
      for (const Ue of ce.object_names || []) {
        const Le = O.get(Ue) || [];
        Le.push(ce), O.set(Ue, Le);
      }
    return O;
  }, [Ve]), kn = K.useMemo(() => {
    const O = /* @__PURE__ */ new Map();
    for (const ce of ut) {
      if (!ce.object_id) continue;
      const Ue = O.get(ce.object_id) || [];
      Ue.push(ce), O.set(ce.object_id, Ue);
    }
    return O;
  }, [ut]), jt = K.useMemo(() => {
    const O = /* @__PURE__ */ new Map();
    for (const ce of (ne == null ? void 0 : ne.stage_states) || [])
      ce.activity_code && O.set(ce.activity_code, ce);
    for (const ce of (ne == null ? void 0 : ne.abnormal_stages) || [])
      ce.activity_code && !O.has(ce.activity_code) && O.set(ce.activity_code, {
        activity_code: ce.activity_code,
        state: ce.state || "",
        status: ce.status || "",
        color: ce.color || "orange",
        missing_count: Number(ce.missing_count || 0),
        inversion_count: Number(ce.inversion_count || 0),
        alert_count: (ce.triggered_alerts || []).length
      });
    return O;
  }, [ne]);
  K.useEffect(() => {
    const O = (ce) => {
      ce.key === "Escape" && q && A(!1);
    };
    return window.addEventListener("keydown", O), () => window.removeEventListener("keydown", O);
  }, [q]);
  const Xe = K.useCallback((O, ce) => {
    F(O), Z(null), fe(ce || null), R([]), P(null), c("flow"), ce ? (y("inspector"), m(!0)) : g === "inspector" && m(!1);
  }, [g]), pn = K.useCallback((O) => {
    fe(null), Z(O), R([]), y("inspector"), m(!0);
  }, []), ot = T.trim().toLowerCase(), It = K.useMemo(
    () => e.processes.filter((O) => !ot || O.name.toLowerCase().includes(ot) ? !0 : O.nodes.some(
      (ce) => ce.code.toLowerCase().includes(ot) || ce.name.toLowerCase().includes(ot) || (ce.primary_role || "").toLowerCase().includes(ot)
    )),
    [e.processes, ot]
  ), nn = K.useMemo(
    () => e.objects.filter(
      (O) => !ot || O.name.toLowerCase().includes(ot) || (O.primary_table || "").toLowerCase().includes(ot) || O.fields.some((ce) => ce.key.toLowerCase().includes(ot))
    ),
    [e.objects, ot]
  ), Gt = K.useMemo(
    () => e.handoffs.filter((O) => !(W === "bound" && !O.bound || W === "unbound" && O.bound || D && O.source_model_id !== D && O.target_model_id !== D)),
    [e.handoffs, W, D]
  ), Ke = e.processes.find((O) => O.id === D) || null, Fe = Ke || e.processes[0] || null, Ge = (Fe == null ? void 0 : Fe.nodes.find((O) => O.code === U)) || null, st = X !== null && e.handoffs[X] || null, dt = e.objects.find((O) => O.id === $) || null, _n = K.useMemo(() => {
    var un;
    const O = l === "flow" && b === "current" && !!Fe, ce = O && Fe ? [Fe] : e.processes, Ue = O && Fe ? e.handoffs.filter(
      (xe) => xe.source_model_id === Fe.id || xe.target_model_id === Fe.id
    ) : e.handoffs, Le = [], We = /* @__PURE__ */ new Map();
    for (const xe of ce)
      for (const ge of xe.nodes) {
        for (const Me of ge.inputs) {
          const ae = We.get(Me.id) || { produced: !1, consumed: !1, codes: /* @__PURE__ */ new Set() };
          ae.consumed = !0, ae.codes.add(ge.code), ae.procId || (ae.procId = xe.id), We.set(Me.id, ae);
        }
        for (const Me of ge.outputs) {
          const ae = We.get(Me.id) || { produced: !1, consumed: !1, codes: /* @__PURE__ */ new Set() };
          ae.produced = !0, ae.codes.add(ge.code), ae.procId || (ae.procId = xe.id), We.set(Me.id, ae);
        }
      }
    const Lt = O ? [...We.keys()].map((xe) => it.get(xe)).filter((xe) => !!xe) : e.objects;
    for (const xe of Lt) {
      const ge = We.get(xe.id), Me = ge != null && ge.produced && (ge != null && ge.consumed) ? "产/用" : ge != null && ge.produced ? "产出" : ge != null && ge.consumed ? "引用" : "定义", ae = ge ? [...ge.codes] : [], nt = (Zt.get(xe.name) || []).map((gn) => gn.code || `附件${gn.no}`), mt = kn.get(xe.id) || [], Hn = [
        ...new Set([
          ...xe.tables.map((gn) => gn.table),
          ...mt.map((gn) => gn.table)
        ].filter(Boolean))
      ];
      Le.push({
        id: `obj-${xe.id}`,
        kind: "object",
        title: xe.name,
        badge: Me,
        meta: `${xe.fields.length} 字段 · ${xe.rule_ids.length} 规则${ae.length ? ` · 涉及 ${ae.length} 步` : ""}`,
        stepCodes: ae,
        processId: ge == null ? void 0 : ge.procId,
        objectId: xe.id,
        attachments: nt,
        tables: Hn
      });
    }
    const ye = /* @__PURE__ */ new Map();
    for (const xe of ce)
      for (const ge of xe.nodes) {
        if (ge.primary_role) {
          const Me = ye.get(ge.primary_role) || {
            leadCodes: /* @__PURE__ */ new Set(),
            coCodes: /* @__PURE__ */ new Set(),
            procId: xe.id
          };
          Me.leadCodes.add(ge.code), ye.set(ge.primary_role, Me);
        }
        for (const Me of ge.co_roles) {
          const ae = ye.get(Me) || { leadCodes: /* @__PURE__ */ new Set(), coCodes: /* @__PURE__ */ new Set(), procId: xe.id };
          ae.coCodes.add(ge.code), ye.set(Me, ae);
        }
      }
    for (const [xe, ge] of ye.entries()) {
      const Me = [.../* @__PURE__ */ new Set([...ge.leadCodes, ...ge.coCodes])];
      Le.push({
        id: `role-${xe}`,
        kind: "role",
        title: xe,
        badge: ge.leadCodes.size > 0 ? "主责" : "协同",
        meta: `主责 ${ge.leadCodes.size} 步 · 协同 ${ge.coCodes.size} 步`,
        stepCodes: Me,
        processId: ge.procId
      });
    }
    for (const xe of ce)
      for (const ge of xe.nodes) {
        const Me = jt.get(ge.code), ae = Me ? Ig(Me) : void 0;
        Le.push({
          id: `act-${ge.code}`,
          kind: "action",
          title: `${ge.code} ${ge.name}`,
          badge: ge.primary_role,
          meta: `输入 ${ge.inputs.length} · 输出 ${ge.outputs.length}${ge.rule_ids.length ? ` · ${ge.rule_ids.length} 规则` : ""}`,
          stepCodes: [ge.code],
          processId: xe.id,
          runtimeTag: ae
        });
      }
    Ue.forEach((xe, ge) => {
      var mt;
      const Me = O && Fe && xe.target_model_id === Fe.id, ae = O && Fe && xe.source_model_id === Fe.id, nt = ae && Fe ? (Fe.external_handoffs || []).filter((Hn) => Hn.target_model_id === xe.target_model_id && Hn.activity).map((Hn) => Hn.activity) : [];
      Le.push({
        id: `evt-h-${ge}`,
        kind: "event",
        title: Me ? `${xe.source_name} → 本流程` : ae ? `本流程 → ${xe.target_name}` : `${xe.source_name} → ${xe.target_name}`,
        badge: Me ? "上游触发" : ae ? "下游交接" : "跨流程交接",
        meta: (mt = xe.payload) != null && mt.length ? xe.payload.join("、") : xe.condition || xe.kind,
        stepCodes: [...new Set(nt)],
        processId: Me ? xe.source_model_id : xe.target_model_id
      });
    });
    const at = /* @__PURE__ */ new Map();
    for (const xe of ce)
      for (const ge of xe.nodes) {
        const Me = (ge.trigger || "").trim();
        if (!Me) continue;
        const ae = at.get(Me) || { codes: /* @__PURE__ */ new Set(), procId: xe.id };
        ae.codes.add(ge.code), at.set(Me, ae);
      }
    for (const [xe, ge] of at.entries()) {
      const Me = [...ge.codes];
      Le.push({
        id: `evt-t-${xe}`,
        kind: "event",
        title: xe,
        badge: "步骤触发",
        meta: `触发活动：${Me.join("、")}`,
        stepCodes: Me,
        processId: ge.procId
      });
    }
    const Ee = /* @__PURE__ */ new Map();
    for (const xe of ce)
      for (const ge of xe.nodes)
        for (const Me of ge.rule_ids) {
          const ae = Ee.get(Me) || { codes: /* @__PURE__ */ new Set(), procId: xe.id };
          ae.codes.add(ge.code), Ee.set(Me, ae);
        }
    const sn = O ? [
      .../* @__PURE__ */ new Set([
        ...Ee.keys(),
        ...Lt.flatMap((xe) => xe.rule_ids)
      ])
    ].map((xe) => tt.get(xe)).filter((xe) => !!xe) : e.rules;
    for (const xe of sn) {
      const ge = Ee.get(xe.id), Me = ge ? [...ge.codes] : [];
      Le.push({
        id: `rule-${xe.id}`,
        kind: "rule",
        title: xe.name,
        badge: xe.executable ? "原生可执行" : "文本条款",
        meta: xe.expression || (Me.length ? `绑定活动：${Me.join("、")}` : "制度约束条款"),
        stepCodes: Me,
        processId: ge == null ? void 0 : ge.procId
      });
    }
    for (const xe of ce)
      for (const ge of xe.nodes)
        for (const Me of ge.decisions || [])
          Le.push({
            id: `state-d-${ge.code}-${Me.key}`,
            kind: "state",
            title: Me.label || Me.key,
            badge: "决策状态",
            meta: `${ge.code}${(un = Me.options) != null && un.length ? ` · ${Me.options.join(" / ")}` : ""}`,
            stepCodes: [ge.code],
            processId: xe.id
          });
    const an = /* @__PURE__ */ new Map();
    for (const xe of ce)
      for (const ge of xe.routes) {
        const Me = (ge.condition || "").trim();
        if (!Me) continue;
        const ae = ge.kind === "return" || ge.kind === "withdraw", nt = an.get(Me) || { isReturn: ae, codes: /* @__PURE__ */ new Set(), procId: xe.id };
        nt.codes.add(ge.source), nt.codes.add(ge.target), an.set(Me, nt);
      }
    for (const [xe, ge] of an.entries()) {
      const Me = [...ge.codes];
      Le.push({
        id: `state-c-${xe}`,
        kind: "state",
        title: xe,
        badge: ge.isReturn ? "退回条件" : "流转状态",
        meta: `关联活动：${Me.slice(0, 4).join("、")}${Me.length > 4 ? ` +${Me.length - 4}` : ""}`,
        stepCodes: Me,
        processId: ge.procId
      });
    }
    const jn = {
      all: Le.length,
      object: 0,
      role: 0,
      action: 0,
      event: 0,
      rule: 0,
      state: 0
    };
    for (const xe of Le)
      jn[xe.kind] += 1;
    return { items: Le, counts: jn };
  }, [e, l, b, Fe, it, tt, Zt, kn, jt]), je = K.useMemo(() => {
    const O = N.trim().toLowerCase();
    return _n.items.filter((ce) => w !== "all" && ce.kind !== w ? !1 : O ? ce.title.toLowerCase().includes(O) || ce.meta.toLowerCase().includes(O) || ce.badge.toLowerCase().includes(O) : !0);
  }, [_n.items, w, N]), ht = K.useMemo(() => {
    if (!Fe) return [];
    const O = /* @__PURE__ */ new Map();
    return e.handoffs.forEach((ce) => {
      ce.target_model_id === Fe.id && !O.has(ce.source_model_id) && O.set(ce.source_model_id, ce.source_name);
    }), [...O.entries()];
  }, [e.handoffs, Fe]), pt = K.useMemo(() => {
    if (!Fe) return [];
    const O = /* @__PURE__ */ new Map();
    return e.handoffs.forEach((ce) => {
      ce.source_model_id === Fe.id && !O.has(ce.target_model_id) && O.set(ce.target_model_id, ce.target_name);
    }), [...O.entries()];
  }, [e.handoffs, Fe]), Ft = (() => {
    var Lt;
    if (l === "network") {
      if (st)
        return {
          title: "跨流程交接详情",
          badge: st.bound ? st.required ? "强制卡控" : "已绑定" : "数据流",
          content: /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-kv", children: [
              /* @__PURE__ */ _.jsx("strong", { children: "上游来源流程：" }),
              /* @__PURE__ */ _.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-link-btn",
                  onClick: () => Xe(st.source_model_id),
                  children: st.source_name
                }
              ),
              /* @__PURE__ */ _.jsx("br", {}),
              /* @__PURE__ */ _.jsx("strong", { children: "下游目标流程：" }),
              /* @__PURE__ */ _.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-link-btn",
                  onClick: () => Xe(st.target_model_id),
                  children: st.target_name
                }
              ),
              /* @__PURE__ */ _.jsx("br", {}),
              /* @__PURE__ */ _.jsx("strong", { children: "交接类型：" }),
              /* @__PURE__ */ _.jsx("code", { children: st.kind })
            ] }),
            st.payload && st.payload.length > 0 && /* @__PURE__ */ _.jsxs("div", { children: [
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-sec-title", children: "交付物 / 数据载荷" }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-chip-row", children: st.payload.map((ye) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: ye }, ye)) })
            ] }),
            st.condition && /* @__PURE__ */ _.jsxs("div", { children: [
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-sec-title", children: "触发条件" }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-kv", children: st.condition })
            ] }),
            st.bound && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-sec-title", children: "本地卡控绑定" }),
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-kv", children: [
                /* @__PURE__ */ _.jsx("code", { children: st.binding_source }),
                " → ",
                /* @__PURE__ */ _.jsx("code", { children: st.binding_target })
              ] })
            ] })
          ] })
        };
      if (Ke) {
        const ye = e.handoffs.filter((Ee) => Ee.source_model_id === Ke.id), at = e.handoffs.filter((Ee) => Ee.target_model_id === Ke.id);
        return {
          title: Ke.name,
          badge: `${Ke.step_count} 步`,
          content: /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
            /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
              /* @__PURE__ */ _.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-btn is-primary",
                  onClick: () => Xe(Ke.id),
                  children: "进入角色泳道图 →"
                }
              ),
              /* @__PURE__ */ _.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-btn",
                  onClick: () => {
                    F(null), m(!1);
                  },
                  children: "取消聚焦"
                }
              )
            ] }),
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-kv", children: [
              /* @__PURE__ */ _.jsxs("strong", { children: [
                "参与角色（",
                Ke.lanes.length,
                "）："
              ] }),
              Ke.lanes.join("、"),
              /* @__PURE__ */ _.jsx("br", {}),
              /* @__PURE__ */ _.jsx("strong", { children: "内部路由：" }),
              Ke.route_count,
              " 条 · ",
              /* @__PURE__ */ _.jsx("strong", { children: "上下游交接：" }),
              "上游 ",
              at.length,
              " / 下游 ",
              ye.length
            ] }),
            /* @__PURE__ */ _.jsxs("div", { children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
                "上游输入流程（",
                at.length,
                "）"
              ] }),
              /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: at.length ? at.map((Ee, sn) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
                /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                  /* @__PURE__ */ _.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-link-btn",
                      onClick: () => Xe(Ee.source_model_id),
                      children: [
                        "← ",
                        Ee.source_name
                      ]
                    }
                  ),
                  /* @__PURE__ */ _.jsx("span", { className: `rfpm-badge ${Ee.bound ? Ee.required ? "is-amber" : "is-green" : ""}`, children: Ee.bound ? Ee.required ? "强制卡控" : "已绑定" : "数据流" })
                ] }),
                Ee.payload && Ee.payload.length > 0 && /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3 }, children: [
                  "输入：",
                  Ee.payload.join("、")
                ] })
              ] }, sn)) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#059669" }, children: "源头流程（直接由「开始 · 业务起点」启动）。" }) })
            ] }),
            /* @__PURE__ */ _.jsxs("div", { children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
                "下游去向流程（",
                ye.length,
                "）"
              ] }),
              /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: ye.length ? ye.map((Ee, sn) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
                /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                  /* @__PURE__ */ _.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-link-btn",
                      onClick: () => Xe(Ee.target_model_id),
                      children: [
                        "→ ",
                        Ee.target_name
                      ]
                    }
                  ),
                  /* @__PURE__ */ _.jsx("span", { className: `rfpm-badge ${Ee.bound ? Ee.required ? "is-amber" : "is-green" : ""}`, children: Ee.bound ? Ee.required ? "强制卡控" : "已绑定" : "数据流" })
                ] }),
                Ee.payload && Ee.payload.length > 0 && /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3 }, children: [
                  "交付物：",
                  Ee.payload.join("、")
                ] })
              ] }, sn)) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#64748b" }, children: "终点收口流程。" }) })
            ] }),
            /* @__PURE__ */ _.jsxs("div", { children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
                "活动清单（",
                Ke.nodes.length,
                "）"
              ] }),
              /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: Ke.nodes.map((Ee) => /* @__PURE__ */ _.jsxs(
                "button",
                {
                  type: "button",
                  className: "rfpm-nav-item",
                  style: { border: "1px solid #f1f5f9" },
                  onClick: () => Xe(Ke.id, Ee.code),
                  children: [
                    /* @__PURE__ */ _.jsxs("span", { className: "rfpm-nav-name", children: [
                      /* @__PURE__ */ _.jsx("code", { children: Ee.code }),
                      " ",
                      Ee.name
                    ] }),
                    /* @__PURE__ */ _.jsx("span", { className: "rfpm-nav-meta", children: Ee.primary_role })
                  ]
                },
                Ee.code
              )) })
            ] })
          ] })
        };
      }
      return {
        title: "项目管理全景概览",
        badge: `${e.summary.process_count} 流程`,
        content: /* @__PURE__ */ _.jsx("div", { className: "rfpm-kv", children: "点击画布中任意流程卡片或交接连线查看详细上下游与活动清单；双击流程卡片直接进入角色泳道图。" })
      };
    }
    if (l === "flow" && !($ && !U)) {
      if (!Ge || !Fe)
        return {
          title: (Fe == null ? void 0 : Fe.name) || "流程活动详情",
          badge: `${(Fe == null ? void 0 : Fe.step_count) || 0} 步`,
          content: /* @__PURE__ */ _.jsx("div", { className: "rfpm-kv", children: "点击画布中任意活动节点，查看主责/协同角色、输入输出对象与制度规则。" })
        };
      const ye = Ge.rule_ids.map((ae) => tt.get(ae)).filter(Boolean), at = (Fe.external_handoffs || []).filter((ae) => ae.activity === Ge.code), Ee = jt.get(Ge.code), sn = ((ne == null ? void 0 : ne.rule_alerts) || []).filter(
        (ae) => ae.activity_code === Ge.code
      ), an = ((ne == null ? void 0 : ne.cost_attributions) || []).filter(
        (ae) => ae.activity_code === Ge.code
      ), jn = ((ne == null ? void 0 : ne.change_risk_events) || []).filter(
        (ae) => ae.activity_code === Ge.code
      ), un = ((ne == null ? void 0 : ne.field_gaps) || []).filter(
        (ae) => ae.activity_code === Ge.code
      ), xe = Ee ? Ig(Ee) : null, ge = /* @__PURE__ */ new Map();
      for (const ae of ut)
        ((ae.producer_activities || []).some((mt) => mt.code === Ge.code) || (ae.consumer_activities || []).some((mt) => mt.code === Ge.code)) && ge.set(`${ae.table}.${ae.column}`, ae);
      for (const ae of (ne == null ? void 0 : ne.related_field_lineage) || [])
        if (ae.activity_code === Ge.code) {
          const nt = `${ae.table}.${ae.column}`;
          ge.has(nt) || ge.set(nt, ae);
        }
      const Me = [...ge.values()];
      return {
        title: `${Ge.code} · ${Ge.name}`,
        badge: Ge.primary_role,
        content: /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
          ne && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-box", children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-box-head", children: [
              /* @__PURE__ */ _.jsxs("strong", { children: [
                "Neo4j 实景诊断 · ",
                ((Lt = ne.project) == null ? void 0 : Lt.name) || `#${Y}`
              ] }),
              xe && /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill is-${xe.tone}`, children: xe.label })
            ] }),
            Ee && /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11.5, color: "#475569" }, children: [
              "环节状态：",
              /* @__PURE__ */ _.jsx("strong", { children: Ee.status || Ee.state || "—" }),
              Ee.missing_count > 0 && ` · 缺失项 ${Ee.missing_count}`,
              Ee.inversion_count > 0 && ` · 倒挂项 ${Ee.inversion_count}`
            ] }),
            an.length > 0 && /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: an.map((ae, nt) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-row", children: [
              /* @__PURE__ */ _.jsxs("span", { children: [
                /* @__PURE__ */ _.jsx("strong", { children: ae.category || ae.group }),
                "（预算 ",
                Cs(ae.budget),
                " / 实际",
                " ",
                Cs(ae.actual),
                "）"
              ] }),
              /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill ${ae.is_overrun ? "is-amber" : "is-green"}`, children: ae.is_overrun ? `超支 ${Cs(ae.variance)}` : "未超支" })
            ] }, nt)) }),
            sn.length > 0 && /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: sn.map((ae, nt) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-alert", children: [
              /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                /* @__PURE__ */ _.jsx("strong", { children: ae.rule_name || ae.title }),
                /* @__PURE__ */ _.jsx("span", { className: "rfpm-runtime-pill is-red", children: ae.alert_level || "违规" })
              ] }),
              ae.fact && /* @__PURE__ */ _.jsx("div", { style: { color: "#475569", marginTop: 2 }, children: ae.fact }),
              (ae.rule_citation || ae.policy_clause) && /* @__PURE__ */ _.jsxs("div", { style: { color: "#b91c1c", marginTop: 2 }, children: [
                "依据：",
                ae.rule_citation || ae.policy_clause
              ] })
            ] }, nt)) }),
            jn.length > 0 && /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: jn.map((ae, nt) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-alert", children: [
              /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                /* @__PURE__ */ _.jsxs("strong", { children: [
                  ae.record_type || "事件",
                  " · ",
                  ae.title
                ] }),
                ae.alert_level && /* @__PURE__ */ _.jsx("span", { className: "rfpm-runtime-pill is-amber", children: ae.alert_level })
              ] }),
              ae.description && /* @__PURE__ */ _.jsx("div", { style: { color: "#475569", marginTop: 2 }, children: ae.description })
            ] }, nt)) }),
            un.length > 0 && /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 5 }, children: [
              /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11.5, fontWeight: 600, color: "#991b1b" }, children: [
                "超时未填与字段缺口（",
                un.length,
                "）"
              ] }),
              un.map((ae) => /* @__PURE__ */ _.jsxs("div", { className: `rfpm-runtime-gap${ae.is_overdue ? " is-overdue" : ""}`, children: [
                /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }, children: [
                  /* @__PURE__ */ _.jsx("strong", { style: { fontSize: 11.5 }, children: ae.title }),
                  /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill ${ae.is_overdue ? "is-red" : "is-amber"}`, children: ae.is_overdue ? `超时 ${ae.overdue_days} 天` : ae.gap_type === "empty_required_field" ? "必填空值" : "缺报" })
                ] }),
                ae.fact && /* @__PURE__ */ _.jsx("div", { style: { color: "#475569", marginTop: 2 }, children: ae.fact }),
                /* @__PURE__ */ _.jsxs("div", { className: "rfpm-runtime-gap-meta", children: [
                  /* @__PURE__ */ _.jsxs("span", { children: [
                    ae.table ? /* @__PURE__ */ _.jsxs("code", { children: [
                      ae.table,
                      ae.column ? `.${ae.column}` : ""
                    ] }) : "—",
                    ae.owner_role ? ` · 主责：${ae.owner_role}` : ""
                  ] }),
                  /* @__PURE__ */ _.jsxs("span", { style: { display: "inline-flex", gap: 4, alignItems: "center", flexWrap: "wrap" }, children: [
                    (ae.attachments || []).map((nt) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: nt.code || `附件${nt.no}` }, nt.no ?? nt.code)),
                    ae.entry_hash && /* @__PURE__ */ _.jsx(
                      "button",
                      {
                        type: "button",
                        className: "rfpm-link-btn",
                        style: { fontSize: 11.5, fontWeight: 600 },
                        onClick: () => Ct(ae.entry_hash),
                        title: ae.entry_label || "跳转去补录",
                        children: "去补录 →"
                      }
                    )
                  ] })
                ] })
              ] }, ae.uid))
            ] }),
            !Ee && !an.length && !sn.length && !jn.length && !un.length && /* @__PURE__ */ _.jsx("div", { style: { fontSize: 11.5, color: "#64748b" }, children: "该项目在本节点暂无运行态异常记录。" })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-kv", children: [
            /* @__PURE__ */ _.jsx("strong", { children: "主责角色：" }),
            Ge.primary_role,
            Ge.co_roles.length > 0 && /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
              /* @__PURE__ */ _.jsx("br", {}),
              /* @__PURE__ */ _.jsx("strong", { children: "协同角色：" }),
              Ge.co_roles.join("、")
            ] }),
            /* @__PURE__ */ _.jsx("br", {}),
            /* @__PURE__ */ _.jsx("strong", { children: "触发条件：" }),
            Ge.trigger || "前序活动完成或业务事件触发",
            /* @__PURE__ */ _.jsx("br", {}),
            /* @__PURE__ */ _.jsx("strong", { children: "产出成果：" }),
            Ge.outcome || "形成本环节标准业务记录"
          ] }),
          at.length > 0 && /* @__PURE__ */ _.jsxs("div", { children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
              "本步骤触发的下游交接（",
              at.length,
              "）"
            ] }),
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-chip-row", children: at.map((ae, nt) => /* @__PURE__ */ _.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn is-active",
                onClick: () => Xe(ae.target_model_id),
                children: [
                  "→ ",
                  ae.target_name
                ]
              },
              nt
            )) })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
              "输入对象（",
              Ge.inputs.length,
              "）"
            ] }),
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-chip-row", children: Ge.inputs.length ? Ge.inputs.map((ae) => /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn", onClick: () => pn(ae.id), children: ae.name }, ae.id)) : /* @__PURE__ */ _.jsx("span", { style: { fontSize: 12, color: "#64748b" }, children: "无显式输入对象" }) })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
              "输出对象（",
              Ge.outputs.length,
              "）"
            ] }),
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-chip-row", children: Ge.outputs.length ? Ge.outputs.map((ae) => /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn is-active", onClick: () => pn(ae.id), children: ae.name }, ae.id)) : /* @__PURE__ */ _.jsx("span", { style: { fontSize: 12, color: "#64748b" }, children: "无显式输出对象" }) })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
              "适用制度规则（",
              ye.length,
              "）"
            ] }),
            ye.length ? /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: ye.map((ae) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
              /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                /* @__PURE__ */ _.jsx("strong", { style: { fontSize: 12 }, children: ae.name }),
                /* @__PURE__ */ _.jsx("span", { className: `rfpm-badge ${ae.executable ? "is-blue" : ""}`, children: ae.executable ? "原生可执行" : "文本条款" })
              ] }),
              ae.citation && /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11, color: "#2563eb", marginTop: 2 }, children: [
                "制度出处：",
                ae.citation
              ] }),
              /* @__PURE__ */ _.jsx("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3, lineHeight: 1.5 }, children: ae.expression || "—" })
            ] }, ae.id)) }) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#64748b" }, children: "未直接绑定校验规则。" })
          ] }),
          /* @__PURE__ */ _.jsxs("details", { className: "rfpm-lineage-collapse", children: [
            /* @__PURE__ */ _.jsxs("summary", { className: "rfpm-lineage-summary", children: [
              /* @__PURE__ */ _.jsxs("span", { children: [
                "关联数据表与字段血缘（Neo4j · ",
                Me.length,
                "）"
              ] }),
              /* @__PURE__ */ _.jsx("span", { className: "rfpm-lineage-hint", children: "展开查看 ▸" })
            ] }),
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-lineage-body", children: Me.length ? /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: [
              Me.slice(0, 14).map((ae) => {
                const nt = K3(ae.attachments);
                return /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
                  /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }, children: [
                    /* @__PURE__ */ _.jsxs("code", { style: { fontSize: 11.5 }, children: [
                      ae.table,
                      ".",
                      ae.column
                    ] }),
                    /* @__PURE__ */ _.jsxs("span", { style: { display: "inline-flex", gap: 4, flexWrap: "wrap" }, children: [
                      ae.required && /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-amber", children: "必填" }),
                      nt.map((mt) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: mt }, mt))
                    ] })
                  ] }),
                  /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11.5, color: "#475569", marginTop: 2 }, children: [
                    ae.semantic_field,
                    ae.object_name ? ` · 对象：${ae.object_name}` : ""
                  ] })
                ] }, `${ae.table}.${ae.column}`);
              }),
              Me.length > 14 && /* @__PURE__ */ _.jsxs("div", { style: { fontSize: 11, color: "#64748b" }, children: [
                "仅展示前 14 条字段血缘，共 ",
                Me.length,
                " 个关联字段。"
              ] })
            ] }) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#64748b" }, children: ut.length ? "该节点暂无显式 DBTable 字段映射。" : "未检测到图谱字段血缘缓存，可点击右上角「同步图谱」刷新。" }) })
          ] })
        ] })
      };
    }
    if (!dt)
      return {
        title: "领域对象详情",
        badge: `${e.summary.object_count} 对象`,
        content: /* @__PURE__ */ _.jsx("div", { className: "rfpm-kv", children: "点击图谱中任意对象节点查看字段定义、关联关系与关联流程活动。" })
      };
    const O = dt.rule_ids.map((ye) => tt.get(ye)).filter(Boolean), ce = e.relationships.filter((ye) => ye.source === dt.id), Ue = e.relationships.filter((ye) => ye.target === dt.id), Le = Zt.get(dt.name) || [], We = kn.get(dt.id) || [];
    return {
      title: dt.name,
      badge: `${dt.fields.length} 字段`,
      content: /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-kv", children: [
          /* @__PURE__ */ _.jsx("strong", { children: "业务分组：" }),
          Rk(dt.primary_table),
          /* @__PURE__ */ _.jsx("br", {}),
          /* @__PURE__ */ _.jsx("strong", { children: "本地映射表：" }),
          dt.tables.length ? dt.tables.map((ye) => ye.table).join("、") : "未映射",
          Le.length > 0 && /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
            /* @__PURE__ */ _.jsx("br", {}),
            /* @__PURE__ */ _.jsx("strong", { children: "对应制度附件：" }),
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-chip-row", style: { display: "inline-flex", marginLeft: 4 }, children: Le.map((ye) => /* @__PURE__ */ _.jsxs("span", { className: "rfpm-badge is-blue", title: ye.name, children: [
              ye.code,
              " · ",
              ye.name
            ] }, ye.no)) })
          ] })
        ] }),
        We.length > 0 && /* @__PURE__ */ _.jsxs("details", { className: "rfpm-lineage-collapse", children: [
          /* @__PURE__ */ _.jsxs("summary", { className: "rfpm-lineage-summary", children: [
            /* @__PURE__ */ _.jsxs("span", { children: [
              "Neo4j 字段血缘绑定（",
              We.length,
              "）"
            ] }),
            /* @__PURE__ */ _.jsx("span", { className: "rfpm-lineage-hint", children: "展开查看 ▸" })
          ] }),
          /* @__PURE__ */ _.jsx("div", { className: "rfpm-lineage-body", children: /* @__PURE__ */ _.jsx("div", { className: "rfpm-chip-row", children: We.slice(0, 12).map((ye) => /* @__PURE__ */ _.jsxs("span", { className: "rfpm-badge", children: [
            ye.table,
            ".",
            ye.column,
            " → ",
            ye.semantic_field
          ] }, `${ye.table}.${ye.column}`)) }) })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
            "属性字段（",
            dt.fields.length,
            "）"
          ] }),
          /* @__PURE__ */ _.jsx("div", { style: { maxHeight: 200, overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: 6 }, children: /* @__PURE__ */ _.jsxs("table", { className: "rfpm-table", children: [
            /* @__PURE__ */ _.jsx("thead", { children: /* @__PURE__ */ _.jsxs("tr", { children: [
              /* @__PURE__ */ _.jsx("th", { children: "字段" }),
              /* @__PURE__ */ _.jsx("th", { children: "类型" }),
              /* @__PURE__ */ _.jsx("th", { children: "必填" })
            ] }) }),
            /* @__PURE__ */ _.jsx("tbody", { children: dt.fields.map((ye) => /* @__PURE__ */ _.jsxs("tr", { children: [
              /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx("code", { children: ye.key }) }),
              /* @__PURE__ */ _.jsx("td", { children: ye.type || "string" }),
              /* @__PURE__ */ _.jsx("td", { children: ye.required ? /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-amber", children: "必填" }) : "可选" })
            ] }, ye.key)) })
          ] }) })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
            "对象关系（",
            ce.length + Ue.length,
            "）"
          ] }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-chip-row", children: [
            ce.map((ye, at) => /* @__PURE__ */ _.jsxs("button", { type: "button", className: "rfpm-btn", onClick: () => pn(ye.target), children: [
              "→ ",
              ye.type,
              " · ",
              ye.target_name
            ] }, `o-${at}`)),
            Ue.map((ye, at) => /* @__PURE__ */ _.jsxs("button", { type: "button", className: "rfpm-btn", onClick: () => pn(ye.source), children: [
              "← ",
              ye.source_name,
              " · ",
              ye.type
            ] }, `i-${at}`))
          ] })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
            "关联流程活动（产出 ",
            dt.producers.length,
            " · 使用 ",
            dt.consumers.length,
            "）"
          ] }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-chip-row", children: [
            dt.producers.map((ye) => /* @__PURE__ */ _.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn is-active",
                onClick: () => Xe(ye.process_id, ye.code),
                children: [
                  "产出 · ",
                  ye.code,
                  " ",
                  ye.name
                ]
              },
              `p-${ye.process_id}-${ye.code}`
            )),
            dt.consumers.map((ye) => /* @__PURE__ */ _.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn",
                onClick: () => Xe(ye.process_id, ye.code),
                children: [
                  "使用 · ",
                  ye.code,
                  " ",
                  ye.name
                ]
              },
              `c-${ye.process_id}-${ye.code}`
            ))
          ] })
        ] }),
        O.length > 0 && /* @__PURE__ */ _.jsxs("div", { children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-sec-title", children: [
            "适用规则（",
            O.length,
            "）"
          ] }),
          /* @__PURE__ */ _.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: O.map((ye) => /* @__PURE__ */ _.jsxs("div", { className: "rfpm-subcard", children: [
            /* @__PURE__ */ _.jsx("strong", { style: { fontSize: 12 }, children: ye.name }),
            /* @__PURE__ */ _.jsx("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 2 }, children: ye.expression || "—" })
          ] }, ye.id)) })
        ] })
      ] })
    };
  })(), rn = ee || !!ot || l === "objects";
  return /* @__PURE__ */ _.jsxs(
    "div",
    {
      className: `rfpm-shell${u ? " is-embedded" : ""}${q ? " is-zen" : ""}`,
      style: u && !q && s ? { height: `${s}px` } : void 0,
      children: [
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-topbar", children: [
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-topbar-group", children: [
            /* @__PURE__ */ _.jsx(
              "button",
              {
                type: "button",
                className: `rfpm-btn${d ? " is-active" : ""}`,
                onClick: () => h((O) => !O),
                children: d ? "◧ 目录" : "☰ 目录"
              }
            ),
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-tabs", role: "tablist", children: /* @__PURE__ */ _.jsx("span", { className: "rfpm-tab is-active", role: "tab", "aria-selected": !0, children: "业务泳道图" }) }),
            /* @__PURE__ */ _.jsxs("span", { className: "rfpm-kpi-pill", children: [
              e.summary.process_count,
              " 流程 · ",
              e.summary.step_count,
              " 活动 · ",
              e.summary.handoff_count,
              " 交接 ·",
              " ",
              e.summary.object_count,
              " 对象"
            ] })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-topbar-group", children: [
            u ? /* @__PURE__ */ _.jsxs("span", { className: "rfpm-badge is-blue", children: [
              "当前项目实景",
              (Jt = ne == null ? void 0 : ne.project) != null && Jt.project_code ? ` · ${ne.project.project_code}` : ""
            ] }) : /* @__PURE__ */ _.jsxs(
              "select",
              {
                className: "rfpm-project-select",
                "aria-label": "运行态项目图谱视角切换",
                value: Y === null ? "" : String(Y),
                onChange: (O) => {
                  const ce = O.target.value;
                  le(ce ? Number(ce) : null);
                },
                children: [
                  /* @__PURE__ */ _.jsx("option", { value: "", children: "视角：制度设计态（110活动）" }),
                  te.map((O) => {
                    const ce = O.overall_alert_level && ["红", "橙"].includes(O.overall_alert_level) ? ` [${O.overall_alert_level}]` : "";
                    return /* @__PURE__ */ _.jsxs("option", { value: String(O.id), children: [
                      O.project_code,
                      " · ",
                      O.name,
                      ce
                    ] }, O.id);
                  })
                ]
              }
            ),
            Y !== null && /* @__PURE__ */ _.jsx(
              "button",
              {
                type: "button",
                className: `rfpm-kpi-pill is-clickable${Ce ? " is-error" : ft ? " is-active" : ""}`,
                onClick: () => {
                  ne && !we && !Ce && gt((O) => !O);
                },
                title: Ce || "点击展开/收起「超时未填与字段缺口督办清单」",
                children: we ? "图谱加载中..." : Ce ? "图谱异常" : ne ? `实景：${ne.abnormal_stages.length}异常 · ${ne.rule_alerts.length}违规 · 缺${((Zn = ne.field_gap_summary) == null ? void 0 : Zn.total_gaps) ?? ((mn = ne.field_gaps) == null ? void 0 : mn.length) ?? 0}项${(((zn = ne.field_gap_summary) == null ? void 0 : zn.overdue_count) || 0) > 0 ? `（超时${(Fn = ne.field_gap_summary) == null ? void 0 : Fn.overdue_count}）` : ""}${(((yr = ne.project) == null ? void 0 : yr.eac_overrun_amount) || 0) > 0 ? ` · 超支 ${Cs((Mr = ne.project) == null ? void 0 : Mr.eac_overrun_amount)}` : ""}` : "未同步"
              }
            ),
            /* @__PURE__ */ _.jsx(
              "button",
              {
                type: "button",
                className: "rfpm-btn",
                disabled: ze,
                onClick: Qt,
                title: Y !== null ? "增量同步当前项目到 Neo4j" : "全量同步制度与数据血缘到 Neo4j",
                children: ze ? "同步中..." : "同步图谱"
              }
            ),
            /* @__PURE__ */ _.jsxs("span", { style: { fontSize: 12, color: "#64748b" }, children: [
              e.summary.domain_name,
              "（",
              e.summary.version,
              "）"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ _.jsxs("div", { className: "rfpm-body", children: [
          d && /* @__PURE__ */ _.jsxs("aside", { className: "rfpm-left", "aria-label": "流程与对象目录", children: [
            /* @__PURE__ */ _.jsx("div", { className: "rfpm-left-search", children: /* @__PURE__ */ _.jsx(
              "input",
              {
                type: "search",
                value: T,
                onChange: (O) => H(O.target.value),
                placeholder: "搜索流程 / 活动编号 / 角色 / 对象..."
              }
            ) }),
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-left-scroll", children: [
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-group-label", children: /* @__PURE__ */ _.jsxs("span", { children: [
                "项目管理 · ",
                It.length,
                " 条流程"
              ] }) }),
              It.map((O) => {
                const ce = e.processes.findIndex((Le) => Le.id === O.id) + 1, Ue = D === O.id;
                return /* @__PURE__ */ _.jsx("div", { className: "rfpm-nav-row", children: /* @__PURE__ */ _.jsxs(
                  "button",
                  {
                    type: "button",
                    className: `rfpm-nav-item${Ue ? " is-active" : ""}`,
                    title: O.name,
                    onClick: () => Xe(O.id),
                    children: [
                      /* @__PURE__ */ _.jsxs("span", { className: "rfpm-nav-name", children: [
                        ce,
                        ". ",
                        O.name
                      ] }),
                      /* @__PURE__ */ _.jsxs("span", { className: "rfpm-nav-meta", children: [
                        O.step_count,
                        "步"
                      ] })
                    ]
                  }
                ) }, O.id);
              }),
              /* @__PURE__ */ _.jsxs(
                "button",
                {
                  type: "button",
                  className: "rfpm-group-label is-clickable",
                  onClick: () => B((O) => !O),
                  children: [
                    /* @__PURE__ */ _.jsxs("span", { children: [
                      "核心业务对象 (",
                      nn.length,
                      ")"
                    ] }),
                    /* @__PURE__ */ _.jsx("span", { children: rn ? "▾" : "▸" })
                  ]
                }
              ),
              rn && nn.map((O) => /* @__PURE__ */ _.jsxs(
                "button",
                {
                  type: "button",
                  className: `rfpm-nav-item${l === "objects" && $ === O.id ? " is-active" : ""}`,
                  onClick: () => pn(O.id),
                  children: [
                    /* @__PURE__ */ _.jsx("span", { className: "rfpm-nav-name", children: O.name }),
                    /* @__PURE__ */ _.jsxs("span", { className: "rfpm-nav-meta", children: [
                      O.fields.length,
                      "字段"
                    ] })
                  ]
                },
                O.id
              ))
            ] })
          ] }),
          /* @__PURE__ */ _.jsxs("div", { className: "rfpm-stage", children: [
            l === "flow" && Fe && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-flow-bar", children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-flow-bar-group", children: [
                /* @__PURE__ */ _.jsxs("span", { style: { color: "#047857", fontWeight: 600 }, children: [
                  "上游 (",
                  ht.length,
                  ")："
                ] }),
                ht.length ? ht.map(([O, ce]) => /* @__PURE__ */ _.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "rfpm-flow-pill is-up",
                    onClick: () => Xe(O),
                    children: [
                      "← ",
                      ce
                    ]
                  },
                  O
                )) : /* @__PURE__ */ _.jsx("span", { style: { color: "#64748b" }, children: "业务起点" })
              ] }),
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-flow-bar-group", children: [
                /* @__PURE__ */ _.jsxs("span", { style: { color: "#6d28d9", fontWeight: 600 }, children: [
                  "下游 (",
                  pt.length,
                  ")："
                ] }),
                pt.length ? pt.map(([O, ce]) => /* @__PURE__ */ _.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "rfpm-flow-pill is-down",
                    onClick: () => Xe(O),
                    children: [
                      ce,
                      " →"
                    ]
                  },
                  O
                )) : /* @__PURE__ */ _.jsx("span", { style: { color: "#64748b" }, children: "终点收口" })
              ] })
            ] }),
            /* @__PURE__ */ _.jsx(NN, { children: /* @__PURE__ */ _.jsx(
              l4,
              {
                catalog: e,
                mode: l,
                selectedProcessId: D,
                selectedHandoffIdx: X,
                selectedStepCode: U,
                selectedObjectId: $,
                highlightedStepCodes: k,
                showEdgeLabels: G,
                isZen: q,
                inspectorOpen: p,
                rightTab: g,
                drawerOpen: M,
                overlayEvidence: ne,
                onSelectProcess: (O) => {
                  F(O), R([]), y("inspector"), m(!!O);
                },
                onOpenProcessFlow: (O) => Xe(O),
                onSelectHandoff: (O) => {
                  P(O), R([]), y("inspector"), m(O !== null);
                },
                onSelectStep: (O) => {
                  Z(null), fe(O), R([]), y("inspector"), m(!!O);
                },
                onSelectObject: (O) => {
                  Z(O), R([]), y("inspector"), m(!!O);
                },
                onClearHighlight: () => R([]),
                onCloseInspector: () => m(!1),
                onToggleEdgeLabels: () => z((O) => !O),
                onToggleInspector: () => {
                  p ? g !== "inspector" ? y("inspector") : m(!1) : (y("inspector"), m(!0));
                },
                onToggleLedger: () => {
                  p ? g !== "ledger" ? y("ledger") : m(!1) : (y("ledger"), m(!0));
                },
                onToggleDrawer: () => I((O) => !O),
                onToggleZen: () => A((O) => !O)
              }
            ) }),
            l === "network" && M && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-drawer", children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-drawer-head", children: [
                /* @__PURE__ */ _.jsxs("strong", { style: { fontSize: 12.5 }, children: [
                  "跨流程交接明细（",
                  Gt.length,
                  " 条",
                  D ? " · 已按聚焦流程过滤" : "",
                  "）"
                ] }),
                /* @__PURE__ */ _.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6 }, children: [
                  /* @__PURE__ */ _.jsx("div", { className: "rfpm-tabs", children: [
                    ["all", `全部 (${e.handoffs.length})`],
                    ["bound", `已卡控 (${e.summary.bound_handoff_count})`],
                    ["unbound", `未卡控 (${e.handoffs.length - e.summary.bound_handoff_count})`]
                  ].map(([O, ce]) => /* @__PURE__ */ _.jsx(
                    "button",
                    {
                      type: "button",
                      className: `rfpm-tab${W === O ? " is-active" : ""}`,
                      onClick: () => J(O),
                      children: ce
                    },
                    O
                  )) }),
                  /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: () => I(!1), children: "收起" })
                ] })
              ] }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-drawer-body", children: /* @__PURE__ */ _.jsxs("table", { className: "rfpm-table", children: [
                /* @__PURE__ */ _.jsx("thead", { children: /* @__PURE__ */ _.jsxs("tr", { children: [
                  /* @__PURE__ */ _.jsx("th", { children: "上游流程" }),
                  /* @__PURE__ */ _.jsx("th", { children: "下游流程" }),
                  /* @__PURE__ */ _.jsx("th", { children: "类型" }),
                  /* @__PURE__ */ _.jsx("th", { children: "交付物 / 载荷" }),
                  /* @__PURE__ */ _.jsx("th", { children: "触发条件" }),
                  /* @__PURE__ */ _.jsx("th", { children: "本地卡控" })
                ] }) }),
                /* @__PURE__ */ _.jsx("tbody", { children: Gt.map((O, ce) => {
                  var Ue;
                  return /* @__PURE__ */ _.jsxs("tr", { children: [
                    /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx(
                      "button",
                      {
                        type: "button",
                        className: "rfpm-link-btn",
                        onClick: () => Xe(O.source_model_id),
                        children: O.source_name
                      }
                    ) }),
                    /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx(
                      "button",
                      {
                        type: "button",
                        className: "rfpm-link-btn",
                        onClick: () => Xe(O.target_model_id),
                        children: O.target_name
                      }
                    ) }),
                    /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx("code", { children: O.kind }) }),
                    /* @__PURE__ */ _.jsx("td", { children: (Ue = O.payload) != null && Ue.length ? O.payload.join("、") : "—" }),
                    /* @__PURE__ */ _.jsx("td", { style: { color: "#64748b" }, children: O.condition || "—" }),
                    /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx("span", { className: `rfpm-badge ${O.bound ? O.required ? "is-amber" : "is-green" : ""}`, children: O.bound ? O.required ? "强制卡控" : "已绑定" : "仅同步" }) })
                  ] }, ce);
                }) })
              ] }) })
            ] }),
            ne && ft && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-drawer", children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-drawer-head", children: [
                /* @__PURE__ */ _.jsxs("strong", { style: { fontSize: 12.5 }, children: [
                  "超时未填与字段缺口督办清单 · ",
                  ((Tr = ne.project) == null ? void 0 : Tr.name) || `#${Y}`,
                  "（共",
                  " ",
                  ((Yr = ne.field_gaps) == null ? void 0 : Yr.length) || 0,
                  " 项",
                  (((on = ne.field_gap_summary) == null ? void 0 : on.overdue_count) || 0) > 0 ? ` · 超时 ${(Bn = ne.field_gap_summary) == null ? void 0 : Bn.overdue_count} 项` : "",
                  "）"
                ] }),
                /* @__PURE__ */ _.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: () => gt(!1), children: "收起" })
              ] }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-drawer-body", children: ne.field_gaps && ne.field_gaps.length > 0 ? /* @__PURE__ */ _.jsxs("table", { className: "rfpm-table", children: [
                /* @__PURE__ */ _.jsx("thead", { children: /* @__PURE__ */ _.jsxs("tr", { children: [
                  /* @__PURE__ */ _.jsx("th", { children: "流程节点" }),
                  /* @__PURE__ */ _.jsx("th", { children: "缺口类型 / 时限" }),
                  /* @__PURE__ */ _.jsx("th", { children: "库表字段与制度附件" }),
                  /* @__PURE__ */ _.jsx("th", { children: "主责角色" }),
                  /* @__PURE__ */ _.jsx("th", { children: "缺失 / 超期事实" }),
                  /* @__PURE__ */ _.jsx("th", { children: "操作" })
                ] }) }),
                /* @__PURE__ */ _.jsx("tbody", { children: ne.field_gaps.map((O) => /* @__PURE__ */ _.jsxs("tr", { children: [
                  /* @__PURE__ */ _.jsx("td", { children: O.activity_code ? /* @__PURE__ */ _.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-link-btn",
                      onClick: () => {
                        const ce = Et.get(O.activity_code);
                        ce && Xe(ce, O.activity_code);
                      },
                      children: [
                        O.activity_code,
                        " ",
                        O.activity_name || ""
                      ]
                    }
                  ) : "—" }),
                  /* @__PURE__ */ _.jsx("td", { children: /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill ${O.is_overdue ? "is-red" : "is-amber"}`, children: O.is_overdue ? `超时 ${O.overdue_days} 天` : O.gap_type === "empty_required_field" ? "必填空值" : "记录缺报" }) }),
                  /* @__PURE__ */ _.jsxs("td", { children: [
                    O.table ? /* @__PURE__ */ _.jsxs("code", { children: [
                      O.table,
                      O.column ? `.${O.column}` : ""
                    ] }) : "—",
                    O.attachments && O.attachments.length > 0 && /* @__PURE__ */ _.jsx("span", { style: { marginLeft: 6, display: "inline-flex", gap: 3 }, children: O.attachments.map((ce) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: ce.code || `附件${ce.no}` }, ce.no ?? ce.code)) })
                  ] }),
                  /* @__PURE__ */ _.jsx("td", { children: O.owner_role || "—" }),
                  /* @__PURE__ */ _.jsxs("td", { style: { color: "#475569" }, children: [
                    /* @__PURE__ */ _.jsx("strong", { children: O.title }),
                    O.fact ? `：${O.fact}` : ""
                  ] }),
                  /* @__PURE__ */ _.jsx("td", { children: O.entry_hash ? /* @__PURE__ */ _.jsx(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-btn is-primary",
                      style: { padding: "2px 8px", fontSize: 11 },
                      onClick: () => Ct(O.entry_hash),
                      title: O.entry_label || "前往补录",
                      children: "去补录 →"
                    }
                  ) : "—" })
                ] }, O.uid)) })
              ] }) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#059669", padding: "12px 4px" }, children: "当前项目已无超时未填或字段缺口记录。" }) })
            ] })
          ] }),
          p && /* @__PURE__ */ _.jsxs("aside", { className: "rfpm-right", "aria-label": g === "ledger" ? "六要素台账" : "检视器详情", children: [
            /* @__PURE__ */ _.jsxs("div", { className: "rfpm-right-tabs", children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-right-tab-group", role: "tablist", children: [
                /* @__PURE__ */ _.jsx(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    "aria-selected": g === "inspector",
                    className: `rfpm-right-tab${g === "inspector" ? " is-active" : ""}`,
                    onClick: () => y("inspector"),
                    children: "详情检视"
                  }
                ),
                /* @__PURE__ */ _.jsx(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    "aria-selected": g === "ledger",
                    className: `rfpm-right-tab${g === "ledger" ? " is-active" : ""}`,
                    onClick: () => y("ledger"),
                    children: "六要素台账"
                  }
                )
              ] }),
              /* @__PURE__ */ _.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-btn is-ghost",
                  style: { padding: "2px 6px" },
                  onClick: () => m(!1),
                  title: "收起面板",
                  children: "✕"
                }
              )
            ] }),
            g === "inspector" ? /* @__PURE__ */ _.jsxs(_.Fragment, { children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-inspector-head", children: [
                /* @__PURE__ */ _.jsx("span", { className: "rfpm-inspector-title", title: Ft.title, children: Ft.title }),
                /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: Ft.badge })
              ] }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-inspector-body", children: Ft.content })
            ] }) : /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-wrap", children: [
              /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-top", children: [
                /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-title-row", children: [
                  /* @__PURE__ */ _.jsxs("div", { children: [
                    /* @__PURE__ */ _.jsx("div", { className: "rfpm-ledger-heading", children: w === "all" ? "六要素语义台账" : su[w].label }),
                    /* @__PURE__ */ _.jsx("div", { className: "rfpm-ledger-sub", children: l === "flow" && b === "current" && Fe ? `当前流程：${Fe.name}` : `全局域：${e.summary.domain_name}` })
                  ] }),
                  l === "flow" && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-tabs", style: { padding: 2 }, children: [
                    /* @__PURE__ */ _.jsx(
                      "button",
                      {
                        type: "button",
                        className: `rfpm-tab${b === "current" ? " is-active" : ""}`,
                        style: { padding: "3px 7px", fontSize: 11 },
                        onClick: () => S("current"),
                        children: "本流程"
                      }
                    ),
                    /* @__PURE__ */ _.jsx(
                      "button",
                      {
                        type: "button",
                        className: `rfpm-tab${b === "all" ? " is-active" : ""}`,
                        style: { padding: "3px 7px", fontSize: 11 },
                        onClick: () => S("all"),
                        children: "全局"
                      }
                    )
                  ] })
                ] }),
                /* @__PURE__ */ _.jsx("div", { className: "rfpm-ledger-search", children: /* @__PURE__ */ _.jsx(
                  "input",
                  {
                    type: "search",
                    value: N,
                    onChange: (O) => E(O.target.value),
                    placeholder: "搜索概念名称 / 规则 / 状态..."
                  }
                ) }),
                /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-pills", children: [
                  /* @__PURE__ */ _.jsxs(
                    "button",
                    {
                      type: "button",
                      className: `rfpm-ledger-pill${w === "all" ? " is-active" : ""}`,
                      onClick: () => C("all"),
                      children: [
                        "全部 ",
                        /* @__PURE__ */ _.jsx("span", { children: _n.counts.all })
                      ]
                    }
                  ),
                  Object.keys(su).map((O) => {
                    const ce = su[O];
                    return /* @__PURE__ */ _.jsxs(
                      "button",
                      {
                        type: "button",
                        className: `rfpm-ledger-pill${w === O ? " is-active" : ""}`,
                        onClick: () => C(O),
                        children: [
                          /* @__PURE__ */ _.jsx("i", { className: "rfpm-ledger-dot", style: { background: ce.color } }),
                          ce.label,
                          " ",
                          /* @__PURE__ */ _.jsx("span", { children: _n.counts[O] })
                        ]
                      },
                      O
                    );
                  })
                ] })
              ] }),
              /* @__PURE__ */ _.jsx("div", { className: "rfpm-ledger-list", children: je.length ? je.map((O) => {
                var Ue, Le;
                const ce = su[O.kind];
                return /* @__PURE__ */ _.jsxs(
                  "div",
                  {
                    className: "rfpm-ledger-card",
                    style: { borderLeftColor: ce.color },
                    onClick: () => {
                      if (O.kind === "action" && O.stepCodes[0]) {
                        O.processId && (l !== "flow" || (Fe == null ? void 0 : Fe.id) !== O.processId) ? Xe(O.processId, O.stepCodes[0]) : (Z(null), fe(O.stepCodes[0]), R([]), y("inspector"));
                        return;
                      }
                      l === "flow" && O.stepCodes.length > 0 ? (fe(null), R(O.stepCodes)) : O.kind === "object" && O.objectId ? pn(O.objectId) : O.processId && Xe(O.processId, O.stepCodes[0]);
                    },
                    children: [
                      /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-card-top", children: [
                        /* @__PURE__ */ _.jsx("span", { className: "rfpm-ledger-card-title", children: O.title }),
                        /* @__PURE__ */ _.jsxs("span", { style: { display: "inline-flex", alignItems: "center", gap: 4 }, children: [
                          O.runtimeTag && /* @__PURE__ */ _.jsx("span", { className: `rfpm-runtime-pill is-${O.runtimeTag.tone}`, children: O.runtimeTag.label }),
                          /* @__PURE__ */ _.jsx(
                            "span",
                            {
                              className: "rfpm-ledger-tag",
                              style: { background: `${ce.color}16`, color: ce.color },
                              children: O.badge
                            }
                          )
                        ] })
                      ] }),
                      /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-card-meta", children: [
                        /* @__PURE__ */ _.jsx("span", { style: { color: ce.color, fontWeight: 600 }, children: ce.label }),
                        /* @__PURE__ */ _.jsx("span", { children: O.meta })
                      ] }),
                      O.kind === "object" && (O.attachments && O.attachments.length > 0 || O.tables && O.tables.length > 0) && /* @__PURE__ */ _.jsxs("div", { className: "rfpm-ledger-lineage", children: [
                        (Ue = O.attachments) == null ? void 0 : Ue.map((We) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge is-blue", children: We }, We)),
                        (Le = O.tables) == null ? void 0 : Le.map((We) => /* @__PURE__ */ _.jsx("span", { className: "rfpm-badge", children: We }, We))
                      ] }),
                      O.kind === "object" && O.objectId && /* @__PURE__ */ _.jsx("div", { className: "rfpm-ledger-card-actions", children: /* @__PURE__ */ _.jsx(
                        "button",
                        {
                          type: "button",
                          className: "rfpm-link-btn",
                          style: { fontSize: 11.5 },
                          onClick: (We) => {
                            We.stopPropagation(), pn(O.objectId);
                          },
                          children: "查看对象图谱与字段 →"
                        }
                      ) })
                    ]
                  },
                  O.id
                );
              }) : /* @__PURE__ */ _.jsx("div", { style: { fontSize: 12, color: "#64748b", padding: "16px 4px", textAlign: "center" }, children: "未找到匹配的要素条目" }) })
            ] })
          ] })
        ] })
      ]
    }
  );
}
const Nu = /* @__PURE__ */ new WeakMap();
function f4(e, n, i) {
  let o = Nu.get(e);
  o || (o = fj.createRoot(e), Nu.set(e, o)), o.render(
    RE.createElement(c4, {
      catalog: n,
      embeddedProjectId: (i == null ? void 0 : i.embeddedProjectId) ?? null,
      focusActivityCode: (i == null ? void 0 : i.focusActivityCode) ?? null,
      initialMode: i == null ? void 0 : i.initialMode,
      compactHeight: i == null ? void 0 : i.compactHeight
    })
  );
}
function d4(e) {
  const n = Nu.get(e);
  n && (n.unmount(), Nu.delete(e));
}
export {
  f4 as mountProcessMap,
  d4 as unmountProcessMap
};
