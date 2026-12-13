var Pa = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function wm(e) {
  return e && e.__esModule && Object.prototype.hasOwnProperty.call(e, "default") ? e.default : e;
}
var wc = { exports: {} }, Pe = {};
/**
 * @license React
 * react.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var T0;
function eR() {
  if (T0) return Pe;
  T0 = 1;
  var e = Symbol.for("react.element"), n = Symbol.for("react.portal"), i = Symbol.for("react.fragment"), o = Symbol.for("react.strict_mode"), s = Symbol.for("react.profiler"), u = Symbol.for("react.provider"), l = Symbol.for("react.context"), c = Symbol.for("react.forward_ref"), d = Symbol.for("react.suspense"), h = Symbol.for("react.memo"), p = Symbol.for("react.lazy"), g = Symbol.iterator;
  function v(A) {
    return A === null || typeof A != "object" ? null : (A = g && A[g] || A["@@iterator"], typeof A == "function" ? A : null);
  }
  var y = { isMounted: function() {
    return !1;
  }, enqueueForceUpdate: function() {
  }, enqueueReplaceState: function() {
  }, enqueueSetState: function() {
  } }, x = Object.assign, b = {};
  function S(A, D, ue) {
    this.props = A, this.context = D, this.refs = b, this.updater = ue || y;
  }
  S.prototype.isReactComponent = {}, S.prototype.setState = function(A, D) {
    if (typeof A != "object" && typeof A != "function" && A != null) throw Error("setState(...): takes an object of state variables to update or a function which returns an object of state variables.");
    this.updater.enqueueSetState(this, A, D, "setState");
  }, S.prototype.forceUpdate = function(A) {
    this.updater.enqueueForceUpdate(this, A, "forceUpdate");
  };
  function E() {
  }
  E.prototype = S.prototype;
  function k(A, D, ue) {
    this.props = A, this.context = D, this.refs = b, this.updater = ue || y;
  }
  var w = k.prototype = new E();
  w.constructor = k, x(w, S.prototype), w.isPureReactComponent = !0;
  var N = Array.isArray, I = Object.prototype.hasOwnProperty, M = { current: null }, P = { key: !0, ref: !0, __self: !0, __source: !0 };
  function O(A, D, ue) {
    var $, Q = {}, J = null, ne = null;
    if (D != null) for ($ in D.ref !== void 0 && (ne = D.ref), D.key !== void 0 && (J = "" + D.key), D) I.call(D, $) && !P.hasOwnProperty($) && (Q[$] = D[$]);
    var j = arguments.length - 2;
    if (j === 1) Q.children = ue;
    else if (1 < j) {
      for (var te = Array(j), de = 0; de < j; de++) te[de] = arguments[de + 2];
      Q.children = te;
    }
    if (A && A.defaultProps) for ($ in j = A.defaultProps, j) Q[$] === void 0 && (Q[$] = j[$]);
    return { $$typeof: e, type: A, key: J, ref: ne, props: Q, _owner: M.current };
  }
  function q(A, D) {
    return { $$typeof: e, type: A.type, key: D, ref: A.ref, props: A.props, _owner: A._owner };
  }
  function W(A) {
    return typeof A == "object" && A !== null && A.$$typeof === e;
  }
  function H(A) {
    var D = { "=": "=0", ":": "=2" };
    return "$" + A.replace(/[=:]/g, function(ue) {
      return D[ue];
    });
  }
  var X = /\/+/g;
  function V(A, D) {
    return typeof A == "object" && A !== null && A.key != null ? H("" + A.key) : D.toString(36);
  }
  function T(A, D, ue, $, Q) {
    var J = typeof A;
    (J === "undefined" || J === "boolean") && (A = null);
    var ne = !1;
    if (A === null) ne = !0;
    else switch (J) {
      case "string":
      case "number":
        ne = !0;
        break;
      case "object":
        switch (A.$$typeof) {
          case e:
          case n:
            ne = !0;
        }
    }
    if (ne) return ne = A, Q = Q(ne), A = $ === "" ? "." + V(ne, 0) : $, N(Q) ? (ue = "", A != null && (ue = A.replace(X, "$&/") + "/"), T(Q, D, ue, "", function(de) {
      return de;
    })) : Q != null && (W(Q) && (Q = q(Q, ue + (!Q.key || ne && ne.key === Q.key ? "" : ("" + Q.key).replace(X, "$&/") + "/") + A)), D.push(Q)), 1;
    if (ne = 0, $ = $ === "" ? "." : $ + ":", N(A)) for (var j = 0; j < A.length; j++) {
      J = A[j];
      var te = $ + V(J, j);
      ne += T(J, D, ue, te, Q);
    }
    else if (te = v(A), typeof te == "function") for (A = te.call(A), j = 0; !(J = A.next()).done; ) J = J.value, te = $ + V(J, j++), ne += T(J, D, ue, te, Q);
    else if (J === "object") throw D = String(A), Error("Objects are not valid as a React child (found: " + (D === "[object Object]" ? "object with keys {" + Object.keys(A).join(", ") + "}" : D) + "). If you meant to render a collection of children, use an array instead.");
    return ne;
  }
  function U(A, D, ue) {
    if (A == null) return A;
    var $ = [], Q = 0;
    return T(A, $, "", "", function(J) {
      return D.call(ue, J, Q++);
    }), $;
  }
  function Y(A) {
    if (A._status === -1) {
      var D = A._result;
      D = D(), D.then(function(ue) {
        (A._status === 0 || A._status === -1) && (A._status = 1, A._result = ue);
      }, function(ue) {
        (A._status === 0 || A._status === -1) && (A._status = 2, A._result = ue);
      }), A._status === -1 && (A._status = 0, A._result = D);
    }
    if (A._status === 1) return A._result.default;
    throw A._result;
  }
  var Z = { current: null }, F = { transition: null }, z = { ReactCurrentDispatcher: Z, ReactCurrentBatchConfig: F, ReactCurrentOwner: M };
  function B() {
    throw Error("act(...) is not supported in production builds of React.");
  }
  return Pe.Children = { map: U, forEach: function(A, D, ue) {
    U(A, function() {
      D.apply(this, arguments);
    }, ue);
  }, count: function(A) {
    var D = 0;
    return U(A, function() {
      D++;
    }), D;
  }, toArray: function(A) {
    return U(A, function(D) {
      return D;
    }) || [];
  }, only: function(A) {
    if (!W(A)) throw Error("React.Children.only expected to receive a single React element child.");
    return A;
  } }, Pe.Component = S, Pe.Fragment = i, Pe.Profiler = s, Pe.PureComponent = k, Pe.StrictMode = o, Pe.Suspense = d, Pe.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = z, Pe.act = B, Pe.cloneElement = function(A, D, ue) {
    if (A == null) throw Error("React.cloneElement(...): The argument must be a React element, but you passed " + A + ".");
    var $ = x({}, A.props), Q = A.key, J = A.ref, ne = A._owner;
    if (D != null) {
      if (D.ref !== void 0 && (J = D.ref, ne = M.current), D.key !== void 0 && (Q = "" + D.key), A.type && A.type.defaultProps) var j = A.type.defaultProps;
      for (te in D) I.call(D, te) && !P.hasOwnProperty(te) && ($[te] = D[te] === void 0 && j !== void 0 ? j[te] : D[te]);
    }
    var te = arguments.length - 2;
    if (te === 1) $.children = ue;
    else if (1 < te) {
      j = Array(te);
      for (var de = 0; de < te; de++) j[de] = arguments[de + 2];
      $.children = j;
    }
    return { $$typeof: e, type: A.type, key: Q, ref: J, props: $, _owner: ne };
  }, Pe.createContext = function(A) {
    return A = { $$typeof: l, _currentValue: A, _currentValue2: A, _threadCount: 0, Provider: null, Consumer: null, _defaultValue: null, _globalName: null }, A.Provider = { $$typeof: u, _context: A }, A.Consumer = A;
  }, Pe.createElement = O, Pe.createFactory = function(A) {
    var D = O.bind(null, A);
    return D.type = A, D;
  }, Pe.createRef = function() {
    return { current: null };
  }, Pe.forwardRef = function(A) {
    return { $$typeof: c, render: A };
  }, Pe.isValidElement = W, Pe.lazy = function(A) {
    return { $$typeof: p, _payload: { _status: -1, _result: A }, _init: Y };
  }, Pe.memo = function(A, D) {
    return { $$typeof: h, type: A, compare: D === void 0 ? null : D };
  }, Pe.startTransition = function(A) {
    var D = F.transition;
    F.transition = {};
    try {
      A();
    } finally {
      F.transition = D;
    }
  }, Pe.unstable_act = B, Pe.useCallback = function(A, D) {
    return Z.current.useCallback(A, D);
  }, Pe.useContext = function(A) {
    return Z.current.useContext(A);
  }, Pe.useDebugValue = function() {
  }, Pe.useDeferredValue = function(A) {
    return Z.current.useDeferredValue(A);
  }, Pe.useEffect = function(A, D) {
    return Z.current.useEffect(A, D);
  }, Pe.useId = function() {
    return Z.current.useId();
  }, Pe.useImperativeHandle = function(A, D, ue) {
    return Z.current.useImperativeHandle(A, D, ue);
  }, Pe.useInsertionEffect = function(A, D) {
    return Z.current.useInsertionEffect(A, D);
  }, Pe.useLayoutEffect = function(A, D) {
    return Z.current.useLayoutEffect(A, D);
  }, Pe.useMemo = function(A, D) {
    return Z.current.useMemo(A, D);
  }, Pe.useReducer = function(A, D, ue) {
    return Z.current.useReducer(A, D, ue);
  }, Pe.useRef = function(A) {
    return Z.current.useRef(A);
  }, Pe.useState = function(A) {
    return Z.current.useState(A);
  }, Pe.useSyncExternalStore = function(A, D, ue) {
    return Z.current.useSyncExternalStore(A, D, ue);
  }, Pe.useTransition = function() {
    return Z.current.useTransition();
  }, Pe.version = "18.3.1", Pe;
}
var I0;
function vs() {
  return I0 || (I0 = 1, wc.exports = eR()), wc.exports;
}
var re = vs();
const Sb = /* @__PURE__ */ wm(re);
var Aa = {}, xc = { exports: {} }, zt = {}, Sc = { exports: {} }, Ec = {};
/**
 * @license React
 * scheduler.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var P0;
function tR() {
  return P0 || (P0 = 1, (function(e) {
    function n(F, z) {
      var B = F.length;
      F.push(z);
      e: for (; 0 < B; ) {
        var A = B - 1 >>> 1, D = F[A];
        if (0 < s(D, z)) F[A] = z, F[B] = D, B = A;
        else break e;
      }
    }
    function i(F) {
      return F.length === 0 ? null : F[0];
    }
    function o(F) {
      if (F.length === 0) return null;
      var z = F[0], B = F.pop();
      if (B !== z) {
        F[0] = B;
        e: for (var A = 0, D = F.length, ue = D >>> 1; A < ue; ) {
          var $ = 2 * (A + 1) - 1, Q = F[$], J = $ + 1, ne = F[J];
          if (0 > s(Q, B)) J < D && 0 > s(ne, Q) ? (F[A] = ne, F[J] = B, A = J) : (F[A] = Q, F[$] = B, A = $);
          else if (J < D && 0 > s(ne, B)) F[A] = ne, F[J] = B, A = J;
          else break e;
        }
      }
      return z;
    }
    function s(F, z) {
      var B = F.sortIndex - z.sortIndex;
      return B !== 0 ? B : F.id - z.id;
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
    var d = [], h = [], p = 1, g = null, v = 3, y = !1, x = !1, b = !1, S = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, k = typeof setImmediate < "u" ? setImmediate : null;
    typeof navigator < "u" && navigator.scheduling !== void 0 && navigator.scheduling.isInputPending !== void 0 && navigator.scheduling.isInputPending.bind(navigator.scheduling);
    function w(F) {
      for (var z = i(h); z !== null; ) {
        if (z.callback === null) o(h);
        else if (z.startTime <= F) o(h), z.sortIndex = z.expirationTime, n(d, z);
        else break;
        z = i(h);
      }
    }
    function N(F) {
      if (b = !1, w(F), !x) if (i(d) !== null) x = !0, Y(I);
      else {
        var z = i(h);
        z !== null && Z(N, z.startTime - F);
      }
    }
    function I(F, z) {
      x = !1, b && (b = !1, E(O), O = -1), y = !0;
      var B = v;
      try {
        for (w(z), g = i(d); g !== null && (!(g.expirationTime > z) || F && !H()); ) {
          var A = g.callback;
          if (typeof A == "function") {
            g.callback = null, v = g.priorityLevel;
            var D = A(g.expirationTime <= z);
            z = e.unstable_now(), typeof D == "function" ? g.callback = D : g === i(d) && o(d), w(z);
          } else o(d);
          g = i(d);
        }
        if (g !== null) var ue = !0;
        else {
          var $ = i(h);
          $ !== null && Z(N, $.startTime - z), ue = !1;
        }
        return ue;
      } finally {
        g = null, v = B, y = !1;
      }
    }
    var M = !1, P = null, O = -1, q = 5, W = -1;
    function H() {
      return !(e.unstable_now() - W < q);
    }
    function X() {
      if (P !== null) {
        var F = e.unstable_now();
        W = F;
        var z = !0;
        try {
          z = P(!0, F);
        } finally {
          z ? V() : (M = !1, P = null);
        }
      } else M = !1;
    }
    var V;
    if (typeof k == "function") V = function() {
      k(X);
    };
    else if (typeof MessageChannel < "u") {
      var T = new MessageChannel(), U = T.port2;
      T.port1.onmessage = X, V = function() {
        U.postMessage(null);
      };
    } else V = function() {
      S(X, 0);
    };
    function Y(F) {
      P = F, M || (M = !0, V());
    }
    function Z(F, z) {
      O = S(function() {
        F(e.unstable_now());
      }, z);
    }
    e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(F) {
      F.callback = null;
    }, e.unstable_continueExecution = function() {
      x || y || (x = !0, Y(I));
    }, e.unstable_forceFrameRate = function(F) {
      0 > F || 125 < F ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported") : q = 0 < F ? Math.floor(1e3 / F) : 5;
    }, e.unstable_getCurrentPriorityLevel = function() {
      return v;
    }, e.unstable_getFirstCallbackNode = function() {
      return i(d);
    }, e.unstable_next = function(F) {
      switch (v) {
        case 1:
        case 2:
        case 3:
          var z = 3;
          break;
        default:
          z = v;
      }
      var B = v;
      v = z;
      try {
        return F();
      } finally {
        v = B;
      }
    }, e.unstable_pauseExecution = function() {
    }, e.unstable_requestPaint = function() {
    }, e.unstable_runWithPriority = function(F, z) {
      switch (F) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          F = 3;
      }
      var B = v;
      v = F;
      try {
        return z();
      } finally {
        v = B;
      }
    }, e.unstable_scheduleCallback = function(F, z, B) {
      var A = e.unstable_now();
      switch (typeof B == "object" && B !== null ? (B = B.delay, B = typeof B == "number" && 0 < B ? A + B : A) : B = A, F) {
        case 1:
          var D = -1;
          break;
        case 2:
          D = 250;
          break;
        case 5:
          D = 1073741823;
          break;
        case 4:
          D = 1e4;
          break;
        default:
          D = 5e3;
      }
      return D = B + D, F = { id: p++, callback: z, priorityLevel: F, startTime: B, expirationTime: D, sortIndex: -1 }, B > A ? (F.sortIndex = B, n(h, F), i(d) === null && F === i(h) && (b ? (E(O), O = -1) : b = !0, Z(N, B - A))) : (F.sortIndex = D, n(d, F), x || y || (x = !0, Y(I))), F;
    }, e.unstable_shouldYield = H, e.unstable_wrapCallback = function(F) {
      var z = v;
      return function() {
        var B = v;
        v = z;
        try {
          return F.apply(this, arguments);
        } finally {
          v = B;
        }
      };
    };
  })(Ec)), Ec;
}
var A0;
function nR() {
  return A0 || (A0 = 1, Sc.exports = tR()), Sc.exports;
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
var j0;
function rR() {
  if (j0) return zt;
  j0 = 1;
  var e = vs(), n = nR();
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
  var c = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), d = Object.prototype.hasOwnProperty, h = /^[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD][:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\-.0-9\u00B7\u0300-\u036F\u203F-\u2040]*$/, p = {}, g = {};
  function v(t) {
    return d.call(g, t) ? !0 : d.call(p, t) ? !1 : h.test(t) ? g[t] = !0 : (p[t] = !0, !1);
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
  function x(t, r, a, f) {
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
  function b(t, r, a, f, m, _, R) {
    this.acceptsBooleans = r === 2 || r === 3 || r === 4, this.attributeName = f, this.attributeNamespace = m, this.mustUseProperty = a, this.propertyName = t, this.type = r, this.sanitizeURL = _, this.removeEmptyString = R;
  }
  var S = {};
  "children dangerouslySetInnerHTML defaultValue defaultChecked innerHTML suppressContentEditableWarning suppressHydrationWarning style".split(" ").forEach(function(t) {
    S[t] = new b(t, 0, !1, t, null, !1, !1);
  }), [["acceptCharset", "accept-charset"], ["className", "class"], ["htmlFor", "for"], ["httpEquiv", "http-equiv"]].forEach(function(t) {
    var r = t[0];
    S[r] = new b(r, 1, !1, t[1], null, !1, !1);
  }), ["contentEditable", "draggable", "spellCheck", "value"].forEach(function(t) {
    S[t] = new b(t, 2, !1, t.toLowerCase(), null, !1, !1);
  }), ["autoReverse", "externalResourcesRequired", "focusable", "preserveAlpha"].forEach(function(t) {
    S[t] = new b(t, 2, !1, t, null, !1, !1);
  }), "allowFullScreen async autoFocus autoPlay controls default defer disabled disablePictureInPicture disableRemotePlayback formNoValidate hidden loop noModule noValidate open playsInline readOnly required reversed scoped seamless itemScope".split(" ").forEach(function(t) {
    S[t] = new b(t, 3, !1, t.toLowerCase(), null, !1, !1);
  }), ["checked", "multiple", "muted", "selected"].forEach(function(t) {
    S[t] = new b(t, 3, !0, t, null, !1, !1);
  }), ["capture", "download"].forEach(function(t) {
    S[t] = new b(t, 4, !1, t, null, !1, !1);
  }), ["cols", "rows", "size", "span"].forEach(function(t) {
    S[t] = new b(t, 6, !1, t, null, !1, !1);
  }), ["rowSpan", "start"].forEach(function(t) {
    S[t] = new b(t, 5, !1, t.toLowerCase(), null, !1, !1);
  });
  var E = /[\-:]([a-z])/g;
  function k(t) {
    return t[1].toUpperCase();
  }
  "accent-height alignment-baseline arabic-form baseline-shift cap-height clip-path clip-rule color-interpolation color-interpolation-filters color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule flood-color flood-opacity font-family font-size font-size-adjust font-stretch font-style font-variant font-weight glyph-name glyph-orientation-horizontal glyph-orientation-vertical horiz-adv-x horiz-origin-x image-rendering letter-spacing lighting-color marker-end marker-mid marker-start overline-position overline-thickness paint-order panose-1 pointer-events rendering-intent shape-rendering stop-color stop-opacity strikethrough-position strikethrough-thickness stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering underline-position underline-thickness unicode-bidi unicode-range units-per-em v-alphabetic v-hanging v-ideographic v-mathematical vector-effect vert-adv-y vert-origin-x vert-origin-y word-spacing writing-mode xmlns:xlink x-height".split(" ").forEach(function(t) {
    var r = t.replace(
      E,
      k
    );
    S[r] = new b(r, 1, !1, t, null, !1, !1);
  }), "xlink:actuate xlink:arcrole xlink:role xlink:show xlink:title xlink:type".split(" ").forEach(function(t) {
    var r = t.replace(E, k);
    S[r] = new b(r, 1, !1, t, "http://www.w3.org/1999/xlink", !1, !1);
  }), ["xml:base", "xml:lang", "xml:space"].forEach(function(t) {
    var r = t.replace(E, k);
    S[r] = new b(r, 1, !1, t, "http://www.w3.org/XML/1998/namespace", !1, !1);
  }), ["tabIndex", "crossOrigin"].forEach(function(t) {
    S[t] = new b(t, 1, !1, t.toLowerCase(), null, !1, !1);
  }), S.xlinkHref = new b("xlinkHref", 1, !1, "xlink:href", "http://www.w3.org/1999/xlink", !0, !1), ["src", "href", "action", "formAction"].forEach(function(t) {
    S[t] = new b(t, 1, !1, t.toLowerCase(), null, !0, !0);
  });
  function w(t, r, a, f) {
    var m = S.hasOwnProperty(r) ? S[r] : null;
    (m !== null ? m.type !== 0 : f || !(2 < r.length) || r[0] !== "o" && r[0] !== "O" || r[1] !== "n" && r[1] !== "N") && (x(r, a, m, f) && (a = null), f || m === null ? v(r) && (a === null ? t.removeAttribute(r) : t.setAttribute(r, "" + a)) : m.mustUseProperty ? t[m.propertyName] = a === null ? m.type === 3 ? !1 : "" : a : (r = m.attributeName, f = m.attributeNamespace, a === null ? t.removeAttribute(r) : (m = m.type, a = m === 3 || m === 4 && a === !0 ? "" : "" + a, f ? t.setAttributeNS(f, r, a) : t.setAttribute(r, a))));
  }
  var N = e.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED, I = Symbol.for("react.element"), M = Symbol.for("react.portal"), P = Symbol.for("react.fragment"), O = Symbol.for("react.strict_mode"), q = Symbol.for("react.profiler"), W = Symbol.for("react.provider"), H = Symbol.for("react.context"), X = Symbol.for("react.forward_ref"), V = Symbol.for("react.suspense"), T = Symbol.for("react.suspense_list"), U = Symbol.for("react.memo"), Y = Symbol.for("react.lazy"), Z = Symbol.for("react.offscreen"), F = Symbol.iterator;
  function z(t) {
    return t === null || typeof t != "object" ? null : (t = F && t[F] || t["@@iterator"], typeof t == "function" ? t : null);
  }
  var B = Object.assign, A;
  function D(t) {
    if (A === void 0) try {
      throw Error();
    } catch (a) {
      var r = a.stack.trim().match(/\n( *(at )?)/);
      A = r && r[1] || "";
    }
    return `
` + A + t;
  }
  var ue = !1;
  function $(t, r) {
    if (!t || ue) return "";
    ue = !0;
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
        } catch (oe) {
          var f = oe;
        }
        Reflect.construct(t, [], r);
      } else {
        try {
          r.call();
        } catch (oe) {
          f = oe;
        }
        t.call(r.prototype);
      }
      else {
        try {
          throw Error();
        } catch (oe) {
          f = oe;
        }
        t();
      }
    } catch (oe) {
      if (oe && f && typeof oe.stack == "string") {
        for (var m = oe.stack.split(`
`), _ = f.stack.split(`
`), R = m.length - 1, L = _.length - 1; 1 <= R && 0 <= L && m[R] !== _[L]; ) L--;
        for (; 1 <= R && 0 <= L; R--, L--) if (m[R] !== _[L]) {
          if (R !== 1 || L !== 1)
            do
              if (R--, L--, 0 > L || m[R] !== _[L]) {
                var G = `
` + m[R].replace(" at new ", " at ");
                return t.displayName && G.includes("<anonymous>") && (G = G.replace("<anonymous>", t.displayName)), G;
              }
            while (1 <= R && 0 <= L);
          break;
        }
      }
    } finally {
      ue = !1, Error.prepareStackTrace = a;
    }
    return (t = t ? t.displayName || t.name : "") ? D(t) : "";
  }
  function Q(t) {
    switch (t.tag) {
      case 5:
        return D(t.type);
      case 16:
        return D("Lazy");
      case 13:
        return D("Suspense");
      case 19:
        return D("SuspenseList");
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
  function J(t) {
    if (t == null) return null;
    if (typeof t == "function") return t.displayName || t.name || null;
    if (typeof t == "string") return t;
    switch (t) {
      case P:
        return "Fragment";
      case M:
        return "Portal";
      case q:
        return "Profiler";
      case O:
        return "StrictMode";
      case V:
        return "Suspense";
      case T:
        return "SuspenseList";
    }
    if (typeof t == "object") switch (t.$$typeof) {
      case H:
        return (t.displayName || "Context") + ".Consumer";
      case W:
        return (t._context.displayName || "Context") + ".Provider";
      case X:
        var r = t.render;
        return t = t.displayName, t || (t = r.displayName || r.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
      case U:
        return r = t.displayName || null, r !== null ? r : J(t.type) || "Memo";
      case Y:
        r = t._payload, t = t._init;
        try {
          return J(t(r));
        } catch {
        }
    }
    return null;
  }
  function ne(t) {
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
        return J(r);
      case 8:
        return r === O ? "StrictMode" : "Mode";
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
  function j(t) {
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
  function te(t) {
    var r = t.type;
    return (t = t.nodeName) && t.toLowerCase() === "input" && (r === "checkbox" || r === "radio");
  }
  function de(t) {
    var r = te(t) ? "checked" : "value", a = Object.getOwnPropertyDescriptor(t.constructor.prototype, r), f = "" + t[r];
    if (!t.hasOwnProperty(r) && typeof a < "u" && typeof a.get == "function" && typeof a.set == "function") {
      var m = a.get, _ = a.set;
      return Object.defineProperty(t, r, { configurable: !0, get: function() {
        return m.call(this);
      }, set: function(R) {
        f = "" + R, _.call(this, R);
      } }), Object.defineProperty(t, r, { enumerable: a.enumerable }), { getValue: function() {
        return f;
      }, setValue: function(R) {
        f = "" + R;
      }, stopTracking: function() {
        t._valueTracker = null, delete t[r];
      } };
    }
  }
  function se(t) {
    t._valueTracker || (t._valueTracker = de(t));
  }
  function ve(t) {
    if (!t) return !1;
    var r = t._valueTracker;
    if (!r) return !0;
    var a = r.getValue(), f = "";
    return t && (f = te(t) ? t.checked ? "true" : "false" : t.value), t = f, t !== a ? (r.setValue(t), !0) : !1;
  }
  function ae(t) {
    if (t = t || (typeof document < "u" ? document : void 0), typeof t > "u") return null;
    try {
      return t.activeElement || t.body;
    } catch {
      return t.body;
    }
  }
  function ye(t, r) {
    var a = r.checked;
    return B({}, r, { defaultChecked: void 0, defaultValue: void 0, value: void 0, checked: a ?? t._wrapperState.initialChecked });
  }
  function me(t, r) {
    var a = r.defaultValue == null ? "" : r.defaultValue, f = r.checked != null ? r.checked : r.defaultChecked;
    a = j(r.value != null ? r.value : a), t._wrapperState = { initialChecked: f, initialValue: a, controlled: r.type === "checkbox" || r.type === "radio" ? r.checked != null : r.value != null };
  }
  function Me(t, r) {
    r = r.checked, r != null && w(t, "checked", r, !1);
  }
  function _e(t, r) {
    Me(t, r);
    var a = j(r.value), f = r.type;
    if (a != null) f === "number" ? (a === 0 && t.value === "" || t.value != a) && (t.value = "" + a) : t.value !== "" + a && (t.value = "" + a);
    else if (f === "submit" || f === "reset") {
      t.removeAttribute("value");
      return;
    }
    r.hasOwnProperty("value") ? je(t, r.type, a) : r.hasOwnProperty("defaultValue") && je(t, r.type, j(r.defaultValue)), r.checked == null && r.defaultChecked != null && (t.defaultChecked = !!r.defaultChecked);
  }
  function Ae(t, r, a) {
    if (r.hasOwnProperty("value") || r.hasOwnProperty("defaultValue")) {
      var f = r.type;
      if (!(f !== "submit" && f !== "reset" || r.value !== void 0 && r.value !== null)) return;
      r = "" + t._wrapperState.initialValue, a || r === t.value || (t.value = r), t.defaultValue = r;
    }
    a = t.name, a !== "" && (t.name = ""), t.defaultChecked = !!t._wrapperState.initialChecked, a !== "" && (t.name = a);
  }
  function je(t, r, a) {
    (r !== "number" || ae(t.ownerDocument) !== t) && (a == null ? t.defaultValue = "" + t._wrapperState.initialValue : t.defaultValue !== "" + a && (t.defaultValue = "" + a));
  }
  var He = Array.isArray;
  function Be(t, r, a, f) {
    if (t = t.options, r) {
      r = {};
      for (var m = 0; m < a.length; m++) r["$" + a[m]] = !0;
      for (a = 0; a < t.length; a++) m = r.hasOwnProperty("$" + t[a].value), t[a].selected !== m && (t[a].selected = m), m && f && (t[a].defaultSelected = !0);
    } else {
      for (a = "" + j(a), r = null, m = 0; m < t.length; m++) {
        if (t[m].value === a) {
          t[m].selected = !0, f && (t[m].defaultSelected = !0);
          return;
        }
        r !== null || t[m].disabled || (r = t[m]);
      }
      r !== null && (r.selected = !0);
    }
  }
  function qe(t, r) {
    if (r.dangerouslySetInnerHTML != null) throw Error(i(91));
    return B({}, r, { value: void 0, defaultValue: void 0, children: "" + t._wrapperState.initialValue });
  }
  function Oe(t, r) {
    var a = r.value;
    if (a == null) {
      if (a = r.children, r = r.defaultValue, a != null) {
        if (r != null) throw Error(i(92));
        if (He(a)) {
          if (1 < a.length) throw Error(i(93));
          a = a[0];
        }
        r = a;
      }
      r == null && (r = ""), a = r;
    }
    t._wrapperState = { initialValue: j(a) };
  }
  function at(t, r) {
    var a = j(r.value), f = j(r.defaultValue);
    a != null && (a = "" + a, a !== t.value && (t.value = a), r.defaultValue == null && t.defaultValue !== a && (t.defaultValue = a)), f != null && (t.defaultValue = "" + f);
  }
  function Ke(t) {
    var r = t.textContent;
    r === t._wrapperState.initialValue && r !== "" && r !== null && (t.value = r);
  }
  function ut(t) {
    switch (t) {
      case "svg":
        return "http://www.w3.org/2000/svg";
      case "math":
        return "http://www.w3.org/1998/Math/MathML";
      default:
        return "http://www.w3.org/1999/xhtml";
    }
  }
  function rt(t, r) {
    return t == null || t === "http://www.w3.org/1999/xhtml" ? ut(r) : t === "http://www.w3.org/2000/svg" && r === "foreignObject" ? "http://www.w3.org/1999/xhtml" : t;
  }
  var ge, Ve = (function(t) {
    return typeof MSApp < "u" && MSApp.execUnsafeLocalFunction ? function(r, a, f, m) {
      MSApp.execUnsafeLocalFunction(function() {
        return t(r, a, f, m);
      });
    } : t;
  })(function(t, r) {
    if (t.namespaceURI !== "http://www.w3.org/2000/svg" || "innerHTML" in t) t.innerHTML = r;
    else {
      for (ge = ge || document.createElement("div"), ge.innerHTML = "<svg>" + r.valueOf().toString() + "</svg>", r = ge.firstChild; t.firstChild; ) t.removeChild(t.firstChild);
      for (; r.firstChild; ) t.appendChild(r.firstChild);
    }
  });
  function Qe(t, r) {
    if (r) {
      var a = t.firstChild;
      if (a && a === t.lastChild && a.nodeType === 3) {
        a.nodeValue = r;
        return;
      }
    }
    t.textContent = r;
  }
  var ht = {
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
  }, Mt = ["Webkit", "ms", "Moz", "O"];
  Object.keys(ht).forEach(function(t) {
    Mt.forEach(function(r) {
      r = r + t.charAt(0).toUpperCase() + t.substring(1), ht[r] = ht[t];
    });
  });
  function ot(t, r, a) {
    return r == null || typeof r == "boolean" || r === "" ? "" : a || typeof r != "number" || r === 0 || ht.hasOwnProperty(t) && ht[t] ? ("" + r).trim() : r + "px";
  }
  function lt(t, r) {
    t = t.style;
    for (var a in r) if (r.hasOwnProperty(a)) {
      var f = a.indexOf("--") === 0, m = ot(a, r[a], f);
      a === "float" && (a = "cssFloat"), f ? t.setProperty(a, m) : t[a] = m;
    }
  }
  var jr = B({ menuitem: !0 }, { area: !0, base: !0, br: !0, col: !0, embed: !0, hr: !0, img: !0, input: !0, keygen: !0, link: !0, meta: !0, param: !0, source: !0, track: !0, wbr: !0 });
  function er(t, r) {
    if (r) {
      if (jr[t] && (r.children != null || r.dangerouslySetInnerHTML != null)) throw Error(i(137, t));
      if (r.dangerouslySetInnerHTML != null) {
        if (r.children != null) throw Error(i(60));
        if (typeof r.dangerouslySetInnerHTML != "object" || !("__html" in r.dangerouslySetInnerHTML)) throw Error(i(61));
      }
      if (r.style != null && typeof r.style != "object") throw Error(i(62));
    }
  }
  function tr(t, r) {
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
  var qr = null;
  function nr(t) {
    return t = t.target || t.srcElement || window, t.correspondingUseElement && (t = t.correspondingUseElement), t.nodeType === 3 ? t.parentNode : t;
  }
  var jn = null, bn = null, qn = null;
  function rr(t) {
    if (t = Oo(t)) {
      if (typeof jn != "function") throw Error(i(280));
      var r = t.stateNode;
      r && (r = Ws(r), jn(t.stateNode, t.type, r));
    }
  }
  function Ln(t) {
    bn ? qn ? qn.push(t) : qn = [t] : bn = t;
  }
  function Lr() {
    if (bn) {
      var t = bn, r = qn;
      if (qn = bn = null, rr(t), r) for (t = 0; t < r.length; t++) rr(r[t]);
    }
  }
  function Tt(t, r) {
    return t(r);
  }
  function Or() {
  }
  var ir = !1;
  function Dr(t, r, a) {
    if (ir) return t(r, a);
    ir = !0;
    try {
      return Tt(t, r, a);
    } finally {
      ir = !1, (bn !== null || qn !== null) && (Or(), Lr());
    }
  }
  function On(t, r) {
    var a = t.stateNode;
    if (a === null) return null;
    var f = Ws(a);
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
  var zr = !1;
  if (c) try {
    var sn = {};
    Object.defineProperty(sn, "passive", { get: function() {
      zr = !0;
    } }), window.addEventListener("test", sn, sn), window.removeEventListener("test", sn, sn);
  } catch {
    zr = !1;
  }
  function $r(t, r, a, f, m, _, R, L, G) {
    var oe = Array.prototype.slice.call(arguments, 3);
    try {
      r.apply(a, oe);
    } catch (fe) {
      this.onError(fe);
    }
  }
  var Dn = !1, an = null, or = !1, Fr = null, vo = { onError: function(t) {
    Dn = !0, an = t;
  } };
  function sr(t, r, a, f, m, _, R, L, G) {
    Dn = !1, an = null, $r.apply(vo, arguments);
  }
  function yo(t, r, a, f, m, _, R, L, G) {
    if (sr.apply(this, arguments), Dn) {
      if (Dn) {
        var oe = an;
        Dn = !1, an = null;
      } else throw Error(i(198));
      or || (or = !0, Fr = oe);
    }
  }
  function Kt(t) {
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
  function Hr(t) {
    if (t.tag === 13) {
      var r = t.memoizedState;
      if (r === null && (t = t.alternate, t !== null && (r = t.memoizedState)), r !== null) return r.dehydrated;
    }
    return null;
  }
  function Br(t) {
    if (Kt(t) !== t) throw Error(i(188));
  }
  function _o(t) {
    var r = t.alternate;
    if (!r) {
      if (r = Kt(t), r === null) throw Error(i(188));
      return r !== t ? null : t;
    }
    for (var a = t, f = r; ; ) {
      var m = a.return;
      if (m === null) break;
      var _ = m.alternate;
      if (_ === null) {
        if (f = m.return, f !== null) {
          a = f;
          continue;
        }
        break;
      }
      if (m.child === _.child) {
        for (_ = m.child; _; ) {
          if (_ === a) return Br(m), t;
          if (_ === f) return Br(m), r;
          _ = _.sibling;
        }
        throw Error(i(188));
      }
      if (a.return !== f.return) a = m, f = _;
      else {
        for (var R = !1, L = m.child; L; ) {
          if (L === a) {
            R = !0, a = m, f = _;
            break;
          }
          if (L === f) {
            R = !0, f = m, a = _;
            break;
          }
          L = L.sibling;
        }
        if (!R) {
          for (L = _.child; L; ) {
            if (L === a) {
              R = !0, a = _, f = m;
              break;
            }
            if (L === f) {
              R = !0, f = _, a = m;
              break;
            }
            L = L.sibling;
          }
          if (!R) throw Error(i(189));
        }
      }
      if (a.alternate !== f) throw Error(i(190));
    }
    if (a.tag !== 3) throw Error(i(188));
    return a.stateNode.current === a ? t : r;
  }
  function xi(t) {
    return t = _o(t), t !== null ? Si(t) : null;
  }
  function Si(t) {
    if (t.tag === 5 || t.tag === 6) return t;
    for (t = t.child; t !== null; ) {
      var r = Si(t);
      if (r !== null) return r;
      t = t.sibling;
    }
    return null;
  }
  var Ei = n.unstable_scheduleCallback, ce = n.unstable_cancelCallback, Ne = n.unstable_shouldYield, ze = n.unstable_requestPaint, Te = n.unstable_now, wt = n.unstable_getCurrentPriorityLevel, Ge = n.unstable_ImmediatePriority, xt = n.unstable_UserBlockingPriority, At = n.unstable_NormalPriority, un = n.unstable_LowPriority, Vr = n.unstable_IdlePriority, bi = null, Ft = null;
  function Du(t) {
    if (Ft && typeof Ft.onCommitFiberRoot == "function") try {
      Ft.onCommitFiberRoot(bi, t, void 0, (t.current.flags & 128) === 128);
    } catch {
    }
  }
  var Ht = Math.clz32 ? Math.clz32 : Fu, zu = Math.log, $u = Math.LN2;
  function Fu(t) {
    return t >>>= 0, t === 0 ? 32 : 31 - (zu(t) / $u | 0) | 0;
  }
  var Ci = 64, Ni = 4194304;
  function Ur(t) {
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
  function zn(t, r) {
    var a = t.pendingLanes;
    if (a === 0) return 0;
    var f = 0, m = t.suspendedLanes, _ = t.pingedLanes, R = a & 268435455;
    if (R !== 0) {
      var L = R & ~m;
      L !== 0 ? f = Ur(L) : (_ &= R, _ !== 0 && (f = Ur(_)));
    } else R = a & ~m, R !== 0 ? f = Ur(R) : _ !== 0 && (f = Ur(_));
    if (f === 0) return 0;
    if (r !== 0 && r !== f && (r & m) === 0 && (m = f & -f, _ = r & -r, m >= _ || m === 16 && (_ & 4194240) !== 0)) return r;
    if ((f & 4) !== 0 && (f |= a & 16), r = t.entangledLanes, r !== 0) for (t = t.entanglements, r &= f; 0 < r; ) a = 31 - Ht(r), m = 1 << a, f |= t[a], r &= ~m;
    return f;
  }
  function Hu(t, r) {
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
  function Ts(t, r) {
    for (var a = t.suspendedLanes, f = t.pingedLanes, m = t.expirationTimes, _ = t.pendingLanes; 0 < _; ) {
      var R = 31 - Ht(_), L = 1 << R, G = m[R];
      G === -1 ? ((L & a) === 0 || (L & f) !== 0) && (m[R] = Hu(L, r)) : G <= r && (t.expiredLanes |= L), _ &= ~L;
    }
  }
  function wo(t) {
    return t = t.pendingLanes & -1073741825, t !== 0 ? t : t & 1073741824 ? 1073741824 : 0;
  }
  function Is() {
    var t = Ci;
    return Ci <<= 1, (Ci & 4194240) === 0 && (Ci = 64), t;
  }
  function Gr(t) {
    for (var r = [], a = 0; 31 > a; a++) r.push(t);
    return r;
  }
  function Wr(t, r, a) {
    t.pendingLanes |= r, r !== 536870912 && (t.suspendedLanes = 0, t.pingedLanes = 0), t = t.eventTimes, r = 31 - Ht(r), t[r] = a;
  }
  function Bu(t, r) {
    var a = t.pendingLanes & ~r;
    t.pendingLanes = r, t.suspendedLanes = 0, t.pingedLanes = 0, t.expiredLanes &= r, t.mutableReadLanes &= r, t.entangledLanes &= r, r = t.entanglements;
    var f = t.eventTimes;
    for (t = t.expirationTimes; 0 < a; ) {
      var m = 31 - Ht(a), _ = 1 << m;
      r[m] = 0, f[m] = -1, t[m] = -1, a &= ~_;
    }
  }
  function ki(t, r) {
    var a = t.entangledLanes |= r;
    for (t = t.entanglements; a; ) {
      var f = 31 - Ht(a), m = 1 << f;
      m & r | t[f] & r && (t[f] |= r), a &= ~m;
    }
  }
  var Fe = 0;
  function uv(t) {
    return t &= -t, 1 < t ? 4 < t ? (t & 268435455) !== 0 ? 16 : 536870912 : 4 : 1;
  }
  var lv, Vu, cv, fv, dv, Uu = !1, Ps = [], ar = null, ur = null, lr = null, xo = /* @__PURE__ */ new Map(), So = /* @__PURE__ */ new Map(), cr = [], Sk = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset submit".split(" ");
  function hv(t, r) {
    switch (t) {
      case "focusin":
      case "focusout":
        ar = null;
        break;
      case "dragenter":
      case "dragleave":
        ur = null;
        break;
      case "mouseover":
      case "mouseout":
        lr = null;
        break;
      case "pointerover":
      case "pointerout":
        xo.delete(r.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        So.delete(r.pointerId);
    }
  }
  function Eo(t, r, a, f, m, _) {
    return t === null || t.nativeEvent !== _ ? (t = { blockedOn: r, domEventName: a, eventSystemFlags: f, nativeEvent: _, targetContainers: [m] }, r !== null && (r = Oo(r), r !== null && Vu(r)), t) : (t.eventSystemFlags |= f, r = t.targetContainers, m !== null && r.indexOf(m) === -1 && r.push(m), t);
  }
  function Ek(t, r, a, f, m) {
    switch (r) {
      case "focusin":
        return ar = Eo(ar, t, r, a, f, m), !0;
      case "dragenter":
        return ur = Eo(ur, t, r, a, f, m), !0;
      case "mouseover":
        return lr = Eo(lr, t, r, a, f, m), !0;
      case "pointerover":
        var _ = m.pointerId;
        return xo.set(_, Eo(xo.get(_) || null, t, r, a, f, m)), !0;
      case "gotpointercapture":
        return _ = m.pointerId, So.set(_, Eo(So.get(_) || null, t, r, a, f, m)), !0;
    }
    return !1;
  }
  function pv(t) {
    var r = Yr(t.target);
    if (r !== null) {
      var a = Kt(r);
      if (a !== null) {
        if (r = a.tag, r === 13) {
          if (r = Hr(a), r !== null) {
            t.blockedOn = r, dv(t.priority, function() {
              cv(a);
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
  function As(t) {
    if (t.blockedOn !== null) return !1;
    for (var r = t.targetContainers; 0 < r.length; ) {
      var a = Wu(t.domEventName, t.eventSystemFlags, r[0], t.nativeEvent);
      if (a === null) {
        a = t.nativeEvent;
        var f = new a.constructor(a.type, a);
        qr = f, a.target.dispatchEvent(f), qr = null;
      } else return r = Oo(a), r !== null && Vu(r), t.blockedOn = a, !1;
      r.shift();
    }
    return !0;
  }
  function gv(t, r, a) {
    As(t) && a.delete(r);
  }
  function bk() {
    Uu = !1, ar !== null && As(ar) && (ar = null), ur !== null && As(ur) && (ur = null), lr !== null && As(lr) && (lr = null), xo.forEach(gv), So.forEach(gv);
  }
  function bo(t, r) {
    t.blockedOn === r && (t.blockedOn = null, Uu || (Uu = !0, n.unstable_scheduleCallback(n.unstable_NormalPriority, bk)));
  }
  function Co(t) {
    function r(m) {
      return bo(m, t);
    }
    if (0 < Ps.length) {
      bo(Ps[0], t);
      for (var a = 1; a < Ps.length; a++) {
        var f = Ps[a];
        f.blockedOn === t && (f.blockedOn = null);
      }
    }
    for (ar !== null && bo(ar, t), ur !== null && bo(ur, t), lr !== null && bo(lr, t), xo.forEach(r), So.forEach(r), a = 0; a < cr.length; a++) f = cr[a], f.blockedOn === t && (f.blockedOn = null);
    for (; 0 < cr.length && (a = cr[0], a.blockedOn === null); ) pv(a), a.blockedOn === null && cr.shift();
  }
  var Ri = N.ReactCurrentBatchConfig, js = !0;
  function Ck(t, r, a, f) {
    var m = Fe, _ = Ri.transition;
    Ri.transition = null;
    try {
      Fe = 1, Gu(t, r, a, f);
    } finally {
      Fe = m, Ri.transition = _;
    }
  }
  function Nk(t, r, a, f) {
    var m = Fe, _ = Ri.transition;
    Ri.transition = null;
    try {
      Fe = 4, Gu(t, r, a, f);
    } finally {
      Fe = m, Ri.transition = _;
    }
  }
  function Gu(t, r, a, f) {
    if (js) {
      var m = Wu(t, r, a, f);
      if (m === null) cl(t, r, f, qs, a), hv(t, f);
      else if (Ek(m, t, r, a, f)) f.stopPropagation();
      else if (hv(t, f), r & 4 && -1 < Sk.indexOf(t)) {
        for (; m !== null; ) {
          var _ = Oo(m);
          if (_ !== null && lv(_), _ = Wu(t, r, a, f), _ === null && cl(t, r, f, qs, a), _ === m) break;
          m = _;
        }
        m !== null && f.stopPropagation();
      } else cl(t, r, f, null, a);
    }
  }
  var qs = null;
  function Wu(t, r, a, f) {
    if (qs = null, t = nr(f), t = Yr(t), t !== null) if (r = Kt(t), r === null) t = null;
    else if (a = r.tag, a === 13) {
      if (t = Hr(r), t !== null) return t;
      t = null;
    } else if (a === 3) {
      if (r.stateNode.current.memoizedState.isDehydrated) return r.tag === 3 ? r.stateNode.containerInfo : null;
      t = null;
    } else r !== t && (t = null);
    return qs = t, null;
  }
  function mv(t) {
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
        switch (wt()) {
          case Ge:
            return 1;
          case xt:
            return 4;
          case At:
          case un:
            return 16;
          case Vr:
            return 536870912;
          default:
            return 16;
        }
      default:
        return 16;
    }
  }
  var fr = null, Yu = null, Ls = null;
  function vv() {
    if (Ls) return Ls;
    var t, r = Yu, a = r.length, f, m = "value" in fr ? fr.value : fr.textContent, _ = m.length;
    for (t = 0; t < a && r[t] === m[t]; t++) ;
    var R = a - t;
    for (f = 1; f <= R && r[a - f] === m[_ - f]; f++) ;
    return Ls = m.slice(t, 1 < f ? 1 - f : void 0);
  }
  function Os(t) {
    var r = t.keyCode;
    return "charCode" in t ? (t = t.charCode, t === 0 && r === 13 && (t = 13)) : t = r, t === 10 && (t = 13), 32 <= t || t === 13 ? t : 0;
  }
  function Ds() {
    return !0;
  }
  function yv() {
    return !1;
  }
  function Bt(t) {
    function r(a, f, m, _, R) {
      this._reactName = a, this._targetInst = m, this.type = f, this.nativeEvent = _, this.target = R, this.currentTarget = null;
      for (var L in t) t.hasOwnProperty(L) && (a = t[L], this[L] = a ? a(_) : _[L]);
      return this.isDefaultPrevented = (_.defaultPrevented != null ? _.defaultPrevented : _.returnValue === !1) ? Ds : yv, this.isPropagationStopped = yv, this;
    }
    return B(r.prototype, { preventDefault: function() {
      this.defaultPrevented = !0;
      var a = this.nativeEvent;
      a && (a.preventDefault ? a.preventDefault() : typeof a.returnValue != "unknown" && (a.returnValue = !1), this.isDefaultPrevented = Ds);
    }, stopPropagation: function() {
      var a = this.nativeEvent;
      a && (a.stopPropagation ? a.stopPropagation() : typeof a.cancelBubble != "unknown" && (a.cancelBubble = !0), this.isPropagationStopped = Ds);
    }, persist: function() {
    }, isPersistent: Ds }), r;
  }
  var Mi = { eventPhase: 0, bubbles: 0, cancelable: 0, timeStamp: function(t) {
    return t.timeStamp || Date.now();
  }, defaultPrevented: 0, isTrusted: 0 }, Xu = Bt(Mi), No = B({}, Mi, { view: 0, detail: 0 }), kk = Bt(No), Ku, Qu, ko, zs = B({}, No, { screenX: 0, screenY: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, ctrlKey: 0, shiftKey: 0, altKey: 0, metaKey: 0, getModifierState: Ju, button: 0, buttons: 0, relatedTarget: function(t) {
    return t.relatedTarget === void 0 ? t.fromElement === t.srcElement ? t.toElement : t.fromElement : t.relatedTarget;
  }, movementX: function(t) {
    return "movementX" in t ? t.movementX : (t !== ko && (ko && t.type === "mousemove" ? (Ku = t.screenX - ko.screenX, Qu = t.screenY - ko.screenY) : Qu = Ku = 0, ko = t), Ku);
  }, movementY: function(t) {
    return "movementY" in t ? t.movementY : Qu;
  } }), _v = Bt(zs), Rk = B({}, zs, { dataTransfer: 0 }), Mk = Bt(Rk), Tk = B({}, No, { relatedTarget: 0 }), Zu = Bt(Tk), Ik = B({}, Mi, { animationName: 0, elapsedTime: 0, pseudoElement: 0 }), Pk = Bt(Ik), Ak = B({}, Mi, { clipboardData: function(t) {
    return "clipboardData" in t ? t.clipboardData : window.clipboardData;
  } }), jk = Bt(Ak), qk = B({}, Mi, { data: 0 }), wv = Bt(qk), Lk = {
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
  }, Ok = {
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
  }, Dk = { Alt: "altKey", Control: "ctrlKey", Meta: "metaKey", Shift: "shiftKey" };
  function zk(t) {
    var r = this.nativeEvent;
    return r.getModifierState ? r.getModifierState(t) : (t = Dk[t]) ? !!r[t] : !1;
  }
  function Ju() {
    return zk;
  }
  var $k = B({}, No, { key: function(t) {
    if (t.key) {
      var r = Lk[t.key] || t.key;
      if (r !== "Unidentified") return r;
    }
    return t.type === "keypress" ? (t = Os(t), t === 13 ? "Enter" : String.fromCharCode(t)) : t.type === "keydown" || t.type === "keyup" ? Ok[t.keyCode] || "Unidentified" : "";
  }, code: 0, location: 0, ctrlKey: 0, shiftKey: 0, altKey: 0, metaKey: 0, repeat: 0, locale: 0, getModifierState: Ju, charCode: function(t) {
    return t.type === "keypress" ? Os(t) : 0;
  }, keyCode: function(t) {
    return t.type === "keydown" || t.type === "keyup" ? t.keyCode : 0;
  }, which: function(t) {
    return t.type === "keypress" ? Os(t) : t.type === "keydown" || t.type === "keyup" ? t.keyCode : 0;
  } }), Fk = Bt($k), Hk = B({}, zs, { pointerId: 0, width: 0, height: 0, pressure: 0, tangentialPressure: 0, tiltX: 0, tiltY: 0, twist: 0, pointerType: 0, isPrimary: 0 }), xv = Bt(Hk), Bk = B({}, No, { touches: 0, targetTouches: 0, changedTouches: 0, altKey: 0, metaKey: 0, ctrlKey: 0, shiftKey: 0, getModifierState: Ju }), Vk = Bt(Bk), Uk = B({}, Mi, { propertyName: 0, elapsedTime: 0, pseudoElement: 0 }), Gk = Bt(Uk), Wk = B({}, zs, {
    deltaX: function(t) {
      return "deltaX" in t ? t.deltaX : "wheelDeltaX" in t ? -t.wheelDeltaX : 0;
    },
    deltaY: function(t) {
      return "deltaY" in t ? t.deltaY : "wheelDeltaY" in t ? -t.wheelDeltaY : "wheelDelta" in t ? -t.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), Yk = Bt(Wk), Xk = [9, 13, 27, 32], el = c && "CompositionEvent" in window, Ro = null;
  c && "documentMode" in document && (Ro = document.documentMode);
  var Kk = c && "TextEvent" in window && !Ro, Sv = c && (!el || Ro && 8 < Ro && 11 >= Ro), Ev = " ", bv = !1;
  function Cv(t, r) {
    switch (t) {
      case "keyup":
        return Xk.indexOf(r.keyCode) !== -1;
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
  function Nv(t) {
    return t = t.detail, typeof t == "object" && "data" in t ? t.data : null;
  }
  var Ti = !1;
  function Qk(t, r) {
    switch (t) {
      case "compositionend":
        return Nv(r);
      case "keypress":
        return r.which !== 32 ? null : (bv = !0, Ev);
      case "textInput":
        return t = r.data, t === Ev && bv ? null : t;
      default:
        return null;
    }
  }
  function Zk(t, r) {
    if (Ti) return t === "compositionend" || !el && Cv(t, r) ? (t = vv(), Ls = Yu = fr = null, Ti = !1, t) : null;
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
        return Sv && r.locale !== "ko" ? null : r.data;
      default:
        return null;
    }
  }
  var Jk = { color: !0, date: !0, datetime: !0, "datetime-local": !0, email: !0, month: !0, number: !0, password: !0, range: !0, search: !0, tel: !0, text: !0, time: !0, url: !0, week: !0 };
  function kv(t) {
    var r = t && t.nodeName && t.nodeName.toLowerCase();
    return r === "input" ? !!Jk[t.type] : r === "textarea";
  }
  function Rv(t, r, a, f) {
    Ln(f), r = Vs(r, "onChange"), 0 < r.length && (a = new Xu("onChange", "change", null, a, f), t.push({ event: a, listeners: r }));
  }
  var Mo = null, To = null;
  function e2(t) {
    Gv(t, 0);
  }
  function $s(t) {
    var r = qi(t);
    if (ve(r)) return t;
  }
  function t2(t, r) {
    if (t === "change") return r;
  }
  var Mv = !1;
  if (c) {
    var tl;
    if (c) {
      var nl = "oninput" in document;
      if (!nl) {
        var Tv = document.createElement("div");
        Tv.setAttribute("oninput", "return;"), nl = typeof Tv.oninput == "function";
      }
      tl = nl;
    } else tl = !1;
    Mv = tl && (!document.documentMode || 9 < document.documentMode);
  }
  function Iv() {
    Mo && (Mo.detachEvent("onpropertychange", Pv), To = Mo = null);
  }
  function Pv(t) {
    if (t.propertyName === "value" && $s(To)) {
      var r = [];
      Rv(r, To, t, nr(t)), Dr(e2, r);
    }
  }
  function n2(t, r, a) {
    t === "focusin" ? (Iv(), Mo = r, To = a, Mo.attachEvent("onpropertychange", Pv)) : t === "focusout" && Iv();
  }
  function r2(t) {
    if (t === "selectionchange" || t === "keyup" || t === "keydown") return $s(To);
  }
  function i2(t, r) {
    if (t === "click") return $s(r);
  }
  function o2(t, r) {
    if (t === "input" || t === "change") return $s(r);
  }
  function s2(t, r) {
    return t === r && (t !== 0 || 1 / t === 1 / r) || t !== t && r !== r;
  }
  var ln = typeof Object.is == "function" ? Object.is : s2;
  function Io(t, r) {
    if (ln(t, r)) return !0;
    if (typeof t != "object" || t === null || typeof r != "object" || r === null) return !1;
    var a = Object.keys(t), f = Object.keys(r);
    if (a.length !== f.length) return !1;
    for (f = 0; f < a.length; f++) {
      var m = a[f];
      if (!d.call(r, m) || !ln(t[m], r[m])) return !1;
    }
    return !0;
  }
  function Av(t) {
    for (; t && t.firstChild; ) t = t.firstChild;
    return t;
  }
  function jv(t, r) {
    var a = Av(t);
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
      a = Av(a);
    }
  }
  function qv(t, r) {
    return t && r ? t === r ? !0 : t && t.nodeType === 3 ? !1 : r && r.nodeType === 3 ? qv(t, r.parentNode) : "contains" in t ? t.contains(r) : t.compareDocumentPosition ? !!(t.compareDocumentPosition(r) & 16) : !1 : !1;
  }
  function Lv() {
    for (var t = window, r = ae(); r instanceof t.HTMLIFrameElement; ) {
      try {
        var a = typeof r.contentWindow.location.href == "string";
      } catch {
        a = !1;
      }
      if (a) t = r.contentWindow;
      else break;
      r = ae(t.document);
    }
    return r;
  }
  function rl(t) {
    var r = t && t.nodeName && t.nodeName.toLowerCase();
    return r && (r === "input" && (t.type === "text" || t.type === "search" || t.type === "tel" || t.type === "url" || t.type === "password") || r === "textarea" || t.contentEditable === "true");
  }
  function a2(t) {
    var r = Lv(), a = t.focusedElem, f = t.selectionRange;
    if (r !== a && a && a.ownerDocument && qv(a.ownerDocument.documentElement, a)) {
      if (f !== null && rl(a)) {
        if (r = f.start, t = f.end, t === void 0 && (t = r), "selectionStart" in a) a.selectionStart = r, a.selectionEnd = Math.min(t, a.value.length);
        else if (t = (r = a.ownerDocument || document) && r.defaultView || window, t.getSelection) {
          t = t.getSelection();
          var m = a.textContent.length, _ = Math.min(f.start, m);
          f = f.end === void 0 ? _ : Math.min(f.end, m), !t.extend && _ > f && (m = f, f = _, _ = m), m = jv(a, _);
          var R = jv(
            a,
            f
          );
          m && R && (t.rangeCount !== 1 || t.anchorNode !== m.node || t.anchorOffset !== m.offset || t.focusNode !== R.node || t.focusOffset !== R.offset) && (r = r.createRange(), r.setStart(m.node, m.offset), t.removeAllRanges(), _ > f ? (t.addRange(r), t.extend(R.node, R.offset)) : (r.setEnd(R.node, R.offset), t.addRange(r)));
        }
      }
      for (r = [], t = a; t = t.parentNode; ) t.nodeType === 1 && r.push({ element: t, left: t.scrollLeft, top: t.scrollTop });
      for (typeof a.focus == "function" && a.focus(), a = 0; a < r.length; a++) t = r[a], t.element.scrollLeft = t.left, t.element.scrollTop = t.top;
    }
  }
  var u2 = c && "documentMode" in document && 11 >= document.documentMode, Ii = null, il = null, Po = null, ol = !1;
  function Ov(t, r, a) {
    var f = a.window === a ? a.document : a.nodeType === 9 ? a : a.ownerDocument;
    ol || Ii == null || Ii !== ae(f) || (f = Ii, "selectionStart" in f && rl(f) ? f = { start: f.selectionStart, end: f.selectionEnd } : (f = (f.ownerDocument && f.ownerDocument.defaultView || window).getSelection(), f = { anchorNode: f.anchorNode, anchorOffset: f.anchorOffset, focusNode: f.focusNode, focusOffset: f.focusOffset }), Po && Io(Po, f) || (Po = f, f = Vs(il, "onSelect"), 0 < f.length && (r = new Xu("onSelect", "select", null, r, a), t.push({ event: r, listeners: f }), r.target = Ii)));
  }
  function Fs(t, r) {
    var a = {};
    return a[t.toLowerCase()] = r.toLowerCase(), a["Webkit" + t] = "webkit" + r, a["Moz" + t] = "moz" + r, a;
  }
  var Pi = { animationend: Fs("Animation", "AnimationEnd"), animationiteration: Fs("Animation", "AnimationIteration"), animationstart: Fs("Animation", "AnimationStart"), transitionend: Fs("Transition", "TransitionEnd") }, sl = {}, Dv = {};
  c && (Dv = document.createElement("div").style, "AnimationEvent" in window || (delete Pi.animationend.animation, delete Pi.animationiteration.animation, delete Pi.animationstart.animation), "TransitionEvent" in window || delete Pi.transitionend.transition);
  function Hs(t) {
    if (sl[t]) return sl[t];
    if (!Pi[t]) return t;
    var r = Pi[t], a;
    for (a in r) if (r.hasOwnProperty(a) && a in Dv) return sl[t] = r[a];
    return t;
  }
  var zv = Hs("animationend"), $v = Hs("animationiteration"), Fv = Hs("animationstart"), Hv = Hs("transitionend"), Bv = /* @__PURE__ */ new Map(), Vv = "abort auxClick cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(" ");
  function dr(t, r) {
    Bv.set(t, r), u(r, [t]);
  }
  for (var al = 0; al < Vv.length; al++) {
    var ul = Vv[al], l2 = ul.toLowerCase(), c2 = ul[0].toUpperCase() + ul.slice(1);
    dr(l2, "on" + c2);
  }
  dr(zv, "onAnimationEnd"), dr($v, "onAnimationIteration"), dr(Fv, "onAnimationStart"), dr("dblclick", "onDoubleClick"), dr("focusin", "onFocus"), dr("focusout", "onBlur"), dr(Hv, "onTransitionEnd"), l("onMouseEnter", ["mouseout", "mouseover"]), l("onMouseLeave", ["mouseout", "mouseover"]), l("onPointerEnter", ["pointerout", "pointerover"]), l("onPointerLeave", ["pointerout", "pointerover"]), u("onChange", "change click focusin focusout input keydown keyup selectionchange".split(" ")), u("onSelect", "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(" ")), u("onBeforeInput", ["compositionend", "keypress", "textInput", "paste"]), u("onCompositionEnd", "compositionend focusout keydown keypress keyup mousedown".split(" ")), u("onCompositionStart", "compositionstart focusout keydown keypress keyup mousedown".split(" ")), u("onCompositionUpdate", "compositionupdate focusout keydown keypress keyup mousedown".split(" "));
  var Ao = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), f2 = new Set("cancel close invalid load scroll toggle".split(" ").concat(Ao));
  function Uv(t, r, a) {
    var f = t.type || "unknown-event";
    t.currentTarget = a, yo(f, r, void 0, t), t.currentTarget = null;
  }
  function Gv(t, r) {
    r = (r & 4) !== 0;
    for (var a = 0; a < t.length; a++) {
      var f = t[a], m = f.event;
      f = f.listeners;
      e: {
        var _ = void 0;
        if (r) for (var R = f.length - 1; 0 <= R; R--) {
          var L = f[R], G = L.instance, oe = L.currentTarget;
          if (L = L.listener, G !== _ && m.isPropagationStopped()) break e;
          Uv(m, L, oe), _ = G;
        }
        else for (R = 0; R < f.length; R++) {
          if (L = f[R], G = L.instance, oe = L.currentTarget, L = L.listener, G !== _ && m.isPropagationStopped()) break e;
          Uv(m, L, oe), _ = G;
        }
      }
    }
    if (or) throw t = Fr, or = !1, Fr = null, t;
  }
  function We(t, r) {
    var a = r[ml];
    a === void 0 && (a = r[ml] = /* @__PURE__ */ new Set());
    var f = t + "__bubble";
    a.has(f) || (Wv(r, t, 2, !1), a.add(f));
  }
  function ll(t, r, a) {
    var f = 0;
    r && (f |= 4), Wv(a, t, f, r);
  }
  var Bs = "_reactListening" + Math.random().toString(36).slice(2);
  function jo(t) {
    if (!t[Bs]) {
      t[Bs] = !0, o.forEach(function(a) {
        a !== "selectionchange" && (f2.has(a) || ll(a, !1, t), ll(a, !0, t));
      });
      var r = t.nodeType === 9 ? t : t.ownerDocument;
      r === null || r[Bs] || (r[Bs] = !0, ll("selectionchange", !1, r));
    }
  }
  function Wv(t, r, a, f) {
    switch (mv(r)) {
      case 1:
        var m = Ck;
        break;
      case 4:
        m = Nk;
        break;
      default:
        m = Gu;
    }
    a = m.bind(null, r, a, t), m = void 0, !zr || r !== "touchstart" && r !== "touchmove" && r !== "wheel" || (m = !0), f ? m !== void 0 ? t.addEventListener(r, a, { capture: !0, passive: m }) : t.addEventListener(r, a, !0) : m !== void 0 ? t.addEventListener(r, a, { passive: m }) : t.addEventListener(r, a, !1);
  }
  function cl(t, r, a, f, m) {
    var _ = f;
    if ((r & 1) === 0 && (r & 2) === 0 && f !== null) e: for (; ; ) {
      if (f === null) return;
      var R = f.tag;
      if (R === 3 || R === 4) {
        var L = f.stateNode.containerInfo;
        if (L === m || L.nodeType === 8 && L.parentNode === m) break;
        if (R === 4) for (R = f.return; R !== null; ) {
          var G = R.tag;
          if ((G === 3 || G === 4) && (G = R.stateNode.containerInfo, G === m || G.nodeType === 8 && G.parentNode === m)) return;
          R = R.return;
        }
        for (; L !== null; ) {
          if (R = Yr(L), R === null) return;
          if (G = R.tag, G === 5 || G === 6) {
            f = _ = R;
            continue e;
          }
          L = L.parentNode;
        }
      }
      f = f.return;
    }
    Dr(function() {
      var oe = _, fe = nr(a), he = [];
      e: {
        var le = Bv.get(t);
        if (le !== void 0) {
          var we = Xu, Ee = t;
          switch (t) {
            case "keypress":
              if (Os(a) === 0) break e;
            case "keydown":
            case "keyup":
              we = Fk;
              break;
            case "focusin":
              Ee = "focus", we = Zu;
              break;
            case "focusout":
              Ee = "blur", we = Zu;
              break;
            case "beforeblur":
            case "afterblur":
              we = Zu;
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
              we = _v;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              we = Mk;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              we = Vk;
              break;
            case zv:
            case $v:
            case Fv:
              we = Pk;
              break;
            case Hv:
              we = Gk;
              break;
            case "scroll":
              we = kk;
              break;
            case "wheel":
              we = Yk;
              break;
            case "copy":
            case "cut":
            case "paste":
              we = jk;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              we = xv;
          }
          var be = (r & 4) !== 0, st = !be && t === "scroll", ee = be ? le !== null ? le + "Capture" : null : le;
          be = [];
          for (var K = oe, ie; K !== null; ) {
            ie = K;
            var pe = ie.stateNode;
            if (ie.tag === 5 && pe !== null && (ie = pe, ee !== null && (pe = On(K, ee), pe != null && be.push(qo(K, pe, ie)))), st) break;
            K = K.return;
          }
          0 < be.length && (le = new we(le, Ee, null, a, fe), he.push({ event: le, listeners: be }));
        }
      }
      if ((r & 7) === 0) {
        e: {
          if (le = t === "mouseover" || t === "pointerover", we = t === "mouseout" || t === "pointerout", le && a !== qr && (Ee = a.relatedTarget || a.fromElement) && (Yr(Ee) || Ee[$n])) break e;
          if ((we || le) && (le = fe.window === fe ? fe : (le = fe.ownerDocument) ? le.defaultView || le.parentWindow : window, we ? (Ee = a.relatedTarget || a.toElement, we = oe, Ee = Ee ? Yr(Ee) : null, Ee !== null && (st = Kt(Ee), Ee !== st || Ee.tag !== 5 && Ee.tag !== 6) && (Ee = null)) : (we = null, Ee = oe), we !== Ee)) {
            if (be = _v, pe = "onMouseLeave", ee = "onMouseEnter", K = "mouse", (t === "pointerout" || t === "pointerover") && (be = xv, pe = "onPointerLeave", ee = "onPointerEnter", K = "pointer"), st = we == null ? le : qi(we), ie = Ee == null ? le : qi(Ee), le = new be(pe, K + "leave", we, a, fe), le.target = st, le.relatedTarget = ie, pe = null, Yr(fe) === oe && (be = new be(ee, K + "enter", Ee, a, fe), be.target = ie, be.relatedTarget = st, pe = be), st = pe, we && Ee) t: {
              for (be = we, ee = Ee, K = 0, ie = be; ie; ie = Ai(ie)) K++;
              for (ie = 0, pe = ee; pe; pe = Ai(pe)) ie++;
              for (; 0 < K - ie; ) be = Ai(be), K--;
              for (; 0 < ie - K; ) ee = Ai(ee), ie--;
              for (; K--; ) {
                if (be === ee || ee !== null && be === ee.alternate) break t;
                be = Ai(be), ee = Ai(ee);
              }
              be = null;
            }
            else be = null;
            we !== null && Yv(he, le, we, be, !1), Ee !== null && st !== null && Yv(he, st, Ee, be, !0);
          }
        }
        e: {
          if (le = oe ? qi(oe) : window, we = le.nodeName && le.nodeName.toLowerCase(), we === "select" || we === "input" && le.type === "file") var Ce = t2;
          else if (kv(le)) if (Mv) Ce = o2;
          else {
            Ce = r2;
            var ke = n2;
          }
          else (we = le.nodeName) && we.toLowerCase() === "input" && (le.type === "checkbox" || le.type === "radio") && (Ce = i2);
          if (Ce && (Ce = Ce(t, oe))) {
            Rv(he, Ce, a, fe);
            break e;
          }
          ke && ke(t, le, oe), t === "focusout" && (ke = le._wrapperState) && ke.controlled && le.type === "number" && je(le, "number", le.value);
        }
        switch (ke = oe ? qi(oe) : window, t) {
          case "focusin":
            (kv(ke) || ke.contentEditable === "true") && (Ii = ke, il = oe, Po = null);
            break;
          case "focusout":
            Po = il = Ii = null;
            break;
          case "mousedown":
            ol = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            ol = !1, Ov(he, a, fe);
            break;
          case "selectionchange":
            if (u2) break;
          case "keydown":
          case "keyup":
            Ov(he, a, fe);
        }
        var Re;
        if (el) e: {
          switch (t) {
            case "compositionstart":
              var Ie = "onCompositionStart";
              break e;
            case "compositionend":
              Ie = "onCompositionEnd";
              break e;
            case "compositionupdate":
              Ie = "onCompositionUpdate";
              break e;
          }
          Ie = void 0;
        }
        else Ti ? Cv(t, a) && (Ie = "onCompositionEnd") : t === "keydown" && a.keyCode === 229 && (Ie = "onCompositionStart");
        Ie && (Sv && a.locale !== "ko" && (Ti || Ie !== "onCompositionStart" ? Ie === "onCompositionEnd" && Ti && (Re = vv()) : (fr = fe, Yu = "value" in fr ? fr.value : fr.textContent, Ti = !0)), ke = Vs(oe, Ie), 0 < ke.length && (Ie = new wv(Ie, t, null, a, fe), he.push({ event: Ie, listeners: ke }), Re ? Ie.data = Re : (Re = Nv(a), Re !== null && (Ie.data = Re)))), (Re = Kk ? Qk(t, a) : Zk(t, a)) && (oe = Vs(oe, "onBeforeInput"), 0 < oe.length && (fe = new wv("onBeforeInput", "beforeinput", null, a, fe), he.push({ event: fe, listeners: oe }), fe.data = Re));
      }
      Gv(he, r);
    });
  }
  function qo(t, r, a) {
    return { instance: t, listener: r, currentTarget: a };
  }
  function Vs(t, r) {
    for (var a = r + "Capture", f = []; t !== null; ) {
      var m = t, _ = m.stateNode;
      m.tag === 5 && _ !== null && (m = _, _ = On(t, a), _ != null && f.unshift(qo(t, _, m)), _ = On(t, r), _ != null && f.push(qo(t, _, m))), t = t.return;
    }
    return f;
  }
  function Ai(t) {
    if (t === null) return null;
    do
      t = t.return;
    while (t && t.tag !== 5);
    return t || null;
  }
  function Yv(t, r, a, f, m) {
    for (var _ = r._reactName, R = []; a !== null && a !== f; ) {
      var L = a, G = L.alternate, oe = L.stateNode;
      if (G !== null && G === f) break;
      L.tag === 5 && oe !== null && (L = oe, m ? (G = On(a, _), G != null && R.unshift(qo(a, G, L))) : m || (G = On(a, _), G != null && R.push(qo(a, G, L)))), a = a.return;
    }
    R.length !== 0 && t.push({ event: r, listeners: R });
  }
  var d2 = /\r\n?/g, h2 = /\u0000|\uFFFD/g;
  function Xv(t) {
    return (typeof t == "string" ? t : "" + t).replace(d2, `
`).replace(h2, "");
  }
  function Us(t, r, a) {
    if (r = Xv(r), Xv(t) !== r && a) throw Error(i(425));
  }
  function Gs() {
  }
  var fl = null, dl = null;
  function hl(t, r) {
    return t === "textarea" || t === "noscript" || typeof r.children == "string" || typeof r.children == "number" || typeof r.dangerouslySetInnerHTML == "object" && r.dangerouslySetInnerHTML !== null && r.dangerouslySetInnerHTML.__html != null;
  }
  var pl = typeof setTimeout == "function" ? setTimeout : void 0, p2 = typeof clearTimeout == "function" ? clearTimeout : void 0, Kv = typeof Promise == "function" ? Promise : void 0, g2 = typeof queueMicrotask == "function" ? queueMicrotask : typeof Kv < "u" ? function(t) {
    return Kv.resolve(null).then(t).catch(m2);
  } : pl;
  function m2(t) {
    setTimeout(function() {
      throw t;
    });
  }
  function gl(t, r) {
    var a = r, f = 0;
    do {
      var m = a.nextSibling;
      if (t.removeChild(a), m && m.nodeType === 8) if (a = m.data, a === "/$") {
        if (f === 0) {
          t.removeChild(m), Co(r);
          return;
        }
        f--;
      } else a !== "$" && a !== "$?" && a !== "$!" || f++;
      a = m;
    } while (a);
    Co(r);
  }
  function hr(t) {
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
  function Qv(t) {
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
  var ji = Math.random().toString(36).slice(2), Cn = "__reactFiber$" + ji, Lo = "__reactProps$" + ji, $n = "__reactContainer$" + ji, ml = "__reactEvents$" + ji, v2 = "__reactListeners$" + ji, y2 = "__reactHandles$" + ji;
  function Yr(t) {
    var r = t[Cn];
    if (r) return r;
    for (var a = t.parentNode; a; ) {
      if (r = a[$n] || a[Cn]) {
        if (a = r.alternate, r.child !== null || a !== null && a.child !== null) for (t = Qv(t); t !== null; ) {
          if (a = t[Cn]) return a;
          t = Qv(t);
        }
        return r;
      }
      t = a, a = t.parentNode;
    }
    return null;
  }
  function Oo(t) {
    return t = t[Cn] || t[$n], !t || t.tag !== 5 && t.tag !== 6 && t.tag !== 13 && t.tag !== 3 ? null : t;
  }
  function qi(t) {
    if (t.tag === 5 || t.tag === 6) return t.stateNode;
    throw Error(i(33));
  }
  function Ws(t) {
    return t[Lo] || null;
  }
  var vl = [], Li = -1;
  function pr(t) {
    return { current: t };
  }
  function Ye(t) {
    0 > Li || (t.current = vl[Li], vl[Li] = null, Li--);
  }
  function Ue(t, r) {
    Li++, vl[Li] = t.current, t.current = r;
  }
  var gr = {}, bt = pr(gr), jt = pr(!1), Xr = gr;
  function Oi(t, r) {
    var a = t.type.contextTypes;
    if (!a) return gr;
    var f = t.stateNode;
    if (f && f.__reactInternalMemoizedUnmaskedChildContext === r) return f.__reactInternalMemoizedMaskedChildContext;
    var m = {}, _;
    for (_ in a) m[_] = r[_];
    return f && (t = t.stateNode, t.__reactInternalMemoizedUnmaskedChildContext = r, t.__reactInternalMemoizedMaskedChildContext = m), m;
  }
  function qt(t) {
    return t = t.childContextTypes, t != null;
  }
  function Ys() {
    Ye(jt), Ye(bt);
  }
  function Zv(t, r, a) {
    if (bt.current !== gr) throw Error(i(168));
    Ue(bt, r), Ue(jt, a);
  }
  function Jv(t, r, a) {
    var f = t.stateNode;
    if (r = r.childContextTypes, typeof f.getChildContext != "function") return a;
    f = f.getChildContext();
    for (var m in f) if (!(m in r)) throw Error(i(108, ne(t) || "Unknown", m));
    return B({}, a, f);
  }
  function Xs(t) {
    return t = (t = t.stateNode) && t.__reactInternalMemoizedMergedChildContext || gr, Xr = bt.current, Ue(bt, t), Ue(jt, jt.current), !0;
  }
  function ey(t, r, a) {
    var f = t.stateNode;
    if (!f) throw Error(i(169));
    a ? (t = Jv(t, r, Xr), f.__reactInternalMemoizedMergedChildContext = t, Ye(jt), Ye(bt), Ue(bt, t)) : Ye(jt), Ue(jt, a);
  }
  var Fn = null, Ks = !1, yl = !1;
  function ty(t) {
    Fn === null ? Fn = [t] : Fn.push(t);
  }
  function _2(t) {
    Ks = !0, ty(t);
  }
  function mr() {
    if (!yl && Fn !== null) {
      yl = !0;
      var t = 0, r = Fe;
      try {
        var a = Fn;
        for (Fe = 1; t < a.length; t++) {
          var f = a[t];
          do
            f = f(!0);
          while (f !== null);
        }
        Fn = null, Ks = !1;
      } catch (m) {
        throw Fn !== null && (Fn = Fn.slice(t + 1)), Ei(Ge, mr), m;
      } finally {
        Fe = r, yl = !1;
      }
    }
    return null;
  }
  var Di = [], zi = 0, Qs = null, Zs = 0, Qt = [], Zt = 0, Kr = null, Hn = 1, Bn = "";
  function Qr(t, r) {
    Di[zi++] = Zs, Di[zi++] = Qs, Qs = t, Zs = r;
  }
  function ny(t, r, a) {
    Qt[Zt++] = Hn, Qt[Zt++] = Bn, Qt[Zt++] = Kr, Kr = t;
    var f = Hn;
    t = Bn;
    var m = 32 - Ht(f) - 1;
    f &= ~(1 << m), a += 1;
    var _ = 32 - Ht(r) + m;
    if (30 < _) {
      var R = m - m % 5;
      _ = (f & (1 << R) - 1).toString(32), f >>= R, m -= R, Hn = 1 << 32 - Ht(r) + m | a << m | f, Bn = _ + t;
    } else Hn = 1 << _ | a << m | f, Bn = t;
  }
  function _l(t) {
    t.return !== null && (Qr(t, 1), ny(t, 1, 0));
  }
  function wl(t) {
    for (; t === Qs; ) Qs = Di[--zi], Di[zi] = null, Zs = Di[--zi], Di[zi] = null;
    for (; t === Kr; ) Kr = Qt[--Zt], Qt[Zt] = null, Bn = Qt[--Zt], Qt[Zt] = null, Hn = Qt[--Zt], Qt[Zt] = null;
  }
  var Vt = null, Ut = null, Ze = !1, cn = null;
  function ry(t, r) {
    var a = nn(5, null, null, 0);
    a.elementType = "DELETED", a.stateNode = r, a.return = t, r = t.deletions, r === null ? (t.deletions = [a], t.flags |= 16) : r.push(a);
  }
  function iy(t, r) {
    switch (t.tag) {
      case 5:
        var a = t.type;
        return r = r.nodeType !== 1 || a.toLowerCase() !== r.nodeName.toLowerCase() ? null : r, r !== null ? (t.stateNode = r, Vt = t, Ut = hr(r.firstChild), !0) : !1;
      case 6:
        return r = t.pendingProps === "" || r.nodeType !== 3 ? null : r, r !== null ? (t.stateNode = r, Vt = t, Ut = null, !0) : !1;
      case 13:
        return r = r.nodeType !== 8 ? null : r, r !== null ? (a = Kr !== null ? { id: Hn, overflow: Bn } : null, t.memoizedState = { dehydrated: r, treeContext: a, retryLane: 1073741824 }, a = nn(18, null, null, 0), a.stateNode = r, a.return = t, t.child = a, Vt = t, Ut = null, !0) : !1;
      default:
        return !1;
    }
  }
  function xl(t) {
    return (t.mode & 1) !== 0 && (t.flags & 128) === 0;
  }
  function Sl(t) {
    if (Ze) {
      var r = Ut;
      if (r) {
        var a = r;
        if (!iy(t, r)) {
          if (xl(t)) throw Error(i(418));
          r = hr(a.nextSibling);
          var f = Vt;
          r && iy(t, r) ? ry(f, a) : (t.flags = t.flags & -4097 | 2, Ze = !1, Vt = t);
        }
      } else {
        if (xl(t)) throw Error(i(418));
        t.flags = t.flags & -4097 | 2, Ze = !1, Vt = t;
      }
    }
  }
  function oy(t) {
    for (t = t.return; t !== null && t.tag !== 5 && t.tag !== 3 && t.tag !== 13; ) t = t.return;
    Vt = t;
  }
  function Js(t) {
    if (t !== Vt) return !1;
    if (!Ze) return oy(t), Ze = !0, !1;
    var r;
    if ((r = t.tag !== 3) && !(r = t.tag !== 5) && (r = t.type, r = r !== "head" && r !== "body" && !hl(t.type, t.memoizedProps)), r && (r = Ut)) {
      if (xl(t)) throw sy(), Error(i(418));
      for (; r; ) ry(t, r), r = hr(r.nextSibling);
    }
    if (oy(t), t.tag === 13) {
      if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(i(317));
      e: {
        for (t = t.nextSibling, r = 0; t; ) {
          if (t.nodeType === 8) {
            var a = t.data;
            if (a === "/$") {
              if (r === 0) {
                Ut = hr(t.nextSibling);
                break e;
              }
              r--;
            } else a !== "$" && a !== "$!" && a !== "$?" || r++;
          }
          t = t.nextSibling;
        }
        Ut = null;
      }
    } else Ut = Vt ? hr(t.stateNode.nextSibling) : null;
    return !0;
  }
  function sy() {
    for (var t = Ut; t; ) t = hr(t.nextSibling);
  }
  function $i() {
    Ut = Vt = null, Ze = !1;
  }
  function El(t) {
    cn === null ? cn = [t] : cn.push(t);
  }
  var w2 = N.ReactCurrentBatchConfig;
  function Do(t, r, a) {
    if (t = a.ref, t !== null && typeof t != "function" && typeof t != "object") {
      if (a._owner) {
        if (a = a._owner, a) {
          if (a.tag !== 1) throw Error(i(309));
          var f = a.stateNode;
        }
        if (!f) throw Error(i(147, t));
        var m = f, _ = "" + t;
        return r !== null && r.ref !== null && typeof r.ref == "function" && r.ref._stringRef === _ ? r.ref : (r = function(R) {
          var L = m.refs;
          R === null ? delete L[_] : L[_] = R;
        }, r._stringRef = _, r);
      }
      if (typeof t != "string") throw Error(i(284));
      if (!a._owner) throw Error(i(290, t));
    }
    return t;
  }
  function ea(t, r) {
    throw t = Object.prototype.toString.call(r), Error(i(31, t === "[object Object]" ? "object with keys {" + Object.keys(r).join(", ") + "}" : t));
  }
  function ay(t) {
    var r = t._init;
    return r(t._payload);
  }
  function uy(t) {
    function r(ee, K) {
      if (t) {
        var ie = ee.deletions;
        ie === null ? (ee.deletions = [K], ee.flags |= 16) : ie.push(K);
      }
    }
    function a(ee, K) {
      if (!t) return null;
      for (; K !== null; ) r(ee, K), K = K.sibling;
      return null;
    }
    function f(ee, K) {
      for (ee = /* @__PURE__ */ new Map(); K !== null; ) K.key !== null ? ee.set(K.key, K) : ee.set(K.index, K), K = K.sibling;
      return ee;
    }
    function m(ee, K) {
      return ee = br(ee, K), ee.index = 0, ee.sibling = null, ee;
    }
    function _(ee, K, ie) {
      return ee.index = ie, t ? (ie = ee.alternate, ie !== null ? (ie = ie.index, ie < K ? (ee.flags |= 2, K) : ie) : (ee.flags |= 2, K)) : (ee.flags |= 1048576, K);
    }
    function R(ee) {
      return t && ee.alternate === null && (ee.flags |= 2), ee;
    }
    function L(ee, K, ie, pe) {
      return K === null || K.tag !== 6 ? (K = pc(ie, ee.mode, pe), K.return = ee, K) : (K = m(K, ie), K.return = ee, K);
    }
    function G(ee, K, ie, pe) {
      var Ce = ie.type;
      return Ce === P ? fe(ee, K, ie.props.children, pe, ie.key) : K !== null && (K.elementType === Ce || typeof Ce == "object" && Ce !== null && Ce.$$typeof === Y && ay(Ce) === K.type) ? (pe = m(K, ie.props), pe.ref = Do(ee, K, ie), pe.return = ee, pe) : (pe = ba(ie.type, ie.key, ie.props, null, ee.mode, pe), pe.ref = Do(ee, K, ie), pe.return = ee, pe);
    }
    function oe(ee, K, ie, pe) {
      return K === null || K.tag !== 4 || K.stateNode.containerInfo !== ie.containerInfo || K.stateNode.implementation !== ie.implementation ? (K = gc(ie, ee.mode, pe), K.return = ee, K) : (K = m(K, ie.children || []), K.return = ee, K);
    }
    function fe(ee, K, ie, pe, Ce) {
      return K === null || K.tag !== 7 ? (K = oi(ie, ee.mode, pe, Ce), K.return = ee, K) : (K = m(K, ie), K.return = ee, K);
    }
    function he(ee, K, ie) {
      if (typeof K == "string" && K !== "" || typeof K == "number") return K = pc("" + K, ee.mode, ie), K.return = ee, K;
      if (typeof K == "object" && K !== null) {
        switch (K.$$typeof) {
          case I:
            return ie = ba(K.type, K.key, K.props, null, ee.mode, ie), ie.ref = Do(ee, null, K), ie.return = ee, ie;
          case M:
            return K = gc(K, ee.mode, ie), K.return = ee, K;
          case Y:
            var pe = K._init;
            return he(ee, pe(K._payload), ie);
        }
        if (He(K) || z(K)) return K = oi(K, ee.mode, ie, null), K.return = ee, K;
        ea(ee, K);
      }
      return null;
    }
    function le(ee, K, ie, pe) {
      var Ce = K !== null ? K.key : null;
      if (typeof ie == "string" && ie !== "" || typeof ie == "number") return Ce !== null ? null : L(ee, K, "" + ie, pe);
      if (typeof ie == "object" && ie !== null) {
        switch (ie.$$typeof) {
          case I:
            return ie.key === Ce ? G(ee, K, ie, pe) : null;
          case M:
            return ie.key === Ce ? oe(ee, K, ie, pe) : null;
          case Y:
            return Ce = ie._init, le(
              ee,
              K,
              Ce(ie._payload),
              pe
            );
        }
        if (He(ie) || z(ie)) return Ce !== null ? null : fe(ee, K, ie, pe, null);
        ea(ee, ie);
      }
      return null;
    }
    function we(ee, K, ie, pe, Ce) {
      if (typeof pe == "string" && pe !== "" || typeof pe == "number") return ee = ee.get(ie) || null, L(K, ee, "" + pe, Ce);
      if (typeof pe == "object" && pe !== null) {
        switch (pe.$$typeof) {
          case I:
            return ee = ee.get(pe.key === null ? ie : pe.key) || null, G(K, ee, pe, Ce);
          case M:
            return ee = ee.get(pe.key === null ? ie : pe.key) || null, oe(K, ee, pe, Ce);
          case Y:
            var ke = pe._init;
            return we(ee, K, ie, ke(pe._payload), Ce);
        }
        if (He(pe) || z(pe)) return ee = ee.get(ie) || null, fe(K, ee, pe, Ce, null);
        ea(K, pe);
      }
      return null;
    }
    function Ee(ee, K, ie, pe) {
      for (var Ce = null, ke = null, Re = K, Ie = K = 0, yt = null; Re !== null && Ie < ie.length; Ie++) {
        Re.index > Ie ? (yt = Re, Re = null) : yt = Re.sibling;
        var $e = le(ee, Re, ie[Ie], pe);
        if ($e === null) {
          Re === null && (Re = yt);
          break;
        }
        t && Re && $e.alternate === null && r(ee, Re), K = _($e, K, Ie), ke === null ? Ce = $e : ke.sibling = $e, ke = $e, Re = yt;
      }
      if (Ie === ie.length) return a(ee, Re), Ze && Qr(ee, Ie), Ce;
      if (Re === null) {
        for (; Ie < ie.length; Ie++) Re = he(ee, ie[Ie], pe), Re !== null && (K = _(Re, K, Ie), ke === null ? Ce = Re : ke.sibling = Re, ke = Re);
        return Ze && Qr(ee, Ie), Ce;
      }
      for (Re = f(ee, Re); Ie < ie.length; Ie++) yt = we(Re, ee, Ie, ie[Ie], pe), yt !== null && (t && yt.alternate !== null && Re.delete(yt.key === null ? Ie : yt.key), K = _(yt, K, Ie), ke === null ? Ce = yt : ke.sibling = yt, ke = yt);
      return t && Re.forEach(function(Cr) {
        return r(ee, Cr);
      }), Ze && Qr(ee, Ie), Ce;
    }
    function be(ee, K, ie, pe) {
      var Ce = z(ie);
      if (typeof Ce != "function") throw Error(i(150));
      if (ie = Ce.call(ie), ie == null) throw Error(i(151));
      for (var ke = Ce = null, Re = K, Ie = K = 0, yt = null, $e = ie.next(); Re !== null && !$e.done; Ie++, $e = ie.next()) {
        Re.index > Ie ? (yt = Re, Re = null) : yt = Re.sibling;
        var Cr = le(ee, Re, $e.value, pe);
        if (Cr === null) {
          Re === null && (Re = yt);
          break;
        }
        t && Re && Cr.alternate === null && r(ee, Re), K = _(Cr, K, Ie), ke === null ? Ce = Cr : ke.sibling = Cr, ke = Cr, Re = yt;
      }
      if ($e.done) return a(
        ee,
        Re
      ), Ze && Qr(ee, Ie), Ce;
      if (Re === null) {
        for (; !$e.done; Ie++, $e = ie.next()) $e = he(ee, $e.value, pe), $e !== null && (K = _($e, K, Ie), ke === null ? Ce = $e : ke.sibling = $e, ke = $e);
        return Ze && Qr(ee, Ie), Ce;
      }
      for (Re = f(ee, Re); !$e.done; Ie++, $e = ie.next()) $e = we(Re, ee, Ie, $e.value, pe), $e !== null && (t && $e.alternate !== null && Re.delete($e.key === null ? Ie : $e.key), K = _($e, K, Ie), ke === null ? Ce = $e : ke.sibling = $e, ke = $e);
      return t && Re.forEach(function(J2) {
        return r(ee, J2);
      }), Ze && Qr(ee, Ie), Ce;
    }
    function st(ee, K, ie, pe) {
      if (typeof ie == "object" && ie !== null && ie.type === P && ie.key === null && (ie = ie.props.children), typeof ie == "object" && ie !== null) {
        switch (ie.$$typeof) {
          case I:
            e: {
              for (var Ce = ie.key, ke = K; ke !== null; ) {
                if (ke.key === Ce) {
                  if (Ce = ie.type, Ce === P) {
                    if (ke.tag === 7) {
                      a(ee, ke.sibling), K = m(ke, ie.props.children), K.return = ee, ee = K;
                      break e;
                    }
                  } else if (ke.elementType === Ce || typeof Ce == "object" && Ce !== null && Ce.$$typeof === Y && ay(Ce) === ke.type) {
                    a(ee, ke.sibling), K = m(ke, ie.props), K.ref = Do(ee, ke, ie), K.return = ee, ee = K;
                    break e;
                  }
                  a(ee, ke);
                  break;
                } else r(ee, ke);
                ke = ke.sibling;
              }
              ie.type === P ? (K = oi(ie.props.children, ee.mode, pe, ie.key), K.return = ee, ee = K) : (pe = ba(ie.type, ie.key, ie.props, null, ee.mode, pe), pe.ref = Do(ee, K, ie), pe.return = ee, ee = pe);
            }
            return R(ee);
          case M:
            e: {
              for (ke = ie.key; K !== null; ) {
                if (K.key === ke) if (K.tag === 4 && K.stateNode.containerInfo === ie.containerInfo && K.stateNode.implementation === ie.implementation) {
                  a(ee, K.sibling), K = m(K, ie.children || []), K.return = ee, ee = K;
                  break e;
                } else {
                  a(ee, K);
                  break;
                }
                else r(ee, K);
                K = K.sibling;
              }
              K = gc(ie, ee.mode, pe), K.return = ee, ee = K;
            }
            return R(ee);
          case Y:
            return ke = ie._init, st(ee, K, ke(ie._payload), pe);
        }
        if (He(ie)) return Ee(ee, K, ie, pe);
        if (z(ie)) return be(ee, K, ie, pe);
        ea(ee, ie);
      }
      return typeof ie == "string" && ie !== "" || typeof ie == "number" ? (ie = "" + ie, K !== null && K.tag === 6 ? (a(ee, K.sibling), K = m(K, ie), K.return = ee, ee = K) : (a(ee, K), K = pc(ie, ee.mode, pe), K.return = ee, ee = K), R(ee)) : a(ee, K);
    }
    return st;
  }
  var Fi = uy(!0), ly = uy(!1), ta = pr(null), na = null, Hi = null, bl = null;
  function Cl() {
    bl = Hi = na = null;
  }
  function Nl(t) {
    var r = ta.current;
    Ye(ta), t._currentValue = r;
  }
  function kl(t, r, a) {
    for (; t !== null; ) {
      var f = t.alternate;
      if ((t.childLanes & r) !== r ? (t.childLanes |= r, f !== null && (f.childLanes |= r)) : f !== null && (f.childLanes & r) !== r && (f.childLanes |= r), t === a) break;
      t = t.return;
    }
  }
  function Bi(t, r) {
    na = t, bl = Hi = null, t = t.dependencies, t !== null && t.firstContext !== null && ((t.lanes & r) !== 0 && (Lt = !0), t.firstContext = null);
  }
  function Jt(t) {
    var r = t._currentValue;
    if (bl !== t) if (t = { context: t, memoizedValue: r, next: null }, Hi === null) {
      if (na === null) throw Error(i(308));
      Hi = t, na.dependencies = { lanes: 0, firstContext: t };
    } else Hi = Hi.next = t;
    return r;
  }
  var Zr = null;
  function Rl(t) {
    Zr === null ? Zr = [t] : Zr.push(t);
  }
  function cy(t, r, a, f) {
    var m = r.interleaved;
    return m === null ? (a.next = a, Rl(r)) : (a.next = m.next, m.next = a), r.interleaved = a, Vn(t, f);
  }
  function Vn(t, r) {
    t.lanes |= r;
    var a = t.alternate;
    for (a !== null && (a.lanes |= r), a = t, t = t.return; t !== null; ) t.childLanes |= r, a = t.alternate, a !== null && (a.childLanes |= r), a = t, t = t.return;
    return a.tag === 3 ? a.stateNode : null;
  }
  var vr = !1;
  function Ml(t) {
    t.updateQueue = { baseState: t.memoizedState, firstBaseUpdate: null, lastBaseUpdate: null, shared: { pending: null, interleaved: null, lanes: 0 }, effects: null };
  }
  function fy(t, r) {
    t = t.updateQueue, r.updateQueue === t && (r.updateQueue = { baseState: t.baseState, firstBaseUpdate: t.firstBaseUpdate, lastBaseUpdate: t.lastBaseUpdate, shared: t.shared, effects: t.effects });
  }
  function Un(t, r) {
    return { eventTime: t, lane: r, tag: 0, payload: null, callback: null, next: null };
  }
  function yr(t, r, a) {
    var f = t.updateQueue;
    if (f === null) return null;
    if (f = f.shared, (De & 2) !== 0) {
      var m = f.pending;
      return m === null ? r.next = r : (r.next = m.next, m.next = r), f.pending = r, Vn(t, a);
    }
    return m = f.interleaved, m === null ? (r.next = r, Rl(f)) : (r.next = m.next, m.next = r), f.interleaved = r, Vn(t, a);
  }
  function ra(t, r, a) {
    if (r = r.updateQueue, r !== null && (r = r.shared, (a & 4194240) !== 0)) {
      var f = r.lanes;
      f &= t.pendingLanes, a |= f, r.lanes = a, ki(t, a);
    }
  }
  function dy(t, r) {
    var a = t.updateQueue, f = t.alternate;
    if (f !== null && (f = f.updateQueue, a === f)) {
      var m = null, _ = null;
      if (a = a.firstBaseUpdate, a !== null) {
        do {
          var R = { eventTime: a.eventTime, lane: a.lane, tag: a.tag, payload: a.payload, callback: a.callback, next: null };
          _ === null ? m = _ = R : _ = _.next = R, a = a.next;
        } while (a !== null);
        _ === null ? m = _ = r : _ = _.next = r;
      } else m = _ = r;
      a = { baseState: f.baseState, firstBaseUpdate: m, lastBaseUpdate: _, shared: f.shared, effects: f.effects }, t.updateQueue = a;
      return;
    }
    t = a.lastBaseUpdate, t === null ? a.firstBaseUpdate = r : t.next = r, a.lastBaseUpdate = r;
  }
  function ia(t, r, a, f) {
    var m = t.updateQueue;
    vr = !1;
    var _ = m.firstBaseUpdate, R = m.lastBaseUpdate, L = m.shared.pending;
    if (L !== null) {
      m.shared.pending = null;
      var G = L, oe = G.next;
      G.next = null, R === null ? _ = oe : R.next = oe, R = G;
      var fe = t.alternate;
      fe !== null && (fe = fe.updateQueue, L = fe.lastBaseUpdate, L !== R && (L === null ? fe.firstBaseUpdate = oe : L.next = oe, fe.lastBaseUpdate = G));
    }
    if (_ !== null) {
      var he = m.baseState;
      R = 0, fe = oe = G = null, L = _;
      do {
        var le = L.lane, we = L.eventTime;
        if ((f & le) === le) {
          fe !== null && (fe = fe.next = {
            eventTime: we,
            lane: 0,
            tag: L.tag,
            payload: L.payload,
            callback: L.callback,
            next: null
          });
          e: {
            var Ee = t, be = L;
            switch (le = r, we = a, be.tag) {
              case 1:
                if (Ee = be.payload, typeof Ee == "function") {
                  he = Ee.call(we, he, le);
                  break e;
                }
                he = Ee;
                break e;
              case 3:
                Ee.flags = Ee.flags & -65537 | 128;
              case 0:
                if (Ee = be.payload, le = typeof Ee == "function" ? Ee.call(we, he, le) : Ee, le == null) break e;
                he = B({}, he, le);
                break e;
              case 2:
                vr = !0;
            }
          }
          L.callback !== null && L.lane !== 0 && (t.flags |= 64, le = m.effects, le === null ? m.effects = [L] : le.push(L));
        } else we = { eventTime: we, lane: le, tag: L.tag, payload: L.payload, callback: L.callback, next: null }, fe === null ? (oe = fe = we, G = he) : fe = fe.next = we, R |= le;
        if (L = L.next, L === null) {
          if (L = m.shared.pending, L === null) break;
          le = L, L = le.next, le.next = null, m.lastBaseUpdate = le, m.shared.pending = null;
        }
      } while (!0);
      if (fe === null && (G = he), m.baseState = G, m.firstBaseUpdate = oe, m.lastBaseUpdate = fe, r = m.shared.interleaved, r !== null) {
        m = r;
        do
          R |= m.lane, m = m.next;
        while (m !== r);
      } else _ === null && (m.shared.lanes = 0);
      ti |= R, t.lanes = R, t.memoizedState = he;
    }
  }
  function hy(t, r, a) {
    if (t = r.effects, r.effects = null, t !== null) for (r = 0; r < t.length; r++) {
      var f = t[r], m = f.callback;
      if (m !== null) {
        if (f.callback = null, f = a, typeof m != "function") throw Error(i(191, m));
        m.call(f);
      }
    }
  }
  var zo = {}, Nn = pr(zo), $o = pr(zo), Fo = pr(zo);
  function Jr(t) {
    if (t === zo) throw Error(i(174));
    return t;
  }
  function Tl(t, r) {
    switch (Ue(Fo, r), Ue($o, t), Ue(Nn, zo), t = r.nodeType, t) {
      case 9:
      case 11:
        r = (r = r.documentElement) ? r.namespaceURI : rt(null, "");
        break;
      default:
        t = t === 8 ? r.parentNode : r, r = t.namespaceURI || null, t = t.tagName, r = rt(r, t);
    }
    Ye(Nn), Ue(Nn, r);
  }
  function Vi() {
    Ye(Nn), Ye($o), Ye(Fo);
  }
  function py(t) {
    Jr(Fo.current);
    var r = Jr(Nn.current), a = rt(r, t.type);
    r !== a && (Ue($o, t), Ue(Nn, a));
  }
  function Il(t) {
    $o.current === t && (Ye(Nn), Ye($o));
  }
  var et = pr(0);
  function oa(t) {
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
  var Pl = [];
  function Al() {
    for (var t = 0; t < Pl.length; t++) Pl[t]._workInProgressVersionPrimary = null;
    Pl.length = 0;
  }
  var sa = N.ReactCurrentDispatcher, jl = N.ReactCurrentBatchConfig, ei = 0, tt = null, pt = null, mt = null, aa = !1, Ho = !1, Bo = 0, x2 = 0;
  function Ct() {
    throw Error(i(321));
  }
  function ql(t, r) {
    if (r === null) return !1;
    for (var a = 0; a < r.length && a < t.length; a++) if (!ln(t[a], r[a])) return !1;
    return !0;
  }
  function Ll(t, r, a, f, m, _) {
    if (ei = _, tt = r, r.memoizedState = null, r.updateQueue = null, r.lanes = 0, sa.current = t === null || t.memoizedState === null ? C2 : N2, t = a(f, m), Ho) {
      _ = 0;
      do {
        if (Ho = !1, Bo = 0, 25 <= _) throw Error(i(301));
        _ += 1, mt = pt = null, r.updateQueue = null, sa.current = k2, t = a(f, m);
      } while (Ho);
    }
    if (sa.current = ca, r = pt !== null && pt.next !== null, ei = 0, mt = pt = tt = null, aa = !1, r) throw Error(i(300));
    return t;
  }
  function Ol() {
    var t = Bo !== 0;
    return Bo = 0, t;
  }
  function kn() {
    var t = { memoizedState: null, baseState: null, baseQueue: null, queue: null, next: null };
    return mt === null ? tt.memoizedState = mt = t : mt = mt.next = t, mt;
  }
  function en() {
    if (pt === null) {
      var t = tt.alternate;
      t = t !== null ? t.memoizedState : null;
    } else t = pt.next;
    var r = mt === null ? tt.memoizedState : mt.next;
    if (r !== null) mt = r, pt = t;
    else {
      if (t === null) throw Error(i(310));
      pt = t, t = { memoizedState: pt.memoizedState, baseState: pt.baseState, baseQueue: pt.baseQueue, queue: pt.queue, next: null }, mt === null ? tt.memoizedState = mt = t : mt = mt.next = t;
    }
    return mt;
  }
  function Vo(t, r) {
    return typeof r == "function" ? r(t) : r;
  }
  function Dl(t) {
    var r = en(), a = r.queue;
    if (a === null) throw Error(i(311));
    a.lastRenderedReducer = t;
    var f = pt, m = f.baseQueue, _ = a.pending;
    if (_ !== null) {
      if (m !== null) {
        var R = m.next;
        m.next = _.next, _.next = R;
      }
      f.baseQueue = m = _, a.pending = null;
    }
    if (m !== null) {
      _ = m.next, f = f.baseState;
      var L = R = null, G = null, oe = _;
      do {
        var fe = oe.lane;
        if ((ei & fe) === fe) G !== null && (G = G.next = { lane: 0, action: oe.action, hasEagerState: oe.hasEagerState, eagerState: oe.eagerState, next: null }), f = oe.hasEagerState ? oe.eagerState : t(f, oe.action);
        else {
          var he = {
            lane: fe,
            action: oe.action,
            hasEagerState: oe.hasEagerState,
            eagerState: oe.eagerState,
            next: null
          };
          G === null ? (L = G = he, R = f) : G = G.next = he, tt.lanes |= fe, ti |= fe;
        }
        oe = oe.next;
      } while (oe !== null && oe !== _);
      G === null ? R = f : G.next = L, ln(f, r.memoizedState) || (Lt = !0), r.memoizedState = f, r.baseState = R, r.baseQueue = G, a.lastRenderedState = f;
    }
    if (t = a.interleaved, t !== null) {
      m = t;
      do
        _ = m.lane, tt.lanes |= _, ti |= _, m = m.next;
      while (m !== t);
    } else m === null && (a.lanes = 0);
    return [r.memoizedState, a.dispatch];
  }
  function zl(t) {
    var r = en(), a = r.queue;
    if (a === null) throw Error(i(311));
    a.lastRenderedReducer = t;
    var f = a.dispatch, m = a.pending, _ = r.memoizedState;
    if (m !== null) {
      a.pending = null;
      var R = m = m.next;
      do
        _ = t(_, R.action), R = R.next;
      while (R !== m);
      ln(_, r.memoizedState) || (Lt = !0), r.memoizedState = _, r.baseQueue === null && (r.baseState = _), a.lastRenderedState = _;
    }
    return [_, f];
  }
  function gy() {
  }
  function my(t, r) {
    var a = tt, f = en(), m = r(), _ = !ln(f.memoizedState, m);
    if (_ && (f.memoizedState = m, Lt = !0), f = f.queue, $l(_y.bind(null, a, f, t), [t]), f.getSnapshot !== r || _ || mt !== null && mt.memoizedState.tag & 1) {
      if (a.flags |= 2048, Uo(9, yy.bind(null, a, f, m, r), void 0, null), vt === null) throw Error(i(349));
      (ei & 30) !== 0 || vy(a, r, m);
    }
    return m;
  }
  function vy(t, r, a) {
    t.flags |= 16384, t = { getSnapshot: r, value: a }, r = tt.updateQueue, r === null ? (r = { lastEffect: null, stores: null }, tt.updateQueue = r, r.stores = [t]) : (a = r.stores, a === null ? r.stores = [t] : a.push(t));
  }
  function yy(t, r, a, f) {
    r.value = a, r.getSnapshot = f, wy(r) && xy(t);
  }
  function _y(t, r, a) {
    return a(function() {
      wy(r) && xy(t);
    });
  }
  function wy(t) {
    var r = t.getSnapshot;
    t = t.value;
    try {
      var a = r();
      return !ln(t, a);
    } catch {
      return !0;
    }
  }
  function xy(t) {
    var r = Vn(t, 1);
    r !== null && pn(r, t, 1, -1);
  }
  function Sy(t) {
    var r = kn();
    return typeof t == "function" && (t = t()), r.memoizedState = r.baseState = t, t = { pending: null, interleaved: null, lanes: 0, dispatch: null, lastRenderedReducer: Vo, lastRenderedState: t }, r.queue = t, t = t.dispatch = b2.bind(null, tt, t), [r.memoizedState, t];
  }
  function Uo(t, r, a, f) {
    return t = { tag: t, create: r, destroy: a, deps: f, next: null }, r = tt.updateQueue, r === null ? (r = { lastEffect: null, stores: null }, tt.updateQueue = r, r.lastEffect = t.next = t) : (a = r.lastEffect, a === null ? r.lastEffect = t.next = t : (f = a.next, a.next = t, t.next = f, r.lastEffect = t)), t;
  }
  function Ey() {
    return en().memoizedState;
  }
  function ua(t, r, a, f) {
    var m = kn();
    tt.flags |= t, m.memoizedState = Uo(1 | r, a, void 0, f === void 0 ? null : f);
  }
  function la(t, r, a, f) {
    var m = en();
    f = f === void 0 ? null : f;
    var _ = void 0;
    if (pt !== null) {
      var R = pt.memoizedState;
      if (_ = R.destroy, f !== null && ql(f, R.deps)) {
        m.memoizedState = Uo(r, a, _, f);
        return;
      }
    }
    tt.flags |= t, m.memoizedState = Uo(1 | r, a, _, f);
  }
  function by(t, r) {
    return ua(8390656, 8, t, r);
  }
  function $l(t, r) {
    return la(2048, 8, t, r);
  }
  function Cy(t, r) {
    return la(4, 2, t, r);
  }
  function Ny(t, r) {
    return la(4, 4, t, r);
  }
  function ky(t, r) {
    if (typeof r == "function") return t = t(), r(t), function() {
      r(null);
    };
    if (r != null) return t = t(), r.current = t, function() {
      r.current = null;
    };
  }
  function Ry(t, r, a) {
    return a = a != null ? a.concat([t]) : null, la(4, 4, ky.bind(null, r, t), a);
  }
  function Fl() {
  }
  function My(t, r) {
    var a = en();
    r = r === void 0 ? null : r;
    var f = a.memoizedState;
    return f !== null && r !== null && ql(r, f[1]) ? f[0] : (a.memoizedState = [t, r], t);
  }
  function Ty(t, r) {
    var a = en();
    r = r === void 0 ? null : r;
    var f = a.memoizedState;
    return f !== null && r !== null && ql(r, f[1]) ? f[0] : (t = t(), a.memoizedState = [t, r], t);
  }
  function Iy(t, r, a) {
    return (ei & 21) === 0 ? (t.baseState && (t.baseState = !1, Lt = !0), t.memoizedState = a) : (ln(a, r) || (a = Is(), tt.lanes |= a, ti |= a, t.baseState = !0), r);
  }
  function S2(t, r) {
    var a = Fe;
    Fe = a !== 0 && 4 > a ? a : 4, t(!0);
    var f = jl.transition;
    jl.transition = {};
    try {
      t(!1), r();
    } finally {
      Fe = a, jl.transition = f;
    }
  }
  function Py() {
    return en().memoizedState;
  }
  function E2(t, r, a) {
    var f = Sr(t);
    if (a = { lane: f, action: a, hasEagerState: !1, eagerState: null, next: null }, Ay(t)) jy(r, a);
    else if (a = cy(t, r, a, f), a !== null) {
      var m = Pt();
      pn(a, t, f, m), qy(a, r, f);
    }
  }
  function b2(t, r, a) {
    var f = Sr(t), m = { lane: f, action: a, hasEagerState: !1, eagerState: null, next: null };
    if (Ay(t)) jy(r, m);
    else {
      var _ = t.alternate;
      if (t.lanes === 0 && (_ === null || _.lanes === 0) && (_ = r.lastRenderedReducer, _ !== null)) try {
        var R = r.lastRenderedState, L = _(R, a);
        if (m.hasEagerState = !0, m.eagerState = L, ln(L, R)) {
          var G = r.interleaved;
          G === null ? (m.next = m, Rl(r)) : (m.next = G.next, G.next = m), r.interleaved = m;
          return;
        }
      } catch {
      } finally {
      }
      a = cy(t, r, m, f), a !== null && (m = Pt(), pn(a, t, f, m), qy(a, r, f));
    }
  }
  function Ay(t) {
    var r = t.alternate;
    return t === tt || r !== null && r === tt;
  }
  function jy(t, r) {
    Ho = aa = !0;
    var a = t.pending;
    a === null ? r.next = r : (r.next = a.next, a.next = r), t.pending = r;
  }
  function qy(t, r, a) {
    if ((a & 4194240) !== 0) {
      var f = r.lanes;
      f &= t.pendingLanes, a |= f, r.lanes = a, ki(t, a);
    }
  }
  var ca = { readContext: Jt, useCallback: Ct, useContext: Ct, useEffect: Ct, useImperativeHandle: Ct, useInsertionEffect: Ct, useLayoutEffect: Ct, useMemo: Ct, useReducer: Ct, useRef: Ct, useState: Ct, useDebugValue: Ct, useDeferredValue: Ct, useTransition: Ct, useMutableSource: Ct, useSyncExternalStore: Ct, useId: Ct, unstable_isNewReconciler: !1 }, C2 = { readContext: Jt, useCallback: function(t, r) {
    return kn().memoizedState = [t, r === void 0 ? null : r], t;
  }, useContext: Jt, useEffect: by, useImperativeHandle: function(t, r, a) {
    return a = a != null ? a.concat([t]) : null, ua(
      4194308,
      4,
      ky.bind(null, r, t),
      a
    );
  }, useLayoutEffect: function(t, r) {
    return ua(4194308, 4, t, r);
  }, useInsertionEffect: function(t, r) {
    return ua(4, 2, t, r);
  }, useMemo: function(t, r) {
    var a = kn();
    return r = r === void 0 ? null : r, t = t(), a.memoizedState = [t, r], t;
  }, useReducer: function(t, r, a) {
    var f = kn();
    return r = a !== void 0 ? a(r) : r, f.memoizedState = f.baseState = r, t = { pending: null, interleaved: null, lanes: 0, dispatch: null, lastRenderedReducer: t, lastRenderedState: r }, f.queue = t, t = t.dispatch = E2.bind(null, tt, t), [f.memoizedState, t];
  }, useRef: function(t) {
    var r = kn();
    return t = { current: t }, r.memoizedState = t;
  }, useState: Sy, useDebugValue: Fl, useDeferredValue: function(t) {
    return kn().memoizedState = t;
  }, useTransition: function() {
    var t = Sy(!1), r = t[0];
    return t = S2.bind(null, t[1]), kn().memoizedState = t, [r, t];
  }, useMutableSource: function() {
  }, useSyncExternalStore: function(t, r, a) {
    var f = tt, m = kn();
    if (Ze) {
      if (a === void 0) throw Error(i(407));
      a = a();
    } else {
      if (a = r(), vt === null) throw Error(i(349));
      (ei & 30) !== 0 || vy(f, r, a);
    }
    m.memoizedState = a;
    var _ = { value: a, getSnapshot: r };
    return m.queue = _, by(_y.bind(
      null,
      f,
      _,
      t
    ), [t]), f.flags |= 2048, Uo(9, yy.bind(null, f, _, a, r), void 0, null), a;
  }, useId: function() {
    var t = kn(), r = vt.identifierPrefix;
    if (Ze) {
      var a = Bn, f = Hn;
      a = (f & ~(1 << 32 - Ht(f) - 1)).toString(32) + a, r = ":" + r + "R" + a, a = Bo++, 0 < a && (r += "H" + a.toString(32)), r += ":";
    } else a = x2++, r = ":" + r + "r" + a.toString(32) + ":";
    return t.memoizedState = r;
  }, unstable_isNewReconciler: !1 }, N2 = {
    readContext: Jt,
    useCallback: My,
    useContext: Jt,
    useEffect: $l,
    useImperativeHandle: Ry,
    useInsertionEffect: Cy,
    useLayoutEffect: Ny,
    useMemo: Ty,
    useReducer: Dl,
    useRef: Ey,
    useState: function() {
      return Dl(Vo);
    },
    useDebugValue: Fl,
    useDeferredValue: function(t) {
      var r = en();
      return Iy(r, pt.memoizedState, t);
    },
    useTransition: function() {
      var t = Dl(Vo)[0], r = en().memoizedState;
      return [t, r];
    },
    useMutableSource: gy,
    useSyncExternalStore: my,
    useId: Py,
    unstable_isNewReconciler: !1
  }, k2 = { readContext: Jt, useCallback: My, useContext: Jt, useEffect: $l, useImperativeHandle: Ry, useInsertionEffect: Cy, useLayoutEffect: Ny, useMemo: Ty, useReducer: zl, useRef: Ey, useState: function() {
    return zl(Vo);
  }, useDebugValue: Fl, useDeferredValue: function(t) {
    var r = en();
    return pt === null ? r.memoizedState = t : Iy(r, pt.memoizedState, t);
  }, useTransition: function() {
    var t = zl(Vo)[0], r = en().memoizedState;
    return [t, r];
  }, useMutableSource: gy, useSyncExternalStore: my, useId: Py, unstable_isNewReconciler: !1 };
  function fn(t, r) {
    if (t && t.defaultProps) {
      r = B({}, r), t = t.defaultProps;
      for (var a in t) r[a] === void 0 && (r[a] = t[a]);
      return r;
    }
    return r;
  }
  function Hl(t, r, a, f) {
    r = t.memoizedState, a = a(f, r), a = a == null ? r : B({}, r, a), t.memoizedState = a, t.lanes === 0 && (t.updateQueue.baseState = a);
  }
  var fa = { isMounted: function(t) {
    return (t = t._reactInternals) ? Kt(t) === t : !1;
  }, enqueueSetState: function(t, r, a) {
    t = t._reactInternals;
    var f = Pt(), m = Sr(t), _ = Un(f, m);
    _.payload = r, a != null && (_.callback = a), r = yr(t, _, m), r !== null && (pn(r, t, m, f), ra(r, t, m));
  }, enqueueReplaceState: function(t, r, a) {
    t = t._reactInternals;
    var f = Pt(), m = Sr(t), _ = Un(f, m);
    _.tag = 1, _.payload = r, a != null && (_.callback = a), r = yr(t, _, m), r !== null && (pn(r, t, m, f), ra(r, t, m));
  }, enqueueForceUpdate: function(t, r) {
    t = t._reactInternals;
    var a = Pt(), f = Sr(t), m = Un(a, f);
    m.tag = 2, r != null && (m.callback = r), r = yr(t, m, f), r !== null && (pn(r, t, f, a), ra(r, t, f));
  } };
  function Ly(t, r, a, f, m, _, R) {
    return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(f, _, R) : r.prototype && r.prototype.isPureReactComponent ? !Io(a, f) || !Io(m, _) : !0;
  }
  function Oy(t, r, a) {
    var f = !1, m = gr, _ = r.contextType;
    return typeof _ == "object" && _ !== null ? _ = Jt(_) : (m = qt(r) ? Xr : bt.current, f = r.contextTypes, _ = (f = f != null) ? Oi(t, m) : gr), r = new r(a, _), t.memoizedState = r.state !== null && r.state !== void 0 ? r.state : null, r.updater = fa, t.stateNode = r, r._reactInternals = t, f && (t = t.stateNode, t.__reactInternalMemoizedUnmaskedChildContext = m, t.__reactInternalMemoizedMaskedChildContext = _), r;
  }
  function Dy(t, r, a, f) {
    t = r.state, typeof r.componentWillReceiveProps == "function" && r.componentWillReceiveProps(a, f), typeof r.UNSAFE_componentWillReceiveProps == "function" && r.UNSAFE_componentWillReceiveProps(a, f), r.state !== t && fa.enqueueReplaceState(r, r.state, null);
  }
  function Bl(t, r, a, f) {
    var m = t.stateNode;
    m.props = a, m.state = t.memoizedState, m.refs = {}, Ml(t);
    var _ = r.contextType;
    typeof _ == "object" && _ !== null ? m.context = Jt(_) : (_ = qt(r) ? Xr : bt.current, m.context = Oi(t, _)), m.state = t.memoizedState, _ = r.getDerivedStateFromProps, typeof _ == "function" && (Hl(t, r, _, a), m.state = t.memoizedState), typeof r.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (r = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), r !== m.state && fa.enqueueReplaceState(m, m.state, null), ia(t, a, m, f), m.state = t.memoizedState), typeof m.componentDidMount == "function" && (t.flags |= 4194308);
  }
  function Ui(t, r) {
    try {
      var a = "", f = r;
      do
        a += Q(f), f = f.return;
      while (f);
      var m = a;
    } catch (_) {
      m = `
Error generating stack: ` + _.message + `
` + _.stack;
    }
    return { value: t, source: r, stack: m, digest: null };
  }
  function Vl(t, r, a) {
    return { value: t, source: null, stack: a ?? null, digest: r ?? null };
  }
  function Ul(t, r) {
    try {
      console.error(r.value);
    } catch (a) {
      setTimeout(function() {
        throw a;
      });
    }
  }
  var R2 = typeof WeakMap == "function" ? WeakMap : Map;
  function zy(t, r, a) {
    a = Un(-1, a), a.tag = 3, a.payload = { element: null };
    var f = r.value;
    return a.callback = function() {
      ya || (ya = !0, sc = f), Ul(t, r);
    }, a;
  }
  function $y(t, r, a) {
    a = Un(-1, a), a.tag = 3;
    var f = t.type.getDerivedStateFromError;
    if (typeof f == "function") {
      var m = r.value;
      a.payload = function() {
        return f(m);
      }, a.callback = function() {
        Ul(t, r);
      };
    }
    var _ = t.stateNode;
    return _ !== null && typeof _.componentDidCatch == "function" && (a.callback = function() {
      Ul(t, r), typeof f != "function" && (wr === null ? wr = /* @__PURE__ */ new Set([this]) : wr.add(this));
      var R = r.stack;
      this.componentDidCatch(r.value, { componentStack: R !== null ? R : "" });
    }), a;
  }
  function Fy(t, r, a) {
    var f = t.pingCache;
    if (f === null) {
      f = t.pingCache = new R2();
      var m = /* @__PURE__ */ new Set();
      f.set(r, m);
    } else m = f.get(r), m === void 0 && (m = /* @__PURE__ */ new Set(), f.set(r, m));
    m.has(a) || (m.add(a), t = H2.bind(null, t, r, a), r.then(t, t));
  }
  function Hy(t) {
    do {
      var r;
      if ((r = t.tag === 13) && (r = t.memoizedState, r = r !== null ? r.dehydrated !== null : !0), r) return t;
      t = t.return;
    } while (t !== null);
    return null;
  }
  function By(t, r, a, f, m) {
    return (t.mode & 1) === 0 ? (t === r ? t.flags |= 65536 : (t.flags |= 128, a.flags |= 131072, a.flags &= -52805, a.tag === 1 && (a.alternate === null ? a.tag = 17 : (r = Un(-1, 1), r.tag = 2, yr(a, r, 1))), a.lanes |= 1), t) : (t.flags |= 65536, t.lanes = m, t);
  }
  var M2 = N.ReactCurrentOwner, Lt = !1;
  function It(t, r, a, f) {
    r.child = t === null ? ly(r, null, a, f) : Fi(r, t.child, a, f);
  }
  function Vy(t, r, a, f, m) {
    a = a.render;
    var _ = r.ref;
    return Bi(r, m), f = Ll(t, r, a, f, _, m), a = Ol(), t !== null && !Lt ? (r.updateQueue = t.updateQueue, r.flags &= -2053, t.lanes &= ~m, Gn(t, r, m)) : (Ze && a && _l(r), r.flags |= 1, It(t, r, f, m), r.child);
  }
  function Uy(t, r, a, f, m) {
    if (t === null) {
      var _ = a.type;
      return typeof _ == "function" && !hc(_) && _.defaultProps === void 0 && a.compare === null && a.defaultProps === void 0 ? (r.tag = 15, r.type = _, Gy(t, r, _, f, m)) : (t = ba(a.type, null, f, r, r.mode, m), t.ref = r.ref, t.return = r, r.child = t);
    }
    if (_ = t.child, (t.lanes & m) === 0) {
      var R = _.memoizedProps;
      if (a = a.compare, a = a !== null ? a : Io, a(R, f) && t.ref === r.ref) return Gn(t, r, m);
    }
    return r.flags |= 1, t = br(_, f), t.ref = r.ref, t.return = r, r.child = t;
  }
  function Gy(t, r, a, f, m) {
    if (t !== null) {
      var _ = t.memoizedProps;
      if (Io(_, f) && t.ref === r.ref) if (Lt = !1, r.pendingProps = f = _, (t.lanes & m) !== 0) (t.flags & 131072) !== 0 && (Lt = !0);
      else return r.lanes = t.lanes, Gn(t, r, m);
    }
    return Gl(t, r, a, f, m);
  }
  function Wy(t, r, a) {
    var f = r.pendingProps, m = f.children, _ = t !== null ? t.memoizedState : null;
    if (f.mode === "hidden") if ((r.mode & 1) === 0) r.memoizedState = { baseLanes: 0, cachePool: null, transitions: null }, Ue(Wi, Gt), Gt |= a;
    else {
      if ((a & 1073741824) === 0) return t = _ !== null ? _.baseLanes | a : a, r.lanes = r.childLanes = 1073741824, r.memoizedState = { baseLanes: t, cachePool: null, transitions: null }, r.updateQueue = null, Ue(Wi, Gt), Gt |= t, null;
      r.memoizedState = { baseLanes: 0, cachePool: null, transitions: null }, f = _ !== null ? _.baseLanes : a, Ue(Wi, Gt), Gt |= f;
    }
    else _ !== null ? (f = _.baseLanes | a, r.memoizedState = null) : f = a, Ue(Wi, Gt), Gt |= f;
    return It(t, r, m, a), r.child;
  }
  function Yy(t, r) {
    var a = r.ref;
    (t === null && a !== null || t !== null && t.ref !== a) && (r.flags |= 512, r.flags |= 2097152);
  }
  function Gl(t, r, a, f, m) {
    var _ = qt(a) ? Xr : bt.current;
    return _ = Oi(r, _), Bi(r, m), a = Ll(t, r, a, f, _, m), f = Ol(), t !== null && !Lt ? (r.updateQueue = t.updateQueue, r.flags &= -2053, t.lanes &= ~m, Gn(t, r, m)) : (Ze && f && _l(r), r.flags |= 1, It(t, r, a, m), r.child);
  }
  function Xy(t, r, a, f, m) {
    if (qt(a)) {
      var _ = !0;
      Xs(r);
    } else _ = !1;
    if (Bi(r, m), r.stateNode === null) ha(t, r), Oy(r, a, f), Bl(r, a, f, m), f = !0;
    else if (t === null) {
      var R = r.stateNode, L = r.memoizedProps;
      R.props = L;
      var G = R.context, oe = a.contextType;
      typeof oe == "object" && oe !== null ? oe = Jt(oe) : (oe = qt(a) ? Xr : bt.current, oe = Oi(r, oe));
      var fe = a.getDerivedStateFromProps, he = typeof fe == "function" || typeof R.getSnapshotBeforeUpdate == "function";
      he || typeof R.UNSAFE_componentWillReceiveProps != "function" && typeof R.componentWillReceiveProps != "function" || (L !== f || G !== oe) && Dy(r, R, f, oe), vr = !1;
      var le = r.memoizedState;
      R.state = le, ia(r, f, R, m), G = r.memoizedState, L !== f || le !== G || jt.current || vr ? (typeof fe == "function" && (Hl(r, a, fe, f), G = r.memoizedState), (L = vr || Ly(r, a, L, f, le, G, oe)) ? (he || typeof R.UNSAFE_componentWillMount != "function" && typeof R.componentWillMount != "function" || (typeof R.componentWillMount == "function" && R.componentWillMount(), typeof R.UNSAFE_componentWillMount == "function" && R.UNSAFE_componentWillMount()), typeof R.componentDidMount == "function" && (r.flags |= 4194308)) : (typeof R.componentDidMount == "function" && (r.flags |= 4194308), r.memoizedProps = f, r.memoizedState = G), R.props = f, R.state = G, R.context = oe, f = L) : (typeof R.componentDidMount == "function" && (r.flags |= 4194308), f = !1);
    } else {
      R = r.stateNode, fy(t, r), L = r.memoizedProps, oe = r.type === r.elementType ? L : fn(r.type, L), R.props = oe, he = r.pendingProps, le = R.context, G = a.contextType, typeof G == "object" && G !== null ? G = Jt(G) : (G = qt(a) ? Xr : bt.current, G = Oi(r, G));
      var we = a.getDerivedStateFromProps;
      (fe = typeof we == "function" || typeof R.getSnapshotBeforeUpdate == "function") || typeof R.UNSAFE_componentWillReceiveProps != "function" && typeof R.componentWillReceiveProps != "function" || (L !== he || le !== G) && Dy(r, R, f, G), vr = !1, le = r.memoizedState, R.state = le, ia(r, f, R, m);
      var Ee = r.memoizedState;
      L !== he || le !== Ee || jt.current || vr ? (typeof we == "function" && (Hl(r, a, we, f), Ee = r.memoizedState), (oe = vr || Ly(r, a, oe, f, le, Ee, G) || !1) ? (fe || typeof R.UNSAFE_componentWillUpdate != "function" && typeof R.componentWillUpdate != "function" || (typeof R.componentWillUpdate == "function" && R.componentWillUpdate(f, Ee, G), typeof R.UNSAFE_componentWillUpdate == "function" && R.UNSAFE_componentWillUpdate(f, Ee, G)), typeof R.componentDidUpdate == "function" && (r.flags |= 4), typeof R.getSnapshotBeforeUpdate == "function" && (r.flags |= 1024)) : (typeof R.componentDidUpdate != "function" || L === t.memoizedProps && le === t.memoizedState || (r.flags |= 4), typeof R.getSnapshotBeforeUpdate != "function" || L === t.memoizedProps && le === t.memoizedState || (r.flags |= 1024), r.memoizedProps = f, r.memoizedState = Ee), R.props = f, R.state = Ee, R.context = G, f = oe) : (typeof R.componentDidUpdate != "function" || L === t.memoizedProps && le === t.memoizedState || (r.flags |= 4), typeof R.getSnapshotBeforeUpdate != "function" || L === t.memoizedProps && le === t.memoizedState || (r.flags |= 1024), f = !1);
    }
    return Wl(t, r, a, f, _, m);
  }
  function Wl(t, r, a, f, m, _) {
    Yy(t, r);
    var R = (r.flags & 128) !== 0;
    if (!f && !R) return m && ey(r, a, !1), Gn(t, r, _);
    f = r.stateNode, M2.current = r;
    var L = R && typeof a.getDerivedStateFromError != "function" ? null : f.render();
    return r.flags |= 1, t !== null && R ? (r.child = Fi(r, t.child, null, _), r.child = Fi(r, null, L, _)) : It(t, r, L, _), r.memoizedState = f.state, m && ey(r, a, !0), r.child;
  }
  function Ky(t) {
    var r = t.stateNode;
    r.pendingContext ? Zv(t, r.pendingContext, r.pendingContext !== r.context) : r.context && Zv(t, r.context, !1), Tl(t, r.containerInfo);
  }
  function Qy(t, r, a, f, m) {
    return $i(), El(m), r.flags |= 256, It(t, r, a, f), r.child;
  }
  var Yl = { dehydrated: null, treeContext: null, retryLane: 0 };
  function Xl(t) {
    return { baseLanes: t, cachePool: null, transitions: null };
  }
  function Zy(t, r, a) {
    var f = r.pendingProps, m = et.current, _ = !1, R = (r.flags & 128) !== 0, L;
    if ((L = R) || (L = t !== null && t.memoizedState === null ? !1 : (m & 2) !== 0), L ? (_ = !0, r.flags &= -129) : (t === null || t.memoizedState !== null) && (m |= 1), Ue(et, m & 1), t === null)
      return Sl(r), t = r.memoizedState, t !== null && (t = t.dehydrated, t !== null) ? ((r.mode & 1) === 0 ? r.lanes = 1 : t.data === "$!" ? r.lanes = 8 : r.lanes = 1073741824, null) : (R = f.children, t = f.fallback, _ ? (f = r.mode, _ = r.child, R = { mode: "hidden", children: R }, (f & 1) === 0 && _ !== null ? (_.childLanes = 0, _.pendingProps = R) : _ = Ca(R, f, 0, null), t = oi(t, f, a, null), _.return = r, t.return = r, _.sibling = t, r.child = _, r.child.memoizedState = Xl(a), r.memoizedState = Yl, t) : Kl(r, R));
    if (m = t.memoizedState, m !== null && (L = m.dehydrated, L !== null)) return T2(t, r, R, f, L, m, a);
    if (_) {
      _ = f.fallback, R = r.mode, m = t.child, L = m.sibling;
      var G = { mode: "hidden", children: f.children };
      return (R & 1) === 0 && r.child !== m ? (f = r.child, f.childLanes = 0, f.pendingProps = G, r.deletions = null) : (f = br(m, G), f.subtreeFlags = m.subtreeFlags & 14680064), L !== null ? _ = br(L, _) : (_ = oi(_, R, a, null), _.flags |= 2), _.return = r, f.return = r, f.sibling = _, r.child = f, f = _, _ = r.child, R = t.child.memoizedState, R = R === null ? Xl(a) : { baseLanes: R.baseLanes | a, cachePool: null, transitions: R.transitions }, _.memoizedState = R, _.childLanes = t.childLanes & ~a, r.memoizedState = Yl, f;
    }
    return _ = t.child, t = _.sibling, f = br(_, { mode: "visible", children: f.children }), (r.mode & 1) === 0 && (f.lanes = a), f.return = r, f.sibling = null, t !== null && (a = r.deletions, a === null ? (r.deletions = [t], r.flags |= 16) : a.push(t)), r.child = f, r.memoizedState = null, f;
  }
  function Kl(t, r) {
    return r = Ca({ mode: "visible", children: r }, t.mode, 0, null), r.return = t, t.child = r;
  }
  function da(t, r, a, f) {
    return f !== null && El(f), Fi(r, t.child, null, a), t = Kl(r, r.pendingProps.children), t.flags |= 2, r.memoizedState = null, t;
  }
  function T2(t, r, a, f, m, _, R) {
    if (a)
      return r.flags & 256 ? (r.flags &= -257, f = Vl(Error(i(422))), da(t, r, R, f)) : r.memoizedState !== null ? (r.child = t.child, r.flags |= 128, null) : (_ = f.fallback, m = r.mode, f = Ca({ mode: "visible", children: f.children }, m, 0, null), _ = oi(_, m, R, null), _.flags |= 2, f.return = r, _.return = r, f.sibling = _, r.child = f, (r.mode & 1) !== 0 && Fi(r, t.child, null, R), r.child.memoizedState = Xl(R), r.memoizedState = Yl, _);
    if ((r.mode & 1) === 0) return da(t, r, R, null);
    if (m.data === "$!") {
      if (f = m.nextSibling && m.nextSibling.dataset, f) var L = f.dgst;
      return f = L, _ = Error(i(419)), f = Vl(_, f, void 0), da(t, r, R, f);
    }
    if (L = (R & t.childLanes) !== 0, Lt || L) {
      if (f = vt, f !== null) {
        switch (R & -R) {
          case 4:
            m = 2;
            break;
          case 16:
            m = 8;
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
            m = 32;
            break;
          case 536870912:
            m = 268435456;
            break;
          default:
            m = 0;
        }
        m = (m & (f.suspendedLanes | R)) !== 0 ? 0 : m, m !== 0 && m !== _.retryLane && (_.retryLane = m, Vn(t, m), pn(f, t, m, -1));
      }
      return dc(), f = Vl(Error(i(421))), da(t, r, R, f);
    }
    return m.data === "$?" ? (r.flags |= 128, r.child = t.child, r = B2.bind(null, t), m._reactRetry = r, null) : (t = _.treeContext, Ut = hr(m.nextSibling), Vt = r, Ze = !0, cn = null, t !== null && (Qt[Zt++] = Hn, Qt[Zt++] = Bn, Qt[Zt++] = Kr, Hn = t.id, Bn = t.overflow, Kr = r), r = Kl(r, f.children), r.flags |= 4096, r);
  }
  function Jy(t, r, a) {
    t.lanes |= r;
    var f = t.alternate;
    f !== null && (f.lanes |= r), kl(t.return, r, a);
  }
  function Ql(t, r, a, f, m) {
    var _ = t.memoizedState;
    _ === null ? t.memoizedState = { isBackwards: r, rendering: null, renderingStartTime: 0, last: f, tail: a, tailMode: m } : (_.isBackwards = r, _.rendering = null, _.renderingStartTime = 0, _.last = f, _.tail = a, _.tailMode = m);
  }
  function e0(t, r, a) {
    var f = r.pendingProps, m = f.revealOrder, _ = f.tail;
    if (It(t, r, f.children, a), f = et.current, (f & 2) !== 0) f = f & 1 | 2, r.flags |= 128;
    else {
      if (t !== null && (t.flags & 128) !== 0) e: for (t = r.child; t !== null; ) {
        if (t.tag === 13) t.memoizedState !== null && Jy(t, a, r);
        else if (t.tag === 19) Jy(t, a, r);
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
    if (Ue(et, f), (r.mode & 1) === 0) r.memoizedState = null;
    else switch (m) {
      case "forwards":
        for (a = r.child, m = null; a !== null; ) t = a.alternate, t !== null && oa(t) === null && (m = a), a = a.sibling;
        a = m, a === null ? (m = r.child, r.child = null) : (m = a.sibling, a.sibling = null), Ql(r, !1, m, a, _);
        break;
      case "backwards":
        for (a = null, m = r.child, r.child = null; m !== null; ) {
          if (t = m.alternate, t !== null && oa(t) === null) {
            r.child = m;
            break;
          }
          t = m.sibling, m.sibling = a, a = m, m = t;
        }
        Ql(r, !0, a, null, _);
        break;
      case "together":
        Ql(r, !1, null, null, void 0);
        break;
      default:
        r.memoizedState = null;
    }
    return r.child;
  }
  function ha(t, r) {
    (r.mode & 1) === 0 && t !== null && (t.alternate = null, r.alternate = null, r.flags |= 2);
  }
  function Gn(t, r, a) {
    if (t !== null && (r.dependencies = t.dependencies), ti |= r.lanes, (a & r.childLanes) === 0) return null;
    if (t !== null && r.child !== t.child) throw Error(i(153));
    if (r.child !== null) {
      for (t = r.child, a = br(t, t.pendingProps), r.child = a, a.return = r; t.sibling !== null; ) t = t.sibling, a = a.sibling = br(t, t.pendingProps), a.return = r;
      a.sibling = null;
    }
    return r.child;
  }
  function I2(t, r, a) {
    switch (r.tag) {
      case 3:
        Ky(r), $i();
        break;
      case 5:
        py(r);
        break;
      case 1:
        qt(r.type) && Xs(r);
        break;
      case 4:
        Tl(r, r.stateNode.containerInfo);
        break;
      case 10:
        var f = r.type._context, m = r.memoizedProps.value;
        Ue(ta, f._currentValue), f._currentValue = m;
        break;
      case 13:
        if (f = r.memoizedState, f !== null)
          return f.dehydrated !== null ? (Ue(et, et.current & 1), r.flags |= 128, null) : (a & r.child.childLanes) !== 0 ? Zy(t, r, a) : (Ue(et, et.current & 1), t = Gn(t, r, a), t !== null ? t.sibling : null);
        Ue(et, et.current & 1);
        break;
      case 19:
        if (f = (a & r.childLanes) !== 0, (t.flags & 128) !== 0) {
          if (f) return e0(t, r, a);
          r.flags |= 128;
        }
        if (m = r.memoizedState, m !== null && (m.rendering = null, m.tail = null, m.lastEffect = null), Ue(et, et.current), f) break;
        return null;
      case 22:
      case 23:
        return r.lanes = 0, Wy(t, r, a);
    }
    return Gn(t, r, a);
  }
  var t0, Zl, n0, r0;
  t0 = function(t, r) {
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
  }, Zl = function() {
  }, n0 = function(t, r, a, f) {
    var m = t.memoizedProps;
    if (m !== f) {
      t = r.stateNode, Jr(Nn.current);
      var _ = null;
      switch (a) {
        case "input":
          m = ye(t, m), f = ye(t, f), _ = [];
          break;
        case "select":
          m = B({}, m, { value: void 0 }), f = B({}, f, { value: void 0 }), _ = [];
          break;
        case "textarea":
          m = qe(t, m), f = qe(t, f), _ = [];
          break;
        default:
          typeof m.onClick != "function" && typeof f.onClick == "function" && (t.onclick = Gs);
      }
      er(a, f);
      var R;
      a = null;
      for (oe in m) if (!f.hasOwnProperty(oe) && m.hasOwnProperty(oe) && m[oe] != null) if (oe === "style") {
        var L = m[oe];
        for (R in L) L.hasOwnProperty(R) && (a || (a = {}), a[R] = "");
      } else oe !== "dangerouslySetInnerHTML" && oe !== "children" && oe !== "suppressContentEditableWarning" && oe !== "suppressHydrationWarning" && oe !== "autoFocus" && (s.hasOwnProperty(oe) ? _ || (_ = []) : (_ = _ || []).push(oe, null));
      for (oe in f) {
        var G = f[oe];
        if (L = m != null ? m[oe] : void 0, f.hasOwnProperty(oe) && G !== L && (G != null || L != null)) if (oe === "style") if (L) {
          for (R in L) !L.hasOwnProperty(R) || G && G.hasOwnProperty(R) || (a || (a = {}), a[R] = "");
          for (R in G) G.hasOwnProperty(R) && L[R] !== G[R] && (a || (a = {}), a[R] = G[R]);
        } else a || (_ || (_ = []), _.push(
          oe,
          a
        )), a = G;
        else oe === "dangerouslySetInnerHTML" ? (G = G ? G.__html : void 0, L = L ? L.__html : void 0, G != null && L !== G && (_ = _ || []).push(oe, G)) : oe === "children" ? typeof G != "string" && typeof G != "number" || (_ = _ || []).push(oe, "" + G) : oe !== "suppressContentEditableWarning" && oe !== "suppressHydrationWarning" && (s.hasOwnProperty(oe) ? (G != null && oe === "onScroll" && We("scroll", t), _ || L === G || (_ = [])) : (_ = _ || []).push(oe, G));
      }
      a && (_ = _ || []).push("style", a);
      var oe = _;
      (r.updateQueue = oe) && (r.flags |= 4);
    }
  }, r0 = function(t, r, a, f) {
    a !== f && (r.flags |= 4);
  };
  function Go(t, r) {
    if (!Ze) switch (t.tailMode) {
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
  function Nt(t) {
    var r = t.alternate !== null && t.alternate.child === t.child, a = 0, f = 0;
    if (r) for (var m = t.child; m !== null; ) a |= m.lanes | m.childLanes, f |= m.subtreeFlags & 14680064, f |= m.flags & 14680064, m.return = t, m = m.sibling;
    else for (m = t.child; m !== null; ) a |= m.lanes | m.childLanes, f |= m.subtreeFlags, f |= m.flags, m.return = t, m = m.sibling;
    return t.subtreeFlags |= f, t.childLanes = a, r;
  }
  function P2(t, r, a) {
    var f = r.pendingProps;
    switch (wl(r), r.tag) {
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
        return Nt(r), null;
      case 1:
        return qt(r.type) && Ys(), Nt(r), null;
      case 3:
        return f = r.stateNode, Vi(), Ye(jt), Ye(bt), Al(), f.pendingContext && (f.context = f.pendingContext, f.pendingContext = null), (t === null || t.child === null) && (Js(r) ? r.flags |= 4 : t === null || t.memoizedState.isDehydrated && (r.flags & 256) === 0 || (r.flags |= 1024, cn !== null && (lc(cn), cn = null))), Zl(t, r), Nt(r), null;
      case 5:
        Il(r);
        var m = Jr(Fo.current);
        if (a = r.type, t !== null && r.stateNode != null) n0(t, r, a, f, m), t.ref !== r.ref && (r.flags |= 512, r.flags |= 2097152);
        else {
          if (!f) {
            if (r.stateNode === null) throw Error(i(166));
            return Nt(r), null;
          }
          if (t = Jr(Nn.current), Js(r)) {
            f = r.stateNode, a = r.type;
            var _ = r.memoizedProps;
            switch (f[Cn] = r, f[Lo] = _, t = (r.mode & 1) !== 0, a) {
              case "dialog":
                We("cancel", f), We("close", f);
                break;
              case "iframe":
              case "object":
              case "embed":
                We("load", f);
                break;
              case "video":
              case "audio":
                for (m = 0; m < Ao.length; m++) We(Ao[m], f);
                break;
              case "source":
                We("error", f);
                break;
              case "img":
              case "image":
              case "link":
                We(
                  "error",
                  f
                ), We("load", f);
                break;
              case "details":
                We("toggle", f);
                break;
              case "input":
                me(f, _), We("invalid", f);
                break;
              case "select":
                f._wrapperState = { wasMultiple: !!_.multiple }, We("invalid", f);
                break;
              case "textarea":
                Oe(f, _), We("invalid", f);
            }
            er(a, _), m = null;
            for (var R in _) if (_.hasOwnProperty(R)) {
              var L = _[R];
              R === "children" ? typeof L == "string" ? f.textContent !== L && (_.suppressHydrationWarning !== !0 && Us(f.textContent, L, t), m = ["children", L]) : typeof L == "number" && f.textContent !== "" + L && (_.suppressHydrationWarning !== !0 && Us(
                f.textContent,
                L,
                t
              ), m = ["children", "" + L]) : s.hasOwnProperty(R) && L != null && R === "onScroll" && We("scroll", f);
            }
            switch (a) {
              case "input":
                se(f), Ae(f, _, !0);
                break;
              case "textarea":
                se(f), Ke(f);
                break;
              case "select":
              case "option":
                break;
              default:
                typeof _.onClick == "function" && (f.onclick = Gs);
            }
            f = m, r.updateQueue = f, f !== null && (r.flags |= 4);
          } else {
            R = m.nodeType === 9 ? m : m.ownerDocument, t === "http://www.w3.org/1999/xhtml" && (t = ut(a)), t === "http://www.w3.org/1999/xhtml" ? a === "script" ? (t = R.createElement("div"), t.innerHTML = "<script><\/script>", t = t.removeChild(t.firstChild)) : typeof f.is == "string" ? t = R.createElement(a, { is: f.is }) : (t = R.createElement(a), a === "select" && (R = t, f.multiple ? R.multiple = !0 : f.size && (R.size = f.size))) : t = R.createElementNS(t, a), t[Cn] = r, t[Lo] = f, t0(t, r, !1, !1), r.stateNode = t;
            e: {
              switch (R = tr(a, f), a) {
                case "dialog":
                  We("cancel", t), We("close", t), m = f;
                  break;
                case "iframe":
                case "object":
                case "embed":
                  We("load", t), m = f;
                  break;
                case "video":
                case "audio":
                  for (m = 0; m < Ao.length; m++) We(Ao[m], t);
                  m = f;
                  break;
                case "source":
                  We("error", t), m = f;
                  break;
                case "img":
                case "image":
                case "link":
                  We(
                    "error",
                    t
                  ), We("load", t), m = f;
                  break;
                case "details":
                  We("toggle", t), m = f;
                  break;
                case "input":
                  me(t, f), m = ye(t, f), We("invalid", t);
                  break;
                case "option":
                  m = f;
                  break;
                case "select":
                  t._wrapperState = { wasMultiple: !!f.multiple }, m = B({}, f, { value: void 0 }), We("invalid", t);
                  break;
                case "textarea":
                  Oe(t, f), m = qe(t, f), We("invalid", t);
                  break;
                default:
                  m = f;
              }
              er(a, m), L = m;
              for (_ in L) if (L.hasOwnProperty(_)) {
                var G = L[_];
                _ === "style" ? lt(t, G) : _ === "dangerouslySetInnerHTML" ? (G = G ? G.__html : void 0, G != null && Ve(t, G)) : _ === "children" ? typeof G == "string" ? (a !== "textarea" || G !== "") && Qe(t, G) : typeof G == "number" && Qe(t, "" + G) : _ !== "suppressContentEditableWarning" && _ !== "suppressHydrationWarning" && _ !== "autoFocus" && (s.hasOwnProperty(_) ? G != null && _ === "onScroll" && We("scroll", t) : G != null && w(t, _, G, R));
              }
              switch (a) {
                case "input":
                  se(t), Ae(t, f, !1);
                  break;
                case "textarea":
                  se(t), Ke(t);
                  break;
                case "option":
                  f.value != null && t.setAttribute("value", "" + j(f.value));
                  break;
                case "select":
                  t.multiple = !!f.multiple, _ = f.value, _ != null ? Be(t, !!f.multiple, _, !1) : f.defaultValue != null && Be(
                    t,
                    !!f.multiple,
                    f.defaultValue,
                    !0
                  );
                  break;
                default:
                  typeof m.onClick == "function" && (t.onclick = Gs);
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
        return Nt(r), null;
      case 6:
        if (t && r.stateNode != null) r0(t, r, t.memoizedProps, f);
        else {
          if (typeof f != "string" && r.stateNode === null) throw Error(i(166));
          if (a = Jr(Fo.current), Jr(Nn.current), Js(r)) {
            if (f = r.stateNode, a = r.memoizedProps, f[Cn] = r, (_ = f.nodeValue !== a) && (t = Vt, t !== null)) switch (t.tag) {
              case 3:
                Us(f.nodeValue, a, (t.mode & 1) !== 0);
                break;
              case 5:
                t.memoizedProps.suppressHydrationWarning !== !0 && Us(f.nodeValue, a, (t.mode & 1) !== 0);
            }
            _ && (r.flags |= 4);
          } else f = (a.nodeType === 9 ? a : a.ownerDocument).createTextNode(f), f[Cn] = r, r.stateNode = f;
        }
        return Nt(r), null;
      case 13:
        if (Ye(et), f = r.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
          if (Ze && Ut !== null && (r.mode & 1) !== 0 && (r.flags & 128) === 0) sy(), $i(), r.flags |= 98560, _ = !1;
          else if (_ = Js(r), f !== null && f.dehydrated !== null) {
            if (t === null) {
              if (!_) throw Error(i(318));
              if (_ = r.memoizedState, _ = _ !== null ? _.dehydrated : null, !_) throw Error(i(317));
              _[Cn] = r;
            } else $i(), (r.flags & 128) === 0 && (r.memoizedState = null), r.flags |= 4;
            Nt(r), _ = !1;
          } else cn !== null && (lc(cn), cn = null), _ = !0;
          if (!_) return r.flags & 65536 ? r : null;
        }
        return (r.flags & 128) !== 0 ? (r.lanes = a, r) : (f = f !== null, f !== (t !== null && t.memoizedState !== null) && f && (r.child.flags |= 8192, (r.mode & 1) !== 0 && (t === null || (et.current & 1) !== 0 ? gt === 0 && (gt = 3) : dc())), r.updateQueue !== null && (r.flags |= 4), Nt(r), null);
      case 4:
        return Vi(), Zl(t, r), t === null && jo(r.stateNode.containerInfo), Nt(r), null;
      case 10:
        return Nl(r.type._context), Nt(r), null;
      case 17:
        return qt(r.type) && Ys(), Nt(r), null;
      case 19:
        if (Ye(et), _ = r.memoizedState, _ === null) return Nt(r), null;
        if (f = (r.flags & 128) !== 0, R = _.rendering, R === null) if (f) Go(_, !1);
        else {
          if (gt !== 0 || t !== null && (t.flags & 128) !== 0) for (t = r.child; t !== null; ) {
            if (R = oa(t), R !== null) {
              for (r.flags |= 128, Go(_, !1), f = R.updateQueue, f !== null && (r.updateQueue = f, r.flags |= 4), r.subtreeFlags = 0, f = a, a = r.child; a !== null; ) _ = a, t = f, _.flags &= 14680066, R = _.alternate, R === null ? (_.childLanes = 0, _.lanes = t, _.child = null, _.subtreeFlags = 0, _.memoizedProps = null, _.memoizedState = null, _.updateQueue = null, _.dependencies = null, _.stateNode = null) : (_.childLanes = R.childLanes, _.lanes = R.lanes, _.child = R.child, _.subtreeFlags = 0, _.deletions = null, _.memoizedProps = R.memoizedProps, _.memoizedState = R.memoizedState, _.updateQueue = R.updateQueue, _.type = R.type, t = R.dependencies, _.dependencies = t === null ? null : { lanes: t.lanes, firstContext: t.firstContext }), a = a.sibling;
              return Ue(et, et.current & 1 | 2), r.child;
            }
            t = t.sibling;
          }
          _.tail !== null && Te() > Yi && (r.flags |= 128, f = !0, Go(_, !1), r.lanes = 4194304);
        }
        else {
          if (!f) if (t = oa(R), t !== null) {
            if (r.flags |= 128, f = !0, a = t.updateQueue, a !== null && (r.updateQueue = a, r.flags |= 4), Go(_, !0), _.tail === null && _.tailMode === "hidden" && !R.alternate && !Ze) return Nt(r), null;
          } else 2 * Te() - _.renderingStartTime > Yi && a !== 1073741824 && (r.flags |= 128, f = !0, Go(_, !1), r.lanes = 4194304);
          _.isBackwards ? (R.sibling = r.child, r.child = R) : (a = _.last, a !== null ? a.sibling = R : r.child = R, _.last = R);
        }
        return _.tail !== null ? (r = _.tail, _.rendering = r, _.tail = r.sibling, _.renderingStartTime = Te(), r.sibling = null, a = et.current, Ue(et, f ? a & 1 | 2 : a & 1), r) : (Nt(r), null);
      case 22:
      case 23:
        return fc(), f = r.memoizedState !== null, t !== null && t.memoizedState !== null !== f && (r.flags |= 8192), f && (r.mode & 1) !== 0 ? (Gt & 1073741824) !== 0 && (Nt(r), r.subtreeFlags & 6 && (r.flags |= 8192)) : Nt(r), null;
      case 24:
        return null;
      case 25:
        return null;
    }
    throw Error(i(156, r.tag));
  }
  function A2(t, r) {
    switch (wl(r), r.tag) {
      case 1:
        return qt(r.type) && Ys(), t = r.flags, t & 65536 ? (r.flags = t & -65537 | 128, r) : null;
      case 3:
        return Vi(), Ye(jt), Ye(bt), Al(), t = r.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (r.flags = t & -65537 | 128, r) : null;
      case 5:
        return Il(r), null;
      case 13:
        if (Ye(et), t = r.memoizedState, t !== null && t.dehydrated !== null) {
          if (r.alternate === null) throw Error(i(340));
          $i();
        }
        return t = r.flags, t & 65536 ? (r.flags = t & -65537 | 128, r) : null;
      case 19:
        return Ye(et), null;
      case 4:
        return Vi(), null;
      case 10:
        return Nl(r.type._context), null;
      case 22:
      case 23:
        return fc(), null;
      case 24:
        return null;
      default:
        return null;
    }
  }
  var pa = !1, kt = !1, j2 = typeof WeakSet == "function" ? WeakSet : Set, Se = null;
  function Gi(t, r) {
    var a = t.ref;
    if (a !== null) if (typeof a == "function") try {
      a(null);
    } catch (f) {
      it(t, r, f);
    }
    else a.current = null;
  }
  function Jl(t, r, a) {
    try {
      a();
    } catch (f) {
      it(t, r, f);
    }
  }
  var i0 = !1;
  function q2(t, r) {
    if (fl = js, t = Lv(), rl(t)) {
      if ("selectionStart" in t) var a = { start: t.selectionStart, end: t.selectionEnd };
      else e: {
        a = (a = t.ownerDocument) && a.defaultView || window;
        var f = a.getSelection && a.getSelection();
        if (f && f.rangeCount !== 0) {
          a = f.anchorNode;
          var m = f.anchorOffset, _ = f.focusNode;
          f = f.focusOffset;
          try {
            a.nodeType, _.nodeType;
          } catch {
            a = null;
            break e;
          }
          var R = 0, L = -1, G = -1, oe = 0, fe = 0, he = t, le = null;
          t: for (; ; ) {
            for (var we; he !== a || m !== 0 && he.nodeType !== 3 || (L = R + m), he !== _ || f !== 0 && he.nodeType !== 3 || (G = R + f), he.nodeType === 3 && (R += he.nodeValue.length), (we = he.firstChild) !== null; )
              le = he, he = we;
            for (; ; ) {
              if (he === t) break t;
              if (le === a && ++oe === m && (L = R), le === _ && ++fe === f && (G = R), (we = he.nextSibling) !== null) break;
              he = le, le = he.parentNode;
            }
            he = we;
          }
          a = L === -1 || G === -1 ? null : { start: L, end: G };
        } else a = null;
      }
      a = a || { start: 0, end: 0 };
    } else a = null;
    for (dl = { focusedElem: t, selectionRange: a }, js = !1, Se = r; Se !== null; ) if (r = Se, t = r.child, (r.subtreeFlags & 1028) !== 0 && t !== null) t.return = r, Se = t;
    else for (; Se !== null; ) {
      r = Se;
      try {
        var Ee = r.alternate;
        if ((r.flags & 1024) !== 0) switch (r.tag) {
          case 0:
          case 11:
          case 15:
            break;
          case 1:
            if (Ee !== null) {
              var be = Ee.memoizedProps, st = Ee.memoizedState, ee = r.stateNode, K = ee.getSnapshotBeforeUpdate(r.elementType === r.type ? be : fn(r.type, be), st);
              ee.__reactInternalSnapshotBeforeUpdate = K;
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
      } catch (pe) {
        it(r, r.return, pe);
      }
      if (t = r.sibling, t !== null) {
        t.return = r.return, Se = t;
        break;
      }
      Se = r.return;
    }
    return Ee = i0, i0 = !1, Ee;
  }
  function Wo(t, r, a) {
    var f = r.updateQueue;
    if (f = f !== null ? f.lastEffect : null, f !== null) {
      var m = f = f.next;
      do {
        if ((m.tag & t) === t) {
          var _ = m.destroy;
          m.destroy = void 0, _ !== void 0 && Jl(r, a, _);
        }
        m = m.next;
      } while (m !== f);
    }
  }
  function ga(t, r) {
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
  function ec(t) {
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
  function o0(t) {
    var r = t.alternate;
    r !== null && (t.alternate = null, o0(r)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (r = t.stateNode, r !== null && (delete r[Cn], delete r[Lo], delete r[ml], delete r[v2], delete r[y2])), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
  }
  function s0(t) {
    return t.tag === 5 || t.tag === 3 || t.tag === 4;
  }
  function a0(t) {
    e: for (; ; ) {
      for (; t.sibling === null; ) {
        if (t.return === null || s0(t.return)) return null;
        t = t.return;
      }
      for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
        if (t.flags & 2 || t.child === null || t.tag === 4) continue e;
        t.child.return = t, t = t.child;
      }
      if (!(t.flags & 2)) return t.stateNode;
    }
  }
  function tc(t, r, a) {
    var f = t.tag;
    if (f === 5 || f === 6) t = t.stateNode, r ? a.nodeType === 8 ? a.parentNode.insertBefore(t, r) : a.insertBefore(t, r) : (a.nodeType === 8 ? (r = a.parentNode, r.insertBefore(t, a)) : (r = a, r.appendChild(t)), a = a._reactRootContainer, a != null || r.onclick !== null || (r.onclick = Gs));
    else if (f !== 4 && (t = t.child, t !== null)) for (tc(t, r, a), t = t.sibling; t !== null; ) tc(t, r, a), t = t.sibling;
  }
  function nc(t, r, a) {
    var f = t.tag;
    if (f === 5 || f === 6) t = t.stateNode, r ? a.insertBefore(t, r) : a.appendChild(t);
    else if (f !== 4 && (t = t.child, t !== null)) for (nc(t, r, a), t = t.sibling; t !== null; ) nc(t, r, a), t = t.sibling;
  }
  var St = null, dn = !1;
  function _r(t, r, a) {
    for (a = a.child; a !== null; ) u0(t, r, a), a = a.sibling;
  }
  function u0(t, r, a) {
    if (Ft && typeof Ft.onCommitFiberUnmount == "function") try {
      Ft.onCommitFiberUnmount(bi, a);
    } catch {
    }
    switch (a.tag) {
      case 5:
        kt || Gi(a, r);
      case 6:
        var f = St, m = dn;
        St = null, _r(t, r, a), St = f, dn = m, St !== null && (dn ? (t = St, a = a.stateNode, t.nodeType === 8 ? t.parentNode.removeChild(a) : t.removeChild(a)) : St.removeChild(a.stateNode));
        break;
      case 18:
        St !== null && (dn ? (t = St, a = a.stateNode, t.nodeType === 8 ? gl(t.parentNode, a) : t.nodeType === 1 && gl(t, a), Co(t)) : gl(St, a.stateNode));
        break;
      case 4:
        f = St, m = dn, St = a.stateNode.containerInfo, dn = !0, _r(t, r, a), St = f, dn = m;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        if (!kt && (f = a.updateQueue, f !== null && (f = f.lastEffect, f !== null))) {
          m = f = f.next;
          do {
            var _ = m, R = _.destroy;
            _ = _.tag, R !== void 0 && ((_ & 2) !== 0 || (_ & 4) !== 0) && Jl(a, r, R), m = m.next;
          } while (m !== f);
        }
        _r(t, r, a);
        break;
      case 1:
        if (!kt && (Gi(a, r), f = a.stateNode, typeof f.componentWillUnmount == "function")) try {
          f.props = a.memoizedProps, f.state = a.memoizedState, f.componentWillUnmount();
        } catch (L) {
          it(a, r, L);
        }
        _r(t, r, a);
        break;
      case 21:
        _r(t, r, a);
        break;
      case 22:
        a.mode & 1 ? (kt = (f = kt) || a.memoizedState !== null, _r(t, r, a), kt = f) : _r(t, r, a);
        break;
      default:
        _r(t, r, a);
    }
  }
  function l0(t) {
    var r = t.updateQueue;
    if (r !== null) {
      t.updateQueue = null;
      var a = t.stateNode;
      a === null && (a = t.stateNode = new j2()), r.forEach(function(f) {
        var m = V2.bind(null, t, f);
        a.has(f) || (a.add(f), f.then(m, m));
      });
    }
  }
  function hn(t, r) {
    var a = r.deletions;
    if (a !== null) for (var f = 0; f < a.length; f++) {
      var m = a[f];
      try {
        var _ = t, R = r, L = R;
        e: for (; L !== null; ) {
          switch (L.tag) {
            case 5:
              St = L.stateNode, dn = !1;
              break e;
            case 3:
              St = L.stateNode.containerInfo, dn = !0;
              break e;
            case 4:
              St = L.stateNode.containerInfo, dn = !0;
              break e;
          }
          L = L.return;
        }
        if (St === null) throw Error(i(160));
        u0(_, R, m), St = null, dn = !1;
        var G = m.alternate;
        G !== null && (G.return = null), m.return = null;
      } catch (oe) {
        it(m, r, oe);
      }
    }
    if (r.subtreeFlags & 12854) for (r = r.child; r !== null; ) c0(r, t), r = r.sibling;
  }
  function c0(t, r) {
    var a = t.alternate, f = t.flags;
    switch (t.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        if (hn(r, t), Rn(t), f & 4) {
          try {
            Wo(3, t, t.return), ga(3, t);
          } catch (be) {
            it(t, t.return, be);
          }
          try {
            Wo(5, t, t.return);
          } catch (be) {
            it(t, t.return, be);
          }
        }
        break;
      case 1:
        hn(r, t), Rn(t), f & 512 && a !== null && Gi(a, a.return);
        break;
      case 5:
        if (hn(r, t), Rn(t), f & 512 && a !== null && Gi(a, a.return), t.flags & 32) {
          var m = t.stateNode;
          try {
            Qe(m, "");
          } catch (be) {
            it(t, t.return, be);
          }
        }
        if (f & 4 && (m = t.stateNode, m != null)) {
          var _ = t.memoizedProps, R = a !== null ? a.memoizedProps : _, L = t.type, G = t.updateQueue;
          if (t.updateQueue = null, G !== null) try {
            L === "input" && _.type === "radio" && _.name != null && Me(m, _), tr(L, R);
            var oe = tr(L, _);
            for (R = 0; R < G.length; R += 2) {
              var fe = G[R], he = G[R + 1];
              fe === "style" ? lt(m, he) : fe === "dangerouslySetInnerHTML" ? Ve(m, he) : fe === "children" ? Qe(m, he) : w(m, fe, he, oe);
            }
            switch (L) {
              case "input":
                _e(m, _);
                break;
              case "textarea":
                at(m, _);
                break;
              case "select":
                var le = m._wrapperState.wasMultiple;
                m._wrapperState.wasMultiple = !!_.multiple;
                var we = _.value;
                we != null ? Be(m, !!_.multiple, we, !1) : le !== !!_.multiple && (_.defaultValue != null ? Be(
                  m,
                  !!_.multiple,
                  _.defaultValue,
                  !0
                ) : Be(m, !!_.multiple, _.multiple ? [] : "", !1));
            }
            m[Lo] = _;
          } catch (be) {
            it(t, t.return, be);
          }
        }
        break;
      case 6:
        if (hn(r, t), Rn(t), f & 4) {
          if (t.stateNode === null) throw Error(i(162));
          m = t.stateNode, _ = t.memoizedProps;
          try {
            m.nodeValue = _;
          } catch (be) {
            it(t, t.return, be);
          }
        }
        break;
      case 3:
        if (hn(r, t), Rn(t), f & 4 && a !== null && a.memoizedState.isDehydrated) try {
          Co(r.containerInfo);
        } catch (be) {
          it(t, t.return, be);
        }
        break;
      case 4:
        hn(r, t), Rn(t);
        break;
      case 13:
        hn(r, t), Rn(t), m = t.child, m.flags & 8192 && (_ = m.memoizedState !== null, m.stateNode.isHidden = _, !_ || m.alternate !== null && m.alternate.memoizedState !== null || (oc = Te())), f & 4 && l0(t);
        break;
      case 22:
        if (fe = a !== null && a.memoizedState !== null, t.mode & 1 ? (kt = (oe = kt) || fe, hn(r, t), kt = oe) : hn(r, t), Rn(t), f & 8192) {
          if (oe = t.memoizedState !== null, (t.stateNode.isHidden = oe) && !fe && (t.mode & 1) !== 0) for (Se = t, fe = t.child; fe !== null; ) {
            for (he = Se = fe; Se !== null; ) {
              switch (le = Se, we = le.child, le.tag) {
                case 0:
                case 11:
                case 14:
                case 15:
                  Wo(4, le, le.return);
                  break;
                case 1:
                  Gi(le, le.return);
                  var Ee = le.stateNode;
                  if (typeof Ee.componentWillUnmount == "function") {
                    f = le, a = le.return;
                    try {
                      r = f, Ee.props = r.memoizedProps, Ee.state = r.memoizedState, Ee.componentWillUnmount();
                    } catch (be) {
                      it(f, a, be);
                    }
                  }
                  break;
                case 5:
                  Gi(le, le.return);
                  break;
                case 22:
                  if (le.memoizedState !== null) {
                    h0(he);
                    continue;
                  }
              }
              we !== null ? (we.return = le, Se = we) : h0(he);
            }
            fe = fe.sibling;
          }
          e: for (fe = null, he = t; ; ) {
            if (he.tag === 5) {
              if (fe === null) {
                fe = he;
                try {
                  m = he.stateNode, oe ? (_ = m.style, typeof _.setProperty == "function" ? _.setProperty("display", "none", "important") : _.display = "none") : (L = he.stateNode, G = he.memoizedProps.style, R = G != null && G.hasOwnProperty("display") ? G.display : null, L.style.display = ot("display", R));
                } catch (be) {
                  it(t, t.return, be);
                }
              }
            } else if (he.tag === 6) {
              if (fe === null) try {
                he.stateNode.nodeValue = oe ? "" : he.memoizedProps;
              } catch (be) {
                it(t, t.return, be);
              }
            } else if ((he.tag !== 22 && he.tag !== 23 || he.memoizedState === null || he === t) && he.child !== null) {
              he.child.return = he, he = he.child;
              continue;
            }
            if (he === t) break e;
            for (; he.sibling === null; ) {
              if (he.return === null || he.return === t) break e;
              fe === he && (fe = null), he = he.return;
            }
            fe === he && (fe = null), he.sibling.return = he.return, he = he.sibling;
          }
        }
        break;
      case 19:
        hn(r, t), Rn(t), f & 4 && l0(t);
        break;
      case 21:
        break;
      default:
        hn(
          r,
          t
        ), Rn(t);
    }
  }
  function Rn(t) {
    var r = t.flags;
    if (r & 2) {
      try {
        e: {
          for (var a = t.return; a !== null; ) {
            if (s0(a)) {
              var f = a;
              break e;
            }
            a = a.return;
          }
          throw Error(i(160));
        }
        switch (f.tag) {
          case 5:
            var m = f.stateNode;
            f.flags & 32 && (Qe(m, ""), f.flags &= -33);
            var _ = a0(t);
            nc(t, _, m);
            break;
          case 3:
          case 4:
            var R = f.stateNode.containerInfo, L = a0(t);
            tc(t, L, R);
            break;
          default:
            throw Error(i(161));
        }
      } catch (G) {
        it(t, t.return, G);
      }
      t.flags &= -3;
    }
    r & 4096 && (t.flags &= -4097);
  }
  function L2(t, r, a) {
    Se = t, f0(t);
  }
  function f0(t, r, a) {
    for (var f = (t.mode & 1) !== 0; Se !== null; ) {
      var m = Se, _ = m.child;
      if (m.tag === 22 && f) {
        var R = m.memoizedState !== null || pa;
        if (!R) {
          var L = m.alternate, G = L !== null && L.memoizedState !== null || kt;
          L = pa;
          var oe = kt;
          if (pa = R, (kt = G) && !oe) for (Se = m; Se !== null; ) R = Se, G = R.child, R.tag === 22 && R.memoizedState !== null ? p0(m) : G !== null ? (G.return = R, Se = G) : p0(m);
          for (; _ !== null; ) Se = _, f0(_), _ = _.sibling;
          Se = m, pa = L, kt = oe;
        }
        d0(t);
      } else (m.subtreeFlags & 8772) !== 0 && _ !== null ? (_.return = m, Se = _) : d0(t);
    }
  }
  function d0(t) {
    for (; Se !== null; ) {
      var r = Se;
      if ((r.flags & 8772) !== 0) {
        var a = r.alternate;
        try {
          if ((r.flags & 8772) !== 0) switch (r.tag) {
            case 0:
            case 11:
            case 15:
              kt || ga(5, r);
              break;
            case 1:
              var f = r.stateNode;
              if (r.flags & 4 && !kt) if (a === null) f.componentDidMount();
              else {
                var m = r.elementType === r.type ? a.memoizedProps : fn(r.type, a.memoizedProps);
                f.componentDidUpdate(m, a.memoizedState, f.__reactInternalSnapshotBeforeUpdate);
              }
              var _ = r.updateQueue;
              _ !== null && hy(r, _, f);
              break;
            case 3:
              var R = r.updateQueue;
              if (R !== null) {
                if (a = null, r.child !== null) switch (r.child.tag) {
                  case 5:
                    a = r.child.stateNode;
                    break;
                  case 1:
                    a = r.child.stateNode;
                }
                hy(r, R, a);
              }
              break;
            case 5:
              var L = r.stateNode;
              if (a === null && r.flags & 4) {
                a = L;
                var G = r.memoizedProps;
                switch (r.type) {
                  case "button":
                  case "input":
                  case "select":
                  case "textarea":
                    G.autoFocus && a.focus();
                    break;
                  case "img":
                    G.src && (a.src = G.src);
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
                var oe = r.alternate;
                if (oe !== null) {
                  var fe = oe.memoizedState;
                  if (fe !== null) {
                    var he = fe.dehydrated;
                    he !== null && Co(he);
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
          kt || r.flags & 512 && ec(r);
        } catch (le) {
          it(r, r.return, le);
        }
      }
      if (r === t) {
        Se = null;
        break;
      }
      if (a = r.sibling, a !== null) {
        a.return = r.return, Se = a;
        break;
      }
      Se = r.return;
    }
  }
  function h0(t) {
    for (; Se !== null; ) {
      var r = Se;
      if (r === t) {
        Se = null;
        break;
      }
      var a = r.sibling;
      if (a !== null) {
        a.return = r.return, Se = a;
        break;
      }
      Se = r.return;
    }
  }
  function p0(t) {
    for (; Se !== null; ) {
      var r = Se;
      try {
        switch (r.tag) {
          case 0:
          case 11:
          case 15:
            var a = r.return;
            try {
              ga(4, r);
            } catch (G) {
              it(r, a, G);
            }
            break;
          case 1:
            var f = r.stateNode;
            if (typeof f.componentDidMount == "function") {
              var m = r.return;
              try {
                f.componentDidMount();
              } catch (G) {
                it(r, m, G);
              }
            }
            var _ = r.return;
            try {
              ec(r);
            } catch (G) {
              it(r, _, G);
            }
            break;
          case 5:
            var R = r.return;
            try {
              ec(r);
            } catch (G) {
              it(r, R, G);
            }
        }
      } catch (G) {
        it(r, r.return, G);
      }
      if (r === t) {
        Se = null;
        break;
      }
      var L = r.sibling;
      if (L !== null) {
        L.return = r.return, Se = L;
        break;
      }
      Se = r.return;
    }
  }
  var O2 = Math.ceil, ma = N.ReactCurrentDispatcher, rc = N.ReactCurrentOwner, tn = N.ReactCurrentBatchConfig, De = 0, vt = null, ct = null, Et = 0, Gt = 0, Wi = pr(0), gt = 0, Yo = null, ti = 0, va = 0, ic = 0, Xo = null, Ot = null, oc = 0, Yi = 1 / 0, Wn = null, ya = !1, sc = null, wr = null, _a = !1, xr = null, wa = 0, Ko = 0, ac = null, xa = -1, Sa = 0;
  function Pt() {
    return (De & 6) !== 0 ? Te() : xa !== -1 ? xa : xa = Te();
  }
  function Sr(t) {
    return (t.mode & 1) === 0 ? 1 : (De & 2) !== 0 && Et !== 0 ? Et & -Et : w2.transition !== null ? (Sa === 0 && (Sa = Is()), Sa) : (t = Fe, t !== 0 || (t = window.event, t = t === void 0 ? 16 : mv(t.type)), t);
  }
  function pn(t, r, a, f) {
    if (50 < Ko) throw Ko = 0, ac = null, Error(i(185));
    Wr(t, a, f), ((De & 2) === 0 || t !== vt) && (t === vt && ((De & 2) === 0 && (va |= a), gt === 4 && Er(t, Et)), Dt(t, f), a === 1 && De === 0 && (r.mode & 1) === 0 && (Yi = Te() + 500, Ks && mr()));
  }
  function Dt(t, r) {
    var a = t.callbackNode;
    Ts(t, r);
    var f = zn(t, t === vt ? Et : 0);
    if (f === 0) a !== null && ce(a), t.callbackNode = null, t.callbackPriority = 0;
    else if (r = f & -f, t.callbackPriority !== r) {
      if (a != null && ce(a), r === 1) t.tag === 0 ? _2(m0.bind(null, t)) : ty(m0.bind(null, t)), g2(function() {
        (De & 6) === 0 && mr();
      }), a = null;
      else {
        switch (uv(f)) {
          case 1:
            a = Ge;
            break;
          case 4:
            a = xt;
            break;
          case 16:
            a = At;
            break;
          case 536870912:
            a = Vr;
            break;
          default:
            a = At;
        }
        a = b0(a, g0.bind(null, t));
      }
      t.callbackPriority = r, t.callbackNode = a;
    }
  }
  function g0(t, r) {
    if (xa = -1, Sa = 0, (De & 6) !== 0) throw Error(i(327));
    var a = t.callbackNode;
    if (Xi() && t.callbackNode !== a) return null;
    var f = zn(t, t === vt ? Et : 0);
    if (f === 0) return null;
    if ((f & 30) !== 0 || (f & t.expiredLanes) !== 0 || r) r = Ea(t, f);
    else {
      r = f;
      var m = De;
      De |= 2;
      var _ = y0();
      (vt !== t || Et !== r) && (Wn = null, Yi = Te() + 500, ri(t, r));
      do
        try {
          $2();
          break;
        } catch (L) {
          v0(t, L);
        }
      while (!0);
      Cl(), ma.current = _, De = m, ct !== null ? r = 0 : (vt = null, Et = 0, r = gt);
    }
    if (r !== 0) {
      if (r === 2 && (m = wo(t), m !== 0 && (f = m, r = uc(t, m))), r === 1) throw a = Yo, ri(t, 0), Er(t, f), Dt(t, Te()), a;
      if (r === 6) Er(t, f);
      else {
        if (m = t.current.alternate, (f & 30) === 0 && !D2(m) && (r = Ea(t, f), r === 2 && (_ = wo(t), _ !== 0 && (f = _, r = uc(t, _))), r === 1)) throw a = Yo, ri(t, 0), Er(t, f), Dt(t, Te()), a;
        switch (t.finishedWork = m, t.finishedLanes = f, r) {
          case 0:
          case 1:
            throw Error(i(345));
          case 2:
            ii(t, Ot, Wn);
            break;
          case 3:
            if (Er(t, f), (f & 130023424) === f && (r = oc + 500 - Te(), 10 < r)) {
              if (zn(t, 0) !== 0) break;
              if (m = t.suspendedLanes, (m & f) !== f) {
                Pt(), t.pingedLanes |= t.suspendedLanes & m;
                break;
              }
              t.timeoutHandle = pl(ii.bind(null, t, Ot, Wn), r);
              break;
            }
            ii(t, Ot, Wn);
            break;
          case 4:
            if (Er(t, f), (f & 4194240) === f) break;
            for (r = t.eventTimes, m = -1; 0 < f; ) {
              var R = 31 - Ht(f);
              _ = 1 << R, R = r[R], R > m && (m = R), f &= ~_;
            }
            if (f = m, f = Te() - f, f = (120 > f ? 120 : 480 > f ? 480 : 1080 > f ? 1080 : 1920 > f ? 1920 : 3e3 > f ? 3e3 : 4320 > f ? 4320 : 1960 * O2(f / 1960)) - f, 10 < f) {
              t.timeoutHandle = pl(ii.bind(null, t, Ot, Wn), f);
              break;
            }
            ii(t, Ot, Wn);
            break;
          case 5:
            ii(t, Ot, Wn);
            break;
          default:
            throw Error(i(329));
        }
      }
    }
    return Dt(t, Te()), t.callbackNode === a ? g0.bind(null, t) : null;
  }
  function uc(t, r) {
    var a = Xo;
    return t.current.memoizedState.isDehydrated && (ri(t, r).flags |= 256), t = Ea(t, r), t !== 2 && (r = Ot, Ot = a, r !== null && lc(r)), t;
  }
  function lc(t) {
    Ot === null ? Ot = t : Ot.push.apply(Ot, t);
  }
  function D2(t) {
    for (var r = t; ; ) {
      if (r.flags & 16384) {
        var a = r.updateQueue;
        if (a !== null && (a = a.stores, a !== null)) for (var f = 0; f < a.length; f++) {
          var m = a[f], _ = m.getSnapshot;
          m = m.value;
          try {
            if (!ln(_(), m)) return !1;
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
  function Er(t, r) {
    for (r &= ~ic, r &= ~va, t.suspendedLanes |= r, t.pingedLanes &= ~r, t = t.expirationTimes; 0 < r; ) {
      var a = 31 - Ht(r), f = 1 << a;
      t[a] = -1, r &= ~f;
    }
  }
  function m0(t) {
    if ((De & 6) !== 0) throw Error(i(327));
    Xi();
    var r = zn(t, 0);
    if ((r & 1) === 0) return Dt(t, Te()), null;
    var a = Ea(t, r);
    if (t.tag !== 0 && a === 2) {
      var f = wo(t);
      f !== 0 && (r = f, a = uc(t, f));
    }
    if (a === 1) throw a = Yo, ri(t, 0), Er(t, r), Dt(t, Te()), a;
    if (a === 6) throw Error(i(345));
    return t.finishedWork = t.current.alternate, t.finishedLanes = r, ii(t, Ot, Wn), Dt(t, Te()), null;
  }
  function cc(t, r) {
    var a = De;
    De |= 1;
    try {
      return t(r);
    } finally {
      De = a, De === 0 && (Yi = Te() + 500, Ks && mr());
    }
  }
  function ni(t) {
    xr !== null && xr.tag === 0 && (De & 6) === 0 && Xi();
    var r = De;
    De |= 1;
    var a = tn.transition, f = Fe;
    try {
      if (tn.transition = null, Fe = 1, t) return t();
    } finally {
      Fe = f, tn.transition = a, De = r, (De & 6) === 0 && mr();
    }
  }
  function fc() {
    Gt = Wi.current, Ye(Wi);
  }
  function ri(t, r) {
    t.finishedWork = null, t.finishedLanes = 0;
    var a = t.timeoutHandle;
    if (a !== -1 && (t.timeoutHandle = -1, p2(a)), ct !== null) for (a = ct.return; a !== null; ) {
      var f = a;
      switch (wl(f), f.tag) {
        case 1:
          f = f.type.childContextTypes, f != null && Ys();
          break;
        case 3:
          Vi(), Ye(jt), Ye(bt), Al();
          break;
        case 5:
          Il(f);
          break;
        case 4:
          Vi();
          break;
        case 13:
          Ye(et);
          break;
        case 19:
          Ye(et);
          break;
        case 10:
          Nl(f.type._context);
          break;
        case 22:
        case 23:
          fc();
      }
      a = a.return;
    }
    if (vt = t, ct = t = br(t.current, null), Et = Gt = r, gt = 0, Yo = null, ic = va = ti = 0, Ot = Xo = null, Zr !== null) {
      for (r = 0; r < Zr.length; r++) if (a = Zr[r], f = a.interleaved, f !== null) {
        a.interleaved = null;
        var m = f.next, _ = a.pending;
        if (_ !== null) {
          var R = _.next;
          _.next = m, f.next = R;
        }
        a.pending = f;
      }
      Zr = null;
    }
    return t;
  }
  function v0(t, r) {
    do {
      var a = ct;
      try {
        if (Cl(), sa.current = ca, aa) {
          for (var f = tt.memoizedState; f !== null; ) {
            var m = f.queue;
            m !== null && (m.pending = null), f = f.next;
          }
          aa = !1;
        }
        if (ei = 0, mt = pt = tt = null, Ho = !1, Bo = 0, rc.current = null, a === null || a.return === null) {
          gt = 1, Yo = r, ct = null;
          break;
        }
        e: {
          var _ = t, R = a.return, L = a, G = r;
          if (r = Et, L.flags |= 32768, G !== null && typeof G == "object" && typeof G.then == "function") {
            var oe = G, fe = L, he = fe.tag;
            if ((fe.mode & 1) === 0 && (he === 0 || he === 11 || he === 15)) {
              var le = fe.alternate;
              le ? (fe.updateQueue = le.updateQueue, fe.memoizedState = le.memoizedState, fe.lanes = le.lanes) : (fe.updateQueue = null, fe.memoizedState = null);
            }
            var we = Hy(R);
            if (we !== null) {
              we.flags &= -257, By(we, R, L, _, r), we.mode & 1 && Fy(_, oe, r), r = we, G = oe;
              var Ee = r.updateQueue;
              if (Ee === null) {
                var be = /* @__PURE__ */ new Set();
                be.add(G), r.updateQueue = be;
              } else Ee.add(G);
              break e;
            } else {
              if ((r & 1) === 0) {
                Fy(_, oe, r), dc();
                break e;
              }
              G = Error(i(426));
            }
          } else if (Ze && L.mode & 1) {
            var st = Hy(R);
            if (st !== null) {
              (st.flags & 65536) === 0 && (st.flags |= 256), By(st, R, L, _, r), El(Ui(G, L));
              break e;
            }
          }
          _ = G = Ui(G, L), gt !== 4 && (gt = 2), Xo === null ? Xo = [_] : Xo.push(_), _ = R;
          do {
            switch (_.tag) {
              case 3:
                _.flags |= 65536, r &= -r, _.lanes |= r;
                var ee = zy(_, G, r);
                dy(_, ee);
                break e;
              case 1:
                L = G;
                var K = _.type, ie = _.stateNode;
                if ((_.flags & 128) === 0 && (typeof K.getDerivedStateFromError == "function" || ie !== null && typeof ie.componentDidCatch == "function" && (wr === null || !wr.has(ie)))) {
                  _.flags |= 65536, r &= -r, _.lanes |= r;
                  var pe = $y(_, L, r);
                  dy(_, pe);
                  break e;
                }
            }
            _ = _.return;
          } while (_ !== null);
        }
        w0(a);
      } catch (Ce) {
        r = Ce, ct === a && a !== null && (ct = a = a.return);
        continue;
      }
      break;
    } while (!0);
  }
  function y0() {
    var t = ma.current;
    return ma.current = ca, t === null ? ca : t;
  }
  function dc() {
    (gt === 0 || gt === 3 || gt === 2) && (gt = 4), vt === null || (ti & 268435455) === 0 && (va & 268435455) === 0 || Er(vt, Et);
  }
  function Ea(t, r) {
    var a = De;
    De |= 2;
    var f = y0();
    (vt !== t || Et !== r) && (Wn = null, ri(t, r));
    do
      try {
        z2();
        break;
      } catch (m) {
        v0(t, m);
      }
    while (!0);
    if (Cl(), De = a, ma.current = f, ct !== null) throw Error(i(261));
    return vt = null, Et = 0, gt;
  }
  function z2() {
    for (; ct !== null; ) _0(ct);
  }
  function $2() {
    for (; ct !== null && !Ne(); ) _0(ct);
  }
  function _0(t) {
    var r = E0(t.alternate, t, Gt);
    t.memoizedProps = t.pendingProps, r === null ? w0(t) : ct = r, rc.current = null;
  }
  function w0(t) {
    var r = t;
    do {
      var a = r.alternate;
      if (t = r.return, (r.flags & 32768) === 0) {
        if (a = P2(a, r, Gt), a !== null) {
          ct = a;
          return;
        }
      } else {
        if (a = A2(a, r), a !== null) {
          a.flags &= 32767, ct = a;
          return;
        }
        if (t !== null) t.flags |= 32768, t.subtreeFlags = 0, t.deletions = null;
        else {
          gt = 6, ct = null;
          return;
        }
      }
      if (r = r.sibling, r !== null) {
        ct = r;
        return;
      }
      ct = r = t;
    } while (r !== null);
    gt === 0 && (gt = 5);
  }
  function ii(t, r, a) {
    var f = Fe, m = tn.transition;
    try {
      tn.transition = null, Fe = 1, F2(t, r, a, f);
    } finally {
      tn.transition = m, Fe = f;
    }
    return null;
  }
  function F2(t, r, a, f) {
    do
      Xi();
    while (xr !== null);
    if ((De & 6) !== 0) throw Error(i(327));
    a = t.finishedWork;
    var m = t.finishedLanes;
    if (a === null) return null;
    if (t.finishedWork = null, t.finishedLanes = 0, a === t.current) throw Error(i(177));
    t.callbackNode = null, t.callbackPriority = 0;
    var _ = a.lanes | a.childLanes;
    if (Bu(t, _), t === vt && (ct = vt = null, Et = 0), (a.subtreeFlags & 2064) === 0 && (a.flags & 2064) === 0 || _a || (_a = !0, b0(At, function() {
      return Xi(), null;
    })), _ = (a.flags & 15990) !== 0, (a.subtreeFlags & 15990) !== 0 || _) {
      _ = tn.transition, tn.transition = null;
      var R = Fe;
      Fe = 1;
      var L = De;
      De |= 4, rc.current = null, q2(t, a), c0(a, t), a2(dl), js = !!fl, dl = fl = null, t.current = a, L2(a), ze(), De = L, Fe = R, tn.transition = _;
    } else t.current = a;
    if (_a && (_a = !1, xr = t, wa = m), _ = t.pendingLanes, _ === 0 && (wr = null), Du(a.stateNode), Dt(t, Te()), r !== null) for (f = t.onRecoverableError, a = 0; a < r.length; a++) m = r[a], f(m.value, { componentStack: m.stack, digest: m.digest });
    if (ya) throw ya = !1, t = sc, sc = null, t;
    return (wa & 1) !== 0 && t.tag !== 0 && Xi(), _ = t.pendingLanes, (_ & 1) !== 0 ? t === ac ? Ko++ : (Ko = 0, ac = t) : Ko = 0, mr(), null;
  }
  function Xi() {
    if (xr !== null) {
      var t = uv(wa), r = tn.transition, a = Fe;
      try {
        if (tn.transition = null, Fe = 16 > t ? 16 : t, xr === null) var f = !1;
        else {
          if (t = xr, xr = null, wa = 0, (De & 6) !== 0) throw Error(i(331));
          var m = De;
          for (De |= 4, Se = t.current; Se !== null; ) {
            var _ = Se, R = _.child;
            if ((Se.flags & 16) !== 0) {
              var L = _.deletions;
              if (L !== null) {
                for (var G = 0; G < L.length; G++) {
                  var oe = L[G];
                  for (Se = oe; Se !== null; ) {
                    var fe = Se;
                    switch (fe.tag) {
                      case 0:
                      case 11:
                      case 15:
                        Wo(8, fe, _);
                    }
                    var he = fe.child;
                    if (he !== null) he.return = fe, Se = he;
                    else for (; Se !== null; ) {
                      fe = Se;
                      var le = fe.sibling, we = fe.return;
                      if (o0(fe), fe === oe) {
                        Se = null;
                        break;
                      }
                      if (le !== null) {
                        le.return = we, Se = le;
                        break;
                      }
                      Se = we;
                    }
                  }
                }
                var Ee = _.alternate;
                if (Ee !== null) {
                  var be = Ee.child;
                  if (be !== null) {
                    Ee.child = null;
                    do {
                      var st = be.sibling;
                      be.sibling = null, be = st;
                    } while (be !== null);
                  }
                }
                Se = _;
              }
            }
            if ((_.subtreeFlags & 2064) !== 0 && R !== null) R.return = _, Se = R;
            else e: for (; Se !== null; ) {
              if (_ = Se, (_.flags & 2048) !== 0) switch (_.tag) {
                case 0:
                case 11:
                case 15:
                  Wo(9, _, _.return);
              }
              var ee = _.sibling;
              if (ee !== null) {
                ee.return = _.return, Se = ee;
                break e;
              }
              Se = _.return;
            }
          }
          var K = t.current;
          for (Se = K; Se !== null; ) {
            R = Se;
            var ie = R.child;
            if ((R.subtreeFlags & 2064) !== 0 && ie !== null) ie.return = R, Se = ie;
            else e: for (R = K; Se !== null; ) {
              if (L = Se, (L.flags & 2048) !== 0) try {
                switch (L.tag) {
                  case 0:
                  case 11:
                  case 15:
                    ga(9, L);
                }
              } catch (Ce) {
                it(L, L.return, Ce);
              }
              if (L === R) {
                Se = null;
                break e;
              }
              var pe = L.sibling;
              if (pe !== null) {
                pe.return = L.return, Se = pe;
                break e;
              }
              Se = L.return;
            }
          }
          if (De = m, mr(), Ft && typeof Ft.onPostCommitFiberRoot == "function") try {
            Ft.onPostCommitFiberRoot(bi, t);
          } catch {
          }
          f = !0;
        }
        return f;
      } finally {
        Fe = a, tn.transition = r;
      }
    }
    return !1;
  }
  function x0(t, r, a) {
    r = Ui(a, r), r = zy(t, r, 1), t = yr(t, r, 1), r = Pt(), t !== null && (Wr(t, 1, r), Dt(t, r));
  }
  function it(t, r, a) {
    if (t.tag === 3) x0(t, t, a);
    else for (; r !== null; ) {
      if (r.tag === 3) {
        x0(r, t, a);
        break;
      } else if (r.tag === 1) {
        var f = r.stateNode;
        if (typeof r.type.getDerivedStateFromError == "function" || typeof f.componentDidCatch == "function" && (wr === null || !wr.has(f))) {
          t = Ui(a, t), t = $y(r, t, 1), r = yr(r, t, 1), t = Pt(), r !== null && (Wr(r, 1, t), Dt(r, t));
          break;
        }
      }
      r = r.return;
    }
  }
  function H2(t, r, a) {
    var f = t.pingCache;
    f !== null && f.delete(r), r = Pt(), t.pingedLanes |= t.suspendedLanes & a, vt === t && (Et & a) === a && (gt === 4 || gt === 3 && (Et & 130023424) === Et && 500 > Te() - oc ? ri(t, 0) : ic |= a), Dt(t, r);
  }
  function S0(t, r) {
    r === 0 && ((t.mode & 1) === 0 ? r = 1 : (r = Ni, Ni <<= 1, (Ni & 130023424) === 0 && (Ni = 4194304)));
    var a = Pt();
    t = Vn(t, r), t !== null && (Wr(t, r, a), Dt(t, a));
  }
  function B2(t) {
    var r = t.memoizedState, a = 0;
    r !== null && (a = r.retryLane), S0(t, a);
  }
  function V2(t, r) {
    var a = 0;
    switch (t.tag) {
      case 13:
        var f = t.stateNode, m = t.memoizedState;
        m !== null && (a = m.retryLane);
        break;
      case 19:
        f = t.stateNode;
        break;
      default:
        throw Error(i(314));
    }
    f !== null && f.delete(r), S0(t, a);
  }
  var E0;
  E0 = function(t, r, a) {
    if (t !== null) if (t.memoizedProps !== r.pendingProps || jt.current) Lt = !0;
    else {
      if ((t.lanes & a) === 0 && (r.flags & 128) === 0) return Lt = !1, I2(t, r, a);
      Lt = (t.flags & 131072) !== 0;
    }
    else Lt = !1, Ze && (r.flags & 1048576) !== 0 && ny(r, Zs, r.index);
    switch (r.lanes = 0, r.tag) {
      case 2:
        var f = r.type;
        ha(t, r), t = r.pendingProps;
        var m = Oi(r, bt.current);
        Bi(r, a), m = Ll(null, r, f, t, m, a);
        var _ = Ol();
        return r.flags |= 1, typeof m == "object" && m !== null && typeof m.render == "function" && m.$$typeof === void 0 ? (r.tag = 1, r.memoizedState = null, r.updateQueue = null, qt(f) ? (_ = !0, Xs(r)) : _ = !1, r.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, Ml(r), m.updater = fa, r.stateNode = m, m._reactInternals = r, Bl(r, f, t, a), r = Wl(null, r, f, !0, _, a)) : (r.tag = 0, Ze && _ && _l(r), It(null, r, m, a), r = r.child), r;
      case 16:
        f = r.elementType;
        e: {
          switch (ha(t, r), t = r.pendingProps, m = f._init, f = m(f._payload), r.type = f, m = r.tag = G2(f), t = fn(f, t), m) {
            case 0:
              r = Gl(null, r, f, t, a);
              break e;
            case 1:
              r = Xy(null, r, f, t, a);
              break e;
            case 11:
              r = Vy(null, r, f, t, a);
              break e;
            case 14:
              r = Uy(null, r, f, fn(f.type, t), a);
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
        return f = r.type, m = r.pendingProps, m = r.elementType === f ? m : fn(f, m), Gl(t, r, f, m, a);
      case 1:
        return f = r.type, m = r.pendingProps, m = r.elementType === f ? m : fn(f, m), Xy(t, r, f, m, a);
      case 3:
        e: {
          if (Ky(r), t === null) throw Error(i(387));
          f = r.pendingProps, _ = r.memoizedState, m = _.element, fy(t, r), ia(r, f, null, a);
          var R = r.memoizedState;
          if (f = R.element, _.isDehydrated) if (_ = { element: f, isDehydrated: !1, cache: R.cache, pendingSuspenseBoundaries: R.pendingSuspenseBoundaries, transitions: R.transitions }, r.updateQueue.baseState = _, r.memoizedState = _, r.flags & 256) {
            m = Ui(Error(i(423)), r), r = Qy(t, r, f, a, m);
            break e;
          } else if (f !== m) {
            m = Ui(Error(i(424)), r), r = Qy(t, r, f, a, m);
            break e;
          } else for (Ut = hr(r.stateNode.containerInfo.firstChild), Vt = r, Ze = !0, cn = null, a = ly(r, null, f, a), r.child = a; a; ) a.flags = a.flags & -3 | 4096, a = a.sibling;
          else {
            if ($i(), f === m) {
              r = Gn(t, r, a);
              break e;
            }
            It(t, r, f, a);
          }
          r = r.child;
        }
        return r;
      case 5:
        return py(r), t === null && Sl(r), f = r.type, m = r.pendingProps, _ = t !== null ? t.memoizedProps : null, R = m.children, hl(f, m) ? R = null : _ !== null && hl(f, _) && (r.flags |= 32), Yy(t, r), It(t, r, R, a), r.child;
      case 6:
        return t === null && Sl(r), null;
      case 13:
        return Zy(t, r, a);
      case 4:
        return Tl(r, r.stateNode.containerInfo), f = r.pendingProps, t === null ? r.child = Fi(r, null, f, a) : It(t, r, f, a), r.child;
      case 11:
        return f = r.type, m = r.pendingProps, m = r.elementType === f ? m : fn(f, m), Vy(t, r, f, m, a);
      case 7:
        return It(t, r, r.pendingProps, a), r.child;
      case 8:
        return It(t, r, r.pendingProps.children, a), r.child;
      case 12:
        return It(t, r, r.pendingProps.children, a), r.child;
      case 10:
        e: {
          if (f = r.type._context, m = r.pendingProps, _ = r.memoizedProps, R = m.value, Ue(ta, f._currentValue), f._currentValue = R, _ !== null) if (ln(_.value, R)) {
            if (_.children === m.children && !jt.current) {
              r = Gn(t, r, a);
              break e;
            }
          } else for (_ = r.child, _ !== null && (_.return = r); _ !== null; ) {
            var L = _.dependencies;
            if (L !== null) {
              R = _.child;
              for (var G = L.firstContext; G !== null; ) {
                if (G.context === f) {
                  if (_.tag === 1) {
                    G = Un(-1, a & -a), G.tag = 2;
                    var oe = _.updateQueue;
                    if (oe !== null) {
                      oe = oe.shared;
                      var fe = oe.pending;
                      fe === null ? G.next = G : (G.next = fe.next, fe.next = G), oe.pending = G;
                    }
                  }
                  _.lanes |= a, G = _.alternate, G !== null && (G.lanes |= a), kl(
                    _.return,
                    a,
                    r
                  ), L.lanes |= a;
                  break;
                }
                G = G.next;
              }
            } else if (_.tag === 10) R = _.type === r.type ? null : _.child;
            else if (_.tag === 18) {
              if (R = _.return, R === null) throw Error(i(341));
              R.lanes |= a, L = R.alternate, L !== null && (L.lanes |= a), kl(R, a, r), R = _.sibling;
            } else R = _.child;
            if (R !== null) R.return = _;
            else for (R = _; R !== null; ) {
              if (R === r) {
                R = null;
                break;
              }
              if (_ = R.sibling, _ !== null) {
                _.return = R.return, R = _;
                break;
              }
              R = R.return;
            }
            _ = R;
          }
          It(t, r, m.children, a), r = r.child;
        }
        return r;
      case 9:
        return m = r.type, f = r.pendingProps.children, Bi(r, a), m = Jt(m), f = f(m), r.flags |= 1, It(t, r, f, a), r.child;
      case 14:
        return f = r.type, m = fn(f, r.pendingProps), m = fn(f.type, m), Uy(t, r, f, m, a);
      case 15:
        return Gy(t, r, r.type, r.pendingProps, a);
      case 17:
        return f = r.type, m = r.pendingProps, m = r.elementType === f ? m : fn(f, m), ha(t, r), r.tag = 1, qt(f) ? (t = !0, Xs(r)) : t = !1, Bi(r, a), Oy(r, f, m), Bl(r, f, m, a), Wl(null, r, f, !0, t, a);
      case 19:
        return e0(t, r, a);
      case 22:
        return Wy(t, r, a);
    }
    throw Error(i(156, r.tag));
  };
  function b0(t, r) {
    return Ei(t, r);
  }
  function U2(t, r, a, f) {
    this.tag = t, this.key = a, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.ref = null, this.pendingProps = r, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = f, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function nn(t, r, a, f) {
    return new U2(t, r, a, f);
  }
  function hc(t) {
    return t = t.prototype, !(!t || !t.isReactComponent);
  }
  function G2(t) {
    if (typeof t == "function") return hc(t) ? 1 : 0;
    if (t != null) {
      if (t = t.$$typeof, t === X) return 11;
      if (t === U) return 14;
    }
    return 2;
  }
  function br(t, r) {
    var a = t.alternate;
    return a === null ? (a = nn(t.tag, r, t.key, t.mode), a.elementType = t.elementType, a.type = t.type, a.stateNode = t.stateNode, a.alternate = t, t.alternate = a) : (a.pendingProps = r, a.type = t.type, a.flags = 0, a.subtreeFlags = 0, a.deletions = null), a.flags = t.flags & 14680064, a.childLanes = t.childLanes, a.lanes = t.lanes, a.child = t.child, a.memoizedProps = t.memoizedProps, a.memoizedState = t.memoizedState, a.updateQueue = t.updateQueue, r = t.dependencies, a.dependencies = r === null ? null : { lanes: r.lanes, firstContext: r.firstContext }, a.sibling = t.sibling, a.index = t.index, a.ref = t.ref, a;
  }
  function ba(t, r, a, f, m, _) {
    var R = 2;
    if (f = t, typeof t == "function") hc(t) && (R = 1);
    else if (typeof t == "string") R = 5;
    else e: switch (t) {
      case P:
        return oi(a.children, m, _, r);
      case O:
        R = 8, m |= 8;
        break;
      case q:
        return t = nn(12, a, r, m | 2), t.elementType = q, t.lanes = _, t;
      case V:
        return t = nn(13, a, r, m), t.elementType = V, t.lanes = _, t;
      case T:
        return t = nn(19, a, r, m), t.elementType = T, t.lanes = _, t;
      case Z:
        return Ca(a, m, _, r);
      default:
        if (typeof t == "object" && t !== null) switch (t.$$typeof) {
          case W:
            R = 10;
            break e;
          case H:
            R = 9;
            break e;
          case X:
            R = 11;
            break e;
          case U:
            R = 14;
            break e;
          case Y:
            R = 16, f = null;
            break e;
        }
        throw Error(i(130, t == null ? t : typeof t, ""));
    }
    return r = nn(R, a, r, m), r.elementType = t, r.type = f, r.lanes = _, r;
  }
  function oi(t, r, a, f) {
    return t = nn(7, t, f, r), t.lanes = a, t;
  }
  function Ca(t, r, a, f) {
    return t = nn(22, t, f, r), t.elementType = Z, t.lanes = a, t.stateNode = { isHidden: !1 }, t;
  }
  function pc(t, r, a) {
    return t = nn(6, t, null, r), t.lanes = a, t;
  }
  function gc(t, r, a) {
    return r = nn(4, t.children !== null ? t.children : [], t.key, r), r.lanes = a, r.stateNode = { containerInfo: t.containerInfo, pendingChildren: null, implementation: t.implementation }, r;
  }
  function W2(t, r, a, f, m) {
    this.tag = r, this.containerInfo = t, this.finishedWork = this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.pendingContext = this.context = null, this.callbackPriority = 0, this.eventTimes = Gr(0), this.expirationTimes = Gr(-1), this.entangledLanes = this.finishedLanes = this.mutableReadLanes = this.expiredLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = Gr(0), this.identifierPrefix = f, this.onRecoverableError = m, this.mutableSourceEagerHydrationData = null;
  }
  function mc(t, r, a, f, m, _, R, L, G) {
    return t = new W2(t, r, a, L, G), r === 1 ? (r = 1, _ === !0 && (r |= 8)) : r = 0, _ = nn(3, null, null, r), t.current = _, _.stateNode = t, _.memoizedState = { element: f, isDehydrated: a, cache: null, transitions: null, pendingSuspenseBoundaries: null }, Ml(_), t;
  }
  function Y2(t, r, a) {
    var f = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return { $$typeof: M, key: f == null ? null : "" + f, children: t, containerInfo: r, implementation: a };
  }
  function C0(t) {
    if (!t) return gr;
    t = t._reactInternals;
    e: {
      if (Kt(t) !== t || t.tag !== 1) throw Error(i(170));
      var r = t;
      do {
        switch (r.tag) {
          case 3:
            r = r.stateNode.context;
            break e;
          case 1:
            if (qt(r.type)) {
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
      if (qt(a)) return Jv(t, a, r);
    }
    return r;
  }
  function N0(t, r, a, f, m, _, R, L, G) {
    return t = mc(a, f, !0, t, m, _, R, L, G), t.context = C0(null), a = t.current, f = Pt(), m = Sr(a), _ = Un(f, m), _.callback = r ?? null, yr(a, _, m), t.current.lanes = m, Wr(t, m, f), Dt(t, f), t;
  }
  function Na(t, r, a, f) {
    var m = r.current, _ = Pt(), R = Sr(m);
    return a = C0(a), r.context === null ? r.context = a : r.pendingContext = a, r = Un(_, R), r.payload = { element: t }, f = f === void 0 ? null : f, f !== null && (r.callback = f), t = yr(m, r, R), t !== null && (pn(t, m, R, _), ra(t, m, R)), R;
  }
  function ka(t) {
    if (t = t.current, !t.child) return null;
    switch (t.child.tag) {
      case 5:
        return t.child.stateNode;
      default:
        return t.child.stateNode;
    }
  }
  function k0(t, r) {
    if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
      var a = t.retryLane;
      t.retryLane = a !== 0 && a < r ? a : r;
    }
  }
  function vc(t, r) {
    k0(t, r), (t = t.alternate) && k0(t, r);
  }
  function X2() {
    return null;
  }
  var R0 = typeof reportError == "function" ? reportError : function(t) {
    console.error(t);
  };
  function yc(t) {
    this._internalRoot = t;
  }
  Ra.prototype.render = yc.prototype.render = function(t) {
    var r = this._internalRoot;
    if (r === null) throw Error(i(409));
    Na(t, r, null, null);
  }, Ra.prototype.unmount = yc.prototype.unmount = function() {
    var t = this._internalRoot;
    if (t !== null) {
      this._internalRoot = null;
      var r = t.containerInfo;
      ni(function() {
        Na(null, t, null, null);
      }), r[$n] = null;
    }
  };
  function Ra(t) {
    this._internalRoot = t;
  }
  Ra.prototype.unstable_scheduleHydration = function(t) {
    if (t) {
      var r = fv();
      t = { blockedOn: null, target: t, priority: r };
      for (var a = 0; a < cr.length && r !== 0 && r < cr[a].priority; a++) ;
      cr.splice(a, 0, t), a === 0 && pv(t);
    }
  };
  function _c(t) {
    return !(!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11);
  }
  function Ma(t) {
    return !(!t || t.nodeType !== 1 && t.nodeType !== 9 && t.nodeType !== 11 && (t.nodeType !== 8 || t.nodeValue !== " react-mount-point-unstable "));
  }
  function M0() {
  }
  function K2(t, r, a, f, m) {
    if (m) {
      if (typeof f == "function") {
        var _ = f;
        f = function() {
          var oe = ka(R);
          _.call(oe);
        };
      }
      var R = N0(r, f, t, 0, null, !1, !1, "", M0);
      return t._reactRootContainer = R, t[$n] = R.current, jo(t.nodeType === 8 ? t.parentNode : t), ni(), R;
    }
    for (; m = t.lastChild; ) t.removeChild(m);
    if (typeof f == "function") {
      var L = f;
      f = function() {
        var oe = ka(G);
        L.call(oe);
      };
    }
    var G = mc(t, 0, !1, null, null, !1, !1, "", M0);
    return t._reactRootContainer = G, t[$n] = G.current, jo(t.nodeType === 8 ? t.parentNode : t), ni(function() {
      Na(r, G, a, f);
    }), G;
  }
  function Ta(t, r, a, f, m) {
    var _ = a._reactRootContainer;
    if (_) {
      var R = _;
      if (typeof m == "function") {
        var L = m;
        m = function() {
          var G = ka(R);
          L.call(G);
        };
      }
      Na(r, R, t, m);
    } else R = K2(a, r, t, m, f);
    return ka(R);
  }
  lv = function(t) {
    switch (t.tag) {
      case 3:
        var r = t.stateNode;
        if (r.current.memoizedState.isDehydrated) {
          var a = Ur(r.pendingLanes);
          a !== 0 && (ki(r, a | 1), Dt(r, Te()), (De & 6) === 0 && (Yi = Te() + 500, mr()));
        }
        break;
      case 13:
        ni(function() {
          var f = Vn(t, 1);
          if (f !== null) {
            var m = Pt();
            pn(f, t, 1, m);
          }
        }), vc(t, 1);
    }
  }, Vu = function(t) {
    if (t.tag === 13) {
      var r = Vn(t, 134217728);
      if (r !== null) {
        var a = Pt();
        pn(r, t, 134217728, a);
      }
      vc(t, 134217728);
    }
  }, cv = function(t) {
    if (t.tag === 13) {
      var r = Sr(t), a = Vn(t, r);
      if (a !== null) {
        var f = Pt();
        pn(a, t, r, f);
      }
      vc(t, r);
    }
  }, fv = function() {
    return Fe;
  }, dv = function(t, r) {
    var a = Fe;
    try {
      return Fe = t, r();
    } finally {
      Fe = a;
    }
  }, jn = function(t, r, a) {
    switch (r) {
      case "input":
        if (_e(t, a), r = a.name, a.type === "radio" && r != null) {
          for (a = t; a.parentNode; ) a = a.parentNode;
          for (a = a.querySelectorAll("input[name=" + JSON.stringify("" + r) + '][type="radio"]'), r = 0; r < a.length; r++) {
            var f = a[r];
            if (f !== t && f.form === t.form) {
              var m = Ws(f);
              if (!m) throw Error(i(90));
              ve(f), _e(f, m);
            }
          }
        }
        break;
      case "textarea":
        at(t, a);
        break;
      case "select":
        r = a.value, r != null && Be(t, !!a.multiple, r, !1);
    }
  }, Tt = cc, Or = ni;
  var Q2 = { usingClientEntryPoint: !1, Events: [Oo, qi, Ws, Ln, Lr, cc] }, Qo = { findFiberByHostInstance: Yr, bundleType: 0, version: "18.3.1", rendererPackageName: "react-dom" }, Z2 = { bundleType: Qo.bundleType, version: Qo.version, rendererPackageName: Qo.rendererPackageName, rendererConfig: Qo.rendererConfig, overrideHookState: null, overrideHookStateDeletePath: null, overrideHookStateRenamePath: null, overrideProps: null, overridePropsDeletePath: null, overridePropsRenamePath: null, setErrorHandler: null, setSuspenseHandler: null, scheduleUpdate: null, currentDispatcherRef: N.ReactCurrentDispatcher, findHostInstanceByFiber: function(t) {
    return t = xi(t), t === null ? null : t.stateNode;
  }, findFiberByHostInstance: Qo.findFiberByHostInstance || X2, findHostInstancesForRefresh: null, scheduleRefresh: null, scheduleRoot: null, setRefreshHandler: null, getCurrentFiber: null, reconcilerVersion: "18.3.1-next-f1338f8080-20240426" };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var Ia = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!Ia.isDisabled && Ia.supportsFiber) try {
      bi = Ia.inject(Z2), Ft = Ia;
    } catch {
    }
  }
  return zt.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = Q2, zt.createPortal = function(t, r) {
    var a = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!_c(r)) throw Error(i(200));
    return Y2(t, r, null, a);
  }, zt.createRoot = function(t, r) {
    if (!_c(t)) throw Error(i(299));
    var a = !1, f = "", m = R0;
    return r != null && (r.unstable_strictMode === !0 && (a = !0), r.identifierPrefix !== void 0 && (f = r.identifierPrefix), r.onRecoverableError !== void 0 && (m = r.onRecoverableError)), r = mc(t, 1, !1, null, null, a, !1, f, m), t[$n] = r.current, jo(t.nodeType === 8 ? t.parentNode : t), new yc(r);
  }, zt.findDOMNode = function(t) {
    if (t == null) return null;
    if (t.nodeType === 1) return t;
    var r = t._reactInternals;
    if (r === void 0)
      throw typeof t.render == "function" ? Error(i(188)) : (t = Object.keys(t).join(","), Error(i(268, t)));
    return t = xi(r), t = t === null ? null : t.stateNode, t;
  }, zt.flushSync = function(t) {
    return ni(t);
  }, zt.hydrate = function(t, r, a) {
    if (!Ma(r)) throw Error(i(200));
    return Ta(null, t, r, !0, a);
  }, zt.hydrateRoot = function(t, r, a) {
    if (!_c(t)) throw Error(i(405));
    var f = a != null && a.hydratedSources || null, m = !1, _ = "", R = R0;
    if (a != null && (a.unstable_strictMode === !0 && (m = !0), a.identifierPrefix !== void 0 && (_ = a.identifierPrefix), a.onRecoverableError !== void 0 && (R = a.onRecoverableError)), r = N0(r, null, t, 1, a ?? null, m, !1, _, R), t[$n] = r.current, jo(t), f) for (t = 0; t < f.length; t++) a = f[t], m = a._getVersion, m = m(a._source), r.mutableSourceEagerHydrationData == null ? r.mutableSourceEagerHydrationData = [a, m] : r.mutableSourceEagerHydrationData.push(
      a,
      m
    );
    return new Ra(r);
  }, zt.render = function(t, r, a) {
    if (!Ma(r)) throw Error(i(200));
    return Ta(null, t, r, !1, a);
  }, zt.unmountComponentAtNode = function(t) {
    if (!Ma(t)) throw Error(i(40));
    return t._reactRootContainer ? (ni(function() {
      Ta(null, null, t, !1, function() {
        t._reactRootContainer = null, t[$n] = null;
      });
    }), !0) : !1;
  }, zt.unstable_batchedUpdates = cc, zt.unstable_renderSubtreeIntoContainer = function(t, r, a, f) {
    if (!Ma(a)) throw Error(i(200));
    if (t == null || t._reactInternals === void 0) throw Error(i(38));
    return Ta(t, r, a, !1, f);
  }, zt.version = "18.3.1-next-f1338f8080-20240426", zt;
}
var q0;
function Eb() {
  if (q0) return xc.exports;
  q0 = 1;
  function e() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(e);
      } catch (n) {
        console.error(n);
      }
  }
  return e(), xc.exports = rR(), xc.exports;
}
var L0;
function iR() {
  if (L0) return Aa;
  L0 = 1;
  var e = Eb();
  return Aa.createRoot = e.createRoot, Aa.hydrateRoot = e.hydrateRoot, Aa;
}
var oR = iR(), bc = { exports: {} }, Zo = {};
/**
 * @license React
 * react-jsx-runtime.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var O0;
function sR() {
  if (O0) return Zo;
  O0 = 1;
  var e = vs(), n = Symbol.for("react.element"), i = Symbol.for("react.fragment"), o = Object.prototype.hasOwnProperty, s = e.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentOwner, u = { key: !0, ref: !0, __self: !0, __source: !0 };
  function l(c, d, h) {
    var p, g = {}, v = null, y = null;
    h !== void 0 && (v = "" + h), d.key !== void 0 && (v = "" + d.key), d.ref !== void 0 && (y = d.ref);
    for (p in d) o.call(d, p) && !u.hasOwnProperty(p) && (g[p] = d[p]);
    if (c && c.defaultProps) for (p in d = c.defaultProps, d) g[p] === void 0 && (g[p] = d[p]);
    return { $$typeof: n, type: c, key: v, ref: y, props: g, _owner: s.current };
  }
  return Zo.Fragment = i, Zo.jsx = l, Zo.jsxs = l, Zo;
}
var D0;
function aR() {
  return D0 || (D0 = 1, bc.exports = sR()), bc.exports;
}
var C = aR();
function ft(e) {
  if (typeof e == "string" || typeof e == "number") return "" + e;
  let n = "";
  if (Array.isArray(e))
    for (let i = 0, o; i < e.length; i++)
      (o = ft(e[i])) !== "" && (n += (n && " ") + o);
  else
    for (let i in e)
      e[i] && (n += (n && " ") + i);
  return n;
}
var uR = { value: () => {
} };
function uu() {
  for (var e = 0, n = arguments.length, i = {}, o; e < n; ++e) {
    if (!(o = arguments[e] + "") || o in i || /[\s.]/.test(o)) throw new Error("illegal type: " + o);
    i[o] = [];
  }
  return new Ba(i);
}
function Ba(e) {
  this._ = e;
}
function lR(e, n) {
  return e.trim().split(/^|\s+/).map(function(i) {
    var o = "", s = i.indexOf(".");
    if (s >= 0 && (o = i.slice(s + 1), i = i.slice(0, s)), i && !n.hasOwnProperty(i)) throw new Error("unknown type: " + i);
    return { type: i, name: o };
  });
}
Ba.prototype = uu.prototype = {
  constructor: Ba,
  on: function(e, n) {
    var i = this._, o = lR(e + "", i), s, u = -1, l = o.length;
    if (arguments.length < 2) {
      for (; ++u < l; ) if ((s = (e = o[u]).type) && (s = cR(i[s], e.name))) return s;
      return;
    }
    if (n != null && typeof n != "function") throw new Error("invalid callback: " + n);
    for (; ++u < l; )
      if (s = (e = o[u]).type) i[s] = z0(i[s], e.name, n);
      else if (n == null) for (s in i) i[s] = z0(i[s], e.name, null);
    return this;
  },
  copy: function() {
    var e = {}, n = this._;
    for (var i in n) e[i] = n[i].slice();
    return new Ba(e);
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
function cR(e, n) {
  for (var i = 0, o = e.length, s; i < o; ++i)
    if ((s = e[i]).name === n)
      return s.value;
}
function z0(e, n, i) {
  for (var o = 0, s = e.length; o < s; ++o)
    if (e[o].name === n) {
      e[o] = uR, e = e.slice(0, o).concat(e.slice(o + 1));
      break;
    }
  return i != null && e.push({ name: n, value: i }), e;
}
var sm = "http://www.w3.org/1999/xhtml", $0 = {
  svg: "http://www.w3.org/2000/svg",
  xhtml: sm,
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/"
};
function lu(e) {
  var n = e += "", i = n.indexOf(":");
  return i >= 0 && (n = e.slice(0, i)) !== "xmlns" && (e = e.slice(i + 1)), $0.hasOwnProperty(n) ? { space: $0[n], local: e } : e;
}
function fR(e) {
  return function() {
    var n = this.ownerDocument, i = this.namespaceURI;
    return i === sm && n.documentElement.namespaceURI === sm ? n.createElement(e) : n.createElementNS(i, e);
  };
}
function dR(e) {
  return function() {
    return this.ownerDocument.createElementNS(e.space, e.local);
  };
}
function bb(e) {
  var n = lu(e);
  return (n.local ? dR : fR)(n);
}
function hR() {
}
function xm(e) {
  return e == null ? hR : function() {
    return this.querySelector(e);
  };
}
function pR(e) {
  typeof e != "function" && (e = xm(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = new Array(l), d, h, p = 0; p < l; ++p)
      (d = u[p]) && (h = e.call(d, d.__data__, p, u)) && ("__data__" in d && (h.__data__ = d.__data__), c[p] = h);
  return new Xt(o, this._parents);
}
function gR(e) {
  return e == null ? [] : Array.isArray(e) ? e : Array.from(e);
}
function mR() {
  return [];
}
function Cb(e) {
  return e == null ? mR : function() {
    return this.querySelectorAll(e);
  };
}
function vR(e) {
  return function() {
    return gR(e.apply(this, arguments));
  };
}
function yR(e) {
  typeof e == "function" ? e = vR(e) : e = Cb(e);
  for (var n = this._groups, i = n.length, o = [], s = [], u = 0; u < i; ++u)
    for (var l = n[u], c = l.length, d, h = 0; h < c; ++h)
      (d = l[h]) && (o.push(e.call(d, d.__data__, h, l)), s.push(d));
  return new Xt(o, s);
}
function Nb(e) {
  return function() {
    return this.matches(e);
  };
}
function kb(e) {
  return function(n) {
    return n.matches(e);
  };
}
var _R = Array.prototype.find;
function wR(e) {
  return function() {
    return _R.call(this.children, e);
  };
}
function xR() {
  return this.firstElementChild;
}
function SR(e) {
  return this.select(e == null ? xR : wR(typeof e == "function" ? e : kb(e)));
}
var ER = Array.prototype.filter;
function bR() {
  return Array.from(this.children);
}
function CR(e) {
  return function() {
    return ER.call(this.children, e);
  };
}
function NR(e) {
  return this.selectAll(e == null ? bR : CR(typeof e == "function" ? e : kb(e)));
}
function kR(e) {
  typeof e != "function" && (e = Nb(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = [], d, h = 0; h < l; ++h)
      (d = u[h]) && e.call(d, d.__data__, h, u) && c.push(d);
  return new Xt(o, this._parents);
}
function Rb(e) {
  return new Array(e.length);
}
function RR() {
  return new Xt(this._enter || this._groups.map(Rb), this._parents);
}
function Ya(e, n) {
  this.ownerDocument = e.ownerDocument, this.namespaceURI = e.namespaceURI, this._next = null, this._parent = e, this.__data__ = n;
}
Ya.prototype = {
  constructor: Ya,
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
function MR(e) {
  return function() {
    return e;
  };
}
function TR(e, n, i, o, s, u) {
  for (var l = 0, c, d = n.length, h = u.length; l < h; ++l)
    (c = n[l]) ? (c.__data__ = u[l], o[l] = c) : i[l] = new Ya(e, u[l]);
  for (; l < d; ++l)
    (c = n[l]) && (s[l] = c);
}
function IR(e, n, i, o, s, u, l) {
  var c, d, h = /* @__PURE__ */ new Map(), p = n.length, g = u.length, v = new Array(p), y;
  for (c = 0; c < p; ++c)
    (d = n[c]) && (v[c] = y = l.call(d, d.__data__, c, n) + "", h.has(y) ? s[c] = d : h.set(y, d));
  for (c = 0; c < g; ++c)
    y = l.call(e, u[c], c, u) + "", (d = h.get(y)) ? (o[c] = d, d.__data__ = u[c], h.delete(y)) : i[c] = new Ya(e, u[c]);
  for (c = 0; c < p; ++c)
    (d = n[c]) && h.get(v[c]) === d && (s[c] = d);
}
function PR(e) {
  return e.__data__;
}
function AR(e, n) {
  if (!arguments.length) return Array.from(this, PR);
  var i = n ? IR : TR, o = this._parents, s = this._groups;
  typeof e != "function" && (e = MR(e));
  for (var u = s.length, l = new Array(u), c = new Array(u), d = new Array(u), h = 0; h < u; ++h) {
    var p = o[h], g = s[h], v = g.length, y = jR(e.call(p, p && p.__data__, h, o)), x = y.length, b = c[h] = new Array(x), S = l[h] = new Array(x), E = d[h] = new Array(v);
    i(p, g, b, S, E, y, n);
    for (var k = 0, w = 0, N, I; k < x; ++k)
      if (N = b[k]) {
        for (k >= w && (w = k + 1); !(I = S[w]) && ++w < x; ) ;
        N._next = I || null;
      }
  }
  return l = new Xt(l, o), l._enter = c, l._exit = d, l;
}
function jR(e) {
  return typeof e == "object" && "length" in e ? e : Array.from(e);
}
function qR() {
  return new Xt(this._exit || this._groups.map(Rb), this._parents);
}
function LR(e, n, i) {
  var o = this.enter(), s = this, u = this.exit();
  return typeof e == "function" ? (o = e(o), o && (o = o.selection())) : o = o.append(e + ""), n != null && (s = n(s), s && (s = s.selection())), i == null ? u.remove() : i(u), o && s ? o.merge(s).order() : s;
}
function OR(e) {
  for (var n = e.selection ? e.selection() : e, i = this._groups, o = n._groups, s = i.length, u = o.length, l = Math.min(s, u), c = new Array(s), d = 0; d < l; ++d)
    for (var h = i[d], p = o[d], g = h.length, v = c[d] = new Array(g), y, x = 0; x < g; ++x)
      (y = h[x] || p[x]) && (v[x] = y);
  for (; d < s; ++d)
    c[d] = i[d];
  return new Xt(c, this._parents);
}
function DR() {
  for (var e = this._groups, n = -1, i = e.length; ++n < i; )
    for (var o = e[n], s = o.length - 1, u = o[s], l; --s >= 0; )
      (l = o[s]) && (u && l.compareDocumentPosition(u) ^ 4 && u.parentNode.insertBefore(l, u), u = l);
  return this;
}
function zR(e) {
  e || (e = $R);
  function n(g, v) {
    return g && v ? e(g.__data__, v.__data__) : !g - !v;
  }
  for (var i = this._groups, o = i.length, s = new Array(o), u = 0; u < o; ++u) {
    for (var l = i[u], c = l.length, d = s[u] = new Array(c), h, p = 0; p < c; ++p)
      (h = l[p]) && (d[p] = h);
    d.sort(n);
  }
  return new Xt(s, this._parents).order();
}
function $R(e, n) {
  return e < n ? -1 : e > n ? 1 : e >= n ? 0 : NaN;
}
function FR() {
  var e = arguments[0];
  return arguments[0] = this, e.apply(null, arguments), this;
}
function HR() {
  return Array.from(this);
}
function BR() {
  for (var e = this._groups, n = 0, i = e.length; n < i; ++n)
    for (var o = e[n], s = 0, u = o.length; s < u; ++s) {
      var l = o[s];
      if (l) return l;
    }
  return null;
}
function VR() {
  let e = 0;
  for (const n of this) ++e;
  return e;
}
function UR() {
  return !this.node();
}
function GR(e) {
  for (var n = this._groups, i = 0, o = n.length; i < o; ++i)
    for (var s = n[i], u = 0, l = s.length, c; u < l; ++u)
      (c = s[u]) && e.call(c, c.__data__, u, s);
  return this;
}
function WR(e) {
  return function() {
    this.removeAttribute(e);
  };
}
function YR(e) {
  return function() {
    this.removeAttributeNS(e.space, e.local);
  };
}
function XR(e, n) {
  return function() {
    this.setAttribute(e, n);
  };
}
function KR(e, n) {
  return function() {
    this.setAttributeNS(e.space, e.local, n);
  };
}
function QR(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? this.removeAttribute(e) : this.setAttribute(e, i);
  };
}
function ZR(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? this.removeAttributeNS(e.space, e.local) : this.setAttributeNS(e.space, e.local, i);
  };
}
function JR(e, n) {
  var i = lu(e);
  if (arguments.length < 2) {
    var o = this.node();
    return i.local ? o.getAttributeNS(i.space, i.local) : o.getAttribute(i);
  }
  return this.each((n == null ? i.local ? YR : WR : typeof n == "function" ? i.local ? ZR : QR : i.local ? KR : XR)(i, n));
}
function Mb(e) {
  return e.ownerDocument && e.ownerDocument.defaultView || e.document && e || e.defaultView;
}
function eM(e) {
  return function() {
    this.style.removeProperty(e);
  };
}
function tM(e, n, i) {
  return function() {
    this.style.setProperty(e, n, i);
  };
}
function nM(e, n, i) {
  return function() {
    var o = n.apply(this, arguments);
    o == null ? this.style.removeProperty(e) : this.style.setProperty(e, o, i);
  };
}
function rM(e, n, i) {
  return arguments.length > 1 ? this.each((n == null ? eM : typeof n == "function" ? nM : tM)(e, n, i ?? "")) : no(this.node(), e);
}
function no(e, n) {
  return e.style.getPropertyValue(n) || Mb(e).getComputedStyle(e, null).getPropertyValue(n);
}
function iM(e) {
  return function() {
    delete this[e];
  };
}
function oM(e, n) {
  return function() {
    this[e] = n;
  };
}
function sM(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    i == null ? delete this[e] : this[e] = i;
  };
}
function aM(e, n) {
  return arguments.length > 1 ? this.each((n == null ? iM : typeof n == "function" ? sM : oM)(e, n)) : this.node()[e];
}
function Tb(e) {
  return e.trim().split(/^|\s+/);
}
function Sm(e) {
  return e.classList || new Ib(e);
}
function Ib(e) {
  this._node = e, this._names = Tb(e.getAttribute("class") || "");
}
Ib.prototype = {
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
function Pb(e, n) {
  for (var i = Sm(e), o = -1, s = n.length; ++o < s; ) i.add(n[o]);
}
function Ab(e, n) {
  for (var i = Sm(e), o = -1, s = n.length; ++o < s; ) i.remove(n[o]);
}
function uM(e) {
  return function() {
    Pb(this, e);
  };
}
function lM(e) {
  return function() {
    Ab(this, e);
  };
}
function cM(e, n) {
  return function() {
    (n.apply(this, arguments) ? Pb : Ab)(this, e);
  };
}
function fM(e, n) {
  var i = Tb(e + "");
  if (arguments.length < 2) {
    for (var o = Sm(this.node()), s = -1, u = i.length; ++s < u; ) if (!o.contains(i[s])) return !1;
    return !0;
  }
  return this.each((typeof n == "function" ? cM : n ? uM : lM)(i, n));
}
function dM() {
  this.textContent = "";
}
function hM(e) {
  return function() {
    this.textContent = e;
  };
}
function pM(e) {
  return function() {
    var n = e.apply(this, arguments);
    this.textContent = n ?? "";
  };
}
function gM(e) {
  return arguments.length ? this.each(e == null ? dM : (typeof e == "function" ? pM : hM)(e)) : this.node().textContent;
}
function mM() {
  this.innerHTML = "";
}
function vM(e) {
  return function() {
    this.innerHTML = e;
  };
}
function yM(e) {
  return function() {
    var n = e.apply(this, arguments);
    this.innerHTML = n ?? "";
  };
}
function _M(e) {
  return arguments.length ? this.each(e == null ? mM : (typeof e == "function" ? yM : vM)(e)) : this.node().innerHTML;
}
function wM() {
  this.nextSibling && this.parentNode.appendChild(this);
}
function xM() {
  return this.each(wM);
}
function SM() {
  this.previousSibling && this.parentNode.insertBefore(this, this.parentNode.firstChild);
}
function EM() {
  return this.each(SM);
}
function bM(e) {
  var n = typeof e == "function" ? e : bb(e);
  return this.select(function() {
    return this.appendChild(n.apply(this, arguments));
  });
}
function CM() {
  return null;
}
function NM(e, n) {
  var i = typeof e == "function" ? e : bb(e), o = n == null ? CM : typeof n == "function" ? n : xm(n);
  return this.select(function() {
    return this.insertBefore(i.apply(this, arguments), o.apply(this, arguments) || null);
  });
}
function kM() {
  var e = this.parentNode;
  e && e.removeChild(this);
}
function RM() {
  return this.each(kM);
}
function MM() {
  var e = this.cloneNode(!1), n = this.parentNode;
  return n ? n.insertBefore(e, this.nextSibling) : e;
}
function TM() {
  var e = this.cloneNode(!0), n = this.parentNode;
  return n ? n.insertBefore(e, this.nextSibling) : e;
}
function IM(e) {
  return this.select(e ? TM : MM);
}
function PM(e) {
  return arguments.length ? this.property("__data__", e) : this.node().__data__;
}
function AM(e) {
  return function(n) {
    e.call(this, n, this.__data__);
  };
}
function jM(e) {
  return e.trim().split(/^|\s+/).map(function(n) {
    var i = "", o = n.indexOf(".");
    return o >= 0 && (i = n.slice(o + 1), n = n.slice(0, o)), { type: n, name: i };
  });
}
function qM(e) {
  return function() {
    var n = this.__on;
    if (n) {
      for (var i = 0, o = -1, s = n.length, u; i < s; ++i)
        u = n[i], (!e.type || u.type === e.type) && u.name === e.name ? this.removeEventListener(u.type, u.listener, u.options) : n[++o] = u;
      ++o ? n.length = o : delete this.__on;
    }
  };
}
function LM(e, n, i) {
  return function() {
    var o = this.__on, s, u = AM(n);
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
function OM(e, n, i) {
  var o = jM(e + ""), s, u = o.length, l;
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
  for (c = n ? LM : qM, s = 0; s < u; ++s) this.each(c(o[s], n, i));
  return this;
}
function jb(e, n, i) {
  var o = Mb(e), s = o.CustomEvent;
  typeof s == "function" ? s = new s(n, i) : (s = o.document.createEvent("Event"), i ? (s.initEvent(n, i.bubbles, i.cancelable), s.detail = i.detail) : s.initEvent(n, !1, !1)), e.dispatchEvent(s);
}
function DM(e, n) {
  return function() {
    return jb(this, e, n);
  };
}
function zM(e, n) {
  return function() {
    return jb(this, e, n.apply(this, arguments));
  };
}
function $M(e, n) {
  return this.each((typeof n == "function" ? zM : DM)(e, n));
}
function* FM() {
  for (var e = this._groups, n = 0, i = e.length; n < i; ++n)
    for (var o = e[n], s = 0, u = o.length, l; s < u; ++s)
      (l = o[s]) && (yield l);
}
var qb = [null];
function Xt(e, n) {
  this._groups = e, this._parents = n;
}
function ys() {
  return new Xt([[document.documentElement]], qb);
}
function HM() {
  return this;
}
Xt.prototype = ys.prototype = {
  constructor: Xt,
  select: pR,
  selectAll: yR,
  selectChild: SR,
  selectChildren: NR,
  filter: kR,
  data: AR,
  enter: RR,
  exit: qR,
  join: LR,
  merge: OR,
  selection: HM,
  order: DR,
  sort: zR,
  call: FR,
  nodes: HR,
  node: BR,
  size: VR,
  empty: UR,
  each: GR,
  attr: JR,
  style: rM,
  property: aM,
  classed: fM,
  text: gM,
  html: _M,
  raise: xM,
  lower: EM,
  append: bM,
  insert: NM,
  remove: RM,
  clone: IM,
  datum: PM,
  on: OM,
  dispatch: $M,
  [Symbol.iterator]: FM
};
function Yt(e) {
  return typeof e == "string" ? new Xt([[document.querySelector(e)]], [document.documentElement]) : new Xt([[e]], qb);
}
var BM = 0;
function F0() {
  this._ = "@" + (++BM).toString(36);
}
F0.prototype = {
  constructor: F0,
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
function VM(e) {
  let n;
  for (; n = e.sourceEvent; ) e = n;
  return e;
}
function gn(e, n) {
  if (e = VM(e), n === void 0 && (n = e.currentTarget), n) {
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
const UM = { passive: !1 }, us = { capture: !0, passive: !1 };
function Cc(e) {
  e.stopImmediatePropagation();
}
function Zi(e) {
  e.preventDefault(), e.stopImmediatePropagation();
}
function Lb(e) {
  var n = e.document.documentElement, i = Yt(e).on("dragstart.drag", Zi, us);
  "onselectstart" in n ? i.on("selectstart.drag", Zi, us) : (n.__noselect = n.style.MozUserSelect, n.style.MozUserSelect = "none");
}
function Ob(e, n) {
  var i = e.document.documentElement, o = Yt(e).on("dragstart.drag", null);
  n && (o.on("click.drag", Zi, us), setTimeout(function() {
    o.on("click.drag", null);
  }, 0)), "onselectstart" in i ? o.on("selectstart.drag", null) : (i.style.MozUserSelect = i.__noselect, delete i.__noselect);
}
var ja = (e) => () => e;
function am(e, {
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
am.prototype.on = function() {
  var e = this._.on.apply(this._, arguments);
  return e === this._ ? this : e;
};
function GM(e) {
  return !e.ctrlKey && !e.button;
}
function WM() {
  return this.parentNode;
}
function YM(e, n) {
  return n ?? { x: e.x, y: e.y };
}
function XM() {
  return navigator.maxTouchPoints || "ontouchstart" in this;
}
function Db() {
  var e = GM, n = WM, i = YM, o = XM, s = {}, u = uu("start", "drag", "end"), l = 0, c, d, h, p, g = 0;
  function v(N) {
    N.on("mousedown.drag", y).filter(o).on("touchstart.drag", S).on("touchmove.drag", E, UM).on("touchend.drag touchcancel.drag", k).style("touch-action", "none").style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
  }
  function y(N, I) {
    if (!(p || !e.call(this, N, I))) {
      var M = w(this, n.call(this, N, I), N, I, "mouse");
      M && (Yt(N.view).on("mousemove.drag", x, us).on("mouseup.drag", b, us), Lb(N.view), Cc(N), h = !1, c = N.clientX, d = N.clientY, M("start", N));
    }
  }
  function x(N) {
    if (Zi(N), !h) {
      var I = N.clientX - c, M = N.clientY - d;
      h = I * I + M * M > g;
    }
    s.mouse("drag", N);
  }
  function b(N) {
    Yt(N.view).on("mousemove.drag mouseup.drag", null), Ob(N.view, h), Zi(N), s.mouse("end", N);
  }
  function S(N, I) {
    if (e.call(this, N, I)) {
      var M = N.changedTouches, P = n.call(this, N, I), O = M.length, q, W;
      for (q = 0; q < O; ++q)
        (W = w(this, P, N, I, M[q].identifier, M[q])) && (Cc(N), W("start", N, M[q]));
    }
  }
  function E(N) {
    var I = N.changedTouches, M = I.length, P, O;
    for (P = 0; P < M; ++P)
      (O = s[I[P].identifier]) && (Zi(N), O("drag", N, I[P]));
  }
  function k(N) {
    var I = N.changedTouches, M = I.length, P, O;
    for (p && clearTimeout(p), p = setTimeout(function() {
      p = null;
    }, 500), P = 0; P < M; ++P)
      (O = s[I[P].identifier]) && (Cc(N), O("end", N, I[P]));
  }
  function w(N, I, M, P, O, q) {
    var W = u.copy(), H = gn(q || M, I), X, V, T;
    if ((T = i.call(N, new am("beforestart", {
      sourceEvent: M,
      target: v,
      identifier: O,
      active: l,
      x: H[0],
      y: H[1],
      dx: 0,
      dy: 0,
      dispatch: W
    }), P)) != null)
      return X = T.x - H[0] || 0, V = T.y - H[1] || 0, function U(Y, Z, F) {
        var z = H, B;
        switch (Y) {
          case "start":
            s[O] = U, B = l++;
            break;
          case "end":
            delete s[O], --l;
          // falls through
          case "drag":
            H = gn(F || Z, I), B = l;
            break;
        }
        W.call(
          Y,
          N,
          new am(Y, {
            sourceEvent: Z,
            subject: T,
            target: v,
            identifier: O,
            active: B,
            x: H[0] + X,
            y: H[1] + V,
            dx: H[0] - z[0],
            dy: H[1] - z[1],
            dispatch: W
          }),
          P
        );
      };
  }
  return v.filter = function(N) {
    return arguments.length ? (e = typeof N == "function" ? N : ja(!!N), v) : e;
  }, v.container = function(N) {
    return arguments.length ? (n = typeof N == "function" ? N : ja(N), v) : n;
  }, v.subject = function(N) {
    return arguments.length ? (i = typeof N == "function" ? N : ja(N), v) : i;
  }, v.touchable = function(N) {
    return arguments.length ? (o = typeof N == "function" ? N : ja(!!N), v) : o;
  }, v.on = function() {
    var N = u.on.apply(u, arguments);
    return N === u ? v : N;
  }, v.clickDistance = function(N) {
    return arguments.length ? (g = (N = +N) * N, v) : Math.sqrt(g);
  }, v;
}
function co(e, n, i) {
  e.prototype = n.prototype = i, i.constructor = e;
}
function _s(e, n) {
  var i = Object.create(e.prototype);
  for (var o in n) i[o] = n[o];
  return i;
}
function Pr() {
}
var fi = 0.7, ro = 1 / fi, Ji = "\\s*([+-]?\\d+)\\s*", ls = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)\\s*", Tn = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)%\\s*", KM = /^#([0-9a-f]{3,8})$/, QM = new RegExp(`^rgb\\(${Ji},${Ji},${Ji}\\)$`), ZM = new RegExp(`^rgb\\(${Tn},${Tn},${Tn}\\)$`), JM = new RegExp(`^rgba\\(${Ji},${Ji},${Ji},${ls}\\)$`), eT = new RegExp(`^rgba\\(${Tn},${Tn},${Tn},${ls}\\)$`), tT = new RegExp(`^hsl\\(${ls},${Tn},${Tn}\\)$`), nT = new RegExp(`^hsla\\(${ls},${Tn},${Tn},${ls}\\)$`), H0 = {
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
co(Pr, di, {
  copy(e) {
    return Object.assign(new this.constructor(), this, e);
  },
  displayable() {
    return this.rgb().displayable();
  },
  hex: B0,
  // Deprecated! Use color.formatHex.
  formatHex: B0,
  formatHex8: rT,
  formatHsl: iT,
  formatRgb: V0,
  toString: V0
});
function B0() {
  return this.rgb().formatHex();
}
function rT() {
  return this.rgb().formatHex8();
}
function iT() {
  return zb(this).formatHsl();
}
function V0() {
  return this.rgb().formatRgb();
}
function di(e) {
  var n, i;
  return e = (e + "").trim().toLowerCase(), (n = KM.exec(e)) ? (i = n[1].length, n = parseInt(n[1], 16), i === 6 ? U0(n) : i === 3 ? new _t(n >> 8 & 15 | n >> 4 & 240, n >> 4 & 15 | n & 240, (n & 15) << 4 | n & 15, 1) : i === 8 ? qa(n >> 24 & 255, n >> 16 & 255, n >> 8 & 255, (n & 255) / 255) : i === 4 ? qa(n >> 12 & 15 | n >> 8 & 240, n >> 8 & 15 | n >> 4 & 240, n >> 4 & 15 | n & 240, ((n & 15) << 4 | n & 15) / 255) : null) : (n = QM.exec(e)) ? new _t(n[1], n[2], n[3], 1) : (n = ZM.exec(e)) ? new _t(n[1] * 255 / 100, n[2] * 255 / 100, n[3] * 255 / 100, 1) : (n = JM.exec(e)) ? qa(n[1], n[2], n[3], n[4]) : (n = eT.exec(e)) ? qa(n[1] * 255 / 100, n[2] * 255 / 100, n[3] * 255 / 100, n[4]) : (n = tT.exec(e)) ? Y0(n[1], n[2] / 100, n[3] / 100, 1) : (n = nT.exec(e)) ? Y0(n[1], n[2] / 100, n[3] / 100, n[4]) : H0.hasOwnProperty(e) ? U0(H0[e]) : e === "transparent" ? new _t(NaN, NaN, NaN, 0) : null;
}
function U0(e) {
  return new _t(e >> 16 & 255, e >> 8 & 255, e & 255, 1);
}
function qa(e, n, i, o) {
  return o <= 0 && (e = n = i = NaN), new _t(e, n, i, o);
}
function Em(e) {
  return e instanceof Pr || (e = di(e)), e ? (e = e.rgb(), new _t(e.r, e.g, e.b, e.opacity)) : new _t();
}
function um(e, n, i, o) {
  return arguments.length === 1 ? Em(e) : new _t(e, n, i, o ?? 1);
}
function _t(e, n, i, o) {
  this.r = +e, this.g = +n, this.b = +i, this.opacity = +o;
}
co(_t, um, _s(Pr, {
  brighter(e) {
    return e = e == null ? ro : Math.pow(ro, e), new _t(this.r * e, this.g * e, this.b * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? fi : Math.pow(fi, e), new _t(this.r * e, this.g * e, this.b * e, this.opacity);
  },
  rgb() {
    return this;
  },
  clamp() {
    return new _t(ui(this.r), ui(this.g), ui(this.b), Xa(this.opacity));
  },
  displayable() {
    return -0.5 <= this.r && this.r < 255.5 && -0.5 <= this.g && this.g < 255.5 && -0.5 <= this.b && this.b < 255.5 && 0 <= this.opacity && this.opacity <= 1;
  },
  hex: G0,
  // Deprecated! Use color.formatHex.
  formatHex: G0,
  formatHex8: oT,
  formatRgb: W0,
  toString: W0
}));
function G0() {
  return `#${ai(this.r)}${ai(this.g)}${ai(this.b)}`;
}
function oT() {
  return `#${ai(this.r)}${ai(this.g)}${ai(this.b)}${ai((isNaN(this.opacity) ? 1 : this.opacity) * 255)}`;
}
function W0() {
  const e = Xa(this.opacity);
  return `${e === 1 ? "rgb(" : "rgba("}${ui(this.r)}, ${ui(this.g)}, ${ui(this.b)}${e === 1 ? ")" : `, ${e})`}`;
}
function Xa(e) {
  return isNaN(e) ? 1 : Math.max(0, Math.min(1, e));
}
function ui(e) {
  return Math.max(0, Math.min(255, Math.round(e) || 0));
}
function ai(e) {
  return e = ui(e), (e < 16 ? "0" : "") + e.toString(16);
}
function Y0(e, n, i, o) {
  return o <= 0 ? e = n = i = NaN : i <= 0 || i >= 1 ? e = n = NaN : n <= 0 && (e = NaN), new mn(e, n, i, o);
}
function zb(e) {
  if (e instanceof mn) return new mn(e.h, e.s, e.l, e.opacity);
  if (e instanceof Pr || (e = di(e)), !e) return new mn();
  if (e instanceof mn) return e;
  e = e.rgb();
  var n = e.r / 255, i = e.g / 255, o = e.b / 255, s = Math.min(n, i, o), u = Math.max(n, i, o), l = NaN, c = u - s, d = (u + s) / 2;
  return c ? (n === u ? l = (i - o) / c + (i < o) * 6 : i === u ? l = (o - n) / c + 2 : l = (n - i) / c + 4, c /= d < 0.5 ? u + s : 2 - u - s, l *= 60) : c = d > 0 && d < 1 ? 0 : l, new mn(l, c, d, e.opacity);
}
function sT(e, n, i, o) {
  return arguments.length === 1 ? zb(e) : new mn(e, n, i, o ?? 1);
}
function mn(e, n, i, o) {
  this.h = +e, this.s = +n, this.l = +i, this.opacity = +o;
}
co(mn, sT, _s(Pr, {
  brighter(e) {
    return e = e == null ? ro : Math.pow(ro, e), new mn(this.h, this.s, this.l * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? fi : Math.pow(fi, e), new mn(this.h, this.s, this.l * e, this.opacity);
  },
  rgb() {
    var e = this.h % 360 + (this.h < 0) * 360, n = isNaN(e) || isNaN(this.s) ? 0 : this.s, i = this.l, o = i + (i < 0.5 ? i : 1 - i) * n, s = 2 * i - o;
    return new _t(
      Nc(e >= 240 ? e - 240 : e + 120, s, o),
      Nc(e, s, o),
      Nc(e < 120 ? e + 240 : e - 120, s, o),
      this.opacity
    );
  },
  clamp() {
    return new mn(X0(this.h), La(this.s), La(this.l), Xa(this.opacity));
  },
  displayable() {
    return (0 <= this.s && this.s <= 1 || isNaN(this.s)) && 0 <= this.l && this.l <= 1 && 0 <= this.opacity && this.opacity <= 1;
  },
  formatHsl() {
    const e = Xa(this.opacity);
    return `${e === 1 ? "hsl(" : "hsla("}${X0(this.h)}, ${La(this.s) * 100}%, ${La(this.l) * 100}%${e === 1 ? ")" : `, ${e})`}`;
  }
}));
function X0(e) {
  return e = (e || 0) % 360, e < 0 ? e + 360 : e;
}
function La(e) {
  return Math.max(0, Math.min(1, e || 0));
}
function Nc(e, n, i) {
  return (e < 60 ? n + (i - n) * e / 60 : e < 180 ? i : e < 240 ? n + (i - n) * (240 - e) / 60 : n) * 255;
}
const $b = Math.PI / 180, Fb = 180 / Math.PI, Ka = 18, Hb = 0.96422, Bb = 1, Vb = 0.82521, Ub = 4 / 29, eo = 6 / 29, Gb = 3 * eo * eo, aT = eo * eo * eo;
function Wb(e) {
  if (e instanceof In) return new In(e.l, e.a, e.b, e.opacity);
  if (e instanceof Xn) return Yb(e);
  e instanceof _t || (e = Em(e));
  var n = Tc(e.r), i = Tc(e.g), o = Tc(e.b), s = kc((0.2225045 * n + 0.7168786 * i + 0.0606169 * o) / Bb), u, l;
  return n === i && i === o ? u = l = s : (u = kc((0.4360747 * n + 0.3850649 * i + 0.1430804 * o) / Hb), l = kc((0.0139322 * n + 0.0971045 * i + 0.7141733 * o) / Vb)), new In(116 * s - 16, 500 * (u - s), 200 * (s - l), e.opacity);
}
function uT(e, n, i, o) {
  return arguments.length === 1 ? Wb(e) : new In(e, n, i, o ?? 1);
}
function In(e, n, i, o) {
  this.l = +e, this.a = +n, this.b = +i, this.opacity = +o;
}
co(In, uT, _s(Pr, {
  brighter(e) {
    return new In(this.l + Ka * (e ?? 1), this.a, this.b, this.opacity);
  },
  darker(e) {
    return new In(this.l - Ka * (e ?? 1), this.a, this.b, this.opacity);
  },
  rgb() {
    var e = (this.l + 16) / 116, n = isNaN(this.a) ? e : e + this.a / 500, i = isNaN(this.b) ? e : e - this.b / 200;
    return n = Hb * Rc(n), e = Bb * Rc(e), i = Vb * Rc(i), new _t(
      Mc(3.1338561 * n - 1.6168667 * e - 0.4906146 * i),
      Mc(-0.9787684 * n + 1.9161415 * e + 0.033454 * i),
      Mc(0.0719453 * n - 0.2289914 * e + 1.4052427 * i),
      this.opacity
    );
  }
}));
function kc(e) {
  return e > aT ? Math.pow(e, 1 / 3) : e / Gb + Ub;
}
function Rc(e) {
  return e > eo ? e * e * e : Gb * (e - Ub);
}
function Mc(e) {
  return 255 * (e <= 31308e-7 ? 12.92 * e : 1.055 * Math.pow(e, 1 / 2.4) - 0.055);
}
function Tc(e) {
  return (e /= 255) <= 0.04045 ? e / 12.92 : Math.pow((e + 0.055) / 1.055, 2.4);
}
function lT(e) {
  if (e instanceof Xn) return new Xn(e.h, e.c, e.l, e.opacity);
  if (e instanceof In || (e = Wb(e)), e.a === 0 && e.b === 0) return new Xn(NaN, 0 < e.l && e.l < 100 ? 0 : NaN, e.l, e.opacity);
  var n = Math.atan2(e.b, e.a) * Fb;
  return new Xn(n < 0 ? n + 360 : n, Math.sqrt(e.a * e.a + e.b * e.b), e.l, e.opacity);
}
function cT(e, n, i, o) {
  return arguments.length === 1 ? lT(e) : new Xn(e, n, i, o ?? 1);
}
function Xn(e, n, i, o) {
  this.h = +e, this.c = +n, this.l = +i, this.opacity = +o;
}
function Yb(e) {
  if (isNaN(e.h)) return new In(e.l, 0, 0, e.opacity);
  var n = e.h * $b;
  return new In(e.l, Math.cos(n) * e.c, Math.sin(n) * e.c, e.opacity);
}
co(Xn, cT, _s(Pr, {
  brighter(e) {
    return new Xn(this.h, this.c, this.l + Ka * (e ?? 1), this.opacity);
  },
  darker(e) {
    return new Xn(this.h, this.c, this.l - Ka * (e ?? 1), this.opacity);
  },
  rgb() {
    return Yb(this).rgb();
  }
}));
var Xb = -0.14861, bm = 1.78277, Cm = -0.29227, cu = -0.90649, cs = 1.97294, K0 = cs * cu, Q0 = cs * bm, Z0 = bm * Cm - cu * Xb;
function fT(e) {
  if (e instanceof li) return new li(e.h, e.s, e.l, e.opacity);
  e instanceof _t || (e = Em(e));
  var n = e.r / 255, i = e.g / 255, o = e.b / 255, s = (Z0 * o + K0 * n - Q0 * i) / (Z0 + K0 - Q0), u = o - s, l = (cs * (i - s) - Cm * u) / cu, c = Math.sqrt(l * l + u * u) / (cs * s * (1 - s)), d = c ? Math.atan2(l, u) * Fb - 120 : NaN;
  return new li(d < 0 ? d + 360 : d, c, s, e.opacity);
}
function lm(e, n, i, o) {
  return arguments.length === 1 ? fT(e) : new li(e, n, i, o ?? 1);
}
function li(e, n, i, o) {
  this.h = +e, this.s = +n, this.l = +i, this.opacity = +o;
}
co(li, lm, _s(Pr, {
  brighter(e) {
    return e = e == null ? ro : Math.pow(ro, e), new li(this.h, this.s, this.l * e, this.opacity);
  },
  darker(e) {
    return e = e == null ? fi : Math.pow(fi, e), new li(this.h, this.s, this.l * e, this.opacity);
  },
  rgb() {
    var e = isNaN(this.h) ? 0 : (this.h + 120) * $b, n = +this.l, i = isNaN(this.s) ? 0 : this.s * n * (1 - n), o = Math.cos(e), s = Math.sin(e);
    return new _t(
      255 * (n + i * (Xb * o + bm * s)),
      255 * (n + i * (Cm * o + cu * s)),
      255 * (n + i * (cs * o)),
      this.opacity
    );
  }
}));
var fu = (e) => () => e;
function Kb(e, n) {
  return function(i) {
    return e + i * n;
  };
}
function dT(e, n, i) {
  return e = Math.pow(e, i), n = Math.pow(n, i) - e, i = 1 / i, function(o) {
    return Math.pow(e + o * n, i);
  };
}
function hT(e, n) {
  var i = n - e;
  return i ? Kb(e, i > 180 || i < -180 ? i - 360 * Math.round(i / 360) : i) : fu(isNaN(e) ? n : e);
}
function pT(e) {
  return (e = +e) == 1 ? to : function(n, i) {
    return i - n ? dT(n, i, e) : fu(isNaN(n) ? i : n);
  };
}
function to(e, n) {
  var i = n - e;
  return i ? Kb(e, i) : fu(isNaN(e) ? n : e);
}
var Qa = (function e(n) {
  var i = pT(n);
  function o(s, u) {
    var l = i((s = um(s)).r, (u = um(u)).r), c = i(s.g, u.g), d = i(s.b, u.b), h = to(s.opacity, u.opacity);
    return function(p) {
      return s.r = l(p), s.g = c(p), s.b = d(p), s.opacity = h(p), s + "";
    };
  }
  return o.gamma = e, o;
})(1);
function gT(e, n) {
  n || (n = []);
  var i = e ? Math.min(n.length, e.length) : 0, o = n.slice(), s;
  return function(u) {
    for (s = 0; s < i; ++s) o[s] = e[s] * (1 - u) + n[s] * u;
    return o;
  };
}
function mT(e) {
  return ArrayBuffer.isView(e) && !(e instanceof DataView);
}
function vT(e, n) {
  var i = n ? n.length : 0, o = e ? Math.min(i, e.length) : 0, s = new Array(o), u = new Array(i), l;
  for (l = 0; l < o; ++l) s[l] = ss(e[l], n[l]);
  for (; l < i; ++l) u[l] = n[l];
  return function(c) {
    for (l = 0; l < o; ++l) u[l] = s[l](c);
    return u;
  };
}
function yT(e, n) {
  var i = /* @__PURE__ */ new Date();
  return e = +e, n = +n, function(o) {
    return i.setTime(e * (1 - o) + n * o), i;
  };
}
function Mn(e, n) {
  return e = +e, n = +n, function(i) {
    return e * (1 - i) + n * i;
  };
}
function _T(e, n) {
  var i = {}, o = {}, s;
  (e === null || typeof e != "object") && (e = {}), (n === null || typeof n != "object") && (n = {});
  for (s in n)
    s in e ? i[s] = ss(e[s], n[s]) : o[s] = n[s];
  return function(u) {
    for (s in i) o[s] = i[s](u);
    return o;
  };
}
var cm = /[-+]?(?:\d+\.?\d*|\.?\d+)(?:[eE][-+]?\d+)?/g, Ic = new RegExp(cm.source, "g");
function wT(e) {
  return function() {
    return e;
  };
}
function xT(e) {
  return function(n) {
    return e(n) + "";
  };
}
function Qb(e, n) {
  var i = cm.lastIndex = Ic.lastIndex = 0, o, s, u, l = -1, c = [], d = [];
  for (e = e + "", n = n + ""; (o = cm.exec(e)) && (s = Ic.exec(n)); )
    (u = s.index) > i && (u = n.slice(i, u), c[l] ? c[l] += u : c[++l] = u), (o = o[0]) === (s = s[0]) ? c[l] ? c[l] += s : c[++l] = s : (c[++l] = null, d.push({ i: l, x: Mn(o, s) })), i = Ic.lastIndex;
  return i < n.length && (u = n.slice(i), c[l] ? c[l] += u : c[++l] = u), c.length < 2 ? d[0] ? xT(d[0].x) : wT(n) : (n = d.length, function(h) {
    for (var p = 0, g; p < n; ++p) c[(g = d[p]).i] = g.x(h);
    return c.join("");
  });
}
function ss(e, n) {
  var i = typeof n, o;
  return n == null || i === "boolean" ? fu(n) : (i === "number" ? Mn : i === "string" ? (o = di(n)) ? (n = o, Qa) : Qb : n instanceof di ? Qa : n instanceof Date ? yT : mT(n) ? gT : Array.isArray(n) ? vT : typeof n.valueOf != "function" && typeof n.toString != "function" || isNaN(n) ? _T : Mn)(e, n);
}
var J0 = 180 / Math.PI, fm = {
  translateX: 0,
  translateY: 0,
  rotate: 0,
  skewX: 0,
  scaleX: 1,
  scaleY: 1
};
function Zb(e, n, i, o, s, u) {
  var l, c, d;
  return (l = Math.sqrt(e * e + n * n)) && (e /= l, n /= l), (d = e * i + n * o) && (i -= e * d, o -= n * d), (c = Math.sqrt(i * i + o * o)) && (i /= c, o /= c, d /= c), e * o < n * i && (e = -e, n = -n, d = -d, l = -l), {
    translateX: s,
    translateY: u,
    rotate: Math.atan2(n, e) * J0,
    skewX: Math.atan(d) * J0,
    scaleX: l,
    scaleY: c
  };
}
var Oa;
function ST(e) {
  const n = new (typeof DOMMatrix == "function" ? DOMMatrix : WebKitCSSMatrix)(e + "");
  return n.isIdentity ? fm : Zb(n.a, n.b, n.c, n.d, n.e, n.f);
}
function ET(e) {
  return e == null || (Oa || (Oa = document.createElementNS("http://www.w3.org/2000/svg", "g")), Oa.setAttribute("transform", e), !(e = Oa.transform.baseVal.consolidate())) ? fm : (e = e.matrix, Zb(e.a, e.b, e.c, e.d, e.e, e.f));
}
function Jb(e, n, i, o) {
  function s(h) {
    return h.length ? h.pop() + " " : "";
  }
  function u(h, p, g, v, y, x) {
    if (h !== g || p !== v) {
      var b = y.push("translate(", null, n, null, i);
      x.push({ i: b - 4, x: Mn(h, g) }, { i: b - 2, x: Mn(p, v) });
    } else (g || v) && y.push("translate(" + g + n + v + i);
  }
  function l(h, p, g, v) {
    h !== p ? (h - p > 180 ? p += 360 : p - h > 180 && (h += 360), v.push({ i: g.push(s(g) + "rotate(", null, o) - 2, x: Mn(h, p) })) : p && g.push(s(g) + "rotate(" + p + o);
  }
  function c(h, p, g, v) {
    h !== p ? v.push({ i: g.push(s(g) + "skewX(", null, o) - 2, x: Mn(h, p) }) : p && g.push(s(g) + "skewX(" + p + o);
  }
  function d(h, p, g, v, y, x) {
    if (h !== g || p !== v) {
      var b = y.push(s(y) + "scale(", null, ",", null, ")");
      x.push({ i: b - 4, x: Mn(h, g) }, { i: b - 2, x: Mn(p, v) });
    } else (g !== 1 || v !== 1) && y.push(s(y) + "scale(" + g + "," + v + ")");
  }
  return function(h, p) {
    var g = [], v = [];
    return h = e(h), p = e(p), u(h.translateX, h.translateY, p.translateX, p.translateY, g, v), l(h.rotate, p.rotate, g, v), c(h.skewX, p.skewX, g, v), d(h.scaleX, h.scaleY, p.scaleX, p.scaleY, g, v), h = p = null, function(y) {
      for (var x = -1, b = v.length, S; ++x < b; ) g[(S = v[x]).i] = S.x(y);
      return g.join("");
    };
  };
}
var bT = Jb(ST, "px, ", "px)", "deg)"), CT = Jb(ET, ", ", ")", ")"), NT = 1e-12;
function e_(e) {
  return ((e = Math.exp(e)) + 1 / e) / 2;
}
function kT(e) {
  return ((e = Math.exp(e)) - 1 / e) / 2;
}
function RT(e) {
  return ((e = Math.exp(2 * e)) - 1) / (e + 1);
}
var Va = (function e(n, i, o) {
  function s(u, l) {
    var c = u[0], d = u[1], h = u[2], p = l[0], g = l[1], v = l[2], y = p - c, x = g - d, b = y * y + x * x, S, E;
    if (b < NT)
      E = Math.log(v / h) / n, S = function(P) {
        return [
          c + P * y,
          d + P * x,
          h * Math.exp(n * P * E)
        ];
      };
    else {
      var k = Math.sqrt(b), w = (v * v - h * h + o * b) / (2 * h * i * k), N = (v * v - h * h - o * b) / (2 * v * i * k), I = Math.log(Math.sqrt(w * w + 1) - w), M = Math.log(Math.sqrt(N * N + 1) - N);
      E = (M - I) / n, S = function(P) {
        var O = P * E, q = e_(I), W = h / (i * k) * (q * RT(n * O + I) - kT(I));
        return [
          c + W * y,
          d + W * x,
          h * q / e_(n * O + I)
        ];
      };
    }
    return S.duration = Math.abs(E) * 1e3 * n / Math.SQRT2, S;
  }
  return s.rho = function(u) {
    var l = Math.max(1e-3, +u), c = l * l, d = c * c;
    return e(l, c, d);
  }, s;
})(Math.SQRT2, 2, 4);
function eC(e) {
  return (function n(i) {
    i = +i;
    function o(s, u) {
      var l = e((s = lm(s)).h, (u = lm(u)).h), c = to(s.s, u.s), d = to(s.l, u.l), h = to(s.opacity, u.opacity);
      return function(p) {
        return s.h = l(p), s.s = c(p), s.l = d(Math.pow(p, i)), s.opacity = h(p), s + "";
      };
    }
    return o.gamma = n, o;
  })(1);
}
eC(hT);
eC(to);
var io = 0, ts = 0, Jo = 0, tC = 1e3, Za, ns, Ja = 0, hi = 0, du = 0, fs = typeof performance == "object" && performance.now ? performance : Date, nC = typeof window == "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(e) {
  setTimeout(e, 17);
};
function Nm() {
  return hi || (nC(MT), hi = fs.now() + du);
}
function MT() {
  hi = 0;
}
function eu() {
  this._call = this._time = this._next = null;
}
eu.prototype = rC.prototype = {
  constructor: eu,
  restart: function(e, n, i) {
    if (typeof e != "function") throw new TypeError("callback is not a function");
    i = (i == null ? Nm() : +i) + (n == null ? 0 : +n), !this._next && ns !== this && (ns ? ns._next = this : Za = this, ns = this), this._call = e, this._time = i, dm();
  },
  stop: function() {
    this._call && (this._call = null, this._time = 1 / 0, dm());
  }
};
function rC(e, n, i) {
  var o = new eu();
  return o.restart(e, n, i), o;
}
function TT() {
  Nm(), ++io;
  for (var e = Za, n; e; )
    (n = hi - e._time) >= 0 && e._call.call(void 0, n), e = e._next;
  --io;
}
function t_() {
  hi = (Ja = fs.now()) + du, io = ts = 0;
  try {
    TT();
  } finally {
    io = 0, PT(), hi = 0;
  }
}
function IT() {
  var e = fs.now(), n = e - Ja;
  n > tC && (du -= n, Ja = e);
}
function PT() {
  for (var e, n = Za, i, o = 1 / 0; n; )
    n._call ? (o > n._time && (o = n._time), e = n, n = n._next) : (i = n._next, n._next = null, n = e ? e._next = i : Za = i);
  ns = e, dm(o);
}
function dm(e) {
  if (!io) {
    ts && (ts = clearTimeout(ts));
    var n = e - hi;
    n > 24 ? (e < 1 / 0 && (ts = setTimeout(t_, Math.ceil(e - fs.now() - du) + 1)), Jo && (Jo = clearInterval(Jo))) : (Jo || (Ja = fs.now(), Jo = setInterval(IT, tC)), io = 1, nC(t_));
  }
}
function n_(e, n, i) {
  var o = new eu();
  return n = n == null ? 0 : +n, o.restart((s) => {
    o.stop(), e(s + n);
  }, n, i), o;
}
function AT(e) {
  return ((e *= 2) <= 1 ? e * e * e : (e -= 2) * e * e + 2) / 2;
}
var km = 3;
(function e(n) {
  n = +n;
  function i(o) {
    return Math.pow(o, n);
  }
  return i.exponent = e, i;
})(km);
(function e(n) {
  n = +n;
  function i(o) {
    return 1 - Math.pow(1 - o, n);
  }
  return i.exponent = e, i;
})(km);
(function e(n) {
  n = +n;
  function i(o) {
    return ((o *= 2) <= 1 ? Math.pow(o, n) : 2 - Math.pow(2 - o, n)) / 2;
  }
  return i.exponent = e, i;
})(km);
function tu(e) {
  return (Math.pow(2, -10 * e) - 9765625e-10) * 1.0009775171065494;
}
var Rm = 1.70158;
(function e(n) {
  n = +n;
  function i(o) {
    return (o = +o) * o * (n * (o - 1) + o);
  }
  return i.overshoot = e, i;
})(Rm);
(function e(n) {
  n = +n;
  function i(o) {
    return --o * o * ((o + 1) * n + o) + 1;
  }
  return i.overshoot = e, i;
})(Rm);
(function e(n) {
  n = +n;
  function i(o) {
    return ((o *= 2) < 1 ? o * o * ((n + 1) * o - n) : (o -= 2) * o * ((n + 1) * o + n) + 2) / 2;
  }
  return i.overshoot = e, i;
})(Rm);
var oo = 2 * Math.PI, Mm = 1, Tm = 0.3;
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= oo);
  function s(u) {
    return n * tu(- --u) * Math.sin((o - u) / i);
  }
  return s.amplitude = function(u) {
    return e(u, i * oo);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Mm, Tm);
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= oo);
  function s(u) {
    return 1 - n * tu(u = +u) * Math.sin((u + o) / i);
  }
  return s.amplitude = function(u) {
    return e(u, i * oo);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Mm, Tm);
(function e(n, i) {
  var o = Math.asin(1 / (n = Math.max(1, n))) * (i /= oo);
  function s(u) {
    return ((u = u * 2 - 1) < 0 ? n * tu(-u) * Math.sin((o - u) / i) : 2 - n * tu(u) * Math.sin((o + u) / i)) / 2;
  }
  return s.amplitude = function(u) {
    return e(u, i * oo);
  }, s.period = function(u) {
    return e(n, u);
  }, s;
})(Mm, Tm);
var jT = uu("start", "end", "cancel", "interrupt"), qT = [], iC = 0, r_ = 1, hm = 2, Ua = 3, i_ = 4, pm = 5, Ga = 6;
function hu(e, n, i, o, s, u) {
  var l = e.__transition;
  if (!l) e.__transition = {};
  else if (i in l) return;
  LT(e, i, {
    name: n,
    index: o,
    // For context during callback.
    group: s,
    // For context during callback.
    on: jT,
    tween: qT,
    time: u.time,
    delay: u.delay,
    duration: u.duration,
    ease: u.ease,
    timer: null,
    state: iC
  });
}
function Im(e, n) {
  var i = xn(e, n);
  if (i.state > iC) throw new Error("too late; already scheduled");
  return i;
}
function Pn(e, n) {
  var i = xn(e, n);
  if (i.state > Ua) throw new Error("too late; already running");
  return i;
}
function xn(e, n) {
  var i = e.__transition;
  if (!i || !(i = i[n])) throw new Error("transition not found");
  return i;
}
function LT(e, n, i) {
  var o = e.__transition, s;
  o[n] = i, i.timer = rC(u, 0, i.time);
  function u(h) {
    i.state = r_, i.timer.restart(l, i.delay, i.time), i.delay <= h && l(h - i.delay);
  }
  function l(h) {
    var p, g, v, y;
    if (i.state !== r_) return d();
    for (p in o)
      if (y = o[p], y.name === i.name) {
        if (y.state === Ua) return n_(l);
        y.state === i_ ? (y.state = Ga, y.timer.stop(), y.on.call("interrupt", e, e.__data__, y.index, y.group), delete o[p]) : +p < n && (y.state = Ga, y.timer.stop(), y.on.call("cancel", e, e.__data__, y.index, y.group), delete o[p]);
      }
    if (n_(function() {
      i.state === Ua && (i.state = i_, i.timer.restart(c, i.delay, i.time), c(h));
    }), i.state = hm, i.on.call("start", e, e.__data__, i.index, i.group), i.state === hm) {
      for (i.state = Ua, s = new Array(v = i.tween.length), p = 0, g = -1; p < v; ++p)
        (y = i.tween[p].value.call(e, e.__data__, i.index, i.group)) && (s[++g] = y);
      s.length = g + 1;
    }
  }
  function c(h) {
    for (var p = h < i.duration ? i.ease.call(null, h / i.duration) : (i.timer.restart(d), i.state = pm, 1), g = -1, v = s.length; ++g < v; )
      s[g].call(e, p);
    i.state === pm && (i.on.call("end", e, e.__data__, i.index, i.group), d());
  }
  function d() {
    i.state = Ga, i.timer.stop(), delete o[n];
    for (var h in o) return;
    delete e.__transition;
  }
}
function Wa(e, n) {
  var i = e.__transition, o, s, u = !0, l;
  if (i) {
    n = n == null ? null : n + "";
    for (l in i) {
      if ((o = i[l]).name !== n) {
        u = !1;
        continue;
      }
      s = o.state > hm && o.state < pm, o.state = Ga, o.timer.stop(), o.on.call(s ? "interrupt" : "cancel", e, e.__data__, o.index, o.group), delete i[l];
    }
    u && delete e.__transition;
  }
}
function OT(e) {
  return this.each(function() {
    Wa(this, e);
  });
}
function DT(e, n) {
  var i, o;
  return function() {
    var s = Pn(this, e), u = s.tween;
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
function zT(e, n, i) {
  var o, s;
  if (typeof i != "function") throw new Error();
  return function() {
    var u = Pn(this, e), l = u.tween;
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
function $T(e, n) {
  var i = this._id;
  if (e += "", arguments.length < 2) {
    for (var o = xn(this.node(), i).tween, s = 0, u = o.length, l; s < u; ++s)
      if ((l = o[s]).name === e)
        return l.value;
    return null;
  }
  return this.each((n == null ? DT : zT)(i, e, n));
}
function Pm(e, n, i) {
  var o = e._id;
  return e.each(function() {
    var s = Pn(this, o);
    (s.value || (s.value = {}))[n] = i.apply(this, arguments);
  }), function(s) {
    return xn(s, o).value[n];
  };
}
function oC(e, n) {
  var i;
  return (typeof n == "number" ? Mn : n instanceof di ? Qa : (i = di(n)) ? (n = i, Qa) : Qb)(e, n);
}
function FT(e) {
  return function() {
    this.removeAttribute(e);
  };
}
function HT(e) {
  return function() {
    this.removeAttributeNS(e.space, e.local);
  };
}
function BT(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = this.getAttribute(e);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function VT(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = this.getAttributeNS(e.space, e.local);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function UT(e, n, i) {
  var o, s, u;
  return function() {
    var l, c = i(this), d;
    return c == null ? void this.removeAttribute(e) : (l = this.getAttribute(e), d = c + "", l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c)));
  };
}
function GT(e, n, i) {
  var o, s, u;
  return function() {
    var l, c = i(this), d;
    return c == null ? void this.removeAttributeNS(e.space, e.local) : (l = this.getAttributeNS(e.space, e.local), d = c + "", l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c)));
  };
}
function WT(e, n) {
  var i = lu(e), o = i === "transform" ? CT : oC;
  return this.attrTween(e, typeof n == "function" ? (i.local ? GT : UT)(i, o, Pm(this, "attr." + e, n)) : n == null ? (i.local ? HT : FT)(i) : (i.local ? VT : BT)(i, o, n));
}
function YT(e, n) {
  return function(i) {
    this.setAttribute(e, n.call(this, i));
  };
}
function XT(e, n) {
  return function(i) {
    this.setAttributeNS(e.space, e.local, n.call(this, i));
  };
}
function KT(e, n) {
  var i, o;
  function s() {
    var u = n.apply(this, arguments);
    return u !== o && (i = (o = u) && XT(e, u)), i;
  }
  return s._value = n, s;
}
function QT(e, n) {
  var i, o;
  function s() {
    var u = n.apply(this, arguments);
    return u !== o && (i = (o = u) && YT(e, u)), i;
  }
  return s._value = n, s;
}
function ZT(e, n) {
  var i = "attr." + e;
  if (arguments.length < 2) return (i = this.tween(i)) && i._value;
  if (n == null) return this.tween(i, null);
  if (typeof n != "function") throw new Error();
  var o = lu(e);
  return this.tween(i, (o.local ? KT : QT)(o, n));
}
function JT(e, n) {
  return function() {
    Im(this, e).delay = +n.apply(this, arguments);
  };
}
function eI(e, n) {
  return n = +n, function() {
    Im(this, e).delay = n;
  };
}
function tI(e) {
  var n = this._id;
  return arguments.length ? this.each((typeof e == "function" ? JT : eI)(n, e)) : xn(this.node(), n).delay;
}
function nI(e, n) {
  return function() {
    Pn(this, e).duration = +n.apply(this, arguments);
  };
}
function rI(e, n) {
  return n = +n, function() {
    Pn(this, e).duration = n;
  };
}
function iI(e) {
  var n = this._id;
  return arguments.length ? this.each((typeof e == "function" ? nI : rI)(n, e)) : xn(this.node(), n).duration;
}
function oI(e, n) {
  if (typeof n != "function") throw new Error();
  return function() {
    Pn(this, e).ease = n;
  };
}
function sI(e) {
  var n = this._id;
  return arguments.length ? this.each(oI(n, e)) : xn(this.node(), n).ease;
}
function aI(e, n) {
  return function() {
    var i = n.apply(this, arguments);
    if (typeof i != "function") throw new Error();
    Pn(this, e).ease = i;
  };
}
function uI(e) {
  if (typeof e != "function") throw new Error();
  return this.each(aI(this._id, e));
}
function lI(e) {
  typeof e != "function" && (e = Nb(e));
  for (var n = this._groups, i = n.length, o = new Array(i), s = 0; s < i; ++s)
    for (var u = n[s], l = u.length, c = o[s] = [], d, h = 0; h < l; ++h)
      (d = u[h]) && e.call(d, d.__data__, h, u) && c.push(d);
  return new Qn(o, this._parents, this._name, this._id);
}
function cI(e) {
  if (e._id !== this._id) throw new Error();
  for (var n = this._groups, i = e._groups, o = n.length, s = i.length, u = Math.min(o, s), l = new Array(o), c = 0; c < u; ++c)
    for (var d = n[c], h = i[c], p = d.length, g = l[c] = new Array(p), v, y = 0; y < p; ++y)
      (v = d[y] || h[y]) && (g[y] = v);
  for (; c < o; ++c)
    l[c] = n[c];
  return new Qn(l, this._parents, this._name, this._id);
}
function fI(e) {
  return (e + "").trim().split(/^|\s+/).every(function(n) {
    var i = n.indexOf(".");
    return i >= 0 && (n = n.slice(0, i)), !n || n === "start";
  });
}
function dI(e, n, i) {
  var o, s, u = fI(n) ? Im : Pn;
  return function() {
    var l = u(this, e), c = l.on;
    c !== o && (s = (o = c).copy()).on(n, i), l.on = s;
  };
}
function hI(e, n) {
  var i = this._id;
  return arguments.length < 2 ? xn(this.node(), i).on.on(e) : this.each(dI(i, e, n));
}
function pI(e) {
  return function() {
    var n = this.parentNode;
    for (var i in this.__transition) if (+i !== e) return;
    n && n.removeChild(this);
  };
}
function gI() {
  return this.on("end.remove", pI(this._id));
}
function mI(e) {
  var n = this._name, i = this._id;
  typeof e != "function" && (e = xm(e));
  for (var o = this._groups, s = o.length, u = new Array(s), l = 0; l < s; ++l)
    for (var c = o[l], d = c.length, h = u[l] = new Array(d), p, g, v = 0; v < d; ++v)
      (p = c[v]) && (g = e.call(p, p.__data__, v, c)) && ("__data__" in p && (g.__data__ = p.__data__), h[v] = g, hu(h[v], n, i, v, h, xn(p, i)));
  return new Qn(u, this._parents, n, i);
}
function vI(e) {
  var n = this._name, i = this._id;
  typeof e != "function" && (e = Cb(e));
  for (var o = this._groups, s = o.length, u = [], l = [], c = 0; c < s; ++c)
    for (var d = o[c], h = d.length, p, g = 0; g < h; ++g)
      if (p = d[g]) {
        for (var v = e.call(p, p.__data__, g, d), y, x = xn(p, i), b = 0, S = v.length; b < S; ++b)
          (y = v[b]) && hu(y, n, i, b, v, x);
        u.push(v), l.push(p);
      }
  return new Qn(u, l, n, i);
}
var yI = ys.prototype.constructor;
function _I() {
  return new yI(this._groups, this._parents);
}
function wI(e, n) {
  var i, o, s;
  return function() {
    var u = no(this, e), l = (this.style.removeProperty(e), no(this, e));
    return u === l ? null : u === i && l === o ? s : s = n(i = u, o = l);
  };
}
function sC(e) {
  return function() {
    this.style.removeProperty(e);
  };
}
function xI(e, n, i) {
  var o, s = i + "", u;
  return function() {
    var l = no(this, e);
    return l === s ? null : l === o ? u : u = n(o = l, i);
  };
}
function SI(e, n, i) {
  var o, s, u;
  return function() {
    var l = no(this, e), c = i(this), d = c + "";
    return c == null && (d = c = (this.style.removeProperty(e), no(this, e))), l === d ? null : l === o && d === s ? u : (s = d, u = n(o = l, c));
  };
}
function EI(e, n) {
  var i, o, s, u = "style." + n, l = "end." + u, c;
  return function() {
    var d = Pn(this, e), h = d.on, p = d.value[u] == null ? c || (c = sC(n)) : void 0;
    (h !== i || s !== p) && (o = (i = h).copy()).on(l, s = p), d.on = o;
  };
}
function bI(e, n, i) {
  var o = (e += "") == "transform" ? bT : oC;
  return n == null ? this.styleTween(e, wI(e, o)).on("end.style." + e, sC(e)) : typeof n == "function" ? this.styleTween(e, SI(e, o, Pm(this, "style." + e, n))).each(EI(this._id, e)) : this.styleTween(e, xI(e, o, n), i).on("end.style." + e, null);
}
function CI(e, n, i) {
  return function(o) {
    this.style.setProperty(e, n.call(this, o), i);
  };
}
function NI(e, n, i) {
  var o, s;
  function u() {
    var l = n.apply(this, arguments);
    return l !== s && (o = (s = l) && CI(e, l, i)), o;
  }
  return u._value = n, u;
}
function kI(e, n, i) {
  var o = "style." + (e += "");
  if (arguments.length < 2) return (o = this.tween(o)) && o._value;
  if (n == null) return this.tween(o, null);
  if (typeof n != "function") throw new Error();
  return this.tween(o, NI(e, n, i ?? ""));
}
function RI(e) {
  return function() {
    this.textContent = e;
  };
}
function MI(e) {
  return function() {
    var n = e(this);
    this.textContent = n ?? "";
  };
}
function TI(e) {
  return this.tween("text", typeof e == "function" ? MI(Pm(this, "text", e)) : RI(e == null ? "" : e + ""));
}
function II(e) {
  return function(n) {
    this.textContent = e.call(this, n);
  };
}
function PI(e) {
  var n, i;
  function o() {
    var s = e.apply(this, arguments);
    return s !== i && (n = (i = s) && II(s)), n;
  }
  return o._value = e, o;
}
function AI(e) {
  var n = "text";
  if (arguments.length < 1) return (n = this.tween(n)) && n._value;
  if (e == null) return this.tween(n, null);
  if (typeof e != "function") throw new Error();
  return this.tween(n, PI(e));
}
function jI() {
  for (var e = this._name, n = this._id, i = aC(), o = this._groups, s = o.length, u = 0; u < s; ++u)
    for (var l = o[u], c = l.length, d, h = 0; h < c; ++h)
      if (d = l[h]) {
        var p = xn(d, n);
        hu(d, e, i, h, l, {
          time: p.time + p.delay + p.duration,
          delay: 0,
          duration: p.duration,
          ease: p.ease
        });
      }
  return new Qn(o, this._parents, e, i);
}
function qI() {
  var e, n, i = this, o = i._id, s = i.size();
  return new Promise(function(u, l) {
    var c = { value: l }, d = { value: function() {
      --s === 0 && u();
    } };
    i.each(function() {
      var h = Pn(this, o), p = h.on;
      p !== e && (n = (e = p).copy(), n._.cancel.push(c), n._.interrupt.push(c), n._.end.push(d)), h.on = n;
    }), s === 0 && u();
  });
}
var LI = 0;
function Qn(e, n, i, o) {
  this._groups = e, this._parents = n, this._name = i, this._id = o;
}
function aC() {
  return ++LI;
}
var Yn = ys.prototype;
Qn.prototype = {
  constructor: Qn,
  select: mI,
  selectAll: vI,
  selectChild: Yn.selectChild,
  selectChildren: Yn.selectChildren,
  filter: lI,
  merge: cI,
  selection: _I,
  transition: jI,
  call: Yn.call,
  nodes: Yn.nodes,
  node: Yn.node,
  size: Yn.size,
  empty: Yn.empty,
  each: Yn.each,
  on: hI,
  attr: WT,
  attrTween: ZT,
  style: bI,
  styleTween: kI,
  text: TI,
  textTween: AI,
  remove: gI,
  tween: $T,
  delay: tI,
  duration: iI,
  ease: sI,
  easeVarying: uI,
  end: qI,
  [Symbol.iterator]: Yn[Symbol.iterator]
};
var OI = {
  time: null,
  // Set on use.
  delay: 0,
  duration: 250,
  ease: AT
};
function DI(e, n) {
  for (var i; !(i = e.__transition) || !(i = i[n]); )
    if (!(e = e.parentNode))
      throw new Error(`transition ${n} not found`);
  return i;
}
function zI(e) {
  var n, i;
  e instanceof Qn ? (n = e._id, e = e._name) : (n = aC(), (i = OI).time = Nm(), e = e == null ? null : e + "");
  for (var o = this._groups, s = o.length, u = 0; u < s; ++u)
    for (var l = o[u], c = l.length, d, h = 0; h < c; ++h)
      (d = l[h]) && hu(d, e, n, h, l, i || DI(d, n));
  return new Qn(o, this._parents, e, n);
}
ys.prototype.interrupt = OT;
ys.prototype.transition = zI;
var Da = (e) => () => e;
function $I(e, {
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
function Kn(e, n, i) {
  this.k = e, this.x = n, this.y = i;
}
Kn.prototype = {
  constructor: Kn,
  scale: function(e) {
    return e === 1 ? this : new Kn(this.k * e, this.x, this.y);
  },
  translate: function(e, n) {
    return e === 0 & n === 0 ? this : new Kn(this.k, this.x + this.k * e, this.y + this.k * n);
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
var pu = new Kn(1, 0, 0);
uC.prototype = Kn.prototype;
function uC(e) {
  for (; !e.__zoom; ) if (!(e = e.parentNode)) return pu;
  return e.__zoom;
}
function Pc(e) {
  e.stopImmediatePropagation();
}
function es(e) {
  e.preventDefault(), e.stopImmediatePropagation();
}
function FI(e) {
  return (!e.ctrlKey || e.type === "wheel") && !e.button;
}
function HI() {
  var e = this;
  return e instanceof SVGElement ? (e = e.ownerSVGElement || e, e.hasAttribute("viewBox") ? (e = e.viewBox.baseVal, [[e.x, e.y], [e.x + e.width, e.y + e.height]]) : [[0, 0], [e.width.baseVal.value, e.height.baseVal.value]]) : [[0, 0], [e.clientWidth, e.clientHeight]];
}
function o_() {
  return this.__zoom || pu;
}
function BI(e) {
  return -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 2e-3) * (e.ctrlKey ? 10 : 1);
}
function VI() {
  return navigator.maxTouchPoints || "ontouchstart" in this;
}
function UI(e, n, i) {
  var o = e.invertX(n[0][0]) - i[0][0], s = e.invertX(n[1][0]) - i[1][0], u = e.invertY(n[0][1]) - i[0][1], l = e.invertY(n[1][1]) - i[1][1];
  return e.translate(
    s > o ? (o + s) / 2 : Math.min(0, o) || Math.max(0, s),
    l > u ? (u + l) / 2 : Math.min(0, u) || Math.max(0, l)
  );
}
function lC() {
  var e = FI, n = HI, i = UI, o = BI, s = VI, u = [0, 1 / 0], l = [[-1 / 0, -1 / 0], [1 / 0, 1 / 0]], c = 250, d = Va, h = uu("start", "zoom", "end"), p, g, v, y = 500, x = 150, b = 0, S = 10;
  function E(T) {
    T.property("__zoom", o_).on("wheel.zoom", O, { passive: !1 }).on("mousedown.zoom", q).on("dblclick.zoom", W).filter(s).on("touchstart.zoom", H).on("touchmove.zoom", X).on("touchend.zoom touchcancel.zoom", V).style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
  }
  E.transform = function(T, U, Y, Z) {
    var F = T.selection ? T.selection() : T;
    F.property("__zoom", o_), T !== F ? I(T, U, Y, Z) : F.interrupt().each(function() {
      M(this, arguments).event(Z).start().zoom(null, typeof U == "function" ? U.apply(this, arguments) : U).end();
    });
  }, E.scaleBy = function(T, U, Y, Z) {
    E.scaleTo(T, function() {
      var F = this.__zoom.k, z = typeof U == "function" ? U.apply(this, arguments) : U;
      return F * z;
    }, Y, Z);
  }, E.scaleTo = function(T, U, Y, Z) {
    E.transform(T, function() {
      var F = n.apply(this, arguments), z = this.__zoom, B = Y == null ? N(F) : typeof Y == "function" ? Y.apply(this, arguments) : Y, A = z.invert(B), D = typeof U == "function" ? U.apply(this, arguments) : U;
      return i(w(k(z, D), B, A), F, l);
    }, Y, Z);
  }, E.translateBy = function(T, U, Y, Z) {
    E.transform(T, function() {
      return i(this.__zoom.translate(
        typeof U == "function" ? U.apply(this, arguments) : U,
        typeof Y == "function" ? Y.apply(this, arguments) : Y
      ), n.apply(this, arguments), l);
    }, null, Z);
  }, E.translateTo = function(T, U, Y, Z, F) {
    E.transform(T, function() {
      var z = n.apply(this, arguments), B = this.__zoom, A = Z == null ? N(z) : typeof Z == "function" ? Z.apply(this, arguments) : Z;
      return i(pu.translate(A[0], A[1]).scale(B.k).translate(
        typeof U == "function" ? -U.apply(this, arguments) : -U,
        typeof Y == "function" ? -Y.apply(this, arguments) : -Y
      ), z, l);
    }, Z, F);
  };
  function k(T, U) {
    return U = Math.max(u[0], Math.min(u[1], U)), U === T.k ? T : new Kn(U, T.x, T.y);
  }
  function w(T, U, Y) {
    var Z = U[0] - Y[0] * T.k, F = U[1] - Y[1] * T.k;
    return Z === T.x && F === T.y ? T : new Kn(T.k, Z, F);
  }
  function N(T) {
    return [(+T[0][0] + +T[1][0]) / 2, (+T[0][1] + +T[1][1]) / 2];
  }
  function I(T, U, Y, Z) {
    T.on("start.zoom", function() {
      M(this, arguments).event(Z).start();
    }).on("interrupt.zoom end.zoom", function() {
      M(this, arguments).event(Z).end();
    }).tween("zoom", function() {
      var F = this, z = arguments, B = M(F, z).event(Z), A = n.apply(F, z), D = Y == null ? N(A) : typeof Y == "function" ? Y.apply(F, z) : Y, ue = Math.max(A[1][0] - A[0][0], A[1][1] - A[0][1]), $ = F.__zoom, Q = typeof U == "function" ? U.apply(F, z) : U, J = d($.invert(D).concat(ue / $.k), Q.invert(D).concat(ue / Q.k));
      return function(ne) {
        if (ne === 1) ne = Q;
        else {
          var j = J(ne), te = ue / j[2];
          ne = new Kn(te, D[0] - j[0] * te, D[1] - j[1] * te);
        }
        B.zoom(null, ne);
      };
    });
  }
  function M(T, U, Y) {
    return !Y && T.__zooming || new P(T, U);
  }
  function P(T, U) {
    this.that = T, this.args = U, this.active = 0, this.sourceEvent = null, this.extent = n.apply(T, U), this.taps = 0;
  }
  P.prototype = {
    event: function(T) {
      return T && (this.sourceEvent = T), this;
    },
    start: function() {
      return ++this.active === 1 && (this.that.__zooming = this, this.emit("start")), this;
    },
    zoom: function(T, U) {
      return this.mouse && T !== "mouse" && (this.mouse[1] = U.invert(this.mouse[0])), this.touch0 && T !== "touch" && (this.touch0[1] = U.invert(this.touch0[0])), this.touch1 && T !== "touch" && (this.touch1[1] = U.invert(this.touch1[0])), this.that.__zoom = U, this.emit("zoom"), this;
    },
    end: function() {
      return --this.active === 0 && (delete this.that.__zooming, this.emit("end")), this;
    },
    emit: function(T) {
      var U = Yt(this.that).datum();
      h.call(
        T,
        this.that,
        new $I(T, {
          sourceEvent: this.sourceEvent,
          target: E,
          transform: this.that.__zoom,
          dispatch: h
        }),
        U
      );
    }
  };
  function O(T, ...U) {
    if (!e.apply(this, arguments)) return;
    var Y = M(this, U).event(T), Z = this.__zoom, F = Math.max(u[0], Math.min(u[1], Z.k * Math.pow(2, o.apply(this, arguments)))), z = gn(T);
    if (Y.wheel)
      (Y.mouse[0][0] !== z[0] || Y.mouse[0][1] !== z[1]) && (Y.mouse[1] = Z.invert(Y.mouse[0] = z)), clearTimeout(Y.wheel);
    else {
      if (Z.k === F) return;
      Y.mouse = [z, Z.invert(z)], Wa(this), Y.start();
    }
    es(T), Y.wheel = setTimeout(B, x), Y.zoom("mouse", i(w(k(Z, F), Y.mouse[0], Y.mouse[1]), Y.extent, l));
    function B() {
      Y.wheel = null, Y.end();
    }
  }
  function q(T, ...U) {
    if (v || !e.apply(this, arguments)) return;
    var Y = T.currentTarget, Z = M(this, U, !0).event(T), F = Yt(T.view).on("mousemove.zoom", D, !0).on("mouseup.zoom", ue, !0), z = gn(T, Y), B = T.clientX, A = T.clientY;
    Lb(T.view), Pc(T), Z.mouse = [z, this.__zoom.invert(z)], Wa(this), Z.start();
    function D($) {
      if (es($), !Z.moved) {
        var Q = $.clientX - B, J = $.clientY - A;
        Z.moved = Q * Q + J * J > b;
      }
      Z.event($).zoom("mouse", i(w(Z.that.__zoom, Z.mouse[0] = gn($, Y), Z.mouse[1]), Z.extent, l));
    }
    function ue($) {
      F.on("mousemove.zoom mouseup.zoom", null), Ob($.view, Z.moved), es($), Z.event($).end();
    }
  }
  function W(T, ...U) {
    if (e.apply(this, arguments)) {
      var Y = this.__zoom, Z = gn(T.changedTouches ? T.changedTouches[0] : T, this), F = Y.invert(Z), z = Y.k * (T.shiftKey ? 0.5 : 2), B = i(w(k(Y, z), Z, F), n.apply(this, U), l);
      es(T), c > 0 ? Yt(this).transition().duration(c).call(I, B, Z, T) : Yt(this).call(E.transform, B, Z, T);
    }
  }
  function H(T, ...U) {
    if (e.apply(this, arguments)) {
      var Y = T.touches, Z = Y.length, F = M(this, U, T.changedTouches.length === Z).event(T), z, B, A, D;
      for (Pc(T), B = 0; B < Z; ++B)
        A = Y[B], D = gn(A, this), D = [D, this.__zoom.invert(D), A.identifier], F.touch0 ? !F.touch1 && F.touch0[2] !== D[2] && (F.touch1 = D, F.taps = 0) : (F.touch0 = D, z = !0, F.taps = 1 + !!p);
      p && (p = clearTimeout(p)), z && (F.taps < 2 && (g = D[0], p = setTimeout(function() {
        p = null;
      }, y)), Wa(this), F.start());
    }
  }
  function X(T, ...U) {
    if (this.__zooming) {
      var Y = M(this, U).event(T), Z = T.changedTouches, F = Z.length, z, B, A, D;
      for (es(T), z = 0; z < F; ++z)
        B = Z[z], A = gn(B, this), Y.touch0 && Y.touch0[2] === B.identifier ? Y.touch0[0] = A : Y.touch1 && Y.touch1[2] === B.identifier && (Y.touch1[0] = A);
      if (B = Y.that.__zoom, Y.touch1) {
        var ue = Y.touch0[0], $ = Y.touch0[1], Q = Y.touch1[0], J = Y.touch1[1], ne = (ne = Q[0] - ue[0]) * ne + (ne = Q[1] - ue[1]) * ne, j = (j = J[0] - $[0]) * j + (j = J[1] - $[1]) * j;
        B = k(B, Math.sqrt(ne / j)), A = [(ue[0] + Q[0]) / 2, (ue[1] + Q[1]) / 2], D = [($[0] + J[0]) / 2, ($[1] + J[1]) / 2];
      } else if (Y.touch0) A = Y.touch0[0], D = Y.touch0[1];
      else return;
      Y.zoom("touch", i(w(B, A, D), Y.extent, l));
    }
  }
  function V(T, ...U) {
    if (this.__zooming) {
      var Y = M(this, U).event(T), Z = T.changedTouches, F = Z.length, z, B;
      for (Pc(T), v && clearTimeout(v), v = setTimeout(function() {
        v = null;
      }, y), z = 0; z < F; ++z)
        B = Z[z], Y.touch0 && Y.touch0[2] === B.identifier ? delete Y.touch0 : Y.touch1 && Y.touch1[2] === B.identifier && delete Y.touch1;
      if (Y.touch1 && !Y.touch0 && (Y.touch0 = Y.touch1, delete Y.touch1), Y.touch0) Y.touch0[1] = this.__zoom.invert(Y.touch0[0]);
      else if (Y.end(), Y.taps === 2 && (B = gn(B, this), Math.hypot(g[0] - B[0], g[1] - B[1]) < S)) {
        var A = Yt(this).on("dblclick.zoom");
        A && A.apply(this, arguments);
      }
    }
  }
  return E.wheelDelta = function(T) {
    return arguments.length ? (o = typeof T == "function" ? T : Da(+T), E) : o;
  }, E.filter = function(T) {
    return arguments.length ? (e = typeof T == "function" ? T : Da(!!T), E) : e;
  }, E.touchable = function(T) {
    return arguments.length ? (s = typeof T == "function" ? T : Da(!!T), E) : s;
  }, E.extent = function(T) {
    return arguments.length ? (n = typeof T == "function" ? T : Da([[+T[0][0], +T[0][1]], [+T[1][0], +T[1][1]]]), E) : n;
  }, E.scaleExtent = function(T) {
    return arguments.length ? (u[0] = +T[0], u[1] = +T[1], E) : [u[0], u[1]];
  }, E.translateExtent = function(T) {
    return arguments.length ? (l[0][0] = +T[0][0], l[1][0] = +T[1][0], l[0][1] = +T[0][1], l[1][1] = +T[1][1], E) : [[l[0][0], l[0][1]], [l[1][0], l[1][1]]];
  }, E.constrain = function(T) {
    return arguments.length ? (i = T, E) : i;
  }, E.duration = function(T) {
    return arguments.length ? (c = +T, E) : c;
  }, E.interpolate = function(T) {
    return arguments.length ? (d = T, E) : d;
  }, E.on = function() {
    var T = h.on.apply(h, arguments);
    return T === h ? E : T;
  }, E.clickDistance = function(T) {
    return arguments.length ? (b = (T = +T) * T, E) : Math.sqrt(b);
  }, E.tapDistance = function(T) {
    return arguments.length ? (S = +T, E) : S;
  }, E;
}
const _n = {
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
}, ds = [
  [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
  [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
], cC = ["Enter", " ", "Escape"], fC = {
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
var so;
(function(e) {
  e.Strict = "strict", e.Loose = "loose";
})(so || (so = {}));
var ci;
(function(e) {
  e.Free = "free", e.Vertical = "vertical", e.Horizontal = "horizontal";
})(ci || (ci = {}));
var hs;
(function(e) {
  e.Partial = "partial", e.Full = "full";
})(hs || (hs = {}));
const dC = {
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
var Mr;
(function(e) {
  e.Bezier = "default", e.Straight = "straight", e.Step = "step", e.SmoothStep = "smoothstep", e.SimpleBezier = "simplebezier";
})(Mr || (Mr = {}));
var Wt;
(function(e) {
  e.Arrow = "arrow", e.ArrowClosed = "arrowclosed";
})(Wt || (Wt = {}));
var xe;
(function(e) {
  e.Left = "left", e.Top = "top", e.Right = "right", e.Bottom = "bottom";
})(xe || (xe = {}));
const s_ = {
  [xe.Left]: xe.Right,
  [xe.Right]: xe.Left,
  [xe.Top]: xe.Bottom,
  [xe.Bottom]: xe.Top
}, hC = (e) => !!e && typeof e == "object" && "id" in e && "source" in e && "target" in e, GI = (e) => !!e && typeof e == "object" && "id" in e && "position" in e && !("source" in e) && !("target" in e), Am = (e) => !!e && typeof e == "object" && "id" in e && "internals" in e && !("source" in e) && !("target" in e), ws = (e, n = [0, 0]) => {
  const { width: i, height: o } = Sn(e), s = e.origin ?? n, u = i * s[0], l = o * s[1];
  return {
    x: e.position.x - u,
    y: e.position.y - l
  };
}, WI = (e, n = { nodeOrigin: [0, 0] }) => {
  if (e.length === 0)
    return { x: 0, y: 0, width: 0, height: 0 };
  let i = !1;
  const o = e.reduce((s, u) => {
    const l = typeof u == "string";
    let c = !n.nodeLookup && !l ? u : void 0;
    return n.nodeLookup && (c = l ? n.nodeLookup.get(u) : Am(u) ? u : n.nodeLookup.get(u.id)), c ? (i = !0, gu(s, nu(c, n.nodeOrigin))) : s;
  }, { x: 1 / 0, y: 1 / 0, x2: -1 / 0, y2: -1 / 0 });
  return i ? mu(o) : { x: 0, y: 0, width: 0, height: 0 };
}, xs = (e, n = {}) => {
  let i = { x: 1 / 0, y: 1 / 0, x2: -1 / 0, y2: -1 / 0 }, o = !1;
  return e.forEach((s) => {
    (n.filter === void 0 || n.filter(s)) && (i = gu(i, nu(s)), o = !0);
  }), o ? mu(i) : { x: 0, y: 0, width: 0, height: 0 };
}, jm = (e, n, [i, o, s] = [0, 0, 1], u = !1, l = !1) => {
  const c = (n.x - i) / s, d = (n.y - o) / s, h = n.width / s, p = n.height / s, g = [];
  for (const v of e.values()) {
    const { measured: y, selectable: x = !0, hidden: b = !1 } = v;
    if (l && !x || b)
      continue;
    const S = y.width ?? v.width ?? v.initialWidth ?? 0, E = y.height ?? v.height ?? v.initialHeight ?? 0, { x: k, y: w } = v.internals.positionAbsolute, N = vC(c, d, h, p, k, w, S, E), I = S * E, M = u && N > 0;
    (!v.internals.handleBounds || M || N >= I || v.dragging) && g.push(v);
  }
  return g;
}, YI = (e, n) => {
  const i = /* @__PURE__ */ new Set();
  return e.forEach((o) => {
    i.add(o.id);
  }), n.filter((o) => i.has(o.source) || i.has(o.target));
};
function XI(e, n) {
  const i = /* @__PURE__ */ new Map(), o = n != null && n.nodes ? new Set(n.nodes.map((s) => s.id)) : null;
  return e.forEach((s) => {
    let u;
    if (n != null && n.includeHiddenNodes) {
      const { width: l, height: c } = Sn(s);
      u = l > 0 && c > 0;
    } else
      u = !!(s.measured.width && s.measured.height && !s.hidden);
    u && (!o || o.has(s.id)) && i.set(s.id, s);
  }), i;
}
async function KI({ nodes: e, width: n, height: i, panZoom: o, minZoom: s, maxZoom: u }, l) {
  if (e.size === 0)
    return !0;
  const c = XI(e, l), d = xs(c), h = Lm(d, n, i, (l == null ? void 0 : l.minZoom) ?? s, (l == null ? void 0 : l.maxZoom) ?? u, (l == null ? void 0 : l.padding) ?? 0.1);
  return await o.setViewport(h, {
    duration: l == null ? void 0 : l.duration,
    ease: l == null ? void 0 : l.ease,
    interpolate: l == null ? void 0 : l.interpolate
  }), !0;
}
function pC({ nodeId: e, nextPosition: n, nodeLookup: i, nodeOrigin: o = [0, 0], nodeExtent: s, onError: u }) {
  const l = i.get(e), c = l.parentId ? i.get(l.parentId) : void 0, { x: d, y: h } = c ? c.internals.positionAbsolute : { x: 0, y: 0 }, p = l.origin ?? o;
  let g = l.extent || s;
  if (l.extent === "parent" && !l.expandParent)
    if (!c)
      u == null || u("005", _n.error005());
    else {
      const { width: y, height: x } = Sn(c);
      y && x && (g = [
        [d, h],
        [d + y, h + x]
      ]);
    }
  else c && gi(l.extent) && (g = [
    [l.extent[0][0] + d, l.extent[0][1] + h],
    [l.extent[1][0] + d, l.extent[1][1] + h]
  ]);
  const v = gi(g) ? pi(n, g, l.measured) : n;
  return (l.measured.width === void 0 || l.measured.height === void 0) && (u == null || u("015", _n.error015())), {
    position: {
      x: v.x - d + (l.measured.width ?? 0) * p[0],
      y: v.y - h + (l.measured.height ?? 0) * p[1]
    },
    positionAbsolute: v
  };
}
async function QI({ nodesToRemove: e = [], edgesToRemove: n = [], nodes: i, edges: o, onBeforeDelete: s }) {
  const u = new Set(e.map((v) => v.id)), l = [];
  for (const v of i) {
    if (v.deletable === !1)
      continue;
    const y = u.has(v.id), x = !y && v.parentId && l.find((b) => b.id === v.parentId);
    (y || x) && l.push(v);
  }
  const c = new Set(n.map((v) => v.id)), d = o.filter((v) => v.deletable !== !1), p = YI(l, d);
  for (const v of d)
    c.has(v.id) && !p.find((x) => x.id === v.id) && p.push(v);
  if (!s)
    return {
      edges: p,
      nodes: l
    };
  const g = await s({
    nodes: l,
    edges: p
  });
  return typeof g == "boolean" ? g ? { edges: p, nodes: l } : { edges: [], nodes: [] } : g;
}
const ao = (e, n = 0, i = 1) => Math.min(Math.max(e, n), i), pi = (e = { x: 0, y: 0 }, n, i) => ({
  x: ao(e.x, n[0][0], n[1][0] - ((i == null ? void 0 : i.width) ?? 0)),
  y: ao(e.y, n[0][1], n[1][1] - ((i == null ? void 0 : i.height) ?? 0))
});
function gC(e, n, i) {
  const { width: o, height: s } = Sn(i), { x: u, y: l } = i.internals.positionAbsolute;
  return pi(e, [
    [u, l],
    [u + o, l + s]
  ], n);
}
const a_ = (e, n, i) => e < n ? ao(Math.abs(e - n), 1, n) / n : e > i ? -ao(Math.abs(e - i), 1, n) / n : 0, qm = (e, n, i = 15, o = 40) => {
  const s = a_(e.x, o, n.width - o) * i, u = a_(e.y, o, n.height - o) * i;
  return [s, u];
}, gu = (e, n) => ({
  x: Math.min(e.x, n.x),
  y: Math.min(e.y, n.y),
  x2: Math.max(e.x2, n.x2),
  y2: Math.max(e.y2, n.y2)
}), gm = ({ x: e, y: n, width: i, height: o }) => ({
  x: e,
  y: n,
  x2: e + i,
  y2: n + o
}), mu = ({ x: e, y: n, x2: i, y2: o }) => ({
  x: e,
  y: n,
  width: i - e,
  height: o - n
}), ps = (e, n = [0, 0]) => {
  var s, u;
  const { x: i, y: o } = Am(e) ? e.internals.positionAbsolute : ws(e, n);
  return {
    x: i,
    y: o,
    width: ((s = e.measured) == null ? void 0 : s.width) ?? e.width ?? e.initialWidth ?? 0,
    height: ((u = e.measured) == null ? void 0 : u.height) ?? e.height ?? e.initialHeight ?? 0
  };
}, nu = (e, n = [0, 0]) => {
  var s, u;
  const { x: i, y: o } = Am(e) ? e.internals.positionAbsolute : ws(e, n);
  return {
    x: i,
    y: o,
    x2: i + (((s = e.measured) == null ? void 0 : s.width) ?? e.width ?? e.initialWidth ?? 0),
    y2: o + (((u = e.measured) == null ? void 0 : u.height) ?? e.height ?? e.initialHeight ?? 0)
  };
}, mC = (e, n) => mu(gu(gm(e), gm(n))), vC = (e, n, i, o, s, u, l, c) => {
  const d = Math.max(0, Math.min(e + i, s + l) - Math.max(e, s)), h = Math.max(0, Math.min(n + o, u + c) - Math.max(n, u));
  return Math.ceil(d * h);
}, ru = (e, n) => vC(e.x, e.y, e.width, e.height, n.x, n.y, n.width, n.height), u_ = (e) => vn(e.width) && vn(e.height) && vn(e.x) && vn(e.y), vn = (e) => !isNaN(e) && isFinite(e), yC = (e, n) => (i, o) => {
}, Ss = (e, n = [1, 1]) => ({
  x: n[0] * Math.round(e.x / n[0]),
  y: n[1] * Math.round(e.y / n[1])
}), Es = ({ x: e, y: n }, [i, o, s], u = !1, l = [1, 1]) => {
  const c = {
    x: (e - i) / s,
    y: (n - o) / s
  };
  return u ? Ss(c, l) : c;
}, uo = ({ x: e, y: n }, [i, o, s]) => ({
  x: e * s + i,
  y: n * s + o
});
function Ki(e, n) {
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
function ZI(e, n, i) {
  if (typeof e == "string" || typeof e == "number") {
    const o = Ki(e, i), s = Ki(e, n);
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
    const o = Ki(e.top ?? e.y ?? 0, i), s = Ki(e.bottom ?? e.y ?? 0, i), u = Ki(e.left ?? e.x ?? 0, n), l = Ki(e.right ?? e.x ?? 0, n);
    return { top: o, right: l, bottom: s, left: u, x: u + l, y: o + s };
  }
  return { top: 0, right: 0, bottom: 0, left: 0, x: 0, y: 0 };
}
function JI(e, n, i, o, s, u) {
  const { x: l, y: c } = uo(e, [n, i, o]), { x: d, y: h } = uo({ x: e.x + e.width, y: e.y + e.height }, [n, i, o]), p = s - d, g = u - h;
  return {
    left: Math.floor(l),
    top: Math.floor(c),
    right: Math.floor(p),
    bottom: Math.floor(g)
  };
}
const Lm = (e, n, i, o, s, u) => {
  const l = ZI(u, n, i), c = (n - l.x) / e.width, d = (i - l.y) / e.height, h = Math.min(c, d), p = ao(h, o, s), g = e.x + e.width / 2, v = e.y + e.height / 2, y = n / 2 - g * p, x = i / 2 - v * p, b = JI(e, y, x, p, n, i), S = {
    left: Math.min(b.left - l.left, 0),
    top: Math.min(b.top - l.top, 0),
    right: Math.min(b.right - l.right, 0),
    bottom: Math.min(b.bottom - l.bottom, 0)
  };
  return {
    x: y - S.left + S.right,
    y: x - S.top + S.bottom,
    zoom: p
  };
}, gs = () => {
  var e;
  return typeof navigator < "u" && ((e = navigator == null ? void 0 : navigator.userAgent) == null ? void 0 : e.indexOf("Mac")) >= 0;
};
function gi(e) {
  return e != null && e !== "parent";
}
function Sn(e) {
  var n, i;
  return {
    width: ((n = e.measured) == null ? void 0 : n.width) ?? e.width ?? e.initialWidth ?? 0,
    height: ((i = e.measured) == null ? void 0 : i.height) ?? e.height ?? e.initialHeight ?? 0
  };
}
function _C(e) {
  var n, i;
  return (((n = e.measured) == null ? void 0 : n.width) ?? e.width ?? e.initialWidth) !== void 0 && (((i = e.measured) == null ? void 0 : i.height) ?? e.height ?? e.initialHeight) !== void 0;
}
function wC(e, n = { width: 0, height: 0 }, i, o, s) {
  const u = { ...e }, l = o.get(i);
  if (l) {
    const c = l.origin || s;
    u.x += l.internals.positionAbsolute.x - (n.width ?? 0) * c[0], u.y += l.internals.positionAbsolute.y - (n.height ?? 0) * c[1];
  }
  return u;
}
function l_(e, n) {
  if (e.size !== n.size)
    return !1;
  for (const i of e)
    if (!n.has(i))
      return !1;
  return !0;
}
function eP() {
  let e, n;
  return { promise: new Promise((o, s) => {
    e = o, n = s;
  }), resolve: e, reject: n };
}
function tP(e) {
  return { ...fC, ...e || {} };
}
function xC(e) {
  return e === null ? null : e ? "valid" : "invalid";
}
function as(e, { snapGrid: n = [0, 0], snapToGrid: i = !1, transform: o, containerBounds: s }) {
  const { x: u, y: l } = yn(e), c = Es({ x: u - ((s == null ? void 0 : s.left) ?? 0), y: l - ((s == null ? void 0 : s.top) ?? 0) }, o), { x: d, y: h } = i ? Ss(c, n) : c;
  return {
    xSnapped: d,
    ySnapped: h,
    ...c
  };
}
const Om = (e) => ({
  width: e.offsetWidth,
  height: e.offsetHeight
}), SC = (e) => {
  var n;
  return ((n = e == null ? void 0 : e.getRootNode) == null ? void 0 : n.call(e)) || (window == null ? void 0 : window.document);
}, nP = ["INPUT", "SELECT", "TEXTAREA"];
function EC(e) {
  var o, s;
  const n = ((s = (o = e.composedPath) == null ? void 0 : o.call(e)) == null ? void 0 : s[0]) || e.target;
  return (n == null ? void 0 : n.nodeType) !== 1 ? !1 : nP.includes(n.nodeName) || n.hasAttribute("contenteditable") || !!n.closest(".nokey");
}
const bC = (e) => "clientX" in e, yn = (e, n) => {
  var u, l;
  const i = bC(e), o = i ? e.clientX : (u = e.touches) == null ? void 0 : u[0].clientX, s = i ? e.clientY : (l = e.touches) == null ? void 0 : l[0].clientY;
  return {
    x: o - ((n == null ? void 0 : n.left) ?? 0),
    y: s - ((n == null ? void 0 : n.top) ?? 0)
  };
}, c_ = (e, n, i, o, s) => {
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
      ...Om(l)
    };
  });
};
function CC({ sourceX: e, sourceY: n, targetX: i, targetY: o, sourceControlX: s, sourceControlY: u, targetControlX: l, targetControlY: c }) {
  const d = e * 0.125 + s * 0.375 + l * 0.375 + i * 0.125, h = n * 0.125 + u * 0.375 + c * 0.375 + o * 0.125, p = Math.abs(d - e), g = Math.abs(h - n);
  return [d, h, p, g];
}
function za(e, n) {
  return e >= 0 ? 0.5 * e : n * 25 * Math.sqrt(-e);
}
function f_({ pos: e, x1: n, y1: i, x2: o, y2: s, c: u }) {
  switch (e) {
    case xe.Left:
      return [n - za(n - o, u), i];
    case xe.Right:
      return [n + za(o - n, u), i];
    case xe.Top:
      return [n, i - za(i - s, u)];
    case xe.Bottom:
      return [n, i + za(s - i, u)];
  }
}
function NC({ sourceX: e, sourceY: n, sourcePosition: i = xe.Bottom, targetX: o, targetY: s, targetPosition: u = xe.Top, curvature: l = 0.25 }) {
  const [c, d] = f_({
    pos: i,
    x1: e,
    y1: n,
    x2: o,
    y2: s,
    c: l
  }), [h, p] = f_({
    pos: u,
    x1: o,
    y1: s,
    x2: e,
    y2: n,
    c: l
  }), [g, v, y, x] = CC({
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
    g,
    v,
    y,
    x
  ];
}
function kC({ sourceX: e, sourceY: n, targetX: i, targetY: o }) {
  const s = Math.abs(i - e) / 2, u = i < e ? i + s : i - s, l = Math.abs(o - n) / 2, c = o < n ? o + l : o - l;
  return [u, c, s, l];
}
function rP({ sourceNode: e, targetNode: n, selected: i = !1, zIndex: o = 0, elevateOnSelect: s = !1, zIndexMode: u = "basic" }) {
  if (u === "manual")
    return o;
  const l = s && i ? o + 1e3 : o, c = Math.max(e.parentId || s && e.selected ? e.internals.z : 0, n.parentId || s && n.selected ? n.internals.z : 0);
  return l + c;
}
function iP({ sourceNode: e, targetNode: n, width: i, height: o, transform: s }) {
  const u = gu(nu(e), nu(n));
  u.x === u.x2 && (u.x2 += 1), u.y === u.y2 && (u.y2 += 1);
  const l = {
    x: -s[0] / s[2],
    y: -s[1] / s[2],
    width: i / s[2],
    height: o / s[2]
  };
  return ru(l, mu(u)) > 0;
}
const oP = ({ source: e, sourceHandle: n, target: i, targetHandle: o }) => `xy-edge__${e}${n || ""}-${i}${o || ""}`, sP = (e, n) => n.some((i) => i.source === e.source && i.target === e.target && (i.sourceHandle === e.sourceHandle || !i.sourceHandle && !e.sourceHandle) && (i.targetHandle === e.targetHandle || !i.targetHandle && !e.targetHandle)), aP = (e, n, i = {}) => {
  var u;
  if (!e.source || !e.target)
    return (u = i.onError) == null || u.call(i, "006", _n.error006()), n;
  const o = i.getEdgeId || oP;
  let s;
  return hC(e) ? s = { ...e } : s = {
    ...e,
    id: o(e)
  }, sP(s, n) ? n : (s.sourceHandle === null && delete s.sourceHandle, s.targetHandle === null && delete s.targetHandle, n.concat(s));
};
function RC({ sourceX: e, sourceY: n, targetX: i, targetY: o }) {
  const [s, u, l, c] = kC({
    sourceX: e,
    sourceY: n,
    targetX: i,
    targetY: o
  });
  return [`M ${e},${n}L ${i},${o}`, s, u, l, c];
}
const d_ = {
  [xe.Left]: { x: -1, y: 0 },
  [xe.Right]: { x: 1, y: 0 },
  [xe.Top]: { x: 0, y: -1 },
  [xe.Bottom]: { x: 0, y: 1 }
}, uP = ({ source: e, sourcePosition: n = xe.Bottom, target: i }) => n === xe.Left || n === xe.Right ? e.x < i.x ? { x: 1, y: 0 } : { x: -1, y: 0 } : e.y < i.y ? { x: 0, y: 1 } : { x: 0, y: -1 }, h_ = (e, n) => Math.sqrt(Math.pow(n.x - e.x, 2) + Math.pow(n.y - e.y, 2)), lP = (e, n, i) => e.x === n.x && n.x === i.x && (n.y - e.y) * (i.y - n.y) >= 0 || e.y === n.y && n.y === i.y && (n.x - e.x) * (i.x - n.x) >= 0;
function cP({ source: e, sourcePosition: n = xe.Bottom, target: i, targetPosition: o = xe.Top, center: s, offset: u, stepPosition: l }) {
  const c = d_[n], d = d_[o], h = { x: e.x + c.x * u, y: e.y + c.y * u }, p = { x: i.x + d.x * u, y: i.y + d.y * u }, g = uP({
    source: h,
    sourcePosition: n,
    target: p
  }), v = g.x !== 0 ? "x" : "y", y = g[v];
  let x = [], b, S;
  const E = { x: 0, y: 0 }, k = { x: 0, y: 0 }, [, , w, N] = kC({
    sourceX: e.x,
    sourceY: e.y,
    targetX: i.x,
    targetY: i.y
  });
  if (c[v] * d[v] === -1) {
    v === "x" ? (b = s.x ?? h.x + (p.x - h.x) * l, S = s.y ?? (h.y + p.y) / 2) : (b = s.x ?? (h.x + p.x) / 2, S = s.y ?? h.y + (p.y - h.y) * l);
    const O = [
      { x: b, y: h.y },
      { x: b, y: p.y }
    ], q = [
      { x: h.x, y: S },
      { x: p.x, y: S }
    ];
    c[v] === y ? x = v === "x" ? O : q : x = v === "x" ? q : O;
  } else {
    const O = [{ x: h.x, y: p.y }], q = [{ x: p.x, y: h.y }];
    if (v === "x" ? x = c.x === y ? q : O : x = c.y === y ? O : q, n === o) {
      const T = Math.abs(e[v] - i[v]);
      if (T <= u) {
        const U = Math.min(u - 1, u - T);
        c[v] === y ? E[v] = (h[v] > e[v] ? -1 : 1) * U : k[v] = (p[v] > i[v] ? -1 : 1) * U;
      }
    }
    if (n !== o) {
      const T = v === "x" ? "y" : "x", U = c[v] === d[T], Y = h[T] > p[T], Z = h[T] < p[T];
      (c[v] === 1 && (!U && Y || U && Z) || c[v] !== 1 && (!U && Z || U && Y)) && (x = v === "x" ? O : q);
    }
    const W = { x: h.x + E.x, y: h.y + E.y }, H = { x: p.x + k.x, y: p.y + k.y }, X = Math.max(Math.abs(W.x - x[0].x), Math.abs(H.x - x[0].x)), V = Math.max(Math.abs(W.y - x[0].y), Math.abs(H.y - x[0].y));
    X >= V ? (b = (W.x + H.x) / 2, S = x[0].y) : (b = x[0].x, S = (W.y + H.y) / 2);
  }
  const I = { x: h.x + E.x, y: h.y + E.y }, M = { x: p.x + k.x, y: p.y + k.y }, P = [];
  for (const O of [e, I, ...x, M, i]) {
    const [q, W] = P.slice(-2);
    W && lP(q, W, O) && P.pop(), P.push(O);
  }
  return [P, b, S, w, N];
}
function fP(e, n, i, o) {
  const s = Math.min(h_(e, n) / 2, h_(n, i) / 2, o), { x: u, y: l } = n;
  if (e.x === u && u === i.x || e.y === l && l === i.y)
    return `L${u} ${l}`;
  if (e.y === l) {
    const h = e.x < i.x ? -1 : 1, p = e.y < i.y ? 1 : -1;
    return `L ${u + s * h},${l}Q ${u},${l} ${u},${l + s * p}`;
  }
  const c = e.x < i.x ? 1 : -1, d = e.y < i.y ? -1 : 1;
  return `L ${u},${l + s * d}Q ${u},${l} ${u + s * c},${l}`;
}
function iu({ sourceX: e, sourceY: n, sourcePosition: i = xe.Bottom, targetX: o, targetY: s, targetPosition: u = xe.Top, borderRadius: l = 5, centerX: c, centerY: d, offset: h = 20, stepPosition: p = 0.5 }) {
  const [g, v, y, x, b] = cP({
    source: { x: e, y: n },
    sourcePosition: i,
    target: { x: o, y: s },
    targetPosition: u,
    center: { x: c, y: d },
    offset: h,
    stepPosition: p
  });
  let S = `M${g[0].x} ${g[0].y}`;
  for (let E = 1; E < g.length - 1; E++)
    S += fP(g[E - 1], g[E], g[E + 1], l);
  return S += `L${g[g.length - 1].x} ${g[g.length - 1].y}`, [S, v, y, x, b];
}
function p_(e) {
  var n;
  return e && !!(e.internals.handleBounds || (n = e.handles) != null && n.length) && !!(e.measured.width || e.width || e.initialWidth);
}
function dP(e) {
  var g;
  const { sourceNode: n, targetNode: i } = e;
  if (!p_(n) || !p_(i))
    return null;
  const o = n.internals.handleBounds || g_(n.handles), s = i.internals.handleBounds || g_(i.handles), u = m_((o == null ? void 0 : o.source) ?? [], e.sourceHandle), l = m_(
    // when connection type is loose we can define all handles as sources and connect source -> source
    e.connectionMode === so.Strict ? (s == null ? void 0 : s.target) ?? [] : ((s == null ? void 0 : s.target) ?? []).concat((s == null ? void 0 : s.source) ?? []),
    e.targetHandle
  );
  if (!u || !l)
    return (g = e.onError) == null || g.call(e, "008", _n.error008(u ? "target" : "source", {
      id: e.id,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle
    })), null;
  const c = (u == null ? void 0 : u.position) || xe.Bottom, d = (l == null ? void 0 : l.position) || xe.Top, h = mi(n, u, c), p = mi(i, l, d);
  return {
    sourceX: h.x,
    sourceY: h.y,
    targetX: p.x,
    targetY: p.y,
    sourcePosition: c,
    targetPosition: d
  };
}
function g_(e) {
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
function mi(e, n, i = xe.Left, o = !1) {
  const s = ((n == null ? void 0 : n.x) ?? 0) + e.internals.positionAbsolute.x, u = ((n == null ? void 0 : n.y) ?? 0) + e.internals.positionAbsolute.y, { width: l, height: c } = n ?? Sn(e);
  if (o)
    return { x: s + l / 2, y: u + c / 2 };
  switch ((n == null ? void 0 : n.position) ?? i) {
    case xe.Top:
      return { x: s + l / 2, y: u };
    case xe.Right:
      return { x: s + l, y: u + c / 2 };
    case xe.Bottom:
      return { x: s + l / 2, y: u + c };
    case xe.Left:
      return { x: s, y: u + c / 2 };
  }
}
function m_(e, n) {
  return e && (n ? e.find((i) => i.id === n) : e[0]) || null;
}
function mm(e, n) {
  return e ? typeof e == "string" ? e : `${n ? `${n}__` : ""}${Object.keys(e).sort().map((o) => `${o}=${e[o]}`).join("&")}` : "";
}
function hP(e, { id: n, defaultColor: i, defaultMarkerStart: o, defaultMarkerEnd: s }) {
  const u = /* @__PURE__ */ new Set();
  return e.reduce((l, c) => ([c.markerStart || o, c.markerEnd || s].forEach((d) => {
    if (d && typeof d == "object") {
      const h = mm(d, n);
      u.has(h) || (l.push({ id: h, color: d.color || i, ...d }), u.add(h));
    }
  }), l), []).sort((l, c) => l.id.localeCompare(c.id));
}
const MC = 1e3, pP = 10, Dm = {
  nodeOrigin: [0, 0],
  nodeExtent: ds,
  elevateNodesOnSelect: !0,
  zIndexMode: "basic",
  defaults: {}
}, gP = {
  ...Dm,
  checkEquality: !0
};
function zm(e, n) {
  const i = { ...e };
  for (const o in n)
    n[o] !== void 0 && (i[o] = n[o]);
  return i;
}
function mP(e, n, i) {
  const o = zm(Dm, i);
  for (const s of e.values())
    if (s.parentId)
      Fm(s, e, n, o);
    else {
      const u = ws(s, o.nodeOrigin), l = gi(s.extent) ? s.extent : o.nodeExtent, c = pi(u, l, Sn(s));
      s.internals.positionAbsolute = c;
    }
}
function vP(e, n) {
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
function $m(e) {
  return e === "manual";
}
function vm(e, n, i, o = {}) {
  var p, g;
  const s = zm(gP, o), u = { i: 0 }, l = new Map(n), c = s != null && s.elevateNodesOnSelect && !$m(s.zIndexMode) ? MC : 0;
  let d = e.length > 0, h = !1;
  n.clear(), i.clear();
  for (const v of e) {
    let y = l.get(v.id);
    if (s.checkEquality && v === (y == null ? void 0 : y.internals.userNode))
      n.set(v.id, y);
    else {
      const x = ws(v, s.nodeOrigin), b = gi(v.extent) ? v.extent : s.nodeExtent, S = pi(x, b, Sn(v));
      y = {
        ...s.defaults,
        ...v,
        measured: {
          width: (p = v.measured) == null ? void 0 : p.width,
          height: (g = v.measured) == null ? void 0 : g.height
        },
        internals: {
          positionAbsolute: S,
          // if user re-initializes the node or removes `measured` for whatever reason, we reset the handleBounds so that the node gets re-measured
          handleBounds: vP(v, y),
          z: TC(v, c, s.zIndexMode),
          userNode: v
        }
      }, n.set(v.id, y);
    }
    (y.measured === void 0 || y.measured.width === void 0 || y.measured.height === void 0) && !y.hidden && (d = !1), v.parentId && Fm(y, n, i, o, u), h || (h = v.selected ?? !1);
  }
  return { nodesInitialized: d, hasSelectedNodes: h };
}
function yP(e, n) {
  if (!e.parentId)
    return;
  const i = n.get(e.parentId);
  i ? i.set(e.id, e) : n.set(e.parentId, /* @__PURE__ */ new Map([[e.id, e]]));
}
function Fm(e, n, i, o, s) {
  const { elevateNodesOnSelect: u, nodeOrigin: l, nodeExtent: c, zIndexMode: d } = zm(Dm, o), h = e.parentId, p = n.get(h);
  if (!p) {
    console.warn(`Parent node ${h} not found. Please make sure that parent nodes are in front of their child nodes in the nodes array.`);
    return;
  }
  yP(e, i), s && !p.parentId && p.internals.rootParentIndex === void 0 && d === "auto" && (p.internals.rootParentIndex = ++s.i, p.internals.z = p.internals.z + s.i * pP), s && p.internals.rootParentIndex !== void 0 && (s.i = p.internals.rootParentIndex);
  const g = u && !$m(d) ? MC : 0, { x: v, y, z: x } = _P(e, p, l, c, g, d), { positionAbsolute: b } = e.internals, S = v !== b.x || y !== b.y;
  (S || x !== e.internals.z) && n.set(e.id, {
    ...e,
    internals: {
      ...e.internals,
      positionAbsolute: S ? { x: v, y } : b,
      z: x
    }
  });
}
function TC(e, n, i) {
  const o = vn(e.zIndex) ? e.zIndex : 0;
  return $m(i) ? o : o + (e.selected ? n : 0);
}
function _P(e, n, i, o, s, u) {
  const { x: l, y: c } = n.internals.positionAbsolute, d = Sn(e), h = ws(e, i), p = gi(e.extent) ? pi(h, e.extent, d) : h;
  let g = pi({ x: l + p.x, y: c + p.y }, o, d);
  e.extent === "parent" && (g = gC(g, d, n));
  const v = TC(e, s, u), y = n.internals.z ?? 0;
  return {
    x: g.x,
    y: g.y,
    z: y >= v ? y + 1 : v
  };
}
function Hm(e, n, i, o = [0, 0]) {
  var l;
  const s = [], u = /* @__PURE__ */ new Map();
  for (const c of e) {
    const d = n.get(c.parentId);
    if (!d)
      continue;
    const h = ((l = u.get(c.parentId)) == null ? void 0 : l.expandedRect) ?? ps(d), p = mC(h, c.rect);
    u.set(c.parentId, { expandedRect: p, parent: d });
  }
  return u.size > 0 && u.forEach(({ expandedRect: c, parent: d }, h) => {
    var w;
    const p = d.internals.positionAbsolute, g = Sn(d), v = d.origin ?? o, y = c.x < p.x ? Math.round(Math.abs(p.x - c.x)) : 0, x = c.y < p.y ? Math.round(Math.abs(p.y - c.y)) : 0, b = Math.max(g.width, Math.round(c.width)), S = Math.max(g.height, Math.round(c.height)), E = (b - g.width) * v[0], k = (S - g.height) * v[1];
    (y > 0 || x > 0 || E || k) && (s.push({
      id: h,
      type: "position",
      position: {
        x: d.position.x - y + E,
        y: d.position.y - x + k
      }
    }), (w = i.get(h)) == null || w.forEach((N) => {
      e.some((I) => I.id === N.id) || s.push({
        id: N.id,
        type: "position",
        position: {
          x: N.position.x + y,
          y: N.position.y + x
        }
      });
    })), (g.width < c.width || g.height < c.height || y || x) && s.push({
      id: h,
      type: "dimensions",
      setAttributes: !0,
      dimensions: {
        width: b + (y ? v[0] * y - E : 0),
        height: S + (x ? v[1] * x - k : 0)
      }
    });
  }), s;
}
function wP(e, n, i, o, s, u, l) {
  const c = o == null ? void 0 : o.querySelector(".xyflow__viewport");
  let d = !1;
  if (!c)
    return { changes: [], updatedInternals: d };
  const h = [], p = window.getComputedStyle(c), { m22: g } = new window.DOMMatrixReadOnly(p.transform), v = [];
  for (const y of e.values()) {
    const x = n.get(y.id);
    if (!x)
      continue;
    if (x.hidden) {
      n.set(x.id, {
        ...x,
        internals: {
          ...x.internals,
          handleBounds: void 0
        }
      }), d = !0;
      continue;
    }
    const b = Om(y.nodeElement), S = x.measured.width !== b.width || x.measured.height !== b.height;
    if (!!(b.width && b.height && (S || !x.internals.handleBounds || y.force))) {
      const k = y.nodeElement.getBoundingClientRect(), w = gi(x.extent) ? x.extent : u;
      let { positionAbsolute: N } = x.internals;
      if (x.parentId && x.extent === "parent") {
        const M = n.get(x.parentId);
        M && (N = gC(N, b, M));
      } else w && (N = pi(N, w, b));
      const I = {
        ...x,
        measured: b,
        internals: {
          ...x.internals,
          positionAbsolute: N,
          handleBounds: {
            source: c_("source", y.nodeElement, k, g, x.id),
            target: c_("target", y.nodeElement, k, g, x.id)
          }
        }
      };
      n.set(x.id, I), x.parentId && Fm(I, n, i, { nodeOrigin: s, zIndexMode: l }), d = !0, S && (h.push({
        id: x.id,
        type: "dimensions",
        dimensions: b
      }), x.expandParent && x.parentId && v.push({
        id: x.id,
        parentId: x.parentId,
        rect: ps(I, s)
      }));
    }
  }
  if (v.length > 0) {
    const y = Hm(v, n, i, s);
    h.push(...y);
  }
  return { changes: h, updatedInternals: d };
}
async function xP({ delta: e, panZoom: n, transform: i, translateExtent: o, width: s, height: u }) {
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
function v_(e, n, i, o, s, u) {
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
function IC(e, n, i) {
  e.clear(), n.clear();
  for (const o of i) {
    const { source: s, target: u, sourceHandle: l = null, targetHandle: c = null } = o, d = { edgeId: o.id, source: s, target: u, sourceHandle: l, targetHandle: c }, h = `${s}-${l}--${u}-${c}`, p = `${u}-${c}--${s}-${l}`;
    v_("source", d, p, e, s, l), v_("target", d, h, e, u, c), n.set(o.id, o);
  }
}
function PC(e, n) {
  if (!e.parentId)
    return !1;
  const i = n.get(e.parentId);
  return i ? i.selected ? !0 : PC(i, n) : !1;
}
function y_(e, n, i) {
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
function SP(e, n, i, o, s) {
  const u = /* @__PURE__ */ new Map();
  for (const [l, c] of e)
    if ((s ? c.id === o : c.selected || c.id === o) && (s || !c.parentId || !PC(c, e)) && (c.draggable || n && typeof c.draggable > "u")) {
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
function Ac({ nodeId: e, dragItems: n, nodeLookup: i, dragging: o = !0 }) {
  var l, c, d;
  const s = [];
  for (const [h, p] of n) {
    const g = (l = i.get(h)) == null ? void 0 : l.internals.userNode;
    g && s.push({
      ...g,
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
function EP({ dragItems: e, snapGrid: n, x: i, y: o }) {
  const s = e.values().next().value;
  if (!s)
    return null;
  const u = {
    x: i - s.distance.x,
    y: o - s.distance.y
  }, l = Ss(u, n);
  return {
    x: l.x - u.x,
    y: l.y - u.y
  };
}
function bP({ onNodeMouseDown: e, getStoreItems: n, onDragStart: i, onDrag: o, onDragStop: s }) {
  let u = { x: null, y: null }, l = 0, c = /* @__PURE__ */ new Map(), d = !1, h = { x: 0, y: 0 }, p = null, g = !1, v = null, y = !1, x = !1, b = null;
  function S({ noDragClassName: k, handleSelector: w, domNode: N, isSelectable: I, nodeId: M, nodeClickDistance: P = 0 }) {
    v = Yt(N);
    function O({ x: X, y: V }) {
      const { nodeLookup: T, nodeExtent: U, snapGrid: Y, snapToGrid: Z, nodeOrigin: F, onNodeDrag: z, onSelectionDrag: B, onError: A, updateNodePositions: D } = n();
      u = { x: X, y: V };
      let ue = !1;
      const $ = c.size > 1, Q = $ && U ? gm(xs(c)) : null, J = $ && Z ? EP({
        dragItems: c,
        snapGrid: Y,
        x: X,
        y: V
      }) : null;
      for (const [ne, j] of c) {
        if (!T.has(ne))
          continue;
        let te = { x: X - j.distance.x, y: V - j.distance.y };
        Z && (te = J ? {
          x: Math.round(te.x + J.x),
          y: Math.round(te.y + J.y)
        } : Ss(te, Y));
        let de = null;
        if ($ && U && !j.extent && Q) {
          const { positionAbsolute: ae } = j.internals, ye = ae.x - Q.x + U[0][0], me = ae.x + j.measured.width - Q.x2 + U[1][0], Me = ae.y - Q.y + U[0][1], _e = ae.y + j.measured.height - Q.y2 + U[1][1];
          de = [
            [ye, Me],
            [me, _e]
          ];
        }
        const { position: se, positionAbsolute: ve } = pC({
          nodeId: ne,
          nextPosition: te,
          nodeLookup: T,
          nodeExtent: de || U,
          nodeOrigin: F,
          onError: A
        });
        ue = ue || j.position.x !== se.x || j.position.y !== se.y, j.position = se, j.internals.positionAbsolute = ve;
      }
      if (x = x || ue, !!ue && (D(c, !0), b && (o || z || !M && B))) {
        const [ne, j] = Ac({
          nodeId: M,
          dragItems: c,
          nodeLookup: T
        });
        o == null || o(b, c, ne, j), z == null || z(b, ne, j), M || B == null || B(b, j);
      }
    }
    async function q() {
      if (!p)
        return;
      const { transform: X, panBy: V, autoPanSpeed: T, autoPanOnNodeDrag: U } = n();
      if (!U) {
        d = !1, cancelAnimationFrame(l);
        return;
      }
      const [Y, Z] = qm(h, p, T);
      (Y !== 0 || Z !== 0) && (u.x = (u.x ?? 0) - Y / X[2], u.y = (u.y ?? 0) - Z / X[2], await V({ x: Y, y: Z }) && O(u)), l = requestAnimationFrame(q);
    }
    function W(X) {
      var Q, J;
      const { nodeLookup: V, multiSelectionActive: T, nodesDraggable: U, transform: Y, snapGrid: Z, snapToGrid: F, selectNodesOnDrag: z, onNodeDragStart: B, onSelectionDragStart: A, unselectNodesAndEdges: D } = n();
      g = !0;
      const ue = !!M && !T && !((Q = V.get(M)) != null && Q.selected);
      (!z || !I) && !T && M && ((J = V.get(M)) != null && J.selected || D()), I && z && M && (e == null || e(M));
      const $ = as(X.sourceEvent, { transform: Y, snapGrid: Z, snapToGrid: F, containerBounds: p });
      if (u = $, c = SP(V, U, $, M, ue), c.size > 0 && (i || B || !M && A)) {
        const [ne, j] = Ac({
          nodeId: M,
          dragItems: c,
          nodeLookup: V
        });
        i == null || i(X.sourceEvent, c, ne, j), B == null || B(X.sourceEvent, ne, j), M || A == null || A(X.sourceEvent, j);
      }
    }
    const H = Db().clickDistance(P).on("start", (X) => {
      const { domNode: V, nodeDragThreshold: T, transform: U, snapGrid: Y, snapToGrid: Z } = n();
      p = (V == null ? void 0 : V.getBoundingClientRect()) || null, y = !1, x = !1, b = X.sourceEvent, T === 0 && W(X), u = as(X.sourceEvent, { transform: U, snapGrid: Y, snapToGrid: Z, containerBounds: p }), h = yn(X.sourceEvent, p);
    }).on("drag", (X) => {
      const { autoPanOnNodeDrag: V, transform: T, snapGrid: U, snapToGrid: Y, nodeDragThreshold: Z, nodeLookup: F } = n(), z = as(X.sourceEvent, { transform: T, snapGrid: U, snapToGrid: Y, containerBounds: p });
      if (b = X.sourceEvent, (X.sourceEvent.type === "touchmove" && X.sourceEvent.touches.length > 1 || // if user deletes a node while dragging, we need to abort the drag to prevent errors
      M && !F.has(M)) && (y = !0), !y) {
        if (!d && V && g && (d = !0, q()), !g) {
          const B = yn(X.sourceEvent, p), A = B.x - h.x, D = B.y - h.y;
          Math.sqrt(A * A + D * D) > Z && W(X);
        }
        (u.x !== z.xSnapped || u.y !== z.ySnapped) && c && g && (h = yn(X.sourceEvent, p), O(z));
      }
    }).on("end", (X) => {
      if (!g || y) {
        y && c.size > 0 && n().updateNodePositions(c, !1);
        return;
      }
      if (d = !1, g = !1, cancelAnimationFrame(l), c.size > 0) {
        const { nodeLookup: V, updateNodePositions: T, onNodeDragStop: U, onSelectionDragStop: Y } = n();
        if (x && (T(c, !1), x = !1), s || U || !M && Y) {
          const [Z, F] = Ac({
            nodeId: M,
            dragItems: c,
            nodeLookup: V,
            dragging: !1
          });
          s == null || s(X.sourceEvent, c, Z, F), U == null || U(X.sourceEvent, Z, F), M || Y == null || Y(X.sourceEvent, F);
        }
      }
    }).filter((X) => {
      const V = X.target;
      return !X.button && (!k || !y_(V, `.${k}`, N)) && (!w || y_(V, w, N));
    });
    v.call(H);
  }
  function E() {
    v == null || v.on(".drag", null);
  }
  return {
    update: S,
    destroy: E
  };
}
function CP(e, n, i) {
  const o = [], s = {
    x: e.x - i,
    y: e.y - i,
    width: i * 2,
    height: i * 2
  };
  for (const u of n.values())
    ru(s, ps(u)) > 0 && o.push(u);
  return o;
}
const NP = 250;
function kP(e, n, i, o) {
  var c, d;
  let s = [], u = 1 / 0;
  const l = CP(e, i, n + NP);
  for (const h of l) {
    const p = [...((c = h.internals.handleBounds) == null ? void 0 : c.source) ?? [], ...((d = h.internals.handleBounds) == null ? void 0 : d.target) ?? []];
    for (const g of p) {
      if (o.nodeId === g.nodeId && o.type === g.type && o.id === g.id)
        continue;
      const { x: v, y } = mi(h, g, g.position, !0), x = Math.sqrt(Math.pow(v - e.x, 2) + Math.pow(y - e.y, 2));
      x > n || (x < u ? (s = [{ ...g, x: v, y }], u = x) : x === u && s.push({ ...g, x: v, y }));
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
function AC(e, n, i, o, s, u = !1) {
  var h, p, g;
  const l = o.get(e);
  if (!l)
    return null;
  const c = s === "strict" ? (h = l.internals.handleBounds) == null ? void 0 : h[n] : [...((p = l.internals.handleBounds) == null ? void 0 : p.source) ?? [], ...((g = l.internals.handleBounds) == null ? void 0 : g.target) ?? []], d = (i ? c == null ? void 0 : c.find((v) => v.id === i) : c == null ? void 0 : c[0]) ?? null;
  return d && u ? { ...d, ...mi(l, d, d.position, !0) } : d;
}
function jC(e, n) {
  return e || (n != null && n.classList.contains("target") ? "target" : n != null && n.classList.contains("source") ? "source" : null);
}
function RP(e, n) {
  let i = null;
  return n ? i = !0 : e && !n && (i = !1), i;
}
const qC = () => !0;
function MP(e, { connectionMode: n, connectionRadius: i, handleId: o, nodeId: s, edgeUpdaterType: u, isTarget: l, domNode: c, nodeLookup: d, lib: h, autoPanOnConnect: p, flowId: g, panBy: v, cancelConnection: y, onConnectStart: x, onConnect: b, onConnectEnd: S, isValidConnection: E = qC, onReconnectEnd: k, updateConnection: w, getTransform: N, getFromHandle: I, autoPanSpeed: M, dragThreshold: P = 1, handleDomNode: O }) {
  const q = SC(e.target);
  let W = 0, H;
  const { x: X, y: V } = yn(e), T = jC(u, O), U = c == null ? void 0 : c.getBoundingClientRect();
  let Y = !1;
  if (!U || !T)
    return;
  const Z = AC(s, T, o, d, n);
  if (!Z)
    return;
  let F = yn(e, U), z = !1, B = null, A = !1, D = null;
  function ue() {
    if (!p || !U)
      return;
    const [se, ve] = qm(F, U, M);
    v({ x: se, y: ve }), W = requestAnimationFrame(ue);
  }
  const $ = {
    ...Z,
    nodeId: s,
    type: T,
    position: Z.position
  }, Q = d.get(s);
  let ne = {
    inProgress: !0,
    isValid: null,
    from: mi(Q, $, xe.Left, !0),
    fromHandle: $,
    fromPosition: $.position,
    fromNode: Q,
    to: F,
    toHandle: null,
    toPosition: s_[$.position],
    toNode: null,
    pointer: F
  };
  function j() {
    Y = !0, w(ne), x == null || x(e, { nodeId: s, handleId: o, handleType: T });
  }
  P === 0 && j();
  function te(se) {
    if (!Y) {
      const { x: _e, y: Ae } = yn(se), je = _e - X, He = Ae - V;
      if (!(je * je + He * He > P * P))
        return;
      j();
    }
    if (!I() || !$) {
      de(se);
      return;
    }
    const ve = N();
    F = yn(se, U), H = kP(Es(F, ve, !1, [1, 1]), i, d, $), z || (ue(), z = !0);
    const ae = LC(se, {
      handle: H,
      connectionMode: n,
      fromNodeId: s,
      fromHandleId: o,
      fromType: l ? "target" : "source",
      isValidConnection: E,
      doc: q,
      lib: h,
      flowId: g,
      nodeLookup: d
    });
    D = ae.handleDomNode, B = ae.connection, A = RP(!!H, ae.isValid);
    const ye = d.get(s), me = ye ? mi(ye, $, xe.Left, !0) : ne.from, Me = {
      ...ne,
      from: me,
      isValid: A,
      to: ae.toHandle && A ? uo({ x: ae.toHandle.x, y: ae.toHandle.y }, ve) : F,
      toHandle: ae.toHandle,
      toPosition: A && ae.toHandle ? ae.toHandle.position : s_[$.position],
      toNode: ae.toHandle ? d.get(ae.toHandle.nodeId) : null,
      pointer: F
    };
    w(Me), ne = Me;
  }
  function de(se) {
    if (!("touches" in se && se.touches.length > 0)) {
      if (Y) {
        (H || D) && B && A && (b == null || b(B));
        const { inProgress: ve, ...ae } = ne, ye = {
          ...ae,
          toPosition: ne.toHandle ? ne.toPosition : null
        };
        S == null || S(se, ye), u && (k == null || k(se, ye));
      }
      y(), cancelAnimationFrame(W), z = !1, A = !1, B = null, D = null, q.removeEventListener("mousemove", te), q.removeEventListener("mouseup", de), q.removeEventListener("touchmove", te), q.removeEventListener("touchend", de);
    }
  }
  q.addEventListener("mousemove", te), q.addEventListener("mouseup", de), q.addEventListener("touchmove", te), q.addEventListener("touchend", de);
}
function LC(e, { handle: n, connectionMode: i, fromNodeId: o, fromHandleId: s, fromType: u, doc: l, lib: c, flowId: d, isValidConnection: h = qC, nodeLookup: p }) {
  const g = u === "target", v = n ? l.querySelector(`.${c}-flow__handle[data-id="${d}-${n == null ? void 0 : n.nodeId}-${n == null ? void 0 : n.id}-${n == null ? void 0 : n.type}"]`) : null, { x: y, y: x } = yn(e), b = l.elementFromPoint(y, x), S = b != null && b.classList.contains(`${c}-flow__handle`) ? b : v, E = {
    handleDomNode: S,
    isValid: !1,
    connection: null,
    toHandle: null
  };
  if (S) {
    const k = jC(void 0, S), w = S.getAttribute("data-nodeid"), N = S.getAttribute("data-handleid"), I = S.classList.contains("connectable"), M = S.classList.contains("connectableend");
    if (!w || !k)
      return E;
    const P = {
      source: g ? w : o,
      sourceHandle: g ? N : s,
      target: g ? o : w,
      targetHandle: g ? s : N
    };
    E.connection = P;
    const q = I && M && (i === so.Strict ? g && k === "source" || !g && k === "target" : w !== o || N !== s);
    E.isValid = q && h(P), E.toHandle = AC(w, k, N, p, i, !0);
  }
  return E;
}
const ym = {
  onPointerDown: MP,
  isValid: LC
};
function TP({ domNode: e, panZoom: n, getTransform: i, getViewScale: o }) {
  const s = Yt(e);
  function u({ translateExtent: c, width: d, height: h, zoomStep: p = 1, pannable: g = !0, zoomable: v = !0, inversePan: y = !1 }) {
    const x = (w) => {
      if (w.sourceEvent.type !== "wheel" || !n)
        return;
      const N = i(), I = w.sourceEvent.ctrlKey && gs() ? 10 : 1, M = -w.sourceEvent.deltaY * (w.sourceEvent.deltaMode === 1 ? 0.05 : w.sourceEvent.deltaMode ? 1 : 2e-3) * p, P = N[2] * Math.pow(2, M * I);
      n.scaleTo(P);
    };
    let b = [0, 0];
    const S = (w) => {
      (w.sourceEvent.type === "mousedown" || w.sourceEvent.type === "touchstart") && (b = [
        w.sourceEvent.clientX ?? w.sourceEvent.touches[0].clientX,
        w.sourceEvent.clientY ?? w.sourceEvent.touches[0].clientY
      ]);
    }, E = (w) => {
      const N = i();
      if (w.sourceEvent.type !== "mousemove" && w.sourceEvent.type !== "touchmove" || !n)
        return;
      const I = [
        w.sourceEvent.clientX ?? w.sourceEvent.touches[0].clientX,
        w.sourceEvent.clientY ?? w.sourceEvent.touches[0].clientY
      ], M = [I[0] - b[0], I[1] - b[1]];
      b = I;
      const P = o() * Math.max(N[2], Math.log(N[2])) * (y ? -1 : 1), O = {
        x: N[0] - M[0] * P,
        y: N[1] - M[1] * P
      }, q = [
        [0, 0],
        [d, h]
      ];
      n.setViewportConstrained({
        x: O.x,
        y: O.y,
        zoom: N[2]
      }, q, c);
    }, k = lC().on("start", S).on("zoom", g ? E : null).on("zoom.wheel", v ? x : null);
    s.call(k, {});
  }
  function l() {
    s.on("zoom", null);
  }
  return {
    update: u,
    destroy: l,
    pointer: gn
  };
}
const vu = (e) => ({
  x: e.x,
  y: e.y,
  zoom: e.k
}), jc = ({ x: e, y: n, zoom: i }) => pu.translate(e, n).scale(i), Rr = (e, n) => e.target.closest(`.${n}`), OC = (e, n) => n === 2 && Array.isArray(e) && e.includes(2), IP = (e) => ((e *= 2) <= 1 ? e * e * e : (e -= 2) * e * e + 2) / 2, qc = (e, n = 0, i = IP, o = () => {
}) => {
  const s = typeof n == "number" && n > 0;
  return s || o(), s ? e.transition().duration(n).ease(i).on("end", o) : e;
}, DC = (e) => {
  const n = e.ctrlKey && gs() ? 10 : 1;
  return -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 2e-3) * n;
};
function PP({ zoomPanValues: e, noWheelClassName: n, d3Selection: i, d3Zoom: o, panOnScrollMode: s, panOnScrollSpeed: u, zoomOnPinch: l, onPanZoomStart: c, onPanZoom: d, onPanZoomEnd: h }) {
  return (p) => {
    if (Rr(p, n))
      return p.ctrlKey && p.preventDefault(), !1;
    p.preventDefault(), p.stopImmediatePropagation();
    const g = i.property("__zoom").k || 1;
    if (p.ctrlKey && l) {
      const S = gn(p), E = DC(p), k = g * Math.pow(2, E);
      o.scaleTo(i, k, S, p);
      return;
    }
    const v = p.deltaMode === 1 ? 20 : 1;
    let y = s === ci.Vertical ? 0 : p.deltaX * v, x = s === ci.Horizontal ? 0 : p.deltaY * v;
    !gs() && p.shiftKey && s !== ci.Vertical && (y = p.deltaY * v, x = 0), o.translateBy(
      i,
      -(y / g) * u,
      -(x / g) * u,
      // @ts-ignore
      { internal: !0 }
    );
    const b = vu(i.property("__zoom"));
    clearTimeout(e.panScrollTimeout), e.isPanScrolling ? d == null || d(p, b) : (e.isPanScrolling = !0, c == null || c(p, b)), e.panScrollTimeout = setTimeout(() => {
      h == null || h(p, b), e.isPanScrolling = !1;
    }, 150);
  };
}
function AP({ noWheelClassName: e, preventScrolling: n, d3ZoomHandler: i }) {
  return function(o, s) {
    const u = o.type === "wheel", l = !n && u && !o.ctrlKey, c = Rr(o, e);
    if (o.ctrlKey && u && c && o.preventDefault(), l || c)
      return null;
    o.preventDefault(), i.call(this, o, s);
  };
}
function jP({ zoomPanValues: e, onDraggingChange: n, onPanZoomStart: i }) {
  return (o) => {
    var u, l, c;
    if ((u = o.sourceEvent) != null && u.internal)
      return;
    const s = vu(o.transform);
    e.mouseButton = ((l = o.sourceEvent) == null ? void 0 : l.button) || 0, e.isZoomingOrPanning = !0, e.prevViewport = s, ((c = o.sourceEvent) == null ? void 0 : c.type) === "mousedown" && n(!0), i && (i == null || i(o.sourceEvent, s));
  };
}
function qP({ zoomPanValues: e, panOnDrag: n, onPaneContextMenu: i, onTransformChange: o, onPanZoom: s }) {
  return (u) => {
    var l, c;
    e.usedRightMouseButton = !!(i && OC(n, e.mouseButton ?? 0)), (l = u.sourceEvent) != null && l.sync || o([u.transform.x, u.transform.y, u.transform.k]), s && !((c = u.sourceEvent) != null && c.internal) && (s == null || s(u.sourceEvent, vu(u.transform)));
  };
}
function LP({ zoomPanValues: e, panOnDrag: n, panOnScroll: i, onDraggingChange: o, onPanZoomEnd: s, onPaneContextMenu: u }) {
  return (l) => {
    var c;
    if (!((c = l.sourceEvent) != null && c.internal) && (e.isZoomingOrPanning = !1, u && OC(n, e.mouseButton ?? 0) && !e.usedRightMouseButton && l.sourceEvent && u(l.sourceEvent), e.usedRightMouseButton = !1, o(!1), s)) {
      const d = vu(l.transform);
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
function OP({ panActivationKeyPressed: e, zoomActivationKeyPressed: n, zoomOnScroll: i, zoomOnPinch: o, panOnDrag: s, panOnScroll: u, zoomOnDoubleClick: l, userSelectionActive: c, noWheelClassName: d, noPanClassName: h, lib: p, connectionInProgress: g }) {
  return (v) => {
    var E;
    const y = n || i, x = o && v.ctrlKey, b = v.type === "wheel";
    if (v.button === 1 && v.type === "mousedown" && (Rr(v, `${p}-flow__node`) || Rr(v, `${p}-flow__edge`) || Rr(v, `${p}-flow__selection`) || Rr(v, `${p}-flow__nodesselection`)))
      return !0;
    if (!s && !y && !u && !l && !o || c || g && !b || Rr(v, d) && b || Rr(v, h) && (!b || u && b && !n) || !o && v.ctrlKey && b)
      return !1;
    if (!o && v.type === "touchstart" && ((E = v.touches) == null ? void 0 : E.length) > 1)
      return v.preventDefault(), !1;
    if (!y && !u && !x && b || !s && (v.type === "mousedown" || v.type === "touchstart") || Array.isArray(s) && !s.includes(v.button) && v.type === "mousedown")
      return !1;
    const S = Array.isArray(s) && s.includes(v.button) || !v.button || v.button <= 1;
    return (!v.ctrlKey || b || e) && S;
  };
}
function DP({ domNode: e, minZoom: n, maxZoom: i, translateExtent: o, viewport: s, onPanZoom: u, onPanZoomStart: l, onPanZoomEnd: c, onDraggingChange: d }) {
  const h = {
    isZoomingOrPanning: !1,
    usedRightMouseButton: !1,
    prevViewport: {},
    mouseButton: 0,
    timerId: void 0,
    panScrollTimeout: void 0,
    isPanScrolling: !1
  }, p = e.getBoundingClientRect();
  let g = [
    [0, 0],
    [p.width, p.height]
  ];
  const v = typeof ResizeObserver < "u" ? new ResizeObserver((V) => {
    const T = V[0];
    T != null && T.contentRect && (g = [
      [0, 0],
      [T.contentRect.width, T.contentRect.height]
    ]);
  }) : null;
  v == null || v.observe(e);
  const y = lC().extent(() => g).scaleExtent([n, i]).translateExtent(o), x = Yt(e).call(y);
  N({
    x: s.x,
    y: s.y,
    zoom: ao(s.zoom, n, i)
  }, [
    [0, 0],
    [p.width, p.height]
  ], o);
  const b = x.on("wheel.zoom"), S = x.on("dblclick.zoom");
  y.wheelDelta(DC);
  async function E(V, T) {
    return x ? new Promise((U) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? ss : Va).transform(qc(x, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => U(!0)), V);
    }) : !1;
  }
  function k({ noWheelClassName: V, noPanClassName: T, onPaneContextMenu: U, userSelectionActive: Y, panOnScroll: Z, panOnDrag: F, panOnScrollMode: z, panOnScrollSpeed: B, preventScrolling: A, zoomOnPinch: D, zoomOnScroll: ue, zoomOnDoubleClick: $, panActivationKeyPressed: Q = !1, zoomActivationKeyPressed: J, lib: ne, onTransformChange: j, connectionInProgress: te, paneClickDistance: de, selectionOnDrag: se }) {
    Y && !h.isZoomingOrPanning && y.on("zoom", null);
    const ve = Z && !J && !Y;
    y.clickDistance(se ? 1 / 0 : !vn(de) || de < 0 ? 0 : de);
    const ae = ve ? PP({
      zoomPanValues: h,
      noWheelClassName: V,
      d3Selection: x,
      d3Zoom: y,
      panOnScrollMode: z,
      panOnScrollSpeed: B,
      zoomOnPinch: D,
      onPanZoomStart: l,
      onPanZoom: u,
      onPanZoomEnd: c
    }) : AP({
      noWheelClassName: V,
      preventScrolling: A,
      d3ZoomHandler: b
    });
    x.on("wheel.zoom", ae, { passive: !1 });
    const ye = jP({
      zoomPanValues: h,
      onDraggingChange: d,
      onPanZoomStart: l
    });
    y.on("start", ye);
    const me = qP({
      zoomPanValues: h,
      panOnDrag: F,
      onPaneContextMenu: !!U,
      onPanZoom: u,
      onTransformChange: j
    });
    y.on("zoom", me);
    const Me = LP({
      zoomPanValues: h,
      panOnDrag: F,
      panOnScroll: Z,
      onPaneContextMenu: U,
      onPanZoomEnd: c,
      onDraggingChange: d
    });
    y.on("end", Me);
    const _e = OP({
      panActivationKeyPressed: Q,
      zoomActivationKeyPressed: J,
      panOnDrag: F,
      zoomOnScroll: ue,
      panOnScroll: Z,
      zoomOnDoubleClick: $,
      zoomOnPinch: D,
      userSelectionActive: Y,
      noPanClassName: T,
      noWheelClassName: V,
      lib: ne,
      connectionInProgress: te
    });
    y.filter(_e), $ ? x.on("dblclick.zoom", S) : x.on("dblclick.zoom", null);
  }
  function w() {
    y.on("zoom", null), v == null || v.disconnect();
  }
  async function N(V, T, U) {
    const Y = jc(V), Z = y == null ? void 0 : y.constrain()(Y, T, U);
    return Z && await E(Z), Z;
  }
  async function I(V, T) {
    const U = jc(V);
    return await E(U, T), U;
  }
  function M(V) {
    if (x) {
      const T = jc(V), U = x.property("__zoom");
      (U.k !== V.zoom || U.x !== V.x || U.y !== V.y) && (y == null || y.transform(x, T, null, { sync: !0 }));
    }
  }
  function P() {
    const V = x ? uC(x.node()) : { x: 0, y: 0, k: 1 };
    return { x: V.x, y: V.y, zoom: V.k };
  }
  async function O(V, T) {
    return x ? new Promise((U) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? ss : Va).scaleTo(qc(x, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => U(!0)), V);
    }) : !1;
  }
  async function q(V, T) {
    return x ? new Promise((U) => {
      y == null || y.interpolate((T == null ? void 0 : T.interpolate) === "linear" ? ss : Va).scaleBy(qc(x, T == null ? void 0 : T.duration, T == null ? void 0 : T.ease, () => U(!0)), V);
    }) : !1;
  }
  function W(V) {
    y == null || y.scaleExtent(V);
  }
  function H(V) {
    y == null || y.translateExtent(V);
  }
  function X(V) {
    const T = !vn(V) || V < 0 ? 0 : V;
    y == null || y.clickDistance(T);
  }
  return {
    update: k,
    destroy: w,
    setViewport: I,
    setViewportConstrained: N,
    getViewport: P,
    scaleTo: O,
    scaleBy: q,
    setScaleExtent: W,
    setTranslateExtent: H,
    syncViewport: M,
    setClickDistance: X
  };
}
var lo;
(function(e) {
  e.Line = "line", e.Handle = "handle";
})(lo || (lo = {}));
function zP({ width: e, prevWidth: n, height: i, prevHeight: o, affectsX: s, affectsY: u }) {
  const l = e - n, c = i - o, d = [l > 0 ? 1 : l < 0 ? -1 : 0, c > 0 ? 1 : c < 0 ? -1 : 0];
  return l && s && (d[0] = d[0] * -1), c && u && (d[1] = d[1] * -1), d;
}
function __(e) {
  const n = e.includes("right") || e.includes("left"), i = e.includes("bottom") || e.includes("top"), o = e.includes("left"), s = e.includes("top");
  return {
    isHorizontal: n,
    isVertical: i,
    affectsX: o,
    affectsY: s
  };
}
function Nr(e, n) {
  return Math.max(0, n - e);
}
function kr(e, n) {
  return Math.max(0, e - n);
}
function $a(e, n, i) {
  return Math.max(0, n - e, e - i);
}
function w_(e, n) {
  return e ? !n : n;
}
function $P(e, n, i, o, s, u, l, c) {
  let { affectsX: d, affectsY: h } = n;
  const { isHorizontal: p, isVertical: g } = n, v = p && g, { xSnapped: y, ySnapped: x } = i, { minWidth: b, maxWidth: S, minHeight: E, maxHeight: k } = o, { x: w, y: N, width: I, height: M, aspectRatio: P } = e;
  let O = Math.floor(p ? y - e.pointerX : 0), q = Math.floor(g ? x - e.pointerY : 0);
  const W = I + (d ? -O : O), H = M + (h ? -q : q), X = -u[0] * I, V = -u[1] * M;
  let T = $a(W, b, S), U = $a(H, E, k);
  if (l) {
    let F = 0, z = 0;
    d && O < 0 ? F = Nr(w + O + X, l[0][0]) : !d && O > 0 && (F = kr(w + W + X, l[1][0])), h && q < 0 ? z = Nr(N + q + V, l[0][1]) : !h && q > 0 && (z = kr(N + H + V, l[1][1])), T = Math.max(T, F), U = Math.max(U, z);
  }
  if (c) {
    let F = 0, z = 0;
    d && O > 0 ? F = kr(w + O, c[0][0]) : !d && O < 0 && (F = Nr(w + W, c[1][0])), h && q > 0 ? z = kr(N + q, c[0][1]) : !h && q < 0 && (z = Nr(N + H, c[1][1])), T = Math.max(T, F), U = Math.max(U, z);
  }
  if (s) {
    if (p) {
      const F = $a(W / P, E, k) * P;
      if (T = Math.max(T, F), l) {
        let z = 0;
        !d && !h || d && !h && v ? z = kr(N + V + W / P, l[1][1]) * P : z = Nr(N + V + (d ? O : -O) / P, l[0][1]) * P, T = Math.max(T, z);
      }
      if (c) {
        let z = 0;
        !d && !h || d && !h && v ? z = Nr(N + W / P, c[1][1]) * P : z = kr(N + (d ? O : -O) / P, c[0][1]) * P, T = Math.max(T, z);
      }
    }
    if (g) {
      const F = $a(H * P, b, S) / P;
      if (U = Math.max(U, F), l) {
        let z = 0;
        !d && !h || h && !d && v ? z = kr(w + H * P + X, l[1][0]) / P : z = Nr(w + (h ? q : -q) * P + X, l[0][0]) / P, U = Math.max(U, z);
      }
      if (c) {
        let z = 0;
        !d && !h || h && !d && v ? z = Nr(w + H * P, c[1][0]) / P : z = kr(w + (h ? q : -q) * P, c[0][0]) / P, U = Math.max(U, z);
      }
    }
  }
  q = q + (q < 0 ? U : -U), O = O + (O < 0 ? T : -T), s && (v ? W > H * P ? q = (w_(d, h) ? -O : O) / P : O = (w_(d, h) ? -q : q) * P : p ? (q = O / P, h = d) : (O = q * P, d = h));
  const Y = d ? w + O : w, Z = h ? N + q : N;
  return {
    width: I + (d ? -O : O),
    height: M + (h ? -q : q),
    x: u[0] * O * (d ? -1 : 1) + Y,
    y: u[1] * q * (h ? -1 : 1) + Z
  };
}
const zC = { width: 0, height: 0, x: 0, y: 0 }, FP = {
  ...zC,
  pointerX: 0,
  pointerY: 0,
  aspectRatio: 1
};
function HP(e, n, i) {
  const o = n.position.x + e.position.x, s = n.position.y + e.position.y, u = e.measured.width ?? 0, l = e.measured.height ?? 0, c = i[0] * u, d = i[1] * l;
  return [
    [o - c, s - d],
    [o + u - c, s + l - d]
  ];
}
function BP({ domNode: e, nodeId: n, getStoreItems: i, onChange: o, onEnd: s }) {
  const u = Yt(e);
  let l = {
    controlDirection: __("bottom-right"),
    boundaries: {
      minWidth: 0,
      minHeight: 0,
      maxWidth: Number.MAX_VALUE,
      maxHeight: Number.MAX_VALUE
    },
    resizeDirection: void 0,
    keepAspectRatio: !1
  };
  function c({ controlPosition: h, boundaries: p, keepAspectRatio: g, resizeDirection: v, onResizeStart: y, onResize: x, onResizeEnd: b, shouldResize: S }) {
    let E = { ...zC }, k = { ...FP };
    l = {
      boundaries: p,
      resizeDirection: v,
      keepAspectRatio: g,
      controlDirection: __(h)
    };
    let w, N = null, I = [], M, P, O;
    const q = Db().on("start", (W) => {
      const { nodeLookup: H, transform: X, snapGrid: V, snapToGrid: T, nodeOrigin: U, paneDomNode: Y } = i();
      if (w = H.get(n), !w)
        return;
      N = (Y == null ? void 0 : Y.getBoundingClientRect()) ?? null;
      const { xSnapped: Z, ySnapped: F } = as(W.sourceEvent, {
        transform: X,
        snapGrid: V,
        snapToGrid: T,
        containerBounds: N
      });
      E = {
        width: w.measured.width ?? 0,
        height: w.measured.height ?? 0,
        x: w.position.x ?? 0,
        y: w.position.y ?? 0
      }, k = {
        ...E,
        pointerX: Z,
        pointerY: F,
        aspectRatio: E.width / E.height
      }, M = void 0, P = gi(w.extent) ? w.extent : void 0, w.parentId && (w.extent === "parent" || w.expandParent) && (M = H.get(w.parentId)), M && w.extent === "parent" && (P = [
        [0, 0],
        [M.measured.width, M.measured.height]
      ]), I = [], O = void 0;
      for (const [z, B] of H)
        if (B.parentId === n && (I.push({
          id: z,
          position: { ...B.position },
          extent: B.extent
        }), B.extent === "parent" || B.expandParent)) {
          const A = HP(B, w, B.origin ?? U);
          O ? O = [
            [Math.min(A[0][0], O[0][0]), Math.min(A[0][1], O[0][1])],
            [Math.max(A[1][0], O[1][0]), Math.max(A[1][1], O[1][1])]
          ] : O = A;
        }
      y == null || y(W, { ...E });
    }).on("drag", (W) => {
      const { transform: H, snapGrid: X, snapToGrid: V, nodeOrigin: T } = i(), U = as(W.sourceEvent, {
        transform: H,
        snapGrid: X,
        snapToGrid: V,
        containerBounds: N
      }), Y = [];
      if (!w)
        return;
      const { x: Z, y: F, width: z, height: B } = E, A = {}, D = w.origin ?? T, { width: ue, height: $, x: Q, y: J } = $P(k, l.controlDirection, U, l.boundaries, l.keepAspectRatio, D, P, O), ne = ue !== z, j = $ !== B, te = Q !== Z && ne, de = J !== F && j;
      if (!te && !de && !ne && !j)
        return;
      const se = {
        prevValues: { ...E },
        startX: k.x,
        startY: k.y,
        childNodes: I.map((me) => ({
          ...me,
          position: { ...me.position }
        }))
      };
      if ((te || de || D[0] === 1 || D[1] === 1) && (A.x = te ? Q : E.x, A.y = de ? J : E.y, E.x = A.x, E.y = A.y, I.length > 0)) {
        const me = Q - Z, Me = J - F;
        for (const _e of I)
          _e.position = {
            x: _e.position.x - me + D[0] * (ue - z),
            y: _e.position.y - Me + D[1] * ($ - B)
          }, Y.push(_e);
      }
      if ((ne || j) && (A.width = ne && (!l.resizeDirection || l.resizeDirection === "horizontal") ? ue : E.width, A.height = j && (!l.resizeDirection || l.resizeDirection === "vertical") ? $ : E.height, E.width = A.width, E.height = A.height), M && w.expandParent) {
        const me = D[0] * (A.width ?? 0);
        A.x && A.x < me && (E.x = me, k.x = k.x - (A.x - me));
        const Me = D[1] * (A.height ?? 0);
        A.y && A.y < Me && (E.y = Me, k.y = k.y - (A.y - Me));
      }
      const ve = zP({
        width: E.width,
        prevWidth: z,
        height: E.height,
        prevHeight: B,
        affectsX: l.controlDirection.affectsX,
        affectsY: l.controlDirection.affectsY
      }), ae = { ...E, direction: ve };
      if ((S == null ? void 0 : S(W, ae)) === !1) {
        E = se.prevValues, k.x = se.startX, k.y = se.startY, I.forEach((me, Me) => {
          me.position = se.childNodes[Me].position;
        });
        return;
      }
      x == null || x(W, ae), o(A, Y);
    }).on("end", (W) => {
      b == null || b(W, { ...E }), s == null || s({ ...E });
    });
    u.call(q);
  }
  function d() {
    u.on(".drag", null);
  }
  return {
    update: c,
    destroy: d
  };
}
var Lc = { exports: {} }, Oc = {}, Dc = { exports: {} }, zc = {};
/**
 * @license React
 * use-sync-external-store-shim.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var x_;
function VP() {
  if (x_) return zc;
  x_ = 1;
  var e = vs();
  function n(g, v) {
    return g === v && (g !== 0 || 1 / g === 1 / v) || g !== g && v !== v;
  }
  var i = typeof Object.is == "function" ? Object.is : n, o = e.useState, s = e.useEffect, u = e.useLayoutEffect, l = e.useDebugValue;
  function c(g, v) {
    var y = v(), x = o({ inst: { value: y, getSnapshot: v } }), b = x[0].inst, S = x[1];
    return u(
      function() {
        b.value = y, b.getSnapshot = v, d(b) && S({ inst: b });
      },
      [g, y, v]
    ), s(
      function() {
        return d(b) && S({ inst: b }), g(function() {
          d(b) && S({ inst: b });
        });
      },
      [g]
    ), l(y), y;
  }
  function d(g) {
    var v = g.getSnapshot;
    g = g.value;
    try {
      var y = v();
      return !i(g, y);
    } catch {
      return !0;
    }
  }
  function h(g, v) {
    return v();
  }
  var p = typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u" ? h : c;
  return zc.useSyncExternalStore = e.useSyncExternalStore !== void 0 ? e.useSyncExternalStore : p, zc;
}
var S_;
function UP() {
  return S_ || (S_ = 1, Dc.exports = VP()), Dc.exports;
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
var E_;
function GP() {
  if (E_) return Oc;
  E_ = 1;
  var e = vs(), n = UP();
  function i(h, p) {
    return h === p && (h !== 0 || 1 / h === 1 / p) || h !== h && p !== p;
  }
  var o = typeof Object.is == "function" ? Object.is : i, s = n.useSyncExternalStore, u = e.useRef, l = e.useEffect, c = e.useMemo, d = e.useDebugValue;
  return Oc.useSyncExternalStoreWithSelector = function(h, p, g, v, y) {
    var x = u(null);
    if (x.current === null) {
      var b = { hasValue: !1, value: null };
      x.current = b;
    } else b = x.current;
    x = c(
      function() {
        function E(M) {
          if (!k) {
            if (k = !0, w = M, M = v(M), y !== void 0 && b.hasValue) {
              var P = b.value;
              if (y(P, M))
                return N = P;
            }
            return N = M;
          }
          if (P = N, o(w, M)) return P;
          var O = v(M);
          return y !== void 0 && y(P, O) ? (w = M, P) : (w = M, N = O);
        }
        var k = !1, w, N, I = g === void 0 ? null : g;
        return [
          function() {
            return E(p());
          },
          I === null ? void 0 : function() {
            return E(I());
          }
        ];
      },
      [p, g, v, y]
    );
    var S = s(h, x[0], x[1]);
    return l(
      function() {
        b.hasValue = !0, b.value = S;
      },
      [S]
    ), d(S), S;
  }, Oc;
}
var b_;
function WP() {
  return b_ || (b_ = 1, Lc.exports = GP()), Lc.exports;
}
var YP = WP();
const XP = /* @__PURE__ */ wm(YP), KP = {}, C_ = (e) => {
  let n;
  const i = /* @__PURE__ */ new Set(), o = (p, g) => {
    const v = typeof p == "function" ? p(n) : p;
    if (!Object.is(v, n)) {
      const y = n;
      n = g ?? (typeof v != "object" || v === null) ? v : Object.assign({}, n, v), i.forEach((x) => x(n, y));
    }
  }, s = () => n, d = { setState: o, getState: s, getInitialState: () => h, subscribe: (p) => (i.add(p), () => i.delete(p)), destroy: () => {
    (KP ? "production" : void 0) !== "production" && console.warn(
      "[DEPRECATED] The `destroy` method will be unsupported in a future version. Instead use unsubscribe function returned by subscribe. Everything will be garbage-collected if store is garbage-collected."
    ), i.clear();
  } }, h = n = e(o, s, d);
  return d;
}, QP = (e) => e ? C_(e) : C_, { useDebugValue: ZP } = Sb, { useSyncExternalStoreWithSelector: JP } = XP, eA = (e) => e;
function $C(e, n = eA, i) {
  const o = JP(
    e.subscribe,
    e.getState,
    e.getServerState || e.getInitialState,
    n,
    i
  );
  return ZP(o), o;
}
const N_ = (e, n) => {
  const i = QP(e), o = (s, u = n) => $C(i, s, u);
  return Object.assign(o, i), o;
}, tA = (e, n) => e ? N_(e, n) : N_;
function nt(e, n) {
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
var nA = Eb();
const yu = re.createContext(null), rA = yu.Provider, FC = _n.error001("react");
function Le(e, n) {
  const i = re.useContext(yu);
  if (i === null)
    throw new Error(FC);
  return $C(i, e, n);
}
function Xe() {
  const e = re.useContext(yu);
  if (e === null)
    throw new Error(FC);
  return re.useMemo(() => ({
    getState: e.getState,
    setState: e.setState,
    subscribe: e.subscribe
  }), [e]);
}
const k_ = { display: "none" }, iA = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  border: 0,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0px, 0px, 0px, 0px)",
  clipPath: "inset(100%)"
}, HC = "react-flow__node-desc", BC = "react-flow__edge-desc", oA = "react-flow__aria-live", sA = (e) => e.ariaLiveMessage, aA = (e) => e.ariaLabelConfig;
function uA({ rfId: e }) {
  const n = Le(sA);
  return C.jsx("div", { id: `${oA}-${e}`, "aria-live": "assertive", "aria-atomic": "true", style: iA, children: n });
}
function lA({ rfId: e, disableKeyboardA11y: n }) {
  const i = Le(aA);
  return C.jsxs(C.Fragment, { children: [C.jsx("div", { id: `${HC}-${e}`, style: k_, children: n ? i["node.a11yDescription.default"] : i["node.a11yDescription.keyboardDisabled"] }), C.jsx("div", { id: `${BC}-${e}`, style: k_, children: i["edge.a11yDescription.default"] }), !n && C.jsx(uA, { rfId: e })] });
}
const Tr = re.forwardRef(({ position: e = "top-left", children: n, className: i, style: o, ...s }, u) => {
  const l = `${e}`.split("-");
  return C.jsx("div", { className: ft(["react-flow__panel", i, ...l]), style: o, ref: u, ...s, children: n });
});
Tr.displayName = "Panel";
const R_ = "https://reactflow.dev?utm_source=attribution";
function cA({ proOptions: e, position: n = "bottom-right" }) {
  return re.useEffect(() => {
  }, []), e != null && e.hideAttribution ? null : C.jsx(Tr, { position: n, className: "react-flow__attribution", "data-message": `Please only hide this attribution when you are subscribed to React Flow Pro: ${R_}`, children: C.jsx("a", { href: R_, target: "_blank", rel: "noopener noreferrer", "aria-label": "React Flow attribution", children: "React Flow" }) });
}
const fA = (e) => {
  const n = [], i = [];
  for (const [, o] of e.nodeLookup)
    o.selected && n.push(o.internals.userNode);
  for (const [, o] of e.edgeLookup)
    o.selected && i.push(o);
  return { selectedNodes: n, selectedEdges: i };
}, Fa = (e) => e.id;
function dA(e, n) {
  return nt(e.selectedNodes.map(Fa), n.selectedNodes.map(Fa)) && nt(e.selectedEdges.map(Fa), n.selectedEdges.map(Fa));
}
function hA({ onSelectionChange: e }) {
  const n = Xe(), { selectedNodes: i, selectedEdges: o } = Le(fA, dA);
  return re.useEffect(() => {
    const s = { nodes: i, edges: o };
    e == null || e(s), n.getState().onSelectionChangeHandlers.forEach((u) => u(s));
  }, [i, o, e]), null;
}
const pA = (e) => !!e.onSelectionChangeHandlers;
function gA({ onSelectionChange: e }) {
  const n = Le(pA);
  return e || n ? C.jsx(hA, { onSelectionChange: e }) : null;
}
const VC = [0, 0], mA = { x: 0, y: 0, zoom: 1 }, vA = [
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
], M_ = [...vA, "rfId"], yA = (e) => ({
  setNodes: e.setNodes,
  setEdges: e.setEdges,
  setMinZoom: e.setMinZoom,
  setMaxZoom: e.setMaxZoom,
  setTranslateExtent: e.setTranslateExtent,
  setNodeExtent: e.setNodeExtent,
  reset: e.reset,
  setDefaultNodesAndEdges: e.setDefaultNodesAndEdges
}), T_ = {
  /*
   * these are values that are also passed directly to other components
   * than the StoreUpdater. We can reduce the number of setStore calls
   * by setting the same values here as prev fields.
   */
  translateExtent: ds,
  nodeOrigin: VC,
  minZoom: 0.5,
  maxZoom: 2,
  elementsSelectable: !0,
  noPanClassName: "nopan",
  rfId: "1"
};
function _A(e) {
  const { setNodes: n, setEdges: i, setMinZoom: o, setMaxZoom: s, setTranslateExtent: u, setNodeExtent: l, reset: c, setDefaultNodesAndEdges: d } = Le(yA, nt), h = Xe();
  re.useEffect(() => (d(e.defaultNodes, e.defaultEdges), () => {
    p.current = T_, c();
  }), []);
  const p = re.useRef(T_);
  return re.useEffect(
    () => {
      for (const g of M_) {
        const v = e[g], y = p.current[g];
        v !== y && (typeof e[g] > "u" || (g === "nodes" ? n(v) : g === "edges" ? i(v) : g === "minZoom" ? o(v) : g === "maxZoom" ? s(v) : g === "translateExtent" ? u(v) : g === "nodeExtent" ? l(v) : g === "ariaLabelConfig" ? h.setState({ ariaLabelConfig: tP(v) }) : g === "fitView" ? h.setState({ fitViewQueued: v }) : g === "fitViewOptions" ? h.setState({ fitViewOptions: v }) : h.setState({ [g]: v })));
      }
      p.current = e;
    },
    // Only re-run the effect if one of the fields we track changes
    M_.map((g) => e[g])
  ), null;
}
function I_() {
  return typeof window > "u" || !window.matchMedia ? null : window.matchMedia("(prefers-color-scheme: dark)");
}
function wA(e) {
  var o;
  const [n, i] = re.useState(e === "system" ? null : e);
  return re.useEffect(() => {
    if (e !== "system") {
      i(e);
      return;
    }
    const s = I_(), u = () => i(s != null && s.matches ? "dark" : "light");
    return u(), s == null || s.addEventListener("change", u), () => {
      s == null || s.removeEventListener("change", u);
    };
  }, [e]), n !== null ? n : (o = I_()) != null && o.matches ? "dark" : "light";
}
const P_ = typeof document < "u" ? document : null;
function ms(e = null, n = { target: P_, actInsideInputWithModifier: !0 }) {
  const [i, o] = re.useState(!1), s = re.useRef(!1), u = re.useRef(/* @__PURE__ */ new Set([])), [l, c] = re.useMemo(() => {
    if (e !== null) {
      const h = (Array.isArray(e) ? e : [e]).filter((g) => typeof g == "string").map((g) => g.replace(/\+/g, `
`).replace(`

`, `
+`).split(`
`)), p = h.reduce((g, v) => g.concat(...v), []);
      return [h, p];
    }
    return [[], []];
  }, [e]);
  return re.useEffect(() => {
    const d = (n == null ? void 0 : n.target) ?? P_, h = (n == null ? void 0 : n.actInsideInputWithModifier) ?? !0;
    if (e !== null) {
      const p = (y) => {
        var S, E;
        if (s.current = y.ctrlKey || y.metaKey || y.shiftKey || y.altKey, (!s.current || s.current && !h) && EC(y))
          return !1;
        const b = j_(y.code, c);
        if (u.current.add(y[b]), A_(l, u.current, !1)) {
          const k = ((E = (S = y.composedPath) == null ? void 0 : S.call(y)) == null ? void 0 : E[0]) || y.target, w = (k == null ? void 0 : k.nodeName) === "BUTTON" || (k == null ? void 0 : k.nodeName) === "A";
          n.preventDefault !== !1 && (s.current || !w) && y.preventDefault(), o(!0);
        }
      }, g = (y) => {
        const x = j_(y.code, c);
        A_(l, u.current, !0) ? (o(!1), u.current.clear()) : u.current.delete(y[x]), y.key === "Meta" && u.current.clear(), s.current = !1;
      }, v = () => {
        u.current.clear(), o(!1);
      };
      return d == null || d.addEventListener("keydown", p), d == null || d.addEventListener("keyup", g), window.addEventListener("blur", v), window.addEventListener("contextmenu", v), () => {
        d == null || d.removeEventListener("keydown", p), d == null || d.removeEventListener("keyup", g), window.removeEventListener("blur", v), window.removeEventListener("contextmenu", v);
      };
    }
  }, [e, o]), i;
}
function A_(e, n, i) {
  return e.filter((o) => i || o.length === n.size).some((o) => o.every((s) => n.has(s)));
}
function j_(e, n) {
  return n.includes(e) ? "code" : "key";
}
const xA = () => {
  const e = Xe();
  return re.useMemo(() => ({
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
      const { width: o, height: s, minZoom: u, maxZoom: l, panZoom: c } = e.getState(), d = Lm(n, o, s, u, l, (i == null ? void 0 : i.padding) ?? 0.1);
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
      }, p = i.snapGrid ?? s, g = i.snapToGrid ?? u;
      return Es(h, o, g, p);
    },
    flowToScreenPosition: (n) => {
      const { transform: i, domNode: o } = e.getState();
      if (!o)
        return n;
      const { x: s, y: u } = o.getBoundingClientRect(), l = uo(n, i);
      return {
        x: l.x + s,
        y: l.y + u
      };
    }
  }), []);
};
function UC(e, n) {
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
      SA(d, c);
    i.push(c);
  }
  return s.length && s.forEach((u) => {
    u.index !== void 0 ? i.splice(u.index, 0, { ...u.item }) : i.push({ ...u.item });
  }), i;
}
function SA(e, n) {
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
function EA(e, n) {
  return UC(e, n);
}
function bA(e, n) {
  return UC(e, n);
}
function si(e, n) {
  return {
    id: e,
    type: "select",
    selected: n
  };
}
function Qi(e, n = /* @__PURE__ */ new Set()) {
  const i = [];
  for (const [o, s] of e) {
    const u = n.has(o);
    !(s.selected === void 0 && !u) && s.selected !== u && i.push(si(s.id, u));
  }
  return i;
}
function q_({ items: e = [], lookup: n }) {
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
function L_(e) {
  return {
    id: e.id,
    type: "remove"
  };
}
const CA = yC();
function NA(e, n, i = {}) {
  return aP(e, n, {
    ...i,
    onError: i.onError ?? CA
  });
}
const O_ = (e) => GI(e), kA = (e) => hC(e);
function GC(e) {
  return re.forwardRef(e);
}
const WC = typeof window < "u" ? re.useLayoutEffect : re.useEffect;
function D_(e) {
  const [n, i] = re.useState(BigInt(0)), [o] = re.useState(() => RA(() => i((s) => s + BigInt(1))));
  return WC(() => {
    const s = o.get();
    s.length && (e(s), o.reset());
  }, [n]), o;
}
function RA(e) {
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
const YC = re.createContext(null);
function MA({ children: e }) {
  const n = Xe(), i = re.useCallback((c) => {
    const { nodes: d = [], setNodes: h, hasDefaultNodes: p, onNodesChange: g, nodeLookup: v, fitViewQueued: y, onNodesChangeMiddlewareMap: x } = n.getState();
    let b = d;
    for (const E of c)
      b = typeof E == "function" ? E(b) : E;
    let S = q_({
      items: b,
      lookup: v
    });
    for (const E of x.values())
      S = E(S);
    p && h(b), S.length > 0 ? g == null || g(S) : y && window.requestAnimationFrame(() => {
      const { fitViewQueued: E, nodes: k, setNodes: w } = n.getState();
      E && w(k);
    });
  }, []), o = D_(i), s = re.useCallback((c) => {
    const { edges: d = [], setEdges: h, hasDefaultEdges: p, onEdgesChange: g, edgeLookup: v } = n.getState();
    let y = d;
    for (const x of c)
      y = typeof x == "function" ? x(y) : x;
    p ? h(y) : g && g(q_({
      items: y,
      lookup: v
    }));
  }, []), u = D_(s), l = re.useMemo(() => ({ nodeQueue: o, edgeQueue: u }), []);
  return C.jsx(YC.Provider, { value: l, children: e });
}
function TA() {
  const e = re.useContext(YC);
  if (!e)
    throw new Error("useBatchContext must be used within a BatchProvider");
  return e;
}
const IA = (e) => !!e.panZoom;
function _u() {
  const e = xA(), n = Xe(), i = TA(), o = Le(IA), s = re.useMemo(() => {
    const u = (g) => n.getState().nodeLookup.get(g), l = (g) => {
      i.nodeQueue.push(g);
    }, c = (g) => {
      i.edgeQueue.push(g);
    }, d = (g) => {
      var E, k;
      const { nodeLookup: v, nodeOrigin: y } = n.getState(), x = O_(g) ? g : v.get(g.id), b = x.parentId ? wC(x.position, x.measured, x.parentId, v, y) : x.position, S = {
        ...x,
        position: b,
        width: ((E = x.measured) == null ? void 0 : E.width) ?? x.width,
        height: ((k = x.measured) == null ? void 0 : k.height) ?? x.height
      };
      return ps(S, x.parentId ? void 0 : y);
    }, h = (g, v, y = { replace: !1 }) => {
      l((x) => x.map((b) => {
        if (b.id === g) {
          const S = typeof v == "function" ? v(b) : v;
          return y.replace && O_(S) ? S : { ...b, ...S };
        }
        return b;
      }));
    }, p = (g, v, y = { replace: !1 }) => {
      c((x) => x.map((b) => {
        if (b.id === g) {
          const S = typeof v == "function" ? v(b) : v;
          return y.replace && kA(S) ? S : { ...b, ...S };
        }
        return b;
      }));
    };
    return {
      getNodes: () => n.getState().nodes.map((g) => ({ ...g })),
      getNode: (g) => {
        var v;
        return (v = u(g)) == null ? void 0 : v.internals.userNode;
      },
      getInternalNode: u,
      getEdges: () => {
        const { edges: g = [] } = n.getState();
        return g.map((v) => ({ ...v }));
      },
      getEdge: (g) => n.getState().edgeLookup.get(g),
      setNodes: l,
      setEdges: c,
      addNodes: (g) => {
        const v = Array.isArray(g) ? g : [g];
        i.nodeQueue.push((y) => [...y, ...v]);
      },
      addEdges: (g) => {
        const v = Array.isArray(g) ? g : [g];
        i.edgeQueue.push((y) => [...y, ...v]);
      },
      toObject: () => {
        const { nodes: g = [], edges: v = [], transform: y } = n.getState(), [x, b, S] = y;
        return {
          nodes: g.map((E) => ({ ...E })),
          edges: v.map((E) => ({ ...E })),
          viewport: {
            x,
            y: b,
            zoom: S
          }
        };
      },
      deleteElements: async ({ nodes: g = [], edges: v = [] }) => {
        const { nodes: y, edges: x, onNodesDelete: b, onEdgesDelete: S, triggerNodeChanges: E, triggerEdgeChanges: k, onDelete: w, onBeforeDelete: N } = n.getState(), { nodes: I, edges: M } = await QI({
          nodesToRemove: g,
          edgesToRemove: v,
          nodes: y,
          edges: x,
          onBeforeDelete: N
        }), P = M.length > 0, O = I.length > 0;
        if (P) {
          const q = M.map(L_);
          S == null || S(M), k(q);
        }
        if (O) {
          const q = I.map(L_);
          b == null || b(I), E(q);
        }
        return (O || P) && (w == null || w({ nodes: I, edges: M })), { deletedNodes: I, deletedEdges: M };
      },
      /**
       * Partial is defined as "the 2 nodes/areas are intersecting partially".
       * If a is contained in b or b is contained in a, they are both
       * considered fully intersecting.
       */
      getIntersectingNodes: (g, v = !0, y) => {
        const x = u_(g), b = x ? g : d(g), S = y !== void 0;
        if (!b)
          return [];
        const { nodeOrigin: E } = n.getState();
        return (y || n.getState().nodes).filter((k) => {
          const w = n.getState().nodeLookup.get(k.id);
          if (w && !x && (k.id === g.id || !w.internals.positionAbsolute))
            return !1;
          const N = ps(S ? k : w, E), I = ru(N, b);
          return v && I > 0 || I >= N.width * N.height || I >= b.width * b.height;
        });
      },
      isNodeIntersecting: (g, v, y = !0) => {
        const b = u_(g) ? g : d(g);
        if (!b)
          return !1;
        const S = ru(b, v);
        return y && S > 0 || S >= v.width * v.height || S >= b.width * b.height;
      },
      updateNode: h,
      updateNodeData: (g, v, y = { replace: !1 }) => {
        h(g, (x) => {
          const b = typeof v == "function" ? v(x) : v;
          return y.replace ? { ...x, data: b } : { ...x, data: { ...x.data, ...b } };
        }, y);
      },
      updateEdge: p,
      updateEdgeData: (g, v, y = { replace: !1 }) => {
        p(g, (x) => {
          const b = typeof v == "function" ? v(x) : v;
          return y.replace ? { ...x, data: b } : { ...x, data: { ...x.data, ...b } };
        }, y);
      },
      getNodesBounds: (g) => {
        const { nodeLookup: v, nodeOrigin: y } = n.getState();
        return WI(g, { nodeLookup: v, nodeOrigin: y });
      },
      getHandleConnections: ({ type: g, id: v, nodeId: y }) => {
        var x;
        return Array.from(((x = n.getState().connectionLookup.get(`${y}-${g}${v ? `-${v}` : ""}`)) == null ? void 0 : x.values()) ?? []);
      },
      getNodeConnections: ({ type: g, handleId: v, nodeId: y }) => {
        var x;
        return Array.from(((x = n.getState().connectionLookup.get(`${y}${g ? v ? `-${g}-${v}` : `-${g}` : ""}`)) == null ? void 0 : x.values()) ?? []);
      },
      fitView: async (g) => {
        const v = n.getState().fitViewResolver ?? eP();
        return n.setState({ fitViewQueued: !0, fitViewOptions: g, fitViewResolver: v }), i.nodeQueue.push((y) => [...y]), v.promise;
      }
    };
  }, []);
  return re.useMemo(() => ({
    ...s,
    ...e,
    viewportInitialized: o
  }), [o]);
}
const z_ = (e) => e.selected, PA = typeof window < "u" ? window : void 0;
function AA({ deleteKeyCode: e, multiSelectionKeyCode: n }) {
  const i = Xe(), { deleteElements: o } = _u(), s = ms(e, { actInsideInputWithModifier: !1 }), u = ms(n, { target: PA });
  re.useEffect(() => {
    if (s) {
      const { edges: l, nodes: c } = i.getState();
      o({ nodes: c.filter(z_), edges: l.filter(z_) }), i.setState({ nodesSelectionActive: !1 });
    }
  }, [s]), re.useEffect(() => {
    i.setState({ multiSelectionActive: u });
  }, [u]);
}
function jA(e) {
  const n = Xe();
  re.useEffect(() => {
    const i = () => {
      var s, u, l, c;
      if (!e.current || !(((u = (s = e.current).checkVisibility) == null ? void 0 : u.call(s)) ?? !0))
        return !1;
      const o = Om(e.current);
      (o.height === 0 || o.width === 0) && ((c = (l = n.getState()).onError) == null || c.call(l, "004", _n.error004())), n.setState({ width: o.width || 500, height: o.height || 500 });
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
const wu = {
  position: "absolute",
  width: "100%",
  height: "100%",
  top: 0,
  left: 0
}, qA = (e) => ({
  userSelectionActive: e.userSelectionActive,
  lib: e.lib,
  connectionInProgress: e.connection.inProgress
});
function LA({ onPaneContextMenu: e, zoomOnScroll: n = !0, zoomOnPinch: i = !0, panOnScroll: o = !1, panActivationKeyPressed: s, panOnScrollSpeed: u = 0.5, panOnScrollMode: l = ci.Free, zoomOnDoubleClick: c = !0, panOnDrag: d = !0, defaultViewport: h, translateExtent: p, minZoom: g, maxZoom: v, zoomActivationKeyCode: y, preventScrolling: x = !0, children: b, noWheelClassName: S, noPanClassName: E, onViewportChange: k, isControlledViewport: w, paneClickDistance: N, selectionOnDrag: I }) {
  const M = Xe(), P = re.useRef(null), { userSelectionActive: O, lib: q, connectionInProgress: W } = Le(qA, nt), H = ms(y), X = re.useRef();
  jA(P);
  const V = re.useCallback((T) => {
    k == null || k({ x: T[0], y: T[1], zoom: T[2] }), w || M.setState({ transform: T });
  }, [k, w]);
  return re.useEffect(() => {
    if (P.current) {
      X.current = DP({
        domNode: P.current,
        minZoom: g,
        maxZoom: v,
        translateExtent: p,
        viewport: h,
        onDraggingChange: (Z) => M.setState((F) => F.paneDragging === Z ? F : { paneDragging: Z }),
        onPanZoomStart: (Z, F) => {
          const { onViewportChangeStart: z, onMoveStart: B } = M.getState();
          B == null || B(Z, F), z == null || z(F);
        },
        onPanZoom: (Z, F) => {
          const { onViewportChange: z, onMove: B } = M.getState();
          B == null || B(Z, F), z == null || z(F);
        },
        onPanZoomEnd: (Z, F) => {
          const { onViewportChangeEnd: z, onMoveEnd: B } = M.getState();
          B == null || B(Z, F), z == null || z(F);
        }
      });
      const { x: T, y: U, zoom: Y } = X.current.getViewport();
      return M.setState({
        panZoom: X.current,
        transform: [T, U, Y],
        domNode: P.current.closest(".react-flow")
      }), () => {
        var Z;
        (Z = X.current) == null || Z.destroy();
      };
    }
  }, []), re.useEffect(() => {
    var T;
    (T = X.current) == null || T.update({
      onPaneContextMenu: e,
      zoomOnScroll: n,
      zoomOnPinch: i,
      panOnScroll: o,
      panActivationKeyPressed: s,
      panOnScrollSpeed: u,
      panOnScrollMode: l,
      zoomOnDoubleClick: c,
      panOnDrag: d,
      zoomActivationKeyPressed: H,
      preventScrolling: x,
      noPanClassName: E,
      userSelectionActive: O,
      noWheelClassName: S,
      lib: q,
      onTransformChange: V,
      connectionInProgress: W,
      selectionOnDrag: I,
      paneClickDistance: N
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
    H,
    x,
    E,
    O,
    S,
    q,
    V,
    W,
    I,
    N
  ]), C.jsx("div", { className: "react-flow__renderer", ref: P, style: wu, children: b });
}
const OA = (e) => ({
  userSelectionActive: e.userSelectionActive,
  userSelectionRect: e.userSelectionRect
});
function DA() {
  const { userSelectionActive: e, userSelectionRect: n } = Le(OA, nt);
  return e && n ? C.jsx("div", { className: "react-flow__selection react-flow__container", style: {
    width: n.width,
    height: n.height,
    transform: `translate(${n.x}px, ${n.y}px)`
  } }) : null;
}
const $c = (e, n) => (i) => {
  i.target === n.current && (e == null || e(i));
}, zA = (e) => ({
  userSelectionActive: e.userSelectionActive,
  elementsSelectable: e.elementsSelectable,
  dragging: e.paneDragging,
  panBy: e.panBy,
  autoPanSpeed: e.autoPanSpeed
});
function $A({ isSelecting: e, selectionKeyPressed: n, selectionMode: i = hs.Full, panOnDrag: o, autoPanOnSelection: s, paneClickDistance: u, selectionOnDrag: l, onSelectionStart: c, onSelectionEnd: d, onPaneClick: h, onPaneContextMenu: p, onPaneScroll: g, onPaneMouseEnter: v, onPaneMouseMove: y, onPaneMouseLeave: x, children: b }) {
  const S = re.useRef(0), E = Xe(), { userSelectionActive: k, elementsSelectable: w, dragging: N, panBy: I, autoPanSpeed: M } = Le(zA, nt), P = w && (e || k), O = re.useRef(null), q = re.useRef(), W = re.useRef(/* @__PURE__ */ new Set()), H = re.useRef(/* @__PURE__ */ new Set()), X = re.useRef(!1), V = re.useRef(!1), T = re.useRef({ x: 0, y: 0 }), U = re.useRef(!1), Y = (j) => {
    if (V.current || X.current || E.getState().connection.inProgress) {
      V.current = !1, X.current = !1;
      return;
    }
    const { connectionClickStartHandle: te, connection: de, onClickConnectEnd: se, resetSelectedElements: ve } = E.getState();
    if (te) {
      const ae = structuredClone(de);
      delete ae.inProgress, ae.toPosition = ae.toHandle ? ae.toHandle.position : null, se == null || se(j.nativeEvent, ae), E.setState({ connectionClickStartHandle: null });
    }
    h == null || h(j), ve(), E.setState({ nodesSelectionActive: !1 });
  }, Z = (j) => {
    if (Array.isArray(o) && (o != null && o.includes(2))) {
      j.preventDefault();
      return;
    }
    p == null || p(j);
  }, F = g ? (j) => g(j) : void 0, z = (j) => {
    V.current && (j.stopPropagation(), V.current = !1);
  }, B = (j) => {
    var _e, Ae;
    if (j.pointerType === "touch" && o !== !1 && !n)
      return;
    const { domNode: te, transform: de } = E.getState();
    if (q.current = te == null ? void 0 : te.getBoundingClientRect(), !q.current)
      return;
    const se = j.target === O.current;
    if (!se && !!j.target.closest(".nokey") || !e || !(l && se || n) || j.button !== 0 || !j.isPrimary)
      return;
    (Ae = (_e = j.target) == null ? void 0 : _e.setPointerCapture) == null || Ae.call(_e, j.pointerId), V.current = !1;
    const { x: ye, y: me } = yn(j.nativeEvent, q.current), Me = Es({ x: ye, y: me }, de);
    E.setState({
      userSelectionRect: {
        width: 0,
        height: 0,
        startX: Me.x,
        startY: Me.y,
        x: ye,
        y: me
      }
    }), se || (j.stopPropagation(), j.preventDefault());
  };
  function A(j, te) {
    const { userSelectionRect: de } = E.getState();
    if (!de)
      return;
    const { transform: se, nodeLookup: ve, edgeLookup: ae, connectionLookup: ye, triggerNodeChanges: me, triggerEdgeChanges: Me, defaultEdgeOptions: _e } = E.getState(), Ae = { x: de.startX, y: de.startY }, { x: je, y: He } = uo(Ae, se), Be = {
      startX: Ae.x,
      startY: Ae.y,
      x: j < je ? j : je,
      y: te < He ? te : He,
      width: Math.abs(j - je),
      height: Math.abs(te - He)
    }, qe = W.current, Oe = H.current;
    W.current = new Set(jm(ve, Be, se, i === hs.Partial, !0).map((Ke) => Ke.id)), H.current = /* @__PURE__ */ new Set();
    const at = (_e == null ? void 0 : _e.selectable) ?? !0;
    for (const Ke of W.current) {
      const ut = ye.get(Ke);
      if (ut)
        for (const { edgeId: rt } of ut.values()) {
          const ge = ae.get(rt);
          ge && (ge.selectable ?? at) && H.current.add(rt);
        }
    }
    if (!l_(qe, W.current)) {
      const Ke = Qi(ve, W.current);
      me(Ke);
    }
    if (!l_(Oe, H.current)) {
      const Ke = Qi(ae, H.current);
      Me(Ke);
    }
    E.setState({
      userSelectionRect: Be,
      userSelectionActive: !0,
      nodesSelectionActive: !1
    });
  }
  function D() {
    if (!s || !q.current)
      return;
    const [j, te] = qm(T.current, q.current, M);
    I({ x: j, y: te }).then((de) => {
      if (!V.current || !de) {
        S.current = requestAnimationFrame(D);
        return;
      }
      const { x: se, y: ve } = T.current;
      A(se, ve), S.current = requestAnimationFrame(D);
    });
  }
  const ue = () => {
    cancelAnimationFrame(S.current), S.current = 0, U.current = !1;
  };
  re.useEffect(() => () => ue(), []);
  const $ = (j) => {
    const { userSelectionRect: te, transform: de, resetSelectedElements: se } = E.getState();
    if (!q.current || !te)
      return;
    const { x: ve, y: ae } = yn(j.nativeEvent, q.current);
    T.current = { x: ve, y: ae };
    const ye = uo({ x: te.startX, y: te.startY }, de);
    if (!V.current) {
      const me = n ? 0 : u;
      if (Math.hypot(ve - ye.x, ae - ye.y) <= me)
        return;
      se(), c == null || c(j);
    }
    V.current = !0, U.current || (D(), U.current = !0), A(ve, ae);
  }, Q = (j) => {
    var te, de;
    if (!P) {
      j.target === O.current && E.getState().connection.inProgress && (X.current = !0);
      return;
    }
    j.button === 0 && ((de = (te = j.target) == null ? void 0 : te.releasePointerCapture) == null || de.call(te, j.pointerId), !k && j.target === O.current && E.getState().userSelectionRect && (Y == null || Y(j)), E.setState({
      userSelectionActive: !1,
      userSelectionRect: null
    }), V.current && (d == null || d(j), E.setState({
      nodesSelectionActive: W.current.size > 0
    })), ue());
  }, J = (j) => {
    var te, de;
    (de = (te = j.target) == null ? void 0 : te.releasePointerCapture) == null || de.call(te, j.pointerId), ue();
  }, ne = o === !0 || Array.isArray(o) && o.includes(0);
  return C.jsxs("div", { className: ft(["react-flow__pane", { draggable: ne, dragging: N, selection: e }]), onClick: P ? void 0 : $c(Y, O), onContextMenu: $c(Z, O), onWheel: $c(F, O), onPointerEnter: P ? void 0 : v, onPointerMove: P ? $ : y, onPointerUp: Q, onPointerCancel: P ? J : void 0, onPointerDownCapture: P ? B : void 0, onClickCapture: P ? z : void 0, onPointerLeave: x, ref: O, style: wu, children: [b, C.jsx(DA, {})] });
}
function _m({ id: e, store: n, unselect: i = !1, nodeRef: o }) {
  const { addSelectedNodes: s, unselectNodesAndEdges: u, multiSelectionActive: l, nodeLookup: c, onError: d } = n.getState(), h = c.get(e);
  if (!h) {
    d == null || d("012", _n.error012(e));
    return;
  }
  n.setState({ nodesSelectionActive: !1 }), h.selected ? (i || h.selected && l) && (u({ nodes: [h], edges: [] }), requestAnimationFrame(() => {
    var p;
    return (p = o == null ? void 0 : o.current) == null ? void 0 : p.blur();
  })) : s([e]);
}
function XC({ nodeRef: e, disabled: n = !1, noDragClassName: i, handleSelector: o, nodeId: s, isSelectable: u, nodeClickDistance: l }) {
  const c = Xe(), [d, h] = re.useState(!1), p = re.useRef();
  return re.useEffect(() => {
    if (!n)
      return p.current = bP({
        getStoreItems: () => c.getState(),
        onNodeMouseDown: (g) => {
          _m({
            id: g,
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
        var g;
        (g = p.current) == null || g.destroy(), p.current = void 0;
      };
  }, [n, c, e]), re.useEffect(() => {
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
const FA = (e) => (n) => n.selected && (n.draggable || e && typeof n.draggable > "u");
function KC() {
  const e = Xe();
  return re.useCallback((i) => {
    const { nodeExtent: o, snapToGrid: s, snapGrid: u, nodesDraggable: l, onError: c, updateNodePositions: d, nodeLookup: h, nodeOrigin: p } = e.getState(), g = /* @__PURE__ */ new Map(), v = FA(l), y = s ? u[0] : 5, x = s ? u[1] : 5, b = i.direction.x * y * i.factor, S = i.direction.y * x * i.factor;
    for (const [, E] of h) {
      if (!v(E))
        continue;
      let k = {
        x: E.internals.positionAbsolute.x + b,
        y: E.internals.positionAbsolute.y + S
      };
      s && (k = Ss(k, u));
      const { position: w, positionAbsolute: N } = pC({
        nodeId: E.id,
        nextPosition: k,
        nodeLookup: h,
        nodeExtent: o,
        nodeOrigin: p,
        onError: c
      });
      E.position = w, E.internals.positionAbsolute = N, g.set(E.id, E);
    }
    d(g);
  }, []);
}
const Bm = re.createContext(null), HA = Bm.Provider;
Bm.Consumer;
const QC = () => re.useContext(Bm), BA = (e) => ({
  connectOnClick: e.connectOnClick,
  noPanClassName: e.noPanClassName,
  rfId: e.rfId
}), ZC = re.createContext(null);
function VA({ children: e }) {
  const n = Le(BA, nt);
  return C.jsx(ZC.Provider, { value: n, children: e });
}
function UA() {
  const e = re.useContext(ZC);
  if (!e)
    throw new Error("useHandleConfig must be used within a HandleConfigProvider");
  return e;
}
const GA = {
  connectingFrom: !1,
  connectingTo: !1,
  clickConnecting: !1,
  isPossibleEndHandle: !0,
  connectionInProcess: !1,
  clickConnectionInProcess: !1,
  valid: !1
}, WA = (e, n, i) => (o) => {
  const { connectionClickStartHandle: s, connectionMode: u, connection: l } = o, { fromHandle: c, toHandle: d, isValid: h } = l;
  if (!c && !s)
    return GA;
  const p = (d == null ? void 0 : d.nodeId) === e && (d == null ? void 0 : d.id) === n && (d == null ? void 0 : d.type) === i;
  return {
    connectingFrom: (c == null ? void 0 : c.nodeId) === e && (c == null ? void 0 : c.id) === n && (c == null ? void 0 : c.type) === i,
    connectingTo: p,
    clickConnecting: (s == null ? void 0 : s.nodeId) === e && (s == null ? void 0 : s.id) === n && (s == null ? void 0 : s.type) === i,
    isPossibleEndHandle: u === so.Strict ? (c == null ? void 0 : c.type) !== i : e !== (c == null ? void 0 : c.nodeId) || n !== (c == null ? void 0 : c.id),
    connectionInProcess: !!c,
    clickConnectionInProcess: !!s,
    valid: p && h
  };
};
function YA({ type: e = "source", position: n = xe.Top, isValidConnection: i, isConnectable: o = !0, isConnectableStart: s = !0, isConnectableEnd: u = !0, id: l, onConnect: c, children: d, className: h, onMouseDown: p, onTouchStart: g, ...v }, y) {
  var U, Y;
  const x = l || null, b = e === "target", S = Xe(), E = QC(), { connectOnClick: k, noPanClassName: w, rfId: N } = UA(), { connectingFrom: I, connectingTo: M, clickConnecting: P, isPossibleEndHandle: O, connectionInProcess: q, clickConnectionInProcess: W, valid: H } = Le(WA(E, x, e), nt);
  E || (Y = (U = S.getState()).onError) == null || Y.call(U, "010", _n.error010());
  const X = (Z) => {
    const { defaultEdgeOptions: F, onConnect: z, hasDefaultEdges: B } = S.getState(), A = {
      ...F,
      ...Z
    };
    if (B) {
      const { edges: D, setEdges: ue, onError: $ } = S.getState();
      ue(NA(A, D, { onError: $ }));
    }
    z == null || z(A), c == null || c(A);
  }, V = (Z) => {
    if (!E)
      return;
    const F = bC(Z.nativeEvent);
    if (s && (F && Z.button === 0 || !F)) {
      const z = S.getState();
      ym.onPointerDown(Z.nativeEvent, {
        handleDomNode: Z.currentTarget,
        autoPanOnConnect: z.autoPanOnConnect,
        connectionMode: z.connectionMode,
        connectionRadius: z.connectionRadius,
        domNode: z.domNode,
        nodeLookup: z.nodeLookup,
        lib: z.lib,
        isTarget: b,
        handleId: x,
        nodeId: E,
        flowId: z.rfId,
        panBy: z.panBy,
        cancelConnection: z.cancelConnection,
        onConnectStart: z.onConnectStart,
        onConnectEnd: (...B) => {
          var A, D;
          return (D = (A = S.getState()).onConnectEnd) == null ? void 0 : D.call(A, ...B);
        },
        updateConnection: z.updateConnection,
        onConnect: X,
        isValidConnection: i || ((...B) => {
          var A, D;
          return ((D = (A = S.getState()).isValidConnection) == null ? void 0 : D.call(A, ...B)) ?? !0;
        }),
        getTransform: () => S.getState().transform,
        getFromHandle: () => S.getState().connection.fromHandle,
        autoPanSpeed: z.autoPanSpeed,
        dragThreshold: z.connectionDragThreshold
      });
    }
    F ? p == null || p(Z) : g == null || g(Z);
  }, T = (Z) => {
    const { onClickConnectStart: F, onClickConnectEnd: z, connectionClickStartHandle: B, connectionMode: A, isValidConnection: D, lib: ue, rfId: $, nodeLookup: Q, connection: J } = S.getState();
    if (!E || !B && !s)
      return;
    if (!B) {
      F == null || F(Z.nativeEvent, { nodeId: E, handleId: x, handleType: e }), S.setState({ connectionClickStartHandle: { nodeId: E, type: e, id: x } });
      return;
    }
    const ne = SC(Z.target), j = i || D, { connection: te, isValid: de } = ym.isValid(Z.nativeEvent, {
      handle: {
        nodeId: E,
        id: x,
        type: e
      },
      connectionMode: A,
      fromNodeId: B.nodeId,
      fromHandleId: B.id || null,
      fromType: B.type,
      isValidConnection: j,
      flowId: $,
      doc: ne,
      lib: ue,
      nodeLookup: Q
    });
    de && te && X(te);
    const se = structuredClone(J);
    delete se.inProgress, se.toPosition = se.toHandle ? se.toHandle.position : null, z == null || z(Z, se), S.setState({ connectionClickStartHandle: null });
  };
  return C.jsx("div", { "data-handleid": x, "data-nodeid": E, "data-handlepos": n, "data-id": `${N}-${E}-${x}-${e}`, className: ft([
    "react-flow__handle",
    `react-flow__handle-${n}`,
    "nodrag",
    w,
    h,
    {
      source: !b,
      target: b,
      connectable: o,
      connectablestart: s,
      connectableend: u,
      clickconnecting: P,
      connectingfrom: I,
      connectingto: M,
      valid: H,
      /*
       * shows where you can start a connection from
       * and where you can end it while connecting
       */
      connectionindicator: o && (!q || O) && (q || W ? u : s)
    }
  ]), onMouseDown: V, onTouchStart: V, onClick: k ? T : void 0, ref: y, ...v, children: d });
}
const Rt = re.memo(GC(YA));
function XA({ data: e, isConnectable: n, sourcePosition: i = xe.Bottom }) {
  return C.jsxs(C.Fragment, { children: [e == null ? void 0 : e.label, C.jsx(Rt, { type: "source", position: i, isConnectable: n })] });
}
function KA({ data: e, isConnectable: n, targetPosition: i = xe.Top, sourcePosition: o = xe.Bottom }) {
  return C.jsxs(C.Fragment, { children: [C.jsx(Rt, { type: "target", position: i, isConnectable: n }), e == null ? void 0 : e.label, C.jsx(Rt, { type: "source", position: o, isConnectable: n })] });
}
function QA() {
  return null;
}
function ZA({ data: e, isConnectable: n, targetPosition: i = xe.Top }) {
  return C.jsxs(C.Fragment, { children: [C.jsx(Rt, { type: "target", position: i, isConnectable: n }), e == null ? void 0 : e.label] });
}
const ou = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 }
}, $_ = {
  input: XA,
  default: KA,
  output: ZA,
  group: QA
};
function JA(e) {
  var n, i, o, s;
  return e.internals.handleBounds === void 0 ? {
    width: e.width ?? e.initialWidth ?? ((n = e.style) == null ? void 0 : n.width),
    height: e.height ?? e.initialHeight ?? ((i = e.style) == null ? void 0 : i.height)
  } : {
    width: e.width ?? ((o = e.style) == null ? void 0 : o.width),
    height: e.height ?? ((s = e.style) == null ? void 0 : s.height)
  };
}
const ej = (e) => {
  const { width: n, height: i, x: o, y: s } = xs(e.nodeLookup, {
    filter: (u) => !!u.selected
  });
  return {
    width: vn(n) ? n : null,
    height: vn(i) ? i : null,
    userSelectionActive: e.userSelectionActive,
    transformString: `translate(${e.transform[0]}px,${e.transform[1]}px) scale(${e.transform[2]}) translate(${o}px,${s}px)`
  };
};
function tj({ onSelectionContextMenu: e, noPanClassName: n, disableKeyboardA11y: i }) {
  const o = Xe(), { width: s, height: u, transformString: l, userSelectionActive: c } = Le(ej, nt), d = KC(), h = re.useRef(null);
  re.useEffect(() => {
    var y;
    i || (y = h.current) == null || y.focus({
      preventScroll: !0
    });
  }, [i]);
  const p = !c && s !== null && u !== null;
  if (XC({
    nodeRef: h,
    disabled: !p
  }), !p)
    return null;
  const g = e ? (y) => {
    const x = o.getState().nodes.filter((b) => b.selected);
    e(y, x);
  } : void 0, v = (y) => {
    Object.prototype.hasOwnProperty.call(ou, y.key) && (y.preventDefault(), d({
      direction: ou[y.key],
      factor: y.shiftKey ? 4 : 1
    }));
  };
  return C.jsx("div", { className: ft(["react-flow__nodesselection", "react-flow__container", n]), style: {
    transform: l
  }, children: C.jsx("div", { ref: h, className: "react-flow__nodesselection-rect", onContextMenu: g, tabIndex: i ? void 0 : -1, onKeyDown: i ? void 0 : v, style: {
    width: s,
    height: u
  } }) });
}
const F_ = typeof window < "u" ? window : void 0, nj = (e) => ({ nodesSelectionActive: e.nodesSelectionActive, userSelectionActive: e.userSelectionActive });
function JC({ children: e, onPaneClick: n, onPaneMouseEnter: i, onPaneMouseMove: o, onPaneMouseLeave: s, onPaneContextMenu: u, onPaneScroll: l, paneClickDistance: c, deleteKeyCode: d, selectionKeyCode: h, selectionOnDrag: p, selectionMode: g, onSelectionStart: v, onSelectionEnd: y, multiSelectionKeyCode: x, panActivationKeyCode: b, zoomActivationKeyCode: S, elementsSelectable: E, zoomOnScroll: k, zoomOnPinch: w, panOnScroll: N, panOnScrollSpeed: I, panOnScrollMode: M, zoomOnDoubleClick: P, panOnDrag: O, autoPanOnSelection: q, defaultViewport: W, translateExtent: H, minZoom: X, maxZoom: V, preventScrolling: T, onSelectionContextMenu: U, noWheelClassName: Y, noPanClassName: Z, disableKeyboardA11y: F, onViewportChange: z, isControlledViewport: B }) {
  const { nodesSelectionActive: A, userSelectionActive: D } = Le(nj, nt), ue = ms(h, { target: F_ }), $ = ms(b, { target: F_ }), Q = $ || O, J = $ || N, ne = p && Q !== !0, j = ue || D || ne;
  return AA({ deleteKeyCode: d, multiSelectionKeyCode: x }), C.jsx(LA, { onPaneContextMenu: u, elementsSelectable: E, zoomOnScroll: k, zoomOnPinch: w, panOnScroll: J, panActivationKeyPressed: $, panOnScrollSpeed: I, panOnScrollMode: M, zoomOnDoubleClick: P, panOnDrag: !ue && Q, defaultViewport: W, translateExtent: H, minZoom: X, maxZoom: V, zoomActivationKeyCode: S, preventScrolling: T, noWheelClassName: Y, noPanClassName: Z, onViewportChange: z, isControlledViewport: B, paneClickDistance: c, selectionOnDrag: ne, children: C.jsxs($A, { onSelectionStart: v, onSelectionEnd: y, onPaneClick: n, onPaneMouseEnter: i, onPaneMouseMove: o, onPaneMouseLeave: s, onPaneContextMenu: u, onPaneScroll: l, panOnDrag: Q, autoPanOnSelection: q, isSelecting: !!j, selectionMode: g, selectionKeyPressed: ue, paneClickDistance: c, selectionOnDrag: ne, children: [e, A && C.jsx(tj, { onSelectionContextMenu: U, noPanClassName: Z, disableKeyboardA11y: F })] }) });
}
JC.displayName = "FlowRenderer";
const rj = re.memo(JC), ij = (e) => (n) => e ? jm(n.nodeLookup, { x: 0, y: 0, width: n.width, height: n.height }, n.transform, !0).map((i) => i.id) : Array.from(n.nodeLookup.keys());
function oj(e) {
  return Le(re.useCallback(ij(e), [e]), nt);
}
const sj = (e) => e.updateNodeInternals;
function aj() {
  const e = Le(sj), [n] = re.useState(() => typeof ResizeObserver > "u" ? null : new ResizeObserver((i) => {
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
  return re.useEffect(() => () => {
    n == null || n.disconnect();
  }, [n]), n;
}
function uj({ node: e, nodeType: n, hasDimensions: i, resizeObserver: o }) {
  const s = Xe(), u = re.useRef(null), l = re.useRef(null), c = re.useRef(e.sourcePosition), d = re.useRef(e.targetPosition), h = re.useRef(n), p = i && !!e.internals.handleBounds;
  return re.useEffect(() => {
    u.current && !e.hidden && (!p || l.current !== u.current) && (l.current && (o == null || o.unobserve(l.current)), o == null || o.observe(u.current), l.current = u.current);
  }, [p, e.hidden]), re.useEffect(() => () => {
    l.current && (o == null || o.unobserve(l.current), l.current = null);
  }, []), re.useEffect(() => {
    if (u.current) {
      const g = h.current !== n, v = c.current !== e.sourcePosition, y = d.current !== e.targetPosition;
      (g || v || y) && (h.current = n, c.current = e.sourcePosition, d.current = e.targetPosition, s.getState().updateNodeInternals(/* @__PURE__ */ new Map([[e.id, { id: e.id, nodeElement: u.current, force: !0 }]])));
    }
  }, [e.id, n, e.sourcePosition, e.targetPosition]), u;
}
function lj({ id: e, onClick: n, onMouseEnter: i, onMouseMove: o, onMouseLeave: s, onContextMenu: u, onDoubleClick: l, nodesDraggable: c, elementsSelectable: d, nodesConnectable: h, nodesFocusable: p, resizeObserver: g, noDragClassName: v, noPanClassName: y, disableKeyboardA11y: x, rfId: b, nodeTypes: S, nodeClickDistance: E, onError: k }) {
  const { node: w, internals: N, isParent: I } = Le((j) => {
    const te = j.nodeLookup.get(e), de = j.parentLookup.has(e);
    return {
      node: te,
      internals: te.internals,
      isParent: de
    };
  }, nt);
  let M = w.type || "default", P = (S == null ? void 0 : S[M]) || $_[M];
  P === void 0 && (k == null || k("003", _n.error003(M)), M = "default", P = (S == null ? void 0 : S.default) || $_.default);
  const O = !!(w.draggable || c && typeof w.draggable > "u"), q = !!(w.selectable || d && typeof w.selectable > "u"), W = !!(w.connectable || h && typeof w.connectable > "u"), H = !!(w.focusable || p && typeof w.focusable > "u"), X = Xe(), V = _C(w), T = uj({ node: w, nodeType: M, hasDimensions: V, resizeObserver: g }), U = XC({
    nodeRef: T,
    disabled: w.hidden || !O,
    noDragClassName: v,
    handleSelector: w.dragHandle,
    nodeId: e,
    isSelectable: q,
    nodeClickDistance: E
  }), Y = KC();
  if (w.hidden)
    return null;
  const Z = Sn(w), F = JA(w), z = q || O || n || i || o || s, B = i ? (j) => i(j, { ...N.userNode }) : void 0, A = o ? (j) => o(j, { ...N.userNode }) : void 0, D = s ? (j) => s(j, { ...N.userNode }) : void 0, ue = u ? (j) => u(j, { ...N.userNode }) : void 0, $ = l ? (j) => l(j, { ...N.userNode }) : void 0, Q = (j) => {
    const { selectNodesOnDrag: te, nodeDragThreshold: de } = X.getState();
    q && (!te || !O || de > 0) && _m({
      id: e,
      store: X,
      nodeRef: T
    }), n && n(j, { ...N.userNode });
  }, J = (j) => {
    if (!(EC(j.nativeEvent) || x)) {
      if (cC.includes(j.key) && q) {
        const te = j.key === "Escape";
        _m({
          id: e,
          store: X,
          unselect: te,
          nodeRef: T
        });
      } else if (O && w.selected && Object.prototype.hasOwnProperty.call(ou, j.key)) {
        j.preventDefault();
        const { ariaLabelConfig: te } = X.getState();
        X.setState({
          ariaLiveMessage: te["node.a11yDescription.ariaLiveMessage"]({
            direction: j.key.replace("Arrow", "").toLowerCase(),
            x: ~~N.positionAbsolute.x,
            y: ~~N.positionAbsolute.y
          })
        }), Y({
          direction: ou[j.key],
          factor: j.shiftKey ? 4 : 1
        });
      }
    }
  }, ne = () => {
    var ye;
    if (x || !((ye = T.current) != null && ye.matches(":focus-visible")))
      return;
    const { transform: j, width: te, height: de, autoPanOnNodeFocus: se, setCenter: ve } = X.getState();
    if (!se)
      return;
    jm(/* @__PURE__ */ new Map([[e, w]]), { x: 0, y: 0, width: te, height: de }, j, !0).length > 0 || ve(w.position.x + Z.width / 2, w.position.y + Z.height / 2, {
      zoom: j[2]
    });
  };
  return C.jsx("div", { className: ft([
    "react-flow__node",
    `react-flow__node-${M}`,
    {
      // this is overwritable by passing `nopan` as a class name
      [y]: O
    },
    w.className,
    {
      selected: w.selected,
      selectable: q,
      parent: I,
      draggable: O,
      dragging: U
    }
  ]), ref: T, style: {
    zIndex: N.z,
    transform: `translate(${N.positionAbsolute.x}px,${N.positionAbsolute.y}px)`,
    pointerEvents: z ? "all" : "none",
    visibility: V ? "visible" : "hidden",
    ...w.style,
    ...F
  }, "data-id": e, "data-testid": `rf__node-${e}`, onMouseEnter: B, onMouseMove: A, onMouseLeave: D, onContextMenu: ue, onClick: Q, onDoubleClick: $, onKeyDown: H ? J : void 0, tabIndex: H ? 0 : void 0, onFocus: H ? ne : void 0, role: w.ariaRole ?? (H ? "group" : void 0), "aria-roledescription": "node", "aria-describedby": x ? void 0 : `${HC}-${b}`, "aria-label": w.ariaLabel, ...w.domAttributes, children: C.jsx(HA, { value: e, children: C.jsx(P, { id: e, data: w.data, type: M, positionAbsoluteX: N.positionAbsolute.x, positionAbsoluteY: N.positionAbsolute.y, selected: w.selected ?? !1, selectable: q, draggable: O, deletable: w.deletable ?? !0, isConnectable: W, sourcePosition: w.sourcePosition, targetPosition: w.targetPosition, dragging: U, dragHandle: w.dragHandle, zIndex: N.z, parentId: w.parentId, ...Z }) }) });
}
var cj = re.memo(lj);
const fj = (e) => ({
  nodesConnectable: e.nodesConnectable,
  nodesFocusable: e.nodesFocusable,
  elementsSelectable: e.elementsSelectable,
  onError: e.onError
});
function eN(e) {
  const { nodesConnectable: n, nodesFocusable: i, elementsSelectable: o, onError: s } = Le(fj, nt), u = oj(e.onlyRenderVisibleElements), l = aj();
  return C.jsx("div", { className: "react-flow__nodes", style: wu, children: u.map((c) => (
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
    C.jsx(cj, { id: c, nodeTypes: e.nodeTypes, nodeExtent: e.nodeExtent, onClick: e.onNodeClick, onMouseEnter: e.onNodeMouseEnter, onMouseMove: e.onNodeMouseMove, onMouseLeave: e.onNodeMouseLeave, onContextMenu: e.onNodeContextMenu, onDoubleClick: e.onNodeDoubleClick, noDragClassName: e.noDragClassName, noPanClassName: e.noPanClassName, rfId: e.rfId, disableKeyboardA11y: e.disableKeyboardA11y, resizeObserver: l, nodesDraggable: e.nodesDraggable ?? !0, nodesConnectable: n, nodesFocusable: i, elementsSelectable: o, nodeClickDistance: e.nodeClickDistance, onError: s }, c)
  )) });
}
eN.displayName = "NodeRenderer";
const dj = re.memo(eN);
function hj(e) {
  return Le(re.useCallback((i) => {
    if (!e)
      return i.edges.map((s) => s.id);
    const o = [];
    if (i.width && i.height)
      for (const s of i.edges) {
        const u = i.nodeLookup.get(s.source), l = i.nodeLookup.get(s.target);
        u && l && iP({
          sourceNode: u,
          targetNode: l,
          width: i.width,
          height: i.height,
          transform: i.transform
        }) && o.push(s.id);
      }
    return o;
  }, [e]), nt);
}
const pj = ({ color: e = "none", strokeWidth: n = 1 }) => {
  const i = {
    strokeWidth: n,
    ...e && { stroke: e }
  };
  return C.jsx("polyline", { className: "arrow", style: i, strokeLinecap: "round", fill: "none", strokeLinejoin: "round", points: "-5,-4 0,0 -5,4" });
}, gj = ({ color: e = "none", strokeWidth: n = 1 }) => {
  const i = {
    strokeWidth: n,
    ...e && { stroke: e, fill: e }
  };
  return C.jsx("polyline", { className: "arrowclosed", style: i, strokeLinecap: "round", strokeLinejoin: "round", points: "-5,-4 0,0 -5,4 -5,-4" });
}, H_ = {
  [Wt.Arrow]: pj,
  [Wt.ArrowClosed]: gj
};
function mj(e) {
  const n = Xe();
  return re.useMemo(() => {
    var s, u;
    return Object.prototype.hasOwnProperty.call(H_, e) ? H_[e] : ((u = (s = n.getState()).onError) == null || u.call(s, "009", _n.error009(e)), null);
  }, [e]);
}
const vj = ({ id: e, type: n, color: i, width: o = 12.5, height: s = 12.5, markerUnits: u = "strokeWidth", strokeWidth: l, orient: c = "auto-start-reverse" }) => {
  const d = mj(n);
  return d ? C.jsx("marker", { className: "react-flow__arrowhead", id: e, markerWidth: `${o}`, markerHeight: `${s}`, viewBox: "-10 -10 20 20", markerUnits: u, orient: c, refX: "0", refY: "0", children: C.jsx(d, { color: i, strokeWidth: l }) }) : null;
}, tN = ({ defaultColor: e, rfId: n }) => {
  const i = Le((u) => u.edges), o = Le((u) => u.defaultEdgeOptions), s = re.useMemo(() => hP(i, {
    id: n,
    defaultColor: e,
    defaultMarkerStart: o == null ? void 0 : o.markerStart,
    defaultMarkerEnd: o == null ? void 0 : o.markerEnd
  }), [i, o, n, e]);
  return s.length ? C.jsx("svg", { className: "react-flow__marker", "aria-hidden": "true", children: C.jsx("defs", { children: s.map((u) => C.jsx(vj, { id: u.id, type: u.type, color: u.color, width: u.width, height: u.height, markerUnits: u.markerUnits, strokeWidth: u.strokeWidth, orient: u.orient }, u.id)) }) }) : null;
};
tN.displayName = "MarkerDefinitions";
var yj = re.memo(tN);
function nN({ x: e, y: n, label: i, labelStyle: o, labelShowBg: s = !0, labelBgStyle: u, labelBgPadding: l = [2, 4], labelBgBorderRadius: c = 2, children: d, className: h, ...p }) {
  const [g, v] = re.useState({ x: 1, y: 0, width: 0, height: 0 }), y = ft(["react-flow__edge-textwrapper", h]), x = re.useRef(null);
  return re.useEffect(() => {
    if (x.current) {
      const b = x.current.getBBox();
      v({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height
      });
    }
  }, [i]), i ? C.jsxs("g", { transform: `translate(${e - g.width / 2} ${n - g.height / 2})`, className: y, visibility: g.width ? "visible" : "hidden", ...p, children: [s && C.jsx("rect", { width: g.width + 2 * l[0], x: -l[0], y: -l[1], height: g.height + 2 * l[1], className: "react-flow__edge-textbg", style: u, rx: c, ry: c }), C.jsx("text", { className: "react-flow__edge-text", y: g.height / 2, dy: "0.3em", ref: x, style: o, children: i }), d] }) : null;
}
nN.displayName = "EdgeText";
const _j = re.memo(nN);
function bs({ path: e, labelX: n, labelY: i, label: o, labelStyle: s, labelShowBg: u, labelBgStyle: l, labelBgPadding: c, labelBgBorderRadius: d, interactionWidth: h = 20, ...p }) {
  return C.jsxs(C.Fragment, { children: [C.jsx("path", { ...p, d: e, fill: "none", className: ft(["react-flow__edge-path", p.className]) }), h ? C.jsx("path", { d: e, fill: "none", strokeOpacity: 0, strokeWidth: h, className: "react-flow__edge-interaction" }) : null, o && vn(n) && vn(i) ? C.jsx(_j, { x: n, y: i, label: o, labelStyle: s, labelShowBg: u, labelBgStyle: l, labelBgPadding: c, labelBgBorderRadius: d }) : null] });
}
function B_({ pos: e, x1: n, y1: i, x2: o, y2: s }) {
  return e === xe.Left || e === xe.Right ? [0.5 * (n + o), i] : [n, 0.5 * (i + s)];
}
function rN({ sourceX: e, sourceY: n, sourcePosition: i = xe.Bottom, targetX: o, targetY: s, targetPosition: u = xe.Top }) {
  const [l, c] = B_({
    pos: i,
    x1: e,
    y1: n,
    x2: o,
    y2: s
  }), [d, h] = B_({
    pos: u,
    x1: o,
    y1: s,
    x2: e,
    y2: n
  }), [p, g, v, y] = CC({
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
    g,
    v,
    y
  ];
}
function iN(e) {
  return re.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l, targetPosition: c, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: g, labelBgPadding: v, labelBgBorderRadius: y, style: x, markerEnd: b, markerStart: S, interactionWidth: E }) => {
    const [k, w, N] = rN({
      sourceX: i,
      sourceY: o,
      sourcePosition: l,
      targetX: s,
      targetY: u,
      targetPosition: c
    }), I = e.isInternal ? void 0 : n;
    return C.jsx(bs, { id: I, path: k, labelX: w, labelY: N, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: g, labelBgPadding: v, labelBgBorderRadius: y, style: x, markerEnd: b, markerStart: S, interactionWidth: E });
  });
}
const wj = iN({ isInternal: !1 }), oN = iN({ isInternal: !0 });
wj.displayName = "SimpleBezierEdge";
oN.displayName = "SimpleBezierEdgeInternal";
function sN(e) {
  return re.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: g, style: v, sourcePosition: y = xe.Bottom, targetPosition: x = xe.Top, markerEnd: b, markerStart: S, pathOptions: E, interactionWidth: k }) => {
    const [w, N, I] = iu({
      sourceX: i,
      sourceY: o,
      sourcePosition: y,
      targetX: s,
      targetY: u,
      targetPosition: x,
      borderRadius: E == null ? void 0 : E.borderRadius,
      offset: E == null ? void 0 : E.offset,
      stepPosition: E == null ? void 0 : E.stepPosition
    }), M = e.isInternal ? void 0 : n;
    return C.jsx(bs, { id: M, path: w, labelX: N, labelY: I, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: g, style: v, markerEnd: b, markerStart: S, interactionWidth: k });
  });
}
const aN = sN({ isInternal: !1 }), uN = sN({ isInternal: !0 });
aN.displayName = "SmoothStepEdge";
uN.displayName = "SmoothStepEdgeInternal";
function lN(e) {
  return re.memo(({ id: n, ...i }) => {
    var s;
    const o = e.isInternal ? void 0 : n;
    return C.jsx(aN, { ...i, id: o, pathOptions: re.useMemo(() => {
      var u;
      return { borderRadius: 0, offset: (u = i.pathOptions) == null ? void 0 : u.offset };
    }, [(s = i.pathOptions) == null ? void 0 : s.offset]) });
  });
}
const xj = lN({ isInternal: !1 }), cN = lN({ isInternal: !0 });
xj.displayName = "StepEdge";
cN.displayName = "StepEdgeInternal";
function fN(e) {
  return re.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: g, style: v, markerEnd: y, markerStart: x, interactionWidth: b }) => {
    const [S, E, k] = RC({ sourceX: i, sourceY: o, targetX: s, targetY: u }), w = e.isInternal ? void 0 : n;
    return C.jsx(bs, { id: w, path: S, labelX: E, labelY: k, label: l, labelStyle: c, labelShowBg: d, labelBgStyle: h, labelBgPadding: p, labelBgBorderRadius: g, style: v, markerEnd: y, markerStart: x, interactionWidth: b });
  });
}
const Sj = fN({ isInternal: !1 }), dN = fN({ isInternal: !0 });
Sj.displayName = "StraightEdge";
dN.displayName = "StraightEdgeInternal";
function hN(e) {
  return re.memo(({ id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l = xe.Bottom, targetPosition: c = xe.Top, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: g, labelBgPadding: v, labelBgBorderRadius: y, style: x, markerEnd: b, markerStart: S, pathOptions: E, interactionWidth: k }) => {
    const [w, N, I] = NC({
      sourceX: i,
      sourceY: o,
      sourcePosition: l,
      targetX: s,
      targetY: u,
      targetPosition: c,
      curvature: E == null ? void 0 : E.curvature
    }), M = e.isInternal ? void 0 : n;
    return C.jsx(bs, { id: M, path: w, labelX: N, labelY: I, label: d, labelStyle: h, labelShowBg: p, labelBgStyle: g, labelBgPadding: v, labelBgBorderRadius: y, style: x, markerEnd: b, markerStart: S, interactionWidth: k });
  });
}
const Ej = hN({ isInternal: !1 }), pN = hN({ isInternal: !0 });
Ej.displayName = "BezierEdge";
pN.displayName = "BezierEdgeInternal";
const V_ = {
  default: pN,
  straight: dN,
  step: cN,
  smoothstep: uN,
  simplebezier: oN
}, U_ = {
  sourceX: null,
  sourceY: null,
  targetX: null,
  targetY: null,
  sourcePosition: null,
  targetPosition: null,
  zIndex: void 0
}, bj = (e, n, i) => i === xe.Left ? e - n : i === xe.Right ? e + n : e, Cj = (e, n, i) => i === xe.Top ? e - n : i === xe.Bottom ? e + n : e, G_ = "react-flow__edgeupdater";
function W_({ position: e, centerX: n, centerY: i, radius: o = 10, onMouseDown: s, onMouseEnter: u, onMouseOut: l, type: c }) {
  return C.jsx("circle", { onMouseDown: s, onMouseEnter: u, onMouseOut: l, className: ft([G_, `${G_}-${c}`]), cx: bj(n, o, e), cy: Cj(i, o, e), r: o, stroke: "transparent", fill: "transparent" });
}
function Nj({ isReconnectable: e, reconnectRadius: n, edge: i, sourceX: o, sourceY: s, targetX: u, targetY: l, sourcePosition: c, targetPosition: d, onReconnect: h, onReconnectStart: p, onReconnectEnd: g, setReconnecting: v, setUpdateHover: y }) {
  const x = Xe(), b = (N, I) => {
    if (N.button !== 0)
      return;
    const { autoPanOnConnect: M, domNode: P, connectionMode: O, connectionRadius: q, lib: W, onConnectStart: H, cancelConnection: X, nodeLookup: V, rfId: T, panBy: U, updateConnection: Y } = x.getState(), Z = I.type === "target", F = (A, D) => {
      v(!1), g == null || g(A, i, I.type, D);
    }, z = (A) => h == null ? void 0 : h(i, A), B = (A, D) => {
      v(!0), p == null || p(N, i, I.type), H == null || H(A, D);
    };
    ym.onPointerDown(N.nativeEvent, {
      autoPanOnConnect: M,
      connectionMode: O,
      connectionRadius: q,
      domNode: P,
      handleId: I.id,
      nodeId: I.nodeId,
      nodeLookup: V,
      isTarget: Z,
      edgeUpdaterType: I.type,
      lib: W,
      flowId: T,
      cancelConnection: X,
      panBy: U,
      isValidConnection: (...A) => {
        var D, ue;
        return ((ue = (D = x.getState()).isValidConnection) == null ? void 0 : ue.call(D, ...A)) ?? !0;
      },
      onConnect: z,
      onConnectStart: B,
      onConnectEnd: (...A) => {
        var D, ue;
        return (ue = (D = x.getState()).onConnectEnd) == null ? void 0 : ue.call(D, ...A);
      },
      onReconnectEnd: F,
      updateConnection: Y,
      getTransform: () => x.getState().transform,
      getFromHandle: () => x.getState().connection.fromHandle,
      dragThreshold: x.getState().connectionDragThreshold,
      handleDomNode: N.currentTarget
    });
  }, S = (N) => b(N, { nodeId: i.target, id: i.targetHandle ?? null, type: "target" }), E = (N) => b(N, { nodeId: i.source, id: i.sourceHandle ?? null, type: "source" }), k = () => y(!0), w = () => y(!1);
  return C.jsxs(C.Fragment, { children: [(e === !0 || e === "source") && C.jsx(W_, { position: c, centerX: o, centerY: s, radius: n, onMouseDown: S, onMouseEnter: k, onMouseOut: w, type: "source" }), (e === !0 || e === "target") && C.jsx(W_, { position: d, centerX: u, centerY: l, radius: n, onMouseDown: E, onMouseEnter: k, onMouseOut: w, type: "target" })] });
}
function kj({ id: e, edgesFocusable: n, edgesReconnectable: i, elementsSelectable: o, onClick: s, onDoubleClick: u, onContextMenu: l, onMouseEnter: c, onMouseMove: d, onMouseLeave: h, reconnectRadius: p, onReconnect: g, onReconnectStart: v, onReconnectEnd: y, rfId: x, edgeTypes: b, noPanClassName: S, onError: E, disableKeyboardA11y: k }) {
  let w = Le((ve) => ve.edgeLookup.get(e));
  const N = Le((ve) => ve.defaultEdgeOptions);
  w = N ? { ...N, ...w } : w;
  let I = w.type || "default", M = (b == null ? void 0 : b[I]) || V_[I];
  M === void 0 && (E == null || E("011", _n.error011(I)), I = "default", M = (b == null ? void 0 : b.default) || V_.default);
  const P = !!(w.focusable || n && typeof w.focusable > "u"), O = typeof g < "u" && (w.reconnectable || i && typeof w.reconnectable > "u"), q = !!(w.selectable || o && typeof w.selectable > "u"), W = re.useRef(null), [H, X] = re.useState(!1), [V, T] = re.useState(!1), U = Xe(), { zIndex: Y = w.zIndex, sourceX: Z, sourceY: F, targetX: z, targetY: B, sourcePosition: A, targetPosition: D } = Le(re.useCallback((ve) => {
    const ae = ve.nodeLookup.get(w.source), ye = ve.nodeLookup.get(w.target);
    if (!ae || !ye)
      return U_;
    const me = dP({
      id: e,
      sourceNode: ae,
      targetNode: ye,
      sourceHandle: w.sourceHandle || null,
      targetHandle: w.targetHandle || null,
      connectionMode: ve.connectionMode,
      onError: E
    }), Me = rP({
      selected: w.selected,
      zIndex: w.zIndex,
      sourceNode: ae,
      targetNode: ye,
      elevateOnSelect: ve.elevateEdgesOnSelect,
      zIndexMode: ve.zIndexMode
    });
    return {
      ...me || U_,
      zIndex: Me
    };
  }, [w.source, w.target, w.sourceHandle, w.targetHandle, w.selected, w.zIndex, E]), nt), ue = re.useMemo(() => w.markerStart ? `url('#${mm(w.markerStart, x)}')` : void 0, [w.markerStart, x]), $ = re.useMemo(() => w.markerEnd ? `url('#${mm(w.markerEnd, x)}')` : void 0, [w.markerEnd, x]);
  if (w.hidden || Z === null || F === null || z === null || B === null)
    return null;
  const Q = (ve) => {
    var Me;
    const { addSelectedEdges: ae, unselectNodesAndEdges: ye, multiSelectionActive: me } = U.getState();
    q && (U.setState({ nodesSelectionActive: !1 }), w.selected && me ? (ye({ nodes: [], edges: [w] }), (Me = W.current) == null || Me.blur()) : ae([e])), s && s(ve, w);
  }, J = u ? (ve) => {
    u(ve, { ...w });
  } : void 0, ne = l ? (ve) => {
    l(ve, { ...w });
  } : void 0, j = c ? (ve) => {
    c(ve, { ...w });
  } : void 0, te = d ? (ve) => {
    d(ve, { ...w });
  } : void 0, de = h ? (ve) => {
    h(ve, { ...w });
  } : void 0, se = (ve) => {
    var ae;
    if (!k && cC.includes(ve.key) && q) {
      const { unselectNodesAndEdges: ye, addSelectedEdges: me } = U.getState();
      ve.key === "Escape" ? ((ae = W.current) == null || ae.blur(), ye({ edges: [w] })) : me([e]);
    }
  };
  return C.jsx("svg", { style: { zIndex: Y }, children: C.jsxs("g", { className: ft([
    "react-flow__edge",
    `react-flow__edge-${I}`,
    w.className,
    S,
    {
      selected: w.selected,
      animated: w.animated,
      inactive: !q && !s,
      updating: H,
      selectable: q
    }
  ]), onClick: Q, onDoubleClick: J, onContextMenu: ne, onMouseEnter: j, onMouseMove: te, onMouseLeave: de, onKeyDown: P ? se : void 0, tabIndex: P ? 0 : void 0, role: w.ariaRole ?? (P ? "group" : "img"), "aria-roledescription": "edge", "data-id": e, "data-testid": `rf__edge-${e}`, "aria-label": w.ariaLabel === null ? void 0 : w.ariaLabel || `Edge from ${w.source} to ${w.target}`, "aria-describedby": P ? `${BC}-${x}` : void 0, ref: W, ...w.domAttributes, children: [!V && C.jsx(M, { id: e, source: w.source, target: w.target, type: w.type, selected: w.selected, animated: w.animated, selectable: q, deletable: w.deletable ?? !0, label: w.label, labelStyle: w.labelStyle, labelShowBg: w.labelShowBg, labelBgStyle: w.labelBgStyle, labelBgPadding: w.labelBgPadding, labelBgBorderRadius: w.labelBgBorderRadius, sourceX: Z, sourceY: F, targetX: z, targetY: B, sourcePosition: A, targetPosition: D, data: w.data, style: w.style, sourceHandleId: w.sourceHandle, targetHandleId: w.targetHandle, markerStart: ue, markerEnd: $, pathOptions: "pathOptions" in w ? w.pathOptions : void 0, interactionWidth: w.interactionWidth }), O && C.jsx(Nj, { edge: w, isReconnectable: O, reconnectRadius: p, onReconnect: g, onReconnectStart: v, onReconnectEnd: y, sourceX: Z, sourceY: F, targetX: z, targetY: B, sourcePosition: A, targetPosition: D, setUpdateHover: X, setReconnecting: T })] }) });
}
var Rj = re.memo(kj);
const Mj = (e) => ({
  edgesFocusable: e.edgesFocusable,
  edgesReconnectable: e.edgesReconnectable,
  elementsSelectable: e.elementsSelectable,
  connectionMode: e.connectionMode,
  onError: e.onError
});
function gN({ defaultMarkerColor: e, onlyRenderVisibleElements: n, rfId: i, edgeTypes: o, noPanClassName: s, onReconnect: u, onEdgeContextMenu: l, onEdgeMouseEnter: c, onEdgeMouseMove: d, onEdgeMouseLeave: h, onEdgeClick: p, reconnectRadius: g, onEdgeDoubleClick: v, onReconnectStart: y, onReconnectEnd: x, disableKeyboardA11y: b }) {
  const { edgesFocusable: S, edgesReconnectable: E, elementsSelectable: k, onError: w } = Le(Mj, nt), N = hj(n);
  return C.jsxs("div", { className: "react-flow__edges", children: [C.jsx(yj, { defaultColor: e, rfId: i }), N.map((I) => C.jsx(Rj, { id: I, edgesFocusable: S, edgesReconnectable: E, elementsSelectable: k, noPanClassName: s, onReconnect: u, onContextMenu: l, onMouseEnter: c, onMouseMove: d, onMouseLeave: h, onClick: p, reconnectRadius: g, onDoubleClick: v, onReconnectStart: y, onReconnectEnd: x, rfId: i, onError: w, edgeTypes: o, disableKeyboardA11y: b }, I))] });
}
gN.displayName = "EdgeRenderer";
const Tj = re.memo(gN), Y_ = (e) => `translate(${e[0]}px,${e[1]}px) scale(${e[2]})`;
function Ij({ children: e }) {
  const n = Xe(), i = re.useRef(null), [o] = re.useState(() => n.getState().transform);
  return WC(() => {
    let s = null;
    const u = () => {
      const l = n.getState().transform;
      s && l[0] === s[0] && l[1] === s[1] && l[2] === s[2] || (s = l, i.current && (i.current.style.transform = Y_(l)));
    };
    return u(), n.subscribe(u);
  }, [n]), C.jsx("div", { ref: i, className: "react-flow__viewport xyflow__viewport react-flow__container", style: { transform: Y_(o) }, children: e });
}
function Pj(e) {
  const n = _u(), i = re.useRef(!1);
  re.useEffect(() => {
    !i.current && n.viewportInitialized && e && (setTimeout(() => e(n), 1), i.current = !0);
  }, [e, n.viewportInitialized]);
}
const Aj = (e) => {
  var n;
  return (n = e.panZoom) == null ? void 0 : n.syncViewport;
};
function jj(e) {
  const n = Le(Aj), i = Xe();
  return re.useEffect(() => {
    e && (n == null || n(e), i.setState({ transform: [e.x, e.y, e.zoom] }));
  }, [e, n]), null;
}
function qj(e) {
  return e.connection.inProgress ? { ...e.connection, to: Es(e.connection.to, e.transform) } : { ...e.connection };
}
function Lj(e) {
  return qj;
}
function Oj(e) {
  const n = Lj();
  return Le(n, nt);
}
const Dj = (e) => ({
  nodesConnectable: e.nodesConnectable,
  isValid: e.connection.isValid,
  inProgress: e.connection.inProgress,
  width: e.width,
  height: e.height
});
function zj({ containerStyle: e, style: n, type: i, component: o }) {
  const { nodesConnectable: s, width: u, height: l, isValid: c, inProgress: d } = Le(Dj, nt);
  return !(u && s && d) ? null : C.jsx("svg", { style: e, width: u, height: l, className: "react-flow__connectionline react-flow__container", children: C.jsx("g", { className: ft(["react-flow__connection", xC(c)]), children: C.jsx(mN, { style: n, type: i, CustomComponent: o, isValid: c }) }) });
}
const mN = ({ style: e, type: n = Mr.Bezier, CustomComponent: i, isValid: o }) => {
  const { inProgress: s, from: u, fromNode: l, fromHandle: c, fromPosition: d, to: h, toNode: p, toHandle: g, toPosition: v, pointer: y } = Oj();
  if (!s)
    return;
  if (i)
    return C.jsx(i, { connectionLineType: n, connectionLineStyle: e, fromNode: l, fromHandle: c, fromX: u.x, fromY: u.y, toX: h.x, toY: h.y, fromPosition: d, toPosition: v, connectionStatus: xC(o), toNode: p, toHandle: g, pointer: y });
  let x = "";
  const b = {
    sourceX: u.x,
    sourceY: u.y,
    sourcePosition: d,
    targetX: h.x,
    targetY: h.y,
    targetPosition: v
  };
  switch (n) {
    case Mr.Bezier:
      [x] = NC(b);
      break;
    case Mr.SimpleBezier:
      [x] = rN(b);
      break;
    case Mr.Step:
      [x] = iu({
        ...b,
        borderRadius: 0
      });
      break;
    case Mr.SmoothStep:
      [x] = iu(b);
      break;
    default:
      [x] = RC(b);
  }
  return C.jsx("path", { d: x, fill: "none", className: "react-flow__connection-path", style: e });
};
mN.displayName = "ConnectionLine";
const $j = {};
function X_(e = $j) {
  re.useRef(e), Xe(), re.useEffect(() => {
  }, [e]);
}
function Fj() {
  Xe(), re.useRef(!1), re.useEffect(() => {
  }, []);
}
function vN({ nodeTypes: e, edgeTypes: n, onInit: i, onNodeClick: o, onEdgeClick: s, onNodeDoubleClick: u, onEdgeDoubleClick: l, onNodeMouseEnter: c, onNodeMouseMove: d, onNodeMouseLeave: h, onNodeContextMenu: p, onSelectionContextMenu: g, onSelectionStart: v, onSelectionEnd: y, connectionLineType: x, connectionLineStyle: b, connectionLineComponent: S, connectionLineContainerStyle: E, selectionKeyCode: k, selectionOnDrag: w, selectionMode: N, multiSelectionKeyCode: I, panActivationKeyCode: M, zoomActivationKeyCode: P, deleteKeyCode: O, onlyRenderVisibleElements: q, elementsSelectable: W, defaultViewport: H, translateExtent: X, minZoom: V, maxZoom: T, preventScrolling: U, defaultMarkerColor: Y, zoomOnScroll: Z, zoomOnPinch: F, panOnScroll: z, panOnScrollSpeed: B, panOnScrollMode: A, zoomOnDoubleClick: D, panOnDrag: ue, autoPanOnSelection: $, onPaneClick: Q, onPaneMouseEnter: J, onPaneMouseMove: ne, onPaneMouseLeave: j, onPaneScroll: te, onPaneContextMenu: de, paneClickDistance: se, nodeClickDistance: ve, onEdgeContextMenu: ae, onEdgeMouseEnter: ye, onEdgeMouseMove: me, onEdgeMouseLeave: Me, reconnectRadius: _e, onReconnect: Ae, onReconnectStart: je, onReconnectEnd: He, noDragClassName: Be, noWheelClassName: qe, noPanClassName: Oe, disableKeyboardA11y: at, nodeExtent: Ke, rfId: ut, viewport: rt, onViewportChange: ge, nodesDraggable: Ve }) {
  return X_(e), X_(n), Fj(), Pj(i), jj(rt), C.jsx(rj, { onPaneClick: Q, onPaneMouseEnter: J, onPaneMouseMove: ne, onPaneMouseLeave: j, onPaneContextMenu: de, onPaneScroll: te, paneClickDistance: se, deleteKeyCode: O, selectionKeyCode: k, selectionOnDrag: w, selectionMode: N, onSelectionStart: v, onSelectionEnd: y, multiSelectionKeyCode: I, panActivationKeyCode: M, zoomActivationKeyCode: P, elementsSelectable: W, zoomOnScroll: Z, zoomOnPinch: F, zoomOnDoubleClick: D, panOnScroll: z, panOnScrollSpeed: B, panOnScrollMode: A, panOnDrag: ue, autoPanOnSelection: $, defaultViewport: H, translateExtent: X, minZoom: V, maxZoom: T, onSelectionContextMenu: g, preventScrolling: U, noDragClassName: Be, noWheelClassName: qe, noPanClassName: Oe, disableKeyboardA11y: at, onViewportChange: ge, isControlledViewport: !!rt, children: C.jsxs(Ij, { children: [C.jsx(Tj, { edgeTypes: n, onEdgeClick: s, onEdgeDoubleClick: l, onReconnect: Ae, onReconnectStart: je, onReconnectEnd: He, onlyRenderVisibleElements: q, onEdgeContextMenu: ae, onEdgeMouseEnter: ye, onEdgeMouseMove: me, onEdgeMouseLeave: Me, reconnectRadius: _e, defaultMarkerColor: Y, noPanClassName: Oe, disableKeyboardA11y: at, rfId: ut }), C.jsx(zj, { style: b, type: x, component: S, containerStyle: E }), C.jsx("div", { className: "react-flow__edgelabel-renderer" }), C.jsx(dj, { nodeTypes: e, onNodeClick: o, onNodeDoubleClick: u, onNodeMouseEnter: c, onNodeMouseMove: d, onNodeMouseLeave: h, onNodeContextMenu: p, nodeClickDistance: ve, onlyRenderVisibleElements: q, noPanClassName: Oe, noDragClassName: Be, disableKeyboardA11y: at, nodeExtent: Ke, rfId: ut, nodesDraggable: Ve }), C.jsx("div", { className: "react-flow__viewport-portal" })] }) });
}
vN.displayName = "GraphView";
const Hj = re.memo(vN), Bj = yC(), K_ = ({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, width: s, height: u, fitView: l, fitViewOptions: c, minZoom: d = 0.5, maxZoom: h = 2, nodeOrigin: p, nodeExtent: g, zIndexMode: v = "basic" } = {}) => {
  const y = /* @__PURE__ */ new Map(), x = /* @__PURE__ */ new Map(), b = /* @__PURE__ */ new Map(), S = /* @__PURE__ */ new Map(), E = o ?? n ?? [], k = i ?? e ?? [], w = p ?? [0, 0], N = g ?? ds;
  IC(b, S, E);
  const { nodesInitialized: I } = vm(k, y, x, {
    nodeOrigin: w,
    nodeExtent: N,
    zIndexMode: v
  });
  let M = [0, 0, 1];
  if (l && s && u) {
    const P = xs(y, {
      filter: (H) => !!((H.width || H.initialWidth) && (H.height || H.initialHeight))
    }), { x: O, y: q, zoom: W } = Lm(P, s, u, d, h, (c == null ? void 0 : c.padding) ?? 0.1);
    M = [O, q, W];
  }
  return {
    rfId: "1",
    width: s ?? 0,
    height: u ?? 0,
    transform: M,
    nodes: k,
    nodesInitialized: I,
    nodeLookup: y,
    parentLookup: x,
    edges: E,
    edgeLookup: S,
    connectionLookup: b,
    onNodesChange: null,
    onEdgesChange: null,
    hasDefaultNodes: i !== void 0,
    hasDefaultEdges: o !== void 0,
    panZoom: null,
    minZoom: d,
    maxZoom: h,
    translateExtent: ds,
    nodeExtent: N,
    nodesSelectionActive: !1,
    userSelectionActive: !1,
    userSelectionRect: null,
    connectionMode: so.Strict,
    domNode: null,
    paneDragging: !1,
    noPanClassName: "nopan",
    nodeOrigin: w,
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
    connection: { ...dC },
    connectionClickStartHandle: null,
    connectOnClick: !0,
    ariaLiveMessage: "",
    autoPanOnConnect: !0,
    autoPanOnNodeDrag: !0,
    autoPanOnNodeFocus: !0,
    autoPanSpeed: 15,
    connectionRadius: 20,
    onError: Bj,
    isValidConnection: void 0,
    onSelectionChangeHandlers: [],
    lib: "react",
    debug: !1,
    ariaLabelConfig: fC,
    zIndexMode: v,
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
}, Vj = ({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, width: s, height: u, fitView: l, fitViewOptions: c, minZoom: d, maxZoom: h, nodeOrigin: p, nodeExtent: g, zIndexMode: v }) => tA((y, x) => {
  async function b() {
    const { nodeLookup: S, panZoom: E, fitViewOptions: k, fitViewResolver: w, width: N, height: I, minZoom: M, maxZoom: P } = x();
    E && (await KI({
      nodes: S,
      width: N,
      height: I,
      panZoom: E,
      minZoom: M,
      maxZoom: P
    }, k), w == null || w.resolve(!0), y({ fitViewResolver: null }));
  }
  return {
    ...K_({
      nodes: e,
      edges: n,
      width: s,
      height: u,
      fitView: l,
      fitViewOptions: c,
      minZoom: d,
      maxZoom: h,
      nodeOrigin: p,
      nodeExtent: g,
      defaultNodes: i,
      defaultEdges: o,
      zIndexMode: v
    }),
    setNodes: (S) => {
      const { nodeLookup: E, parentLookup: k, nodeOrigin: w, nodeExtent: N, elevateNodesOnSelect: I, fitViewQueued: M, zIndexMode: P, nodesSelectionActive: O } = x(), { nodesInitialized: q, hasSelectedNodes: W } = vm(S, E, k, {
        nodeOrigin: w,
        nodeExtent: N,
        elevateNodesOnSelect: I,
        checkEquality: !0,
        zIndexMode: P
      }), H = O && W;
      M && q ? (b(), y({
        nodes: S,
        nodesInitialized: q,
        fitViewQueued: !1,
        fitViewOptions: void 0,
        nodesSelectionActive: H
      })) : y({ nodes: S, nodesInitialized: q, nodesSelectionActive: H });
    },
    setEdges: (S) => {
      const { connectionLookup: E, edgeLookup: k } = x();
      IC(E, k, S), y({ edges: S });
    },
    setDefaultNodesAndEdges: (S, E) => {
      if (S) {
        const { setNodes: k } = x();
        k(S), y({ hasDefaultNodes: !0 });
      }
      if (E) {
        const { setEdges: k } = x();
        k(E), y({ hasDefaultEdges: !0 });
      }
    },
    /*
     * Every node gets registered at a ResizeObserver. Whenever a node
     * changes its dimensions, this function is called to measure the
     * new dimensions and update the nodes.
     */
    updateNodeInternals: (S) => {
      const { triggerNodeChanges: E, nodeLookup: k, parentLookup: w, domNode: N, nodeOrigin: I, nodeExtent: M, debug: P, fitViewQueued: O, zIndexMode: q } = x(), { changes: W, updatedInternals: H } = wP(S, k, w, N, I, M, q);
      H && (mP(k, w, { nodeOrigin: I, nodeExtent: M, zIndexMode: q }), O ? (b(), y({ fitViewQueued: !1, fitViewOptions: void 0 })) : y({}), (W == null ? void 0 : W.length) > 0 && (P && console.log("React Flow: trigger node changes", W), E == null || E(W)));
    },
    updateNodePositions: (S, E = !1) => {
      const k = [];
      let w = [];
      const { nodeLookup: N, triggerNodeChanges: I, connection: M, updateConnection: P, onNodesChangeMiddlewareMap: O } = x();
      for (const [q, W] of S) {
        const H = N.get(q), X = !!(H != null && H.expandParent && (H != null && H.parentId) && (W != null && W.position)), V = {
          id: q,
          type: "position",
          position: X ? {
            x: Math.max(0, W.position.x),
            y: Math.max(0, W.position.y)
          } : W.position,
          dragging: E
        };
        if (H && M.inProgress && M.fromNode.id === H.id) {
          const T = mi(H, M.fromHandle, xe.Left, !0);
          P({ ...M, from: T });
        }
        X && H.parentId && k.push({
          id: q,
          parentId: H.parentId,
          rect: {
            ...W.internals.positionAbsolute,
            width: W.measured.width ?? 0,
            height: W.measured.height ?? 0
          }
        }), w.push(V);
      }
      if (k.length > 0) {
        const { parentLookup: q, nodeOrigin: W } = x(), H = Hm(k, N, q, W);
        w.push(...H);
      }
      for (const q of O.values())
        w = q(w);
      I(w);
    },
    triggerNodeChanges: (S) => {
      const { onNodesChange: E, setNodes: k, nodes: w, hasDefaultNodes: N, debug: I } = x();
      if (S != null && S.length) {
        if (N) {
          const M = EA(S, w);
          k(M);
        }
        I && console.log("React Flow: trigger node changes", S), E == null || E(S);
      }
    },
    triggerEdgeChanges: (S) => {
      const { onEdgesChange: E, setEdges: k, edges: w, hasDefaultEdges: N, debug: I } = x();
      if (S != null && S.length) {
        if (N) {
          const M = bA(S, w);
          k(M);
        }
        I && console.log("React Flow: trigger edge changes", S), E == null || E(S);
      }
    },
    addSelectedNodes: (S) => {
      const { multiSelectionActive: E, edgeLookup: k, nodeLookup: w, triggerNodeChanges: N, triggerEdgeChanges: I } = x();
      if (E) {
        const M = S.map((P) => si(P, !0));
        N(M);
        return;
      }
      N(Qi(w, /* @__PURE__ */ new Set([...S]))), I(Qi(k));
    },
    addSelectedEdges: (S) => {
      const { multiSelectionActive: E, edgeLookup: k, nodeLookup: w, triggerNodeChanges: N, triggerEdgeChanges: I } = x();
      if (E) {
        const M = S.map((P) => si(P, !0));
        I(M);
        return;
      }
      I(Qi(k, /* @__PURE__ */ new Set([...S]))), N(Qi(w, /* @__PURE__ */ new Set()));
    },
    unselectNodesAndEdges: ({ nodes: S, edges: E } = {}) => {
      const { edges: k, nodes: w, nodeLookup: N, triggerNodeChanges: I, triggerEdgeChanges: M } = x(), P = S || w, O = E || k, q = [];
      for (const H of P)
        H.selected && q.push(si(H.id, !1));
      const W = [];
      for (const H of O)
        H.selected && W.push(si(H.id, !1));
      I(q), M(W);
    },
    setMinZoom: (S) => {
      const { panZoom: E, maxZoom: k } = x();
      E == null || E.setScaleExtent([S, k]), y({ minZoom: S });
    },
    setMaxZoom: (S) => {
      const { panZoom: E, minZoom: k } = x();
      E == null || E.setScaleExtent([k, S]), y({ maxZoom: S });
    },
    setTranslateExtent: (S) => {
      var E;
      (E = x().panZoom) == null || E.setTranslateExtent(S), y({ translateExtent: S });
    },
    resetSelectedElements: () => {
      const { edges: S, nodes: E, triggerNodeChanges: k, triggerEdgeChanges: w, elementsSelectable: N } = x();
      if (!N)
        return;
      const I = E.reduce((P, O) => O.selected ? [...P, si(O.id, !1)] : P, []), M = S.reduce((P, O) => O.selected ? [...P, si(O.id, !1)] : P, []);
      k(I), w(M);
    },
    setNodeExtent: (S) => {
      const { nodes: E, nodeLookup: k, parentLookup: w, nodeOrigin: N, elevateNodesOnSelect: I, nodeExtent: M, zIndexMode: P } = x();
      S[0][0] === M[0][0] && S[0][1] === M[0][1] && S[1][0] === M[1][0] && S[1][1] === M[1][1] || (vm(E, k, w, {
        nodeOrigin: N,
        nodeExtent: S,
        elevateNodesOnSelect: I,
        checkEquality: !1,
        zIndexMode: P
      }), y({ nodeExtent: S }));
    },
    panBy: (S) => {
      const { transform: E, width: k, height: w, panZoom: N, translateExtent: I } = x();
      return xP({ delta: S, panZoom: N, transform: E, translateExtent: I, width: k, height: w });
    },
    setCenter: async (S, E, k) => {
      const { width: w, height: N, maxZoom: I, panZoom: M } = x();
      if (!M)
        return !1;
      const P = typeof (k == null ? void 0 : k.zoom) < "u" ? k.zoom : I;
      return await M.setViewport({
        x: w / 2 - S * P,
        y: N / 2 - E * P,
        zoom: P
      }, { duration: k == null ? void 0 : k.duration, ease: k == null ? void 0 : k.ease, interpolate: k == null ? void 0 : k.interpolate }), !0;
    },
    cancelConnection: () => {
      y({
        connection: { ...dC }
      });
    },
    updateConnection: (S) => {
      y({ connection: S });
    },
    reset: () => y({ ...K_() })
  };
}, Object.is);
function yN({ initialNodes: e, initialEdges: n, defaultNodes: i, defaultEdges: o, initialWidth: s, initialHeight: u, initialMinZoom: l, initialMaxZoom: c, initialFitViewOptions: d, fitView: h, nodeOrigin: p, nodeExtent: g, zIndexMode: v, children: y }) {
  const [x] = re.useState(() => Vj({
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
    nodeExtent: g,
    zIndexMode: v
  }));
  return C.jsx(rA, { value: x, children: C.jsx(MA, { children: C.jsx(VA, { children: y }) }) });
}
function Uj({ children: e, nodes: n, edges: i, defaultNodes: o, defaultEdges: s, width: u, height: l, fitView: c, fitViewOptions: d, minZoom: h, maxZoom: p, nodeOrigin: g, nodeExtent: v, zIndexMode: y }) {
  return re.useContext(yu) ? C.jsx(C.Fragment, { children: e }) : C.jsx(yN, { initialNodes: n, initialEdges: i, defaultNodes: o, defaultEdges: s, initialWidth: u, initialHeight: l, fitView: c, initialFitViewOptions: d, initialMinZoom: h, initialMaxZoom: p, nodeOrigin: g, nodeExtent: v, zIndexMode: y, children: e });
}
const Gj = {
  width: "100%",
  height: "100%",
  overflow: "hidden",
  position: "relative",
  zIndex: 0
};
function Wj({ nodes: e, edges: n, defaultNodes: i, defaultEdges: o, className: s, nodeTypes: u, edgeTypes: l, onNodeClick: c, onEdgeClick: d, onInit: h, onMove: p, onMoveStart: g, onMoveEnd: v, onConnect: y, onConnectStart: x, onConnectEnd: b, onClickConnectStart: S, onClickConnectEnd: E, onNodeMouseEnter: k, onNodeMouseMove: w, onNodeMouseLeave: N, onNodeContextMenu: I, onNodeDoubleClick: M, onNodeDragStart: P, onNodeDrag: O, onNodeDragStop: q, onNodesDelete: W, onEdgesDelete: H, onDelete: X, onSelectionChange: V, onSelectionDragStart: T, onSelectionDrag: U, onSelectionDragStop: Y, onSelectionContextMenu: Z, onSelectionStart: F, onSelectionEnd: z, onBeforeDelete: B, connectionMode: A, connectionLineType: D = Mr.Bezier, connectionLineStyle: ue, connectionLineComponent: $, connectionLineContainerStyle: Q, deleteKeyCode: J = "Backspace", selectionKeyCode: ne = "Shift", selectionOnDrag: j = !1, selectionMode: te = hs.Full, panActivationKeyCode: de = "Space", multiSelectionKeyCode: se = gs() ? "Meta" : "Control", zoomActivationKeyCode: ve = gs() ? "Meta" : "Control", snapToGrid: ae, snapGrid: ye, onlyRenderVisibleElements: me = !1, selectNodesOnDrag: Me, nodesDraggable: _e, autoPanOnNodeFocus: Ae, nodesConnectable: je, nodesFocusable: He, nodeOrigin: Be = VC, edgesFocusable: qe, edgesReconnectable: Oe, elementsSelectable: at = !0, defaultViewport: Ke = mA, minZoom: ut = 0.5, maxZoom: rt = 2, translateExtent: ge = ds, preventScrolling: Ve = !0, nodeExtent: Qe, defaultMarkerColor: ht = "#b1b1b7", zoomOnScroll: Mt = !0, zoomOnPinch: ot = !0, panOnScroll: lt = !1, panOnScrollSpeed: jr = 0.5, panOnScrollMode: er = ci.Free, zoomOnDoubleClick: tr = !0, panOnDrag: qr = !0, onPaneClick: nr, onPaneMouseEnter: jn, onPaneMouseMove: bn, onPaneMouseLeave: qn, onPaneScroll: rr, onPaneContextMenu: Ln, paneClickDistance: Lr = 1, nodeClickDistance: Tt = 0, children: Or, onReconnect: ir, onReconnectStart: Dr, onReconnectEnd: On, onEdgeContextMenu: zr, onEdgeDoubleClick: sn, onEdgeMouseEnter: $r, onEdgeMouseMove: Dn, onEdgeMouseLeave: an, reconnectRadius: or = 10, onNodesChange: Fr, onEdgesChange: vo, noDragClassName: sr = "nodrag", noWheelClassName: yo = "nowheel", noPanClassName: Kt = "nopan", fitView: Hr, fitViewOptions: Br, connectOnClick: _o, attributionPosition: xi, proOptions: Si, defaultEdgeOptions: Ei, elevateNodesOnSelect: ce = !0, elevateEdgesOnSelect: Ne = !1, disableKeyboardA11y: ze = !1, autoPanOnConnect: Te, autoPanOnNodeDrag: wt, autoPanOnSelection: Ge = !0, autoPanSpeed: xt, connectionRadius: At, isValidConnection: un, onError: Vr, style: bi, id: Ft, nodeDragThreshold: Du, connectionDragThreshold: Ht, viewport: zu, onViewportChange: $u, width: Fu, height: Ci, colorMode: Ni = "light", debug: Ur, onScroll: zn, ariaLabelConfig: Hu, zIndexMode: Ts = "basic", ...wo }, Is) {
  const Gr = Ft || "1", Wr = wA(Ni), Bu = re.useCallback((ki) => {
    ki.currentTarget.scrollTo({ top: 0, left: 0, behavior: "instant" }), zn == null || zn(ki);
  }, [zn]);
  return C.jsx("div", { "data-testid": "rf__wrapper", ...wo, onScroll: Bu, style: { ...bi, ...Gj }, ref: Is, className: ft(["react-flow", s, Wr]), id: Ft, role: "application", children: C.jsxs(Uj, { nodes: e, edges: n, width: Fu, height: Ci, fitView: Hr, fitViewOptions: Br, minZoom: ut, maxZoom: rt, nodeOrigin: Be, nodeExtent: Qe, zIndexMode: Ts, children: [C.jsx(_A, { nodes: e, edges: n, defaultNodes: i, defaultEdges: o, onConnect: y, onConnectStart: x, onConnectEnd: b, onClickConnectStart: S, onClickConnectEnd: E, nodesDraggable: _e, autoPanOnNodeFocus: Ae, nodesConnectable: je, nodesFocusable: He, edgesFocusable: qe, edgesReconnectable: Oe, elementsSelectable: at, elevateNodesOnSelect: ce, elevateEdgesOnSelect: Ne, minZoom: ut, maxZoom: rt, nodeExtent: Qe, onNodesChange: Fr, onEdgesChange: vo, snapToGrid: ae, snapGrid: ye, connectionMode: A, translateExtent: ge, connectOnClick: _o, defaultEdgeOptions: Ei, fitView: Hr, fitViewOptions: Br, onNodesDelete: W, onEdgesDelete: H, onDelete: X, onNodeDragStart: P, onNodeDrag: O, onNodeDragStop: q, onSelectionDrag: U, onSelectionDragStart: T, onSelectionDragStop: Y, onMove: p, onMoveStart: g, onMoveEnd: v, noPanClassName: Kt, nodeOrigin: Be, rfId: Gr, autoPanOnConnect: Te, autoPanOnNodeDrag: wt, autoPanSpeed: xt, onError: Vr, connectionRadius: At, isValidConnection: un, selectNodesOnDrag: Me, nodeDragThreshold: Du, connectionDragThreshold: Ht, onBeforeDelete: B, debug: Ur, ariaLabelConfig: Hu, zIndexMode: Ts }), C.jsx(Hj, { onInit: h, onNodeClick: c, onEdgeClick: d, onNodeMouseEnter: k, onNodeMouseMove: w, onNodeMouseLeave: N, onNodeContextMenu: I, onNodeDoubleClick: M, nodeTypes: u, edgeTypes: l, connectionLineType: D, connectionLineStyle: ue, connectionLineComponent: $, connectionLineContainerStyle: Q, selectionKeyCode: ne, selectionOnDrag: j, selectionMode: te, deleteKeyCode: J, multiSelectionKeyCode: se, panActivationKeyCode: de, zoomActivationKeyCode: ve, onlyRenderVisibleElements: me, defaultViewport: Ke, translateExtent: ge, minZoom: ut, maxZoom: rt, preventScrolling: Ve, zoomOnScroll: Mt, zoomOnPinch: ot, zoomOnDoubleClick: tr, panOnScroll: lt, panOnScrollSpeed: jr, panOnScrollMode: er, panOnDrag: qr, autoPanOnSelection: Ge, onPaneClick: nr, onPaneMouseEnter: jn, onPaneMouseMove: bn, onPaneMouseLeave: qn, onPaneScroll: rr, onPaneContextMenu: Ln, paneClickDistance: Lr, nodeClickDistance: Tt, onSelectionContextMenu: Z, onSelectionStart: F, onSelectionEnd: z, onReconnect: ir, onReconnectStart: Dr, onReconnectEnd: On, onEdgeContextMenu: zr, onEdgeDoubleClick: sn, onEdgeMouseEnter: $r, onEdgeMouseMove: Dn, onEdgeMouseLeave: an, reconnectRadius: or, defaultMarkerColor: ht, noDragClassName: sr, noWheelClassName: yo, noPanClassName: Kt, rfId: Gr, disableKeyboardA11y: ze, nodeExtent: Qe, viewport: zu, onViewportChange: $u, nodesDraggable: _e }), C.jsx(gA, { onSelectionChange: V }), Or, C.jsx(cA, { proOptions: Si, position: xi }), C.jsx(lA, { rfId: Gr, disableKeyboardA11y: ze })] }) });
}
var Yj = GC(Wj);
const Xj = (e) => {
  var n;
  return (n = e.domNode) == null ? void 0 : n.querySelector(".react-flow__edgelabel-renderer");
};
function Kj({ children: e }) {
  const n = Le(Xj);
  return n ? nA.createPortal(e, n) : null;
}
function Qj({ dimensions: e, lineWidth: n, variant: i, className: o }) {
  return C.jsx("path", { strokeWidth: n, d: `M${e[0] / 2} 0 V${e[1]} M0 ${e[1] / 2} H${e[0]}`, className: ft(["react-flow__background-pattern", i, o]) });
}
function Zj({ radius: e, className: n }) {
  return C.jsx("circle", { cx: e, cy: e, r: e, className: ft(["react-flow__background-pattern", "dots", n]) });
}
var Ir;
(function(e) {
  e.Lines = "lines", e.Dots = "dots", e.Cross = "cross";
})(Ir || (Ir = {}));
const Jj = {
  [Ir.Dots]: 1,
  [Ir.Lines]: 1,
  [Ir.Cross]: 6
}, eq = (e) => ({ transform: e.transform, patternId: `pattern-${e.rfId}` });
function _N({
  id: e,
  variant: n = Ir.Dots,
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
  const g = re.useRef(null), { transform: v, patternId: y } = Le(eq, nt), x = o || Jj[n], b = n === Ir.Dots, S = n === Ir.Cross, E = Array.isArray(i) ? i : [i, i], k = [E[0] * v[2] || 1, E[1] * v[2] || 1], w = x * v[2], N = Array.isArray(u) ? u : [u, u], I = S ? [w, w] : k, M = [
    N[0] * v[2] + I[0] / 2,
    N[1] * v[2] + I[1] / 2
  ], P = `${y}${e || ""}`;
  return C.jsxs("svg", { className: ft(["react-flow__background", h]), style: {
    ...d,
    ...wu,
    "--xy-background-color-props": c,
    "--xy-background-pattern-color-props": l
  }, ref: g, "data-testid": "rf__background", children: [C.jsx("pattern", { id: P, x: v[0] % k[0], y: v[1] % k[1], width: k[0], height: k[1], patternUnits: "userSpaceOnUse", patternTransform: `translate(-${M[0]},-${M[1]})`, children: b ? C.jsx(Zj, { radius: w / 2, className: p }) : C.jsx(Qj, { dimensions: I, lineWidth: s, variant: n, className: p }) }), C.jsx("rect", { x: "0", y: "0", width: "100%", height: "100%", fill: `url(#${P})` })] });
}
_N.displayName = "Background";
const tq = re.memo(_N);
function nq() {
  return C.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 32", children: C.jsx("path", { d: "M32 18.133H18.133V32h-4.266V18.133H0v-4.266h13.867V0h4.266v13.867H32z" }) });
}
function rq() {
  return C.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 5", children: C.jsx("path", { d: "M0 0h32v4.2H0z" }) });
}
function iq() {
  return C.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 32 30", children: C.jsx("path", { d: "M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0027.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94c-.531 0-.939-.4-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z" }) });
}
function oq() {
  return C.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 25 32", children: C.jsx("path", { d: "M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0 8 0 4.571 3.429 4.571 7.619v3.048H3.048A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047zm4.724-13.866H7.467V7.619c0-2.59 2.133-4.724 4.723-4.724 2.591 0 4.724 2.133 4.724 4.724v3.048z" }) });
}
function sq() {
  return C.jsx("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 25 32", children: C.jsx("path", { d: "M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0c-4.114 1.828-1.37 2.133.305 2.438 1.676.305 4.42 2.59 4.42 5.181v3.048H3.047A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047z" }) });
}
function Ha({ children: e, className: n, ...i }) {
  return C.jsx("button", { type: "button", className: ft(["react-flow__controls-button", n]), ...i, children: e });
}
const aq = (e) => ({
  isInteractive: e.nodesDraggable || e.nodesConnectable || e.elementsSelectable,
  minZoomReached: e.transform[2] <= e.minZoom,
  maxZoomReached: e.transform[2] >= e.maxZoom,
  ariaLabelConfig: e.ariaLabelConfig
});
function wN({ style: e, showZoom: n = !0, showFitView: i = !0, showInteractive: o = !0, fitViewOptions: s, onZoomIn: u, onZoomOut: l, onFitView: c, onInteractiveChange: d, className: h, children: p, position: g = "bottom-left", orientation: v = "vertical", "aria-label": y }) {
  const x = Xe(), { isInteractive: b, minZoomReached: S, maxZoomReached: E, ariaLabelConfig: k } = Le(aq, nt), { zoomIn: w, zoomOut: N, fitView: I } = _u(), M = () => {
    w(), u == null || u();
  }, P = () => {
    N(), l == null || l();
  }, O = () => {
    I(s), c == null || c();
  }, q = () => {
    x.setState({
      nodesDraggable: !b,
      nodesConnectable: !b,
      elementsSelectable: !b
    }), d == null || d(!b);
  }, W = v === "horizontal" ? "horizontal" : "vertical";
  return C.jsxs(Tr, { className: ft(["react-flow__controls", W, h]), position: g, style: e, "data-testid": "rf__controls", "aria-label": y ?? k["controls.ariaLabel"], children: [n && C.jsxs(C.Fragment, { children: [C.jsx(Ha, { onClick: M, className: "react-flow__controls-zoomin", title: k["controls.zoomIn.ariaLabel"], "aria-label": k["controls.zoomIn.ariaLabel"], disabled: E, children: C.jsx(nq, {}) }), C.jsx(Ha, { onClick: P, className: "react-flow__controls-zoomout", title: k["controls.zoomOut.ariaLabel"], "aria-label": k["controls.zoomOut.ariaLabel"], disabled: S, children: C.jsx(rq, {}) })] }), i && C.jsx(Ha, { className: "react-flow__controls-fitview", onClick: O, title: k["controls.fitView.ariaLabel"], "aria-label": k["controls.fitView.ariaLabel"], children: C.jsx(iq, {}) }), o && C.jsx(Ha, { className: "react-flow__controls-interactive", onClick: q, title: k["controls.interactive.ariaLabel"], "aria-label": k["controls.interactive.ariaLabel"], children: b ? C.jsx(sq, {}) : C.jsx(oq, {}) }), p] });
}
wN.displayName = "Controls";
const uq = re.memo(wN);
function lq({ id: e, x: n, y: i, width: o, height: s, style: u, color: l, strokeColor: c, strokeWidth: d, className: h, borderRadius: p, shapeRendering: g, selected: v, onClick: y }) {
  const { background: x, backgroundColor: b } = u || {}, S = l || x || b;
  return C.jsx("rect", { className: ft(["react-flow__minimap-node", { selected: v }, h]), x: n, y: i, rx: p, ry: p, width: o, height: s, style: {
    fill: S,
    stroke: c,
    strokeWidth: d
  }, shapeRendering: g, onClick: y ? (E) => y(E, e) : void 0 });
}
const cq = re.memo(lq), fq = (e) => e.nodes.map((n) => n.id), Fc = (e) => e instanceof Function ? e : () => e;
function dq({
  nodeStrokeColor: e,
  nodeColor: n,
  nodeClassName: i = "",
  nodeBorderRadius: o = 5,
  nodeStrokeWidth: s,
  /*
   * We need to rename the prop to be `CapitalCase` so that JSX will render it as
   * a component properly.
   */
  nodeComponent: u = cq,
  onClick: l
}) {
  const c = Le(fq, nt), d = Fc(n), h = Fc(e), p = Fc(i), g = typeof window > "u" || window.chrome ? "crispEdges" : "geometricPrecision";
  return C.jsx(C.Fragment, { children: c.map((v) => (
    /*
     * The split of responsibilities between MiniMapNodes and
     * NodeComponentWrapper may appear weird. However, it’s designed to
     * minimize the cost of updates when individual nodes change.
     *
     * For more details, see a similar commit in `NodeRenderer/index.tsx`.
     */
    C.jsx(pq, { id: v, nodeColorFunc: d, nodeStrokeColorFunc: h, nodeClassNameFunc: p, nodeBorderRadius: o, nodeStrokeWidth: s, NodeComponent: u, onClick: l, shapeRendering: g }, v)
  )) });
}
function hq({ id: e, nodeColorFunc: n, nodeStrokeColorFunc: i, nodeClassNameFunc: o, nodeBorderRadius: s, nodeStrokeWidth: u, shapeRendering: l, NodeComponent: c, onClick: d }) {
  const { node: h, x: p, y: g, width: v, height: y } = Le((x) => {
    const b = x.nodeLookup.get(e);
    if (!b)
      return { node: void 0, x: 0, y: 0, width: 0, height: 0 };
    const S = b.internals.userNode, { x: E, y: k } = b.internals.positionAbsolute, { width: w, height: N } = Sn(S);
    return {
      node: S,
      x: E,
      y: k,
      width: w,
      height: N
    };
  }, nt);
  return !h || h.hidden || !_C(h) ? null : C.jsx(c, { x: p, y: g, width: v, height: y, style: h.style, selected: !!h.selected, className: o(h), color: n(h), borderRadius: s, strokeColor: i(h), strokeWidth: u, shapeRendering: l, onClick: d, id: h.id });
}
const pq = re.memo(hq);
var gq = re.memo(dq);
const mq = 200, vq = 150, yq = (e) => !e.hidden, _q = (e) => {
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
    boundingRect: i ? mC(xs(e.nodeLookup, { filter: yq }), n) : n,
    rfId: e.rfId,
    panZoom: e.panZoom,
    translateExtent: e.translateExtent,
    flowWidth: e.width,
    flowHeight: e.height,
    ariaLabelConfig: e.ariaLabelConfig
  };
}, Q_ = (e, n) => e.x === n.x && e.y === n.y && e.width === n.width && e.height === n.height, wq = (e, n) => Q_(e.viewBB, n.viewBB) && Q_(e.boundingRect, n.boundingRect) && e.rfId === n.rfId && e.panZoom === n.panZoom && e.translateExtent === n.translateExtent && e.flowWidth === n.flowWidth && e.flowHeight === n.flowHeight && e.ariaLabelConfig === n.ariaLabelConfig, xq = "react-flow__minimap-desc";
function xN({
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
  maskStrokeWidth: g,
  position: v = "bottom-right",
  onClick: y,
  onNodeClick: x,
  pannable: b = !1,
  zoomable: S = !1,
  ariaLabel: E,
  inversePan: k,
  zoomStep: w = 1,
  offsetScale: N = 5
}) {
  const I = Xe(), M = re.useRef(null), { boundingRect: P, panZoom: O, viewBB: q, rfId: W, translateExtent: H, flowWidth: X, flowHeight: V, ariaLabelConfig: T } = Le(_q, wq), U = (e == null ? void 0 : e.width) ?? mq, Y = (e == null ? void 0 : e.height) ?? vq, Z = P.width / U, F = P.height / Y, z = Math.max(Z, F), B = z * U, A = z * Y, D = N * z, ue = P.x - (B - P.width) / 2 - D, $ = P.y - (A - P.height) / 2 - D, Q = B + D * 2, J = A + D * 2, ne = `${xq}-${W}`, j = re.useRef(0), te = re.useRef();
  j.current = z, re.useEffect(() => {
    const ye = I.getState().panZoom;
    if (M.current && ye)
      return te.current = TP({
        domNode: M.current,
        panZoom: ye,
        getTransform: () => I.getState().transform,
        getViewScale: () => j.current
      }), () => {
        var me;
        (me = te.current) == null || me.destroy();
      };
  }, [O]), re.useEffect(() => {
    var ye;
    (ye = te.current) == null || ye.update({
      translateExtent: H,
      width: X,
      height: V,
      inversePan: k,
      pannable: b,
      zoomStep: w,
      zoomable: S
    });
  }, [b, S, k, w, H, X, V]);
  const de = y ? (ye) => {
    var _e;
    const [me, Me] = ((_e = te.current) == null ? void 0 : _e.pointer(ye)) || [0, 0];
    y(ye, { x: me, y: Me });
  } : void 0, se = re.useCallback((ye, me) => {
    const Me = I.getState().nodeLookup.get(me).internals.userNode;
    x == null || x(ye, Me);
  }, [x]), ve = x ? se : void 0, ae = E ?? T["minimap.ariaLabel"];
  return C.jsx(Tr, { position: v, style: {
    ...e,
    "--xy-minimap-background-color-props": typeof d == "string" ? d : void 0,
    "--xy-minimap-mask-background-color-props": typeof h == "string" ? h : void 0,
    "--xy-minimap-mask-stroke-color-props": typeof p == "string" ? p : void 0,
    "--xy-minimap-mask-stroke-width-props": typeof g == "number" ? g * z : void 0,
    "--xy-minimap-node-background-color-props": typeof o == "string" ? o : void 0,
    "--xy-minimap-node-stroke-color-props": typeof i == "string" ? i : void 0,
    "--xy-minimap-node-stroke-width-props": typeof l == "number" ? l : void 0
  }, className: ft(["react-flow__minimap", n]), "data-testid": "rf__minimap", children: C.jsxs("svg", { width: U, height: Y, viewBox: `${ue} ${$} ${Q} ${J}`, className: "react-flow__minimap-svg", role: "img", "aria-labelledby": ne, ref: M, onClick: de, children: [ae && C.jsx("title", { id: ne, children: ae }), C.jsx(gq, { onClick: ve, nodeColor: o, nodeStrokeColor: i, nodeBorderRadius: u, nodeClassName: s, nodeStrokeWidth: l, nodeComponent: c }), C.jsx("path", { className: "react-flow__minimap-mask", d: `M${ue - D},${$ - D}h${Q + D * 2}v${J + D * 2}h${-Q - D * 2}z
        M${q.x},${q.y}h${q.width}v${q.height}h${-q.width}z`, fillRule: "evenodd", pointerEvents: "none" })] }) });
}
xN.displayName = "MiniMap";
const Sq = re.memo(xN), Eq = (e) => (n) => e ? `${Math.max(1 / n.transform[2], 1)}` : void 0, bq = {
  [lo.Line]: "right",
  [lo.Handle]: "bottom-right"
};
function Cq({ nodeId: e, position: n, variant: i = lo.Handle, className: o, style: s = void 0, children: u, color: l, minWidth: c = 10, minHeight: d = 10, maxWidth: h = Number.MAX_VALUE, maxHeight: p = Number.MAX_VALUE, keepAspectRatio: g = !1, resizeDirection: v, autoScale: y = !0, shouldResize: x, onResizeStart: b, onResize: S, onResizeEnd: E }) {
  const k = QC(), w = typeof e == "string" ? e : k, N = Xe(), I = re.useRef(null), M = i === lo.Handle, P = Le(re.useCallback(Eq(M && y), [M, y]), nt), O = re.useRef(null), q = n ?? bq[i];
  re.useEffect(() => {
    if (!(!I.current || !w))
      return O.current || (O.current = BP({
        domNode: I.current,
        nodeId: w,
        getStoreItems: () => {
          const { nodeLookup: H, transform: X, snapGrid: V, snapToGrid: T, nodeOrigin: U, domNode: Y } = N.getState();
          return {
            nodeLookup: H,
            transform: X,
            snapGrid: V,
            snapToGrid: T,
            nodeOrigin: U,
            paneDomNode: Y
          };
        },
        onChange: (H, X) => {
          const { triggerNodeChanges: V, nodeLookup: T, parentLookup: U, nodeOrigin: Y } = N.getState(), Z = [], F = { x: H.x, y: H.y }, z = T.get(w);
          if (z && z.expandParent && z.parentId) {
            const B = z.origin ?? Y, A = H.width ?? z.measured.width ?? 0, D = H.height ?? z.measured.height ?? 0, ue = {
              id: z.id,
              parentId: z.parentId,
              rect: {
                width: A,
                height: D,
                ...wC({
                  x: H.x ?? z.position.x,
                  y: H.y ?? z.position.y
                }, { width: A, height: D }, z.parentId, T, B)
              }
            }, $ = Hm([ue], T, U, Y);
            Z.push(...$), F.x = H.x ? Math.max(B[0] * A, H.x) : void 0, F.y = H.y ? Math.max(B[1] * D, H.y) : void 0;
          }
          if (F.x !== void 0 && F.y !== void 0) {
            const B = {
              id: w,
              type: "position",
              position: { ...F }
            };
            Z.push(B);
          }
          if (H.width !== void 0 && H.height !== void 0) {
            const A = {
              id: w,
              type: "dimensions",
              resizing: !0,
              setAttributes: v ? v === "horizontal" ? "width" : "height" : !0,
              dimensions: {
                width: H.width,
                height: H.height
              }
            };
            Z.push(A);
          }
          for (const B of X) {
            const A = {
              ...B,
              type: "position"
            };
            Z.push(A);
          }
          V(Z);
        },
        onEnd: ({ width: H, height: X }) => {
          const V = {
            id: w,
            type: "dimensions",
            resizing: !1,
            dimensions: {
              width: H,
              height: X
            }
          };
          N.getState().triggerNodeChanges([V]);
        }
      })), O.current.update({
        controlPosition: q,
        boundaries: {
          minWidth: c,
          minHeight: d,
          maxWidth: h,
          maxHeight: p
        },
        keepAspectRatio: g,
        resizeDirection: v,
        onResizeStart: b,
        onResize: S,
        onResizeEnd: E,
        shouldResize: x
      }), () => {
        var H;
        (H = O.current) == null || H.destroy();
      };
  }, [
    q,
    c,
    d,
    h,
    p,
    g,
    b,
    S,
    E,
    x
  ]);
  const W = q.split("-");
  return C.jsx("div", { className: ft(["react-flow__resize-control", "nodrag", ...W, i, o]), ref: I, style: {
    ...s,
    scale: P,
    ...l && { [M ? "backgroundColor" : "borderColor"]: l }
  }, children: u });
}
re.memo(Cq);
function Vm(e) {
  throw new Error('Could not dynamically require "' + e + '". Please configure the dynamicRequireTargets or/and ignoreDynamicRequires option of @rollup/plugin-commonjs appropriately for this require call to work.');
}
var Hc, Z_;
function Nq() {
  if (Z_) return Hc;
  Z_ = 1;
  function e() {
    this.__data__ = [], this.size = 0;
  }
  return Hc = e, Hc;
}
var Bc, J_;
function fo() {
  if (J_) return Bc;
  J_ = 1;
  function e(n, i) {
    return n === i || n !== n && i !== i;
  }
  return Bc = e, Bc;
}
var Vc, e1;
function xu() {
  if (e1) return Vc;
  e1 = 1;
  var e = fo();
  function n(i, o) {
    for (var s = i.length; s--; )
      if (e(i[s][0], o))
        return s;
    return -1;
  }
  return Vc = n, Vc;
}
var Uc, t1;
function kq() {
  if (t1) return Uc;
  t1 = 1;
  var e = xu(), n = Array.prototype, i = n.splice;
  function o(s) {
    var u = this.__data__, l = e(u, s);
    if (l < 0)
      return !1;
    var c = u.length - 1;
    return l == c ? u.pop() : i.call(u, l, 1), --this.size, !0;
  }
  return Uc = o, Uc;
}
var Gc, n1;
function Rq() {
  if (n1) return Gc;
  n1 = 1;
  var e = xu();
  function n(i) {
    var o = this.__data__, s = e(o, i);
    return s < 0 ? void 0 : o[s][1];
  }
  return Gc = n, Gc;
}
var Wc, r1;
function Mq() {
  if (r1) return Wc;
  r1 = 1;
  var e = xu();
  function n(i) {
    return e(this.__data__, i) > -1;
  }
  return Wc = n, Wc;
}
var Yc, i1;
function Tq() {
  if (i1) return Yc;
  i1 = 1;
  var e = xu();
  function n(i, o) {
    var s = this.__data__, u = e(s, i);
    return u < 0 ? (++this.size, s.push([i, o])) : s[u][1] = o, this;
  }
  return Yc = n, Yc;
}
var Xc, o1;
function Su() {
  if (o1) return Xc;
  o1 = 1;
  var e = Nq(), n = kq(), i = Rq(), o = Mq(), s = Tq();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, Xc = u, Xc;
}
var Kc, s1;
function Iq() {
  if (s1) return Kc;
  s1 = 1;
  var e = Su();
  function n() {
    this.__data__ = new e(), this.size = 0;
  }
  return Kc = n, Kc;
}
var Qc, a1;
function Pq() {
  if (a1) return Qc;
  a1 = 1;
  function e(n) {
    var i = this.__data__, o = i.delete(n);
    return this.size = i.size, o;
  }
  return Qc = e, Qc;
}
var Zc, u1;
function Aq() {
  if (u1) return Zc;
  u1 = 1;
  function e(n) {
    return this.__data__.get(n);
  }
  return Zc = e, Zc;
}
var Jc, l1;
function jq() {
  if (l1) return Jc;
  l1 = 1;
  function e(n) {
    return this.__data__.has(n);
  }
  return Jc = e, Jc;
}
var ef, c1;
function SN() {
  if (c1) return ef;
  c1 = 1;
  var e = typeof Pa == "object" && Pa && Pa.Object === Object && Pa;
  return ef = e, ef;
}
var tf, f1;
function En() {
  if (f1) return tf;
  f1 = 1;
  var e = SN(), n = typeof self == "object" && self && self.Object === Object && self, i = e || n || Function("return this")();
  return tf = i, tf;
}
var nf, d1;
function ho() {
  if (d1) return nf;
  d1 = 1;
  var e = En(), n = e.Symbol;
  return nf = n, nf;
}
var rf, h1;
function qq() {
  if (h1) return rf;
  h1 = 1;
  var e = ho(), n = Object.prototype, i = n.hasOwnProperty, o = n.toString, s = e ? e.toStringTag : void 0;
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
  return rf = u, rf;
}
var of, p1;
function Lq() {
  if (p1) return of;
  p1 = 1;
  var e = Object.prototype, n = e.toString;
  function i(o) {
    return n.call(o);
  }
  return of = i, of;
}
var sf, g1;
function vi() {
  if (g1) return sf;
  g1 = 1;
  var e = ho(), n = qq(), i = Lq(), o = "[object Null]", s = "[object Undefined]", u = e ? e.toStringTag : void 0;
  function l(c) {
    return c == null ? c === void 0 ? s : o : u && u in Object(c) ? n(c) : i(c);
  }
  return sf = l, sf;
}
var af, m1;
function rn() {
  if (m1) return af;
  m1 = 1;
  function e(n) {
    var i = typeof n;
    return n != null && (i == "object" || i == "function");
  }
  return af = e, af;
}
var uf, v1;
function Cs() {
  if (v1) return uf;
  v1 = 1;
  var e = vi(), n = rn(), i = "[object AsyncFunction]", o = "[object Function]", s = "[object GeneratorFunction]", u = "[object Proxy]";
  function l(c) {
    if (!n(c))
      return !1;
    var d = e(c);
    return d == o || d == s || d == i || d == u;
  }
  return uf = l, uf;
}
var lf, y1;
function Oq() {
  if (y1) return lf;
  y1 = 1;
  var e = En(), n = e["__core-js_shared__"];
  return lf = n, lf;
}
var cf, _1;
function Dq() {
  if (_1) return cf;
  _1 = 1;
  var e = Oq(), n = (function() {
    var o = /[^.]+$/.exec(e && e.keys && e.keys.IE_PROTO || "");
    return o ? "Symbol(src)_1." + o : "";
  })();
  function i(o) {
    return !!n && n in o;
  }
  return cf = i, cf;
}
var ff, w1;
function EN() {
  if (w1) return ff;
  w1 = 1;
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
  return ff = i, ff;
}
var df, x1;
function zq() {
  if (x1) return df;
  x1 = 1;
  var e = Cs(), n = Dq(), i = rn(), o = EN(), s = /[\\^$.*+?()[\]{}|]/g, u = /^\[object .+?Constructor\]$/, l = Function.prototype, c = Object.prototype, d = l.toString, h = c.hasOwnProperty, p = RegExp(
    "^" + d.call(h).replace(s, "\\$&").replace(/hasOwnProperty|(function).*?(?=\\\()| for .+?(?=\\\])/g, "$1.*?") + "$"
  );
  function g(v) {
    if (!i(v) || n(v))
      return !1;
    var y = e(v) ? p : u;
    return y.test(o(v));
  }
  return df = g, df;
}
var hf, S1;
function $q() {
  if (S1) return hf;
  S1 = 1;
  function e(n, i) {
    return n == null ? void 0 : n[i];
  }
  return hf = e, hf;
}
var pf, E1;
function yi() {
  if (E1) return pf;
  E1 = 1;
  var e = zq(), n = $q();
  function i(o, s) {
    var u = n(o, s);
    return e(u) ? u : void 0;
  }
  return pf = i, pf;
}
var gf, b1;
function Um() {
  if (b1) return gf;
  b1 = 1;
  var e = yi(), n = En(), i = e(n, "Map");
  return gf = i, gf;
}
var mf, C1;
function Eu() {
  if (C1) return mf;
  C1 = 1;
  var e = yi(), n = e(Object, "create");
  return mf = n, mf;
}
var vf, N1;
function Fq() {
  if (N1) return vf;
  N1 = 1;
  var e = Eu();
  function n() {
    this.__data__ = e ? e(null) : {}, this.size = 0;
  }
  return vf = n, vf;
}
var yf, k1;
function Hq() {
  if (k1) return yf;
  k1 = 1;
  function e(n) {
    var i = this.has(n) && delete this.__data__[n];
    return this.size -= i ? 1 : 0, i;
  }
  return yf = e, yf;
}
var _f, R1;
function Bq() {
  if (R1) return _f;
  R1 = 1;
  var e = Eu(), n = "__lodash_hash_undefined__", i = Object.prototype, o = i.hasOwnProperty;
  function s(u) {
    var l = this.__data__;
    if (e) {
      var c = l[u];
      return c === n ? void 0 : c;
    }
    return o.call(l, u) ? l[u] : void 0;
  }
  return _f = s, _f;
}
var wf, M1;
function Vq() {
  if (M1) return wf;
  M1 = 1;
  var e = Eu(), n = Object.prototype, i = n.hasOwnProperty;
  function o(s) {
    var u = this.__data__;
    return e ? u[s] !== void 0 : i.call(u, s);
  }
  return wf = o, wf;
}
var xf, T1;
function Uq() {
  if (T1) return xf;
  T1 = 1;
  var e = Eu(), n = "__lodash_hash_undefined__";
  function i(o, s) {
    var u = this.__data__;
    return this.size += this.has(o) ? 0 : 1, u[o] = e && s === void 0 ? n : s, this;
  }
  return xf = i, xf;
}
var Sf, I1;
function Gq() {
  if (I1) return Sf;
  I1 = 1;
  var e = Fq(), n = Hq(), i = Bq(), o = Vq(), s = Uq();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, Sf = u, Sf;
}
var Ef, P1;
function Wq() {
  if (P1) return Ef;
  P1 = 1;
  var e = Gq(), n = Su(), i = Um();
  function o() {
    this.size = 0, this.__data__ = {
      hash: new e(),
      map: new (i || n)(),
      string: new e()
    };
  }
  return Ef = o, Ef;
}
var bf, A1;
function Yq() {
  if (A1) return bf;
  A1 = 1;
  function e(n) {
    var i = typeof n;
    return i == "string" || i == "number" || i == "symbol" || i == "boolean" ? n !== "__proto__" : n === null;
  }
  return bf = e, bf;
}
var Cf, j1;
function bu() {
  if (j1) return Cf;
  j1 = 1;
  var e = Yq();
  function n(i, o) {
    var s = i.__data__;
    return e(o) ? s[typeof o == "string" ? "string" : "hash"] : s.map;
  }
  return Cf = n, Cf;
}
var Nf, q1;
function Xq() {
  if (q1) return Nf;
  q1 = 1;
  var e = bu();
  function n(i) {
    var o = e(this, i).delete(i);
    return this.size -= o ? 1 : 0, o;
  }
  return Nf = n, Nf;
}
var kf, L1;
function Kq() {
  if (L1) return kf;
  L1 = 1;
  var e = bu();
  function n(i) {
    return e(this, i).get(i);
  }
  return kf = n, kf;
}
var Rf, O1;
function Qq() {
  if (O1) return Rf;
  O1 = 1;
  var e = bu();
  function n(i) {
    return e(this, i).has(i);
  }
  return Rf = n, Rf;
}
var Mf, D1;
function Zq() {
  if (D1) return Mf;
  D1 = 1;
  var e = bu();
  function n(i, o) {
    var s = e(this, i), u = s.size;
    return s.set(i, o), this.size += s.size == u ? 0 : 1, this;
  }
  return Mf = n, Mf;
}
var Tf, z1;
function Gm() {
  if (z1) return Tf;
  z1 = 1;
  var e = Wq(), n = Xq(), i = Kq(), o = Qq(), s = Zq();
  function u(l) {
    var c = -1, d = l == null ? 0 : l.length;
    for (this.clear(); ++c < d; ) {
      var h = l[c];
      this.set(h[0], h[1]);
    }
  }
  return u.prototype.clear = e, u.prototype.delete = n, u.prototype.get = i, u.prototype.has = o, u.prototype.set = s, Tf = u, Tf;
}
var If, $1;
function Jq() {
  if ($1) return If;
  $1 = 1;
  var e = Su(), n = Um(), i = Gm(), o = 200;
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
  return If = s, If;
}
var Pf, F1;
function Cu() {
  if (F1) return Pf;
  F1 = 1;
  var e = Su(), n = Iq(), i = Pq(), o = Aq(), s = jq(), u = Jq();
  function l(c) {
    var d = this.__data__ = new e(c);
    this.size = d.size;
  }
  return l.prototype.clear = n, l.prototype.delete = i, l.prototype.get = o, l.prototype.has = s, l.prototype.set = u, Pf = l, Pf;
}
var Af, H1;
function Wm() {
  if (H1) return Af;
  H1 = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length; ++o < s && i(n[o], o, n) !== !1; )
      ;
    return n;
  }
  return Af = e, Af;
}
var jf, B1;
function bN() {
  if (B1) return jf;
  B1 = 1;
  var e = yi(), n = (function() {
    try {
      var i = e(Object, "defineProperty");
      return i({}, "", {}), i;
    } catch {
    }
  })();
  return jf = n, jf;
}
var qf, V1;
function Nu() {
  if (V1) return qf;
  V1 = 1;
  var e = bN();
  function n(i, o, s) {
    o == "__proto__" && e ? e(i, o, {
      configurable: !0,
      enumerable: !0,
      value: s,
      writable: !0
    }) : i[o] = s;
  }
  return qf = n, qf;
}
var Lf, U1;
function ku() {
  if (U1) return Lf;
  U1 = 1;
  var e = Nu(), n = fo(), i = Object.prototype, o = i.hasOwnProperty;
  function s(u, l, c) {
    var d = u[l];
    (!(o.call(u, l) && n(d, c)) || c === void 0 && !(l in u)) && e(u, l, c);
  }
  return Lf = s, Lf;
}
var Of, G1;
function Ns() {
  if (G1) return Of;
  G1 = 1;
  var e = ku(), n = Nu();
  function i(o, s, u, l) {
    var c = !u;
    u || (u = {});
    for (var d = -1, h = s.length; ++d < h; ) {
      var p = s[d], g = l ? l(u[p], o[p], p, u, o) : void 0;
      g === void 0 && (g = o[p]), c ? n(u, p, g) : e(u, p, g);
    }
    return u;
  }
  return Of = i, Of;
}
var Df, W1;
function eL() {
  if (W1) return Df;
  W1 = 1;
  function e(n, i) {
    for (var o = -1, s = Array(n); ++o < n; )
      s[o] = i(o);
    return s;
  }
  return Df = e, Df;
}
var zf, Y1;
function An() {
  if (Y1) return zf;
  Y1 = 1;
  function e(n) {
    return n != null && typeof n == "object";
  }
  return zf = e, zf;
}
var $f, X1;
function tL() {
  if (X1) return $f;
  X1 = 1;
  var e = vi(), n = An(), i = "[object Arguments]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return $f = o, $f;
}
var Ff, K1;
function ks() {
  if (K1) return Ff;
  K1 = 1;
  var e = tL(), n = An(), i = Object.prototype, o = i.hasOwnProperty, s = i.propertyIsEnumerable, u = e(/* @__PURE__ */ (function() {
    return arguments;
  })()) ? e : function(l) {
    return n(l) && o.call(l, "callee") && !s.call(l, "callee");
  };
  return Ff = u, Ff;
}
var Hf, Q1;
function dt() {
  if (Q1) return Hf;
  Q1 = 1;
  var e = Array.isArray;
  return Hf = e, Hf;
}
var rs = { exports: {} }, Bf, Z1;
function nL() {
  if (Z1) return Bf;
  Z1 = 1;
  function e() {
    return !1;
  }
  return Bf = e, Bf;
}
rs.exports;
var J1;
function po() {
  return J1 || (J1 = 1, (function(e, n) {
    var i = En(), o = nL(), s = n && !n.nodeType && n, u = s && !0 && e && !e.nodeType && e, l = u && u.exports === s, c = l ? i.Buffer : void 0, d = c ? c.isBuffer : void 0, h = d || o;
    e.exports = h;
  })(rs, rs.exports)), rs.exports;
}
var Vf, ew;
function Ru() {
  if (ew) return Vf;
  ew = 1;
  var e = 9007199254740991, n = /^(?:0|[1-9]\d*)$/;
  function i(o, s) {
    var u = typeof o;
    return s = s ?? e, !!s && (u == "number" || u != "symbol" && n.test(o)) && o > -1 && o % 1 == 0 && o < s;
  }
  return Vf = i, Vf;
}
var Uf, tw;
function Ym() {
  if (tw) return Uf;
  tw = 1;
  var e = 9007199254740991;
  function n(i) {
    return typeof i == "number" && i > -1 && i % 1 == 0 && i <= e;
  }
  return Uf = n, Uf;
}
var Gf, nw;
function rL() {
  if (nw) return Gf;
  nw = 1;
  var e = vi(), n = Ym(), i = An(), o = "[object Arguments]", s = "[object Array]", u = "[object Boolean]", l = "[object Date]", c = "[object Error]", d = "[object Function]", h = "[object Map]", p = "[object Number]", g = "[object Object]", v = "[object RegExp]", y = "[object Set]", x = "[object String]", b = "[object WeakMap]", S = "[object ArrayBuffer]", E = "[object DataView]", k = "[object Float32Array]", w = "[object Float64Array]", N = "[object Int8Array]", I = "[object Int16Array]", M = "[object Int32Array]", P = "[object Uint8Array]", O = "[object Uint8ClampedArray]", q = "[object Uint16Array]", W = "[object Uint32Array]", H = {};
  H[k] = H[w] = H[N] = H[I] = H[M] = H[P] = H[O] = H[q] = H[W] = !0, H[o] = H[s] = H[S] = H[u] = H[E] = H[l] = H[c] = H[d] = H[h] = H[p] = H[g] = H[v] = H[y] = H[x] = H[b] = !1;
  function X(V) {
    return i(V) && n(V.length) && !!H[e(V)];
  }
  return Gf = X, Gf;
}
var Wf, rw;
function Mu() {
  if (rw) return Wf;
  rw = 1;
  function e(n) {
    return function(i) {
      return n(i);
    };
  }
  return Wf = e, Wf;
}
var is = { exports: {} };
is.exports;
var iw;
function Xm() {
  return iw || (iw = 1, (function(e, n) {
    var i = SN(), o = n && !n.nodeType && n, s = o && !0 && e && !e.nodeType && e, u = s && s.exports === o, l = u && i.process, c = (function() {
      try {
        var d = s && s.require && s.require("util").types;
        return d || l && l.binding && l.binding("util");
      } catch {
      }
    })();
    e.exports = c;
  })(is, is.exports)), is.exports;
}
var Yf, ow;
function Rs() {
  if (ow) return Yf;
  ow = 1;
  var e = rL(), n = Mu(), i = Xm(), o = i && i.isTypedArray, s = o ? n(o) : e;
  return Yf = s, Yf;
}
var Xf, sw;
function CN() {
  if (sw) return Xf;
  sw = 1;
  var e = eL(), n = ks(), i = dt(), o = po(), s = Ru(), u = Rs(), l = Object.prototype, c = l.hasOwnProperty;
  function d(h, p) {
    var g = i(h), v = !g && n(h), y = !g && !v && o(h), x = !g && !v && !y && u(h), b = g || v || y || x, S = b ? e(h.length, String) : [], E = S.length;
    for (var k in h)
      (p || c.call(h, k)) && !(b && // Safari 9 has enumerable `arguments.length` in strict mode.
      (k == "length" || // Node.js 0.10 has enumerable non-index properties on buffers.
      y && (k == "offset" || k == "parent") || // PhantomJS 2 has enumerable non-index properties on typed arrays.
      x && (k == "buffer" || k == "byteLength" || k == "byteOffset") || // Skip index properties.
      s(k, E))) && S.push(k);
    return S;
  }
  return Xf = d, Xf;
}
var Kf, aw;
function Tu() {
  if (aw) return Kf;
  aw = 1;
  var e = Object.prototype;
  function n(i) {
    var o = i && i.constructor, s = typeof o == "function" && o.prototype || e;
    return i === s;
  }
  return Kf = n, Kf;
}
var Qf, uw;
function NN() {
  if (uw) return Qf;
  uw = 1;
  function e(n, i) {
    return function(o) {
      return n(i(o));
    };
  }
  return Qf = e, Qf;
}
var Zf, lw;
function iL() {
  if (lw) return Zf;
  lw = 1;
  var e = NN(), n = e(Object.keys, Object);
  return Zf = n, Zf;
}
var Jf, cw;
function Km() {
  if (cw) return Jf;
  cw = 1;
  var e = Tu(), n = iL(), i = Object.prototype, o = i.hasOwnProperty;
  function s(u) {
    if (!e(u))
      return n(u);
    var l = [];
    for (var c in Object(u))
      o.call(u, c) && c != "constructor" && l.push(c);
    return l;
  }
  return Jf = s, Jf;
}
var ed, fw;
function Zn() {
  if (fw) return ed;
  fw = 1;
  var e = Cs(), n = Ym();
  function i(o) {
    return o != null && n(o.length) && !e(o);
  }
  return ed = i, ed;
}
var td, dw;
function Ar() {
  if (dw) return td;
  dw = 1;
  var e = CN(), n = Km(), i = Zn();
  function o(s) {
    return i(s) ? e(s) : n(s);
  }
  return td = o, td;
}
var nd, hw;
function oL() {
  if (hw) return nd;
  hw = 1;
  var e = Ns(), n = Ar();
  function i(o, s) {
    return o && e(s, n(s), o);
  }
  return nd = i, nd;
}
var rd, pw;
function sL() {
  if (pw) return rd;
  pw = 1;
  function e(n) {
    var i = [];
    if (n != null)
      for (var o in Object(n))
        i.push(o);
    return i;
  }
  return rd = e, rd;
}
var id, gw;
function aL() {
  if (gw) return id;
  gw = 1;
  var e = rn(), n = Tu(), i = sL(), o = Object.prototype, s = o.hasOwnProperty;
  function u(l) {
    if (!e(l))
      return i(l);
    var c = n(l), d = [];
    for (var h in l)
      h == "constructor" && (c || !s.call(l, h)) || d.push(h);
    return d;
  }
  return id = u, id;
}
var od, mw;
function _i() {
  if (mw) return od;
  mw = 1;
  var e = CN(), n = aL(), i = Zn();
  function o(s) {
    return i(s) ? e(s, !0) : n(s);
  }
  return od = o, od;
}
var sd, vw;
function uL() {
  if (vw) return sd;
  vw = 1;
  var e = Ns(), n = _i();
  function i(o, s) {
    return o && e(s, n(s), o);
  }
  return sd = i, sd;
}
var os = { exports: {} };
os.exports;
var yw;
function kN() {
  return yw || (yw = 1, (function(e, n) {
    var i = En(), o = n && !n.nodeType && n, s = o && !0 && e && !e.nodeType && e, u = s && s.exports === o, l = u ? i.Buffer : void 0, c = l ? l.allocUnsafe : void 0;
    function d(h, p) {
      if (p)
        return h.slice();
      var g = h.length, v = c ? c(g) : new h.constructor(g);
      return h.copy(v), v;
    }
    e.exports = d;
  })(os, os.exports)), os.exports;
}
var ad, _w;
function RN() {
  if (_w) return ad;
  _w = 1;
  function e(n, i) {
    var o = -1, s = n.length;
    for (i || (i = Array(s)); ++o < s; )
      i[o] = n[o];
    return i;
  }
  return ad = e, ad;
}
var ud, ww;
function MN() {
  if (ww) return ud;
  ww = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length, u = 0, l = []; ++o < s; ) {
      var c = n[o];
      i(c, o, n) && (l[u++] = c);
    }
    return l;
  }
  return ud = e, ud;
}
var ld, xw;
function TN() {
  if (xw) return ld;
  xw = 1;
  function e() {
    return [];
  }
  return ld = e, ld;
}
var cd, Sw;
function Qm() {
  if (Sw) return cd;
  Sw = 1;
  var e = MN(), n = TN(), i = Object.prototype, o = i.propertyIsEnumerable, s = Object.getOwnPropertySymbols, u = s ? function(l) {
    return l == null ? [] : (l = Object(l), e(s(l), function(c) {
      return o.call(l, c);
    }));
  } : n;
  return cd = u, cd;
}
var fd, Ew;
function lL() {
  if (Ew) return fd;
  Ew = 1;
  var e = Ns(), n = Qm();
  function i(o, s) {
    return e(o, n(o), s);
  }
  return fd = i, fd;
}
var dd, bw;
function Zm() {
  if (bw) return dd;
  bw = 1;
  function e(n, i) {
    for (var o = -1, s = i.length, u = n.length; ++o < s; )
      n[u + o] = i[o];
    return n;
  }
  return dd = e, dd;
}
var hd, Cw;
function Iu() {
  if (Cw) return hd;
  Cw = 1;
  var e = NN(), n = e(Object.getPrototypeOf, Object);
  return hd = n, hd;
}
var pd, Nw;
function IN() {
  if (Nw) return pd;
  Nw = 1;
  var e = Zm(), n = Iu(), i = Qm(), o = TN(), s = Object.getOwnPropertySymbols, u = s ? function(l) {
    for (var c = []; l; )
      e(c, i(l)), l = n(l);
    return c;
  } : o;
  return pd = u, pd;
}
var gd, kw;
function cL() {
  if (kw) return gd;
  kw = 1;
  var e = Ns(), n = IN();
  function i(o, s) {
    return e(o, n(o), s);
  }
  return gd = i, gd;
}
var md, Rw;
function PN() {
  if (Rw) return md;
  Rw = 1;
  var e = Zm(), n = dt();
  function i(o, s, u) {
    var l = s(o);
    return n(o) ? l : e(l, u(o));
  }
  return md = i, md;
}
var vd, Mw;
function AN() {
  if (Mw) return vd;
  Mw = 1;
  var e = PN(), n = Qm(), i = Ar();
  function o(s) {
    return e(s, i, n);
  }
  return vd = o, vd;
}
var yd, Tw;
function fL() {
  if (Tw) return yd;
  Tw = 1;
  var e = PN(), n = IN(), i = _i();
  function o(s) {
    return e(s, i, n);
  }
  return yd = o, yd;
}
var _d, Iw;
function dL() {
  if (Iw) return _d;
  Iw = 1;
  var e = yi(), n = En(), i = e(n, "DataView");
  return _d = i, _d;
}
var wd, Pw;
function hL() {
  if (Pw) return wd;
  Pw = 1;
  var e = yi(), n = En(), i = e(n, "Promise");
  return wd = i, wd;
}
var xd, Aw;
function jN() {
  if (Aw) return xd;
  Aw = 1;
  var e = yi(), n = En(), i = e(n, "Set");
  return xd = i, xd;
}
var Sd, jw;
function pL() {
  if (jw) return Sd;
  jw = 1;
  var e = yi(), n = En(), i = e(n, "WeakMap");
  return Sd = i, Sd;
}
var Ed, qw;
function go() {
  if (qw) return Ed;
  qw = 1;
  var e = dL(), n = Um(), i = hL(), o = jN(), s = pL(), u = vi(), l = EN(), c = "[object Map]", d = "[object Object]", h = "[object Promise]", p = "[object Set]", g = "[object WeakMap]", v = "[object DataView]", y = l(e), x = l(n), b = l(i), S = l(o), E = l(s), k = u;
  return (e && k(new e(new ArrayBuffer(1))) != v || n && k(new n()) != c || i && k(i.resolve()) != h || o && k(new o()) != p || s && k(new s()) != g) && (k = function(w) {
    var N = u(w), I = N == d ? w.constructor : void 0, M = I ? l(I) : "";
    if (M)
      switch (M) {
        case y:
          return v;
        case x:
          return c;
        case b:
          return h;
        case S:
          return p;
        case E:
          return g;
      }
    return N;
  }), Ed = k, Ed;
}
var bd, Lw;
function gL() {
  if (Lw) return bd;
  Lw = 1;
  var e = Object.prototype, n = e.hasOwnProperty;
  function i(o) {
    var s = o.length, u = new o.constructor(s);
    return s && typeof o[0] == "string" && n.call(o, "index") && (u.index = o.index, u.input = o.input), u;
  }
  return bd = i, bd;
}
var Cd, Ow;
function qN() {
  if (Ow) return Cd;
  Ow = 1;
  var e = En(), n = e.Uint8Array;
  return Cd = n, Cd;
}
var Nd, Dw;
function Jm() {
  if (Dw) return Nd;
  Dw = 1;
  var e = qN();
  function n(i) {
    var o = new i.constructor(i.byteLength);
    return new e(o).set(new e(i)), o;
  }
  return Nd = n, Nd;
}
var kd, zw;
function mL() {
  if (zw) return kd;
  zw = 1;
  var e = Jm();
  function n(i, o) {
    var s = o ? e(i.buffer) : i.buffer;
    return new i.constructor(s, i.byteOffset, i.byteLength);
  }
  return kd = n, kd;
}
var Rd, $w;
function vL() {
  if ($w) return Rd;
  $w = 1;
  var e = /\w*$/;
  function n(i) {
    var o = new i.constructor(i.source, e.exec(i));
    return o.lastIndex = i.lastIndex, o;
  }
  return Rd = n, Rd;
}
var Md, Fw;
function yL() {
  if (Fw) return Md;
  Fw = 1;
  var e = ho(), n = e ? e.prototype : void 0, i = n ? n.valueOf : void 0;
  function o(s) {
    return i ? Object(i.call(s)) : {};
  }
  return Md = o, Md;
}
var Td, Hw;
function LN() {
  if (Hw) return Td;
  Hw = 1;
  var e = Jm();
  function n(i, o) {
    var s = o ? e(i.buffer) : i.buffer;
    return new i.constructor(s, i.byteOffset, i.length);
  }
  return Td = n, Td;
}
var Id, Bw;
function _L() {
  if (Bw) return Id;
  Bw = 1;
  var e = Jm(), n = mL(), i = vL(), o = yL(), s = LN(), u = "[object Boolean]", l = "[object Date]", c = "[object Map]", d = "[object Number]", h = "[object RegExp]", p = "[object Set]", g = "[object String]", v = "[object Symbol]", y = "[object ArrayBuffer]", x = "[object DataView]", b = "[object Float32Array]", S = "[object Float64Array]", E = "[object Int8Array]", k = "[object Int16Array]", w = "[object Int32Array]", N = "[object Uint8Array]", I = "[object Uint8ClampedArray]", M = "[object Uint16Array]", P = "[object Uint32Array]";
  function O(q, W, H) {
    var X = q.constructor;
    switch (W) {
      case y:
        return e(q);
      case u:
      case l:
        return new X(+q);
      case x:
        return n(q, H);
      case b:
      case S:
      case E:
      case k:
      case w:
      case N:
      case I:
      case M:
      case P:
        return s(q, H);
      case c:
        return new X();
      case d:
      case g:
        return new X(q);
      case h:
        return i(q);
      case p:
        return new X();
      case v:
        return o(q);
    }
  }
  return Id = O, Id;
}
var Pd, Vw;
function ON() {
  if (Vw) return Pd;
  Vw = 1;
  var e = rn(), n = Object.create, i = /* @__PURE__ */ (function() {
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
  return Pd = i, Pd;
}
var Ad, Uw;
function DN() {
  if (Uw) return Ad;
  Uw = 1;
  var e = ON(), n = Iu(), i = Tu();
  function o(s) {
    return typeof s.constructor == "function" && !i(s) ? e(n(s)) : {};
  }
  return Ad = o, Ad;
}
var jd, Gw;
function wL() {
  if (Gw) return jd;
  Gw = 1;
  var e = go(), n = An(), i = "[object Map]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return jd = o, jd;
}
var qd, Ww;
function xL() {
  if (Ww) return qd;
  Ww = 1;
  var e = wL(), n = Mu(), i = Xm(), o = i && i.isMap, s = o ? n(o) : e;
  return qd = s, qd;
}
var Ld, Yw;
function SL() {
  if (Yw) return Ld;
  Yw = 1;
  var e = go(), n = An(), i = "[object Set]";
  function o(s) {
    return n(s) && e(s) == i;
  }
  return Ld = o, Ld;
}
var Od, Xw;
function EL() {
  if (Xw) return Od;
  Xw = 1;
  var e = SL(), n = Mu(), i = Xm(), o = i && i.isSet, s = o ? n(o) : e;
  return Od = s, Od;
}
var Dd, Kw;
function zN() {
  if (Kw) return Dd;
  Kw = 1;
  var e = Cu(), n = Wm(), i = ku(), o = oL(), s = uL(), u = kN(), l = RN(), c = lL(), d = cL(), h = AN(), p = fL(), g = go(), v = gL(), y = _L(), x = DN(), b = dt(), S = po(), E = xL(), k = rn(), w = EL(), N = Ar(), I = _i(), M = 1, P = 2, O = 4, q = "[object Arguments]", W = "[object Array]", H = "[object Boolean]", X = "[object Date]", V = "[object Error]", T = "[object Function]", U = "[object GeneratorFunction]", Y = "[object Map]", Z = "[object Number]", F = "[object Object]", z = "[object RegExp]", B = "[object Set]", A = "[object String]", D = "[object Symbol]", ue = "[object WeakMap]", $ = "[object ArrayBuffer]", Q = "[object DataView]", J = "[object Float32Array]", ne = "[object Float64Array]", j = "[object Int8Array]", te = "[object Int16Array]", de = "[object Int32Array]", se = "[object Uint8Array]", ve = "[object Uint8ClampedArray]", ae = "[object Uint16Array]", ye = "[object Uint32Array]", me = {};
  me[q] = me[W] = me[$] = me[Q] = me[H] = me[X] = me[J] = me[ne] = me[j] = me[te] = me[de] = me[Y] = me[Z] = me[F] = me[z] = me[B] = me[A] = me[D] = me[se] = me[ve] = me[ae] = me[ye] = !0, me[V] = me[T] = me[ue] = !1;
  function Me(_e, Ae, je, He, Be, qe) {
    var Oe, at = Ae & M, Ke = Ae & P, ut = Ae & O;
    if (je && (Oe = Be ? je(_e, He, Be, qe) : je(_e)), Oe !== void 0)
      return Oe;
    if (!k(_e))
      return _e;
    var rt = b(_e);
    if (rt) {
      if (Oe = v(_e), !at)
        return l(_e, Oe);
    } else {
      var ge = g(_e), Ve = ge == T || ge == U;
      if (S(_e))
        return u(_e, at);
      if (ge == F || ge == q || Ve && !Be) {
        if (Oe = Ke || Ve ? {} : x(_e), !at)
          return Ke ? d(_e, s(Oe, _e)) : c(_e, o(Oe, _e));
      } else {
        if (!me[ge])
          return Be ? _e : {};
        Oe = y(_e, ge, at);
      }
    }
    qe || (qe = new e());
    var Qe = qe.get(_e);
    if (Qe)
      return Qe;
    qe.set(_e, Oe), w(_e) ? _e.forEach(function(ot) {
      Oe.add(Me(ot, Ae, je, ot, _e, qe));
    }) : E(_e) && _e.forEach(function(ot, lt) {
      Oe.set(lt, Me(ot, Ae, je, lt, _e, qe));
    });
    var ht = ut ? Ke ? p : h : Ke ? I : N, Mt = rt ? void 0 : ht(_e);
    return n(Mt || _e, function(ot, lt) {
      Mt && (lt = ot, ot = _e[lt]), i(Oe, lt, Me(ot, Ae, je, lt, _e, qe));
    }), Oe;
  }
  return Dd = Me, Dd;
}
var zd, Qw;
function bL() {
  if (Qw) return zd;
  Qw = 1;
  var e = zN(), n = 4;
  function i(o) {
    return e(o, n);
  }
  return zd = i, zd;
}
var $d, Zw;
function ev() {
  if (Zw) return $d;
  Zw = 1;
  function e(n) {
    return function() {
      return n;
    };
  }
  return $d = e, $d;
}
var Fd, Jw;
function CL() {
  if (Jw) return Fd;
  Jw = 1;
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
  return Fd = e, Fd;
}
var Hd, ex;
function tv() {
  if (ex) return Hd;
  ex = 1;
  var e = CL(), n = e();
  return Hd = n, Hd;
}
var Bd, tx;
function nv() {
  if (tx) return Bd;
  tx = 1;
  var e = tv(), n = Ar();
  function i(o, s) {
    return o && e(o, s, n);
  }
  return Bd = i, Bd;
}
var Vd, nx;
function NL() {
  if (nx) return Vd;
  nx = 1;
  var e = Zn();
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
  return Vd = n, Vd;
}
var Ud, rx;
function Pu() {
  if (rx) return Ud;
  rx = 1;
  var e = nv(), n = NL(), i = n(e);
  return Ud = i, Ud;
}
var Gd, ix;
function wi() {
  if (ix) return Gd;
  ix = 1;
  function e(n) {
    return n;
  }
  return Gd = e, Gd;
}
var Wd, ox;
function $N() {
  if (ox) return Wd;
  ox = 1;
  var e = wi();
  function n(i) {
    return typeof i == "function" ? i : e;
  }
  return Wd = n, Wd;
}
var Yd, sx;
function FN() {
  if (sx) return Yd;
  sx = 1;
  var e = Wm(), n = Pu(), i = $N(), o = dt();
  function s(u, l) {
    var c = o(u) ? e : n;
    return c(u, i(l));
  }
  return Yd = s, Yd;
}
var Xd, ax;
function HN() {
  return ax || (ax = 1, Xd = FN()), Xd;
}
var Kd, ux;
function kL() {
  if (ux) return Kd;
  ux = 1;
  var e = Pu();
  function n(i, o) {
    var s = [];
    return e(i, function(u, l, c) {
      o(u, l, c) && s.push(u);
    }), s;
  }
  return Kd = n, Kd;
}
var Qd, lx;
function RL() {
  if (lx) return Qd;
  lx = 1;
  var e = "__lodash_hash_undefined__";
  function n(i) {
    return this.__data__.set(i, e), this;
  }
  return Qd = n, Qd;
}
var Zd, cx;
function ML() {
  if (cx) return Zd;
  cx = 1;
  function e(n) {
    return this.__data__.has(n);
  }
  return Zd = e, Zd;
}
var Jd, fx;
function BN() {
  if (fx) return Jd;
  fx = 1;
  var e = Gm(), n = RL(), i = ML();
  function o(s) {
    var u = -1, l = s == null ? 0 : s.length;
    for (this.__data__ = new e(); ++u < l; )
      this.add(s[u]);
  }
  return o.prototype.add = o.prototype.push = n, o.prototype.has = i, Jd = o, Jd;
}
var eh, dx;
function TL() {
  if (dx) return eh;
  dx = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length; ++o < s; )
      if (i(n[o], o, n))
        return !0;
    return !1;
  }
  return eh = e, eh;
}
var th, hx;
function VN() {
  if (hx) return th;
  hx = 1;
  function e(n, i) {
    return n.has(i);
  }
  return th = e, th;
}
var nh, px;
function UN() {
  if (px) return nh;
  px = 1;
  var e = BN(), n = TL(), i = VN(), o = 1, s = 2;
  function u(l, c, d, h, p, g) {
    var v = d & o, y = l.length, x = c.length;
    if (y != x && !(v && x > y))
      return !1;
    var b = g.get(l), S = g.get(c);
    if (b && S)
      return b == c && S == l;
    var E = -1, k = !0, w = d & s ? new e() : void 0;
    for (g.set(l, c), g.set(c, l); ++E < y; ) {
      var N = l[E], I = c[E];
      if (h)
        var M = v ? h(I, N, E, c, l, g) : h(N, I, E, l, c, g);
      if (M !== void 0) {
        if (M)
          continue;
        k = !1;
        break;
      }
      if (w) {
        if (!n(c, function(P, O) {
          if (!i(w, O) && (N === P || p(N, P, d, h, g)))
            return w.push(O);
        })) {
          k = !1;
          break;
        }
      } else if (!(N === I || p(N, I, d, h, g))) {
        k = !1;
        break;
      }
    }
    return g.delete(l), g.delete(c), k;
  }
  return nh = u, nh;
}
var rh, gx;
function IL() {
  if (gx) return rh;
  gx = 1;
  function e(n) {
    var i = -1, o = Array(n.size);
    return n.forEach(function(s, u) {
      o[++i] = [u, s];
    }), o;
  }
  return rh = e, rh;
}
var ih, mx;
function rv() {
  if (mx) return ih;
  mx = 1;
  function e(n) {
    var i = -1, o = Array(n.size);
    return n.forEach(function(s) {
      o[++i] = s;
    }), o;
  }
  return ih = e, ih;
}
var oh, vx;
function PL() {
  if (vx) return oh;
  vx = 1;
  var e = ho(), n = qN(), i = fo(), o = UN(), s = IL(), u = rv(), l = 1, c = 2, d = "[object Boolean]", h = "[object Date]", p = "[object Error]", g = "[object Map]", v = "[object Number]", y = "[object RegExp]", x = "[object Set]", b = "[object String]", S = "[object Symbol]", E = "[object ArrayBuffer]", k = "[object DataView]", w = e ? e.prototype : void 0, N = w ? w.valueOf : void 0;
  function I(M, P, O, q, W, H, X) {
    switch (O) {
      case k:
        if (M.byteLength != P.byteLength || M.byteOffset != P.byteOffset)
          return !1;
        M = M.buffer, P = P.buffer;
      case E:
        return !(M.byteLength != P.byteLength || !H(new n(M), new n(P)));
      case d:
      case h:
      case v:
        return i(+M, +P);
      case p:
        return M.name == P.name && M.message == P.message;
      case y:
      case b:
        return M == P + "";
      case g:
        var V = s;
      case x:
        var T = q & l;
        if (V || (V = u), M.size != P.size && !T)
          return !1;
        var U = X.get(M);
        if (U)
          return U == P;
        q |= c, X.set(M, P);
        var Y = o(V(M), V(P), q, W, H, X);
        return X.delete(M), Y;
      case S:
        if (N)
          return N.call(M) == N.call(P);
    }
    return !1;
  }
  return oh = I, oh;
}
var sh, yx;
function AL() {
  if (yx) return sh;
  yx = 1;
  var e = AN(), n = 1, i = Object.prototype, o = i.hasOwnProperty;
  function s(u, l, c, d, h, p) {
    var g = c & n, v = e(u), y = v.length, x = e(l), b = x.length;
    if (y != b && !g)
      return !1;
    for (var S = y; S--; ) {
      var E = v[S];
      if (!(g ? E in l : o.call(l, E)))
        return !1;
    }
    var k = p.get(u), w = p.get(l);
    if (k && w)
      return k == l && w == u;
    var N = !0;
    p.set(u, l), p.set(l, u);
    for (var I = g; ++S < y; ) {
      E = v[S];
      var M = u[E], P = l[E];
      if (d)
        var O = g ? d(P, M, E, l, u, p) : d(M, P, E, u, l, p);
      if (!(O === void 0 ? M === P || h(M, P, c, d, p) : O)) {
        N = !1;
        break;
      }
      I || (I = E == "constructor");
    }
    if (N && !I) {
      var q = u.constructor, W = l.constructor;
      q != W && "constructor" in u && "constructor" in l && !(typeof q == "function" && q instanceof q && typeof W == "function" && W instanceof W) && (N = !1);
    }
    return p.delete(u), p.delete(l), N;
  }
  return sh = s, sh;
}
var ah, _x;
function jL() {
  if (_x) return ah;
  _x = 1;
  var e = Cu(), n = UN(), i = PL(), o = AL(), s = go(), u = dt(), l = po(), c = Rs(), d = 1, h = "[object Arguments]", p = "[object Array]", g = "[object Object]", v = Object.prototype, y = v.hasOwnProperty;
  function x(b, S, E, k, w, N) {
    var I = u(b), M = u(S), P = I ? p : s(b), O = M ? p : s(S);
    P = P == h ? g : P, O = O == h ? g : O;
    var q = P == g, W = O == g, H = P == O;
    if (H && l(b)) {
      if (!l(S))
        return !1;
      I = !0, q = !1;
    }
    if (H && !q)
      return N || (N = new e()), I || c(b) ? n(b, S, E, k, w, N) : i(b, S, P, E, k, w, N);
    if (!(E & d)) {
      var X = q && y.call(b, "__wrapped__"), V = W && y.call(S, "__wrapped__");
      if (X || V) {
        var T = X ? b.value() : b, U = V ? S.value() : S;
        return N || (N = new e()), w(T, U, E, k, N);
      }
    }
    return H ? (N || (N = new e()), o(b, S, E, k, w, N)) : !1;
  }
  return ah = x, ah;
}
var uh, wx;
function GN() {
  if (wx) return uh;
  wx = 1;
  var e = jL(), n = An();
  function i(o, s, u, l, c) {
    return o === s ? !0 : o == null || s == null || !n(o) && !n(s) ? o !== o && s !== s : e(o, s, u, l, i, c);
  }
  return uh = i, uh;
}
var lh, xx;
function qL() {
  if (xx) return lh;
  xx = 1;
  var e = Cu(), n = GN(), i = 1, o = 2;
  function s(u, l, c, d) {
    var h = c.length, p = h, g = !d;
    if (u == null)
      return !p;
    for (u = Object(u); h--; ) {
      var v = c[h];
      if (g && v[2] ? v[1] !== u[v[0]] : !(v[0] in u))
        return !1;
    }
    for (; ++h < p; ) {
      v = c[h];
      var y = v[0], x = u[y], b = v[1];
      if (g && v[2]) {
        if (x === void 0 && !(y in u))
          return !1;
      } else {
        var S = new e();
        if (d)
          var E = d(x, b, y, u, l, S);
        if (!(E === void 0 ? n(b, x, i | o, d, S) : E))
          return !1;
      }
    }
    return !0;
  }
  return lh = s, lh;
}
var ch, Sx;
function WN() {
  if (Sx) return ch;
  Sx = 1;
  var e = rn();
  function n(i) {
    return i === i && !e(i);
  }
  return ch = n, ch;
}
var fh, Ex;
function LL() {
  if (Ex) return fh;
  Ex = 1;
  var e = WN(), n = Ar();
  function i(o) {
    for (var s = n(o), u = s.length; u--; ) {
      var l = s[u], c = o[l];
      s[u] = [l, c, e(c)];
    }
    return s;
  }
  return fh = i, fh;
}
var dh, bx;
function YN() {
  if (bx) return dh;
  bx = 1;
  function e(n, i) {
    return function(o) {
      return o == null ? !1 : o[n] === i && (i !== void 0 || n in Object(o));
    };
  }
  return dh = e, dh;
}
var hh, Cx;
function OL() {
  if (Cx) return hh;
  Cx = 1;
  var e = qL(), n = LL(), i = YN();
  function o(s) {
    var u = n(s);
    return u.length == 1 && u[0][2] ? i(u[0][0], u[0][1]) : function(l) {
      return l === s || e(l, s, u);
    };
  }
  return hh = o, hh;
}
var ph, Nx;
function mo() {
  if (Nx) return ph;
  Nx = 1;
  var e = vi(), n = An(), i = "[object Symbol]";
  function o(s) {
    return typeof s == "symbol" || n(s) && e(s) == i;
  }
  return ph = o, ph;
}
var gh, kx;
function iv() {
  if (kx) return gh;
  kx = 1;
  var e = dt(), n = mo(), i = /\.|\[(?:[^[\]]*|(["'])(?:(?!\1)[^\\]|\\.)*?\1)\]/, o = /^\w*$/;
  function s(u, l) {
    if (e(u))
      return !1;
    var c = typeof u;
    return c == "number" || c == "symbol" || c == "boolean" || u == null || n(u) ? !0 : o.test(u) || !i.test(u) || l != null && u in Object(l);
  }
  return gh = s, gh;
}
var mh, Rx;
function DL() {
  if (Rx) return mh;
  Rx = 1;
  var e = Gm(), n = "Expected a function";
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
  return i.Cache = e, mh = i, mh;
}
var vh, Mx;
function zL() {
  if (Mx) return vh;
  Mx = 1;
  var e = DL(), n = 500;
  function i(o) {
    var s = e(o, function(l) {
      return u.size === n && u.clear(), l;
    }), u = s.cache;
    return s;
  }
  return vh = i, vh;
}
var yh, Tx;
function $L() {
  if (Tx) return yh;
  Tx = 1;
  var e = zL(), n = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g, i = /\\(\\)?/g, o = e(function(s) {
    var u = [];
    return s.charCodeAt(0) === 46 && u.push(""), s.replace(n, function(l, c, d, h) {
      u.push(d ? h.replace(i, "$1") : c || l);
    }), u;
  });
  return yh = o, yh;
}
var _h, Ix;
function Au() {
  if (Ix) return _h;
  Ix = 1;
  function e(n, i) {
    for (var o = -1, s = n == null ? 0 : n.length, u = Array(s); ++o < s; )
      u[o] = i(n[o], o, n);
    return u;
  }
  return _h = e, _h;
}
var wh, Px;
function FL() {
  if (Px) return wh;
  Px = 1;
  var e = ho(), n = Au(), i = dt(), o = mo(), s = e ? e.prototype : void 0, u = s ? s.toString : void 0;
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
  return wh = l, wh;
}
var xh, Ax;
function XN() {
  if (Ax) return xh;
  Ax = 1;
  var e = FL();
  function n(i) {
    return i == null ? "" : e(i);
  }
  return xh = n, xh;
}
var Sh, jx;
function ju() {
  if (jx) return Sh;
  jx = 1;
  var e = dt(), n = iv(), i = $L(), o = XN();
  function s(u, l) {
    return e(u) ? u : n(u, l) ? [u] : i(o(u));
  }
  return Sh = s, Sh;
}
var Eh, qx;
function Ms() {
  if (qx) return Eh;
  qx = 1;
  var e = mo();
  function n(i) {
    if (typeof i == "string" || e(i))
      return i;
    var o = i + "";
    return o == "0" && 1 / i == -1 / 0 ? "-0" : o;
  }
  return Eh = n, Eh;
}
var bh, Lx;
function qu() {
  if (Lx) return bh;
  Lx = 1;
  var e = ju(), n = Ms();
  function i(o, s) {
    s = e(s, o);
    for (var u = 0, l = s.length; o != null && u < l; )
      o = o[n(s[u++])];
    return u && u == l ? o : void 0;
  }
  return bh = i, bh;
}
var Ch, Ox;
function HL() {
  if (Ox) return Ch;
  Ox = 1;
  var e = qu();
  function n(i, o, s) {
    var u = i == null ? void 0 : e(i, o);
    return u === void 0 ? s : u;
  }
  return Ch = n, Ch;
}
var Nh, Dx;
function BL() {
  if (Dx) return Nh;
  Dx = 1;
  function e(n, i) {
    return n != null && i in Object(n);
  }
  return Nh = e, Nh;
}
var kh, zx;
function KN() {
  if (zx) return kh;
  zx = 1;
  var e = ju(), n = ks(), i = dt(), o = Ru(), s = Ym(), u = Ms();
  function l(c, d, h) {
    d = e(d, c);
    for (var p = -1, g = d.length, v = !1; ++p < g; ) {
      var y = u(d[p]);
      if (!(v = c != null && h(c, y)))
        break;
      c = c[y];
    }
    return v || ++p != g ? v : (g = c == null ? 0 : c.length, !!g && s(g) && o(y, g) && (i(c) || n(c)));
  }
  return kh = l, kh;
}
var Rh, $x;
function QN() {
  if ($x) return Rh;
  $x = 1;
  var e = BL(), n = KN();
  function i(o, s) {
    return o != null && n(o, s, e);
  }
  return Rh = i, Rh;
}
var Mh, Fx;
function VL() {
  if (Fx) return Mh;
  Fx = 1;
  var e = GN(), n = HL(), i = QN(), o = iv(), s = WN(), u = YN(), l = Ms(), c = 1, d = 2;
  function h(p, g) {
    return o(p) && s(g) ? u(l(p), g) : function(v) {
      var y = n(v, p);
      return y === void 0 && y === g ? i(v, p) : e(g, y, c | d);
    };
  }
  return Mh = h, Mh;
}
var Th, Hx;
function ZN() {
  if (Hx) return Th;
  Hx = 1;
  function e(n) {
    return function(i) {
      return i == null ? void 0 : i[n];
    };
  }
  return Th = e, Th;
}
var Ih, Bx;
function UL() {
  if (Bx) return Ih;
  Bx = 1;
  var e = qu();
  function n(i) {
    return function(o) {
      return e(o, i);
    };
  }
  return Ih = n, Ih;
}
var Ph, Vx;
function GL() {
  if (Vx) return Ph;
  Vx = 1;
  var e = ZN(), n = UL(), i = iv(), o = Ms();
  function s(u) {
    return i(u) ? e(o(u)) : n(u);
  }
  return Ph = s, Ph;
}
var Ah, Ux;
function Jn() {
  if (Ux) return Ah;
  Ux = 1;
  var e = OL(), n = VL(), i = wi(), o = dt(), s = GL();
  function u(l) {
    return typeof l == "function" ? l : l == null ? i : typeof l == "object" ? o(l) ? n(l[0], l[1]) : e(l) : s(l);
  }
  return Ah = u, Ah;
}
var jh, Gx;
function JN() {
  if (Gx) return jh;
  Gx = 1;
  var e = MN(), n = kL(), i = Jn(), o = dt();
  function s(u, l) {
    var c = o(u) ? e : n;
    return c(u, i(l, 3));
  }
  return jh = s, jh;
}
var qh, Wx;
function WL() {
  if (Wx) return qh;
  Wx = 1;
  var e = Object.prototype, n = e.hasOwnProperty;
  function i(o, s) {
    return o != null && n.call(o, s);
  }
  return qh = i, qh;
}
var Lh, Yx;
function ek() {
  if (Yx) return Lh;
  Yx = 1;
  var e = WL(), n = KN();
  function i(o, s) {
    return o != null && n(o, s, e);
  }
  return Lh = i, Lh;
}
var Oh, Xx;
function YL() {
  if (Xx) return Oh;
  Xx = 1;
  var e = Km(), n = go(), i = ks(), o = dt(), s = Zn(), u = po(), l = Tu(), c = Rs(), d = "[object Map]", h = "[object Set]", p = Object.prototype, g = p.hasOwnProperty;
  function v(y) {
    if (y == null)
      return !0;
    if (s(y) && (o(y) || typeof y == "string" || typeof y.splice == "function" || u(y) || c(y) || i(y)))
      return !y.length;
    var x = n(y);
    if (x == d || x == h)
      return !y.size;
    if (l(y))
      return !e(y).length;
    for (var b in y)
      if (g.call(y, b))
        return !1;
    return !0;
  }
  return Oh = v, Oh;
}
var Dh, Kx;
function tk() {
  if (Kx) return Dh;
  Kx = 1;
  function e(n) {
    return n === void 0;
  }
  return Dh = e, Dh;
}
var zh, Qx;
function nk() {
  if (Qx) return zh;
  Qx = 1;
  var e = Pu(), n = Zn();
  function i(o, s) {
    var u = -1, l = n(o) ? Array(o.length) : [];
    return e(o, function(c, d, h) {
      l[++u] = s(c, d, h);
    }), l;
  }
  return zh = i, zh;
}
var $h, Zx;
function rk() {
  if (Zx) return $h;
  Zx = 1;
  var e = Au(), n = Jn(), i = nk(), o = dt();
  function s(u, l) {
    var c = o(u) ? e : i;
    return c(u, n(l, 3));
  }
  return $h = s, $h;
}
var Fh, Jx;
function XL() {
  if (Jx) return Fh;
  Jx = 1;
  function e(n, i, o, s) {
    var u = -1, l = n == null ? 0 : n.length;
    for (s && l && (o = n[++u]); ++u < l; )
      o = i(o, n[u], u, n);
    return o;
  }
  return Fh = e, Fh;
}
var Hh, eS;
function KL() {
  if (eS) return Hh;
  eS = 1;
  function e(n, i, o, s, u) {
    return u(n, function(l, c, d) {
      o = s ? (s = !1, l) : i(o, l, c, d);
    }), o;
  }
  return Hh = e, Hh;
}
var Bh, tS;
function ik() {
  if (tS) return Bh;
  tS = 1;
  var e = XL(), n = Pu(), i = Jn(), o = KL(), s = dt();
  function u(l, c, d) {
    var h = s(l) ? e : o, p = arguments.length < 3;
    return h(l, i(c, 4), d, p, n);
  }
  return Bh = u, Bh;
}
var Vh, nS;
function QL() {
  if (nS) return Vh;
  nS = 1;
  var e = vi(), n = dt(), i = An(), o = "[object String]";
  function s(u) {
    return typeof u == "string" || !n(u) && i(u) && e(u) == o;
  }
  return Vh = s, Vh;
}
var Uh, rS;
function ZL() {
  if (rS) return Uh;
  rS = 1;
  var e = ZN(), n = e("length");
  return Uh = n, Uh;
}
var Gh, iS;
function JL() {
  if (iS) return Gh;
  iS = 1;
  var e = "\\ud800-\\udfff", n = "\\u0300-\\u036f", i = "\\ufe20-\\ufe2f", o = "\\u20d0-\\u20ff", s = n + i + o, u = "\\ufe0e\\ufe0f", l = "\\u200d", c = RegExp("[" + l + e + s + u + "]");
  function d(h) {
    return c.test(h);
  }
  return Gh = d, Gh;
}
var Wh, oS;
function eO() {
  if (oS) return Wh;
  oS = 1;
  var e = "\\ud800-\\udfff", n = "\\u0300-\\u036f", i = "\\ufe20-\\ufe2f", o = "\\u20d0-\\u20ff", s = n + i + o, u = "\\ufe0e\\ufe0f", l = "[" + e + "]", c = "[" + s + "]", d = "\\ud83c[\\udffb-\\udfff]", h = "(?:" + c + "|" + d + ")", p = "[^" + e + "]", g = "(?:\\ud83c[\\udde6-\\uddff]){2}", v = "[\\ud800-\\udbff][\\udc00-\\udfff]", y = "\\u200d", x = h + "?", b = "[" + u + "]?", S = "(?:" + y + "(?:" + [p, g, v].join("|") + ")" + b + x + ")*", E = b + x + S, k = "(?:" + [p + c + "?", c, g, v, l].join("|") + ")", w = RegExp(d + "(?=" + d + ")|" + k + E, "g");
  function N(I) {
    for (var M = w.lastIndex = 0; w.test(I); )
      ++M;
    return M;
  }
  return Wh = N, Wh;
}
var Yh, sS;
function tO() {
  if (sS) return Yh;
  sS = 1;
  var e = ZL(), n = JL(), i = eO();
  function o(s) {
    return n(s) ? i(s) : e(s);
  }
  return Yh = o, Yh;
}
var Xh, aS;
function nO() {
  if (aS) return Xh;
  aS = 1;
  var e = Km(), n = go(), i = Zn(), o = QL(), s = tO(), u = "[object Map]", l = "[object Set]";
  function c(d) {
    if (d == null)
      return 0;
    if (i(d))
      return o(d) ? s(d) : d.length;
    var h = n(d);
    return h == u || h == l ? d.size : e(d).length;
  }
  return Xh = c, Xh;
}
var Kh, uS;
function rO() {
  if (uS) return Kh;
  uS = 1;
  var e = Wm(), n = ON(), i = nv(), o = Jn(), s = Iu(), u = dt(), l = po(), c = Cs(), d = rn(), h = Rs();
  function p(g, v, y) {
    var x = u(g), b = x || l(g) || h(g);
    if (v = o(v, 4), y == null) {
      var S = g && g.constructor;
      b ? y = x ? new S() : [] : d(g) ? y = c(S) ? n(s(g)) : {} : y = {};
    }
    return (b ? e : i)(g, function(E, k, w) {
      return v(y, E, k, w);
    }), y;
  }
  return Kh = p, Kh;
}
var Qh, lS;
function iO() {
  if (lS) return Qh;
  lS = 1;
  var e = ho(), n = ks(), i = dt(), o = e ? e.isConcatSpreadable : void 0;
  function s(u) {
    return i(u) || n(u) || !!(o && u && u[o]);
  }
  return Qh = s, Qh;
}
var Zh, cS;
function ov() {
  if (cS) return Zh;
  cS = 1;
  var e = Zm(), n = iO();
  function i(o, s, u, l, c) {
    var d = -1, h = o.length;
    for (u || (u = n), c || (c = []); ++d < h; ) {
      var p = o[d];
      s > 0 && u(p) ? s > 1 ? i(p, s - 1, u, l, c) : e(c, p) : l || (c[c.length] = p);
    }
    return c;
  }
  return Zh = i, Zh;
}
var Jh, fS;
function oO() {
  if (fS) return Jh;
  fS = 1;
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
  return Jh = e, Jh;
}
var ep, dS;
function ok() {
  if (dS) return ep;
  dS = 1;
  var e = oO(), n = Math.max;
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
  return ep = i, ep;
}
var tp, hS;
function sO() {
  if (hS) return tp;
  hS = 1;
  var e = ev(), n = bN(), i = wi(), o = n ? function(s, u) {
    return n(s, "toString", {
      configurable: !0,
      enumerable: !1,
      value: e(u),
      writable: !0
    });
  } : i;
  return tp = o, tp;
}
var np, pS;
function aO() {
  if (pS) return np;
  pS = 1;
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
  return np = o, np;
}
var rp, gS;
function sk() {
  if (gS) return rp;
  gS = 1;
  var e = sO(), n = aO(), i = n(e);
  return rp = i, rp;
}
var ip, mS;
function Lu() {
  if (mS) return ip;
  mS = 1;
  var e = wi(), n = ok(), i = sk();
  function o(s, u) {
    return i(n(s, u, e), s + "");
  }
  return ip = o, ip;
}
var op, vS;
function ak() {
  if (vS) return op;
  vS = 1;
  function e(n, i, o, s) {
    for (var u = n.length, l = o + (s ? 1 : -1); s ? l-- : ++l < u; )
      if (i(n[l], l, n))
        return l;
    return -1;
  }
  return op = e, op;
}
var sp, yS;
function uO() {
  if (yS) return sp;
  yS = 1;
  function e(n) {
    return n !== n;
  }
  return sp = e, sp;
}
var ap, _S;
function lO() {
  if (_S) return ap;
  _S = 1;
  function e(n, i, o) {
    for (var s = o - 1, u = n.length; ++s < u; )
      if (n[s] === i)
        return s;
    return -1;
  }
  return ap = e, ap;
}
var up, wS;
function cO() {
  if (wS) return up;
  wS = 1;
  var e = ak(), n = uO(), i = lO();
  function o(s, u, l) {
    return u === u ? i(s, u, l) : e(s, n, l);
  }
  return up = o, up;
}
var lp, xS;
function fO() {
  if (xS) return lp;
  xS = 1;
  var e = cO();
  function n(i, o) {
    var s = i == null ? 0 : i.length;
    return !!s && e(i, o, 0) > -1;
  }
  return lp = n, lp;
}
var cp, SS;
function dO() {
  if (SS) return cp;
  SS = 1;
  function e(n, i, o) {
    for (var s = -1, u = n == null ? 0 : n.length; ++s < u; )
      if (o(i, n[s]))
        return !0;
    return !1;
  }
  return cp = e, cp;
}
var fp, ES;
function hO() {
  if (ES) return fp;
  ES = 1;
  function e() {
  }
  return fp = e, fp;
}
var dp, bS;
function pO() {
  if (bS) return dp;
  bS = 1;
  var e = jN(), n = hO(), i = rv(), o = 1 / 0, s = e && 1 / i(new e([, -0]))[1] == o ? function(u) {
    return new e(u);
  } : n;
  return dp = s, dp;
}
var hp, CS;
function gO() {
  if (CS) return hp;
  CS = 1;
  var e = BN(), n = fO(), i = dO(), o = VN(), s = pO(), u = rv(), l = 200;
  function c(d, h, p) {
    var g = -1, v = n, y = d.length, x = !0, b = [], S = b;
    if (p)
      x = !1, v = i;
    else if (y >= l) {
      var E = h ? null : s(d);
      if (E)
        return u(E);
      x = !1, v = o, S = new e();
    } else
      S = h ? [] : b;
    e:
      for (; ++g < y; ) {
        var k = d[g], w = h ? h(k) : k;
        if (k = p || k !== 0 ? k : 0, x && w === w) {
          for (var N = S.length; N--; )
            if (S[N] === w)
              continue e;
          h && S.push(w), b.push(k);
        } else v(S, w, p) || (S !== b && S.push(w), b.push(k));
      }
    return b;
  }
  return hp = c, hp;
}
var pp, NS;
function uk() {
  if (NS) return pp;
  NS = 1;
  var e = Zn(), n = An();
  function i(o) {
    return n(o) && e(o);
  }
  return pp = i, pp;
}
var gp, kS;
function mO() {
  if (kS) return gp;
  kS = 1;
  var e = ov(), n = Lu(), i = gO(), o = uk(), s = n(function(u) {
    return i(e(u, 1, o, !0));
  });
  return gp = s, gp;
}
var mp, RS;
function vO() {
  if (RS) return mp;
  RS = 1;
  var e = Au();
  function n(i, o) {
    return e(o, function(s) {
      return i[s];
    });
  }
  return mp = n, mp;
}
var vp, MS;
function lk() {
  if (MS) return vp;
  MS = 1;
  var e = vO(), n = Ar();
  function i(o) {
    return o == null ? [] : e(o, n(o));
  }
  return vp = i, vp;
}
var yp, TS;
function on() {
  if (TS) return yp;
  TS = 1;
  var e;
  if (typeof Vm == "function")
    try {
      e = {
        clone: bL(),
        constant: ev(),
        each: HN(),
        filter: JN(),
        has: ek(),
        isArray: dt(),
        isEmpty: YL(),
        isFunction: Cs(),
        isUndefined: tk(),
        keys: Ar(),
        map: rk(),
        reduce: ik(),
        size: nO(),
        transform: rO(),
        union: mO(),
        values: lk()
      };
    } catch {
    }
  return e || (e = window._), yp = e, yp;
}
var _p, IS;
function sv() {
  if (IS) return _p;
  IS = 1;
  var e = on();
  _p = s;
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
    return e.filter(this.nodes(), function(g) {
      return e.isEmpty(p._in[g]);
    });
  }, s.prototype.sinks = function() {
    var p = this;
    return e.filter(this.nodes(), function(g) {
      return e.isEmpty(p._out[g]);
    });
  }, s.prototype.setNodes = function(p, g) {
    var v = arguments, y = this;
    return e.each(p, function(x) {
      v.length > 1 ? y.setNode(x, g) : y.setNode(x);
    }), this;
  }, s.prototype.setNode = function(p, g) {
    return e.has(this._nodes, p) ? (arguments.length > 1 && (this._nodes[p] = g), this) : (this._nodes[p] = arguments.length > 1 ? g : this._defaultNodeLabelFn(p), this._isCompound && (this._parent[p] = i, this._children[p] = {}, this._children[i][p] = !0), this._in[p] = {}, this._preds[p] = {}, this._out[p] = {}, this._sucs[p] = {}, ++this._nodeCount, this);
  }, s.prototype.node = function(p) {
    return this._nodes[p];
  }, s.prototype.hasNode = function(p) {
    return e.has(this._nodes, p);
  }, s.prototype.removeNode = function(p) {
    var g = this;
    if (e.has(this._nodes, p)) {
      var v = function(y) {
        g.removeEdge(g._edgeObjs[y]);
      };
      delete this._nodes[p], this._isCompound && (this._removeFromParentsChildList(p), delete this._parent[p], e.each(this.children(p), function(y) {
        g.setParent(y);
      }), delete this._children[p]), e.each(e.keys(this._in[p]), v), delete this._in[p], delete this._preds[p], e.each(e.keys(this._out[p]), v), delete this._out[p], delete this._sucs[p], --this._nodeCount;
    }
    return this;
  }, s.prototype.setParent = function(p, g) {
    if (!this._isCompound)
      throw new Error("Cannot set parent in a non-compound graph");
    if (e.isUndefined(g))
      g = i;
    else {
      g += "";
      for (var v = g; !e.isUndefined(v); v = this.parent(v))
        if (v === p)
          throw new Error("Setting " + g + " as parent of " + p + " would create a cycle");
      this.setNode(g);
    }
    return this.setNode(p), this._removeFromParentsChildList(p), this._parent[p] = g, this._children[g][p] = !0, this;
  }, s.prototype._removeFromParentsChildList = function(p) {
    delete this._children[this._parent[p]][p];
  }, s.prototype.parent = function(p) {
    if (this._isCompound) {
      var g = this._parent[p];
      if (g !== i)
        return g;
    }
  }, s.prototype.children = function(p) {
    if (e.isUndefined(p) && (p = i), this._isCompound) {
      var g = this._children[p];
      if (g)
        return e.keys(g);
    } else {
      if (p === i)
        return this.nodes();
      if (this.hasNode(p))
        return [];
    }
  }, s.prototype.predecessors = function(p) {
    var g = this._preds[p];
    if (g)
      return e.keys(g);
  }, s.prototype.successors = function(p) {
    var g = this._sucs[p];
    if (g)
      return e.keys(g);
  }, s.prototype.neighbors = function(p) {
    var g = this.predecessors(p);
    if (g)
      return e.union(g, this.successors(p));
  }, s.prototype.isLeaf = function(p) {
    var g;
    return this.isDirected() ? g = this.successors(p) : g = this.neighbors(p), g.length === 0;
  }, s.prototype.filterNodes = function(p) {
    var g = new this.constructor({
      directed: this._isDirected,
      multigraph: this._isMultigraph,
      compound: this._isCompound
    });
    g.setGraph(this.graph());
    var v = this;
    e.each(this._nodes, function(b, S) {
      p(S) && g.setNode(S, b);
    }), e.each(this._edgeObjs, function(b) {
      g.hasNode(b.v) && g.hasNode(b.w) && g.setEdge(b, v.edge(b));
    });
    var y = {};
    function x(b) {
      var S = v.parent(b);
      return S === void 0 || g.hasNode(S) ? (y[b] = S, S) : S in y ? y[S] : x(S);
    }
    return this._isCompound && e.each(g.nodes(), function(b) {
      g.setParent(b, x(b));
    }), g;
  }, s.prototype.setDefaultEdgeLabel = function(p) {
    return e.isFunction(p) || (p = e.constant(p)), this._defaultEdgeLabelFn = p, this;
  }, s.prototype.edgeCount = function() {
    return this._edgeCount;
  }, s.prototype.edges = function() {
    return e.values(this._edgeObjs);
  }, s.prototype.setPath = function(p, g) {
    var v = this, y = arguments;
    return e.reduce(p, function(x, b) {
      return y.length > 1 ? v.setEdge(x, b, g) : v.setEdge(x, b), b;
    }), this;
  }, s.prototype.setEdge = function() {
    var p, g, v, y, x = !1, b = arguments[0];
    typeof b == "object" && b !== null && "v" in b ? (p = b.v, g = b.w, v = b.name, arguments.length === 2 && (y = arguments[1], x = !0)) : (p = b, g = arguments[1], v = arguments[3], arguments.length > 2 && (y = arguments[2], x = !0)), p = "" + p, g = "" + g, e.isUndefined(v) || (v = "" + v);
    var S = c(this._isDirected, p, g, v);
    if (e.has(this._edgeLabels, S))
      return x && (this._edgeLabels[S] = y), this;
    if (!e.isUndefined(v) && !this._isMultigraph)
      throw new Error("Cannot set a named edge when isMultigraph = false");
    this.setNode(p), this.setNode(g), this._edgeLabels[S] = x ? y : this._defaultEdgeLabelFn(p, g, v);
    var E = d(this._isDirected, p, g, v);
    return p = E.v, g = E.w, Object.freeze(E), this._edgeObjs[S] = E, u(this._preds[g], p), u(this._sucs[p], g), this._in[g][S] = E, this._out[p][S] = E, this._edgeCount++, this;
  }, s.prototype.edge = function(p, g, v) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, g, v);
    return this._edgeLabels[y];
  }, s.prototype.hasEdge = function(p, g, v) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, g, v);
    return e.has(this._edgeLabels, y);
  }, s.prototype.removeEdge = function(p, g, v) {
    var y = arguments.length === 1 ? h(this._isDirected, arguments[0]) : c(this._isDirected, p, g, v), x = this._edgeObjs[y];
    return x && (p = x.v, g = x.w, delete this._edgeLabels[y], delete this._edgeObjs[y], l(this._preds[g], p), l(this._sucs[p], g), delete this._in[g][y], delete this._out[p][y], this._edgeCount--), this;
  }, s.prototype.inEdges = function(p, g) {
    var v = this._in[p];
    if (v) {
      var y = e.values(v);
      return g ? e.filter(y, function(x) {
        return x.v === g;
      }) : y;
    }
  }, s.prototype.outEdges = function(p, g) {
    var v = this._out[p];
    if (v) {
      var y = e.values(v);
      return g ? e.filter(y, function(x) {
        return x.w === g;
      }) : y;
    }
  }, s.prototype.nodeEdges = function(p, g) {
    var v = this.inEdges(p, g);
    if (v)
      return v.concat(this.outEdges(p, g));
  };
  function u(p, g) {
    p[g] ? p[g]++ : p[g] = 1;
  }
  function l(p, g) {
    --p[g] || delete p[g];
  }
  function c(p, g, v, y) {
    var x = "" + g, b = "" + v;
    if (!p && x > b) {
      var S = x;
      x = b, b = S;
    }
    return x + o + b + o + (e.isUndefined(y) ? n : y);
  }
  function d(p, g, v, y) {
    var x = "" + g, b = "" + v;
    if (!p && x > b) {
      var S = x;
      x = b, b = S;
    }
    var E = { v: x, w: b };
    return y && (E.name = y), E;
  }
  function h(p, g) {
    return c(p, g.v, g.w, g.name);
  }
  return _p;
}
var wp, PS;
function yO() {
  return PS || (PS = 1, wp = "2.1.8"), wp;
}
var xp, AS;
function _O() {
  return AS || (AS = 1, xp = {
    Graph: sv(),
    version: yO()
  }), xp;
}
var Sp, jS;
function wO() {
  if (jS) return Sp;
  jS = 1;
  var e = on(), n = sv();
  Sp = {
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
  return Sp;
}
var Ep, qS;
function xO() {
  if (qS) return Ep;
  qS = 1;
  var e = on();
  Ep = n;
  function n(i) {
    var o = {}, s = [], u;
    function l(c) {
      e.has(o, c) || (o[c] = !0, u.push(c), e.each(i.successors(c), l), e.each(i.predecessors(c), l));
    }
    return e.each(i.nodes(), function(c) {
      u = [], l(c), u.length && s.push(u);
    }), s;
  }
  return Ep;
}
var bp, LS;
function ck() {
  if (LS) return bp;
  LS = 1;
  var e = on();
  bp = n;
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
  }, bp;
}
var Cp, OS;
function fk() {
  if (OS) return Cp;
  OS = 1;
  var e = on(), n = ck();
  Cp = o;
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
    var h = {}, p = new n(), g, v, y = function(x) {
      var b = x.v !== g ? x.v : x.w, S = h[b], E = c(x), k = v.distance + E;
      if (E < 0)
        throw new Error("dijkstra does not allow negative edge weights. Bad edge: " + x + " Weight: " + E);
      k < S.distance && (S.distance = k, S.predecessor = g, p.decrease(b, k));
    };
    for (u.nodes().forEach(function(x) {
      var b = x === l ? 0 : Number.POSITIVE_INFINITY;
      h[x] = { distance: b }, p.add(x, b);
    }); p.size() > 0 && (g = p.removeMin(), v = h[g], v.distance !== Number.POSITIVE_INFINITY); )
      d(g).forEach(y);
    return h;
  }
  return Cp;
}
var Np, DS;
function SO() {
  if (DS) return Np;
  DS = 1;
  var e = fk(), n = on();
  Np = i;
  function i(o, s, u) {
    return n.transform(o.nodes(), function(l, c) {
      l[c] = e(o, c, s, u);
    }, {});
  }
  return Np;
}
var kp, zS;
function dk() {
  if (zS) return kp;
  zS = 1;
  var e = on();
  kp = n;
  function n(i) {
    var o = 0, s = [], u = {}, l = [];
    function c(d) {
      var h = u[d] = {
        onStack: !0,
        lowlink: o,
        index: o++
      };
      if (s.push(d), i.successors(d).forEach(function(v) {
        e.has(u, v) ? u[v].onStack && (h.lowlink = Math.min(h.lowlink, u[v].index)) : (c(v), h.lowlink = Math.min(h.lowlink, u[v].lowlink));
      }), h.lowlink === h.index) {
        var p = [], g;
        do
          g = s.pop(), u[g].onStack = !1, p.push(g);
        while (d !== g);
        l.push(p);
      }
    }
    return i.nodes().forEach(function(d) {
      e.has(u, d) || c(d);
    }), l;
  }
  return kp;
}
var Rp, $S;
function EO() {
  if ($S) return Rp;
  $S = 1;
  var e = on(), n = dk();
  Rp = i;
  function i(o) {
    return e.filter(n(o), function(s) {
      return s.length > 1 || s.length === 1 && o.hasEdge(s[0], s[0]);
    });
  }
  return Rp;
}
var Mp, FS;
function bO() {
  if (FS) return Mp;
  FS = 1;
  var e = on();
  Mp = i;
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
        var g = p.v === h ? p.w : p.v, v = u(p);
        c[h][g] = { distance: v, predecessor: h };
      });
    }), d.forEach(function(h) {
      var p = c[h];
      d.forEach(function(g) {
        var v = c[g];
        d.forEach(function(y) {
          var x = v[h], b = p[y], S = v[y], E = x.distance + b.distance;
          E < S.distance && (S.distance = E, S.predecessor = b.predecessor);
        });
      });
    }), c;
  }
  return Mp;
}
var Tp, HS;
function hk() {
  if (HS) return Tp;
  HS = 1;
  var e = on();
  Tp = n, n.CycleException = i;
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
  return i.prototype = new Error(), Tp;
}
var Ip, BS;
function CO() {
  if (BS) return Ip;
  BS = 1;
  var e = hk();
  Ip = n;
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
  return Ip;
}
var Pp, VS;
function pk() {
  if (VS) return Pp;
  VS = 1;
  var e = on();
  Pp = n;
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
  return Pp;
}
var Ap, US;
function NO() {
  if (US) return Ap;
  US = 1;
  var e = pk();
  Ap = n;
  function n(i, o) {
    return e(i, o, "post");
  }
  return Ap;
}
var jp, GS;
function kO() {
  if (GS) return jp;
  GS = 1;
  var e = pk();
  jp = n;
  function n(i, o) {
    return e(i, o, "pre");
  }
  return jp;
}
var qp, WS;
function RO() {
  if (WS) return qp;
  WS = 1;
  var e = on(), n = sv(), i = ck();
  qp = o;
  function o(s, u) {
    var l = new n(), c = {}, d = new i(), h;
    function p(v) {
      var y = v.v === h ? v.w : v.v, x = d.priority(y);
      if (x !== void 0) {
        var b = u(v);
        b < x && (c[y] = h, d.decrease(y, b));
      }
    }
    if (s.nodeCount() === 0)
      return l;
    e.each(s.nodes(), function(v) {
      d.add(v, Number.POSITIVE_INFINITY), l.setNode(v);
    }), d.decrease(s.nodes()[0], 0);
    for (var g = !1; d.size() > 0; ) {
      if (h = d.removeMin(), e.has(c, h))
        l.setEdge(h, c[h]);
      else {
        if (g)
          throw new Error("Input graph is not connected: " + s);
        g = !0;
      }
      s.nodeEdges(h).forEach(p);
    }
    return l;
  }
  return qp;
}
var Lp, YS;
function MO() {
  return YS || (YS = 1, Lp = {
    components: xO(),
    dijkstra: fk(),
    dijkstraAll: SO(),
    findCycles: EO(),
    floydWarshall: bO(),
    isAcyclic: CO(),
    postorder: NO(),
    preorder: kO(),
    prim: RO(),
    tarjan: dk(),
    topsort: hk()
  }), Lp;
}
var Op, XS;
function TO() {
  if (XS) return Op;
  XS = 1;
  var e = _O();
  return Op = {
    Graph: e.Graph,
    json: wO(),
    alg: MO(),
    version: e.version
  }, Op;
}
var Dp, KS;
function wn() {
  if (KS) return Dp;
  KS = 1;
  var e;
  if (typeof Vm == "function")
    try {
      e = TO();
    } catch {
    }
  return e || (e = window.graphlib), Dp = e, Dp;
}
var zp, QS;
function IO() {
  if (QS) return zp;
  QS = 1;
  var e = zN(), n = 1, i = 4;
  function o(s) {
    return e(s, n | i);
  }
  return zp = o, zp;
}
var $p, ZS;
function Ou() {
  if (ZS) return $p;
  ZS = 1;
  var e = fo(), n = Zn(), i = Ru(), o = rn();
  function s(u, l, c) {
    if (!o(c))
      return !1;
    var d = typeof l;
    return (d == "number" ? n(c) && i(l, c.length) : d == "string" && l in c) ? e(c[l], u) : !1;
  }
  return $p = s, $p;
}
var Fp, JS;
function PO() {
  if (JS) return Fp;
  JS = 1;
  var e = Lu(), n = fo(), i = Ou(), o = _i(), s = Object.prototype, u = s.hasOwnProperty, l = e(function(c, d) {
    c = Object(c);
    var h = -1, p = d.length, g = p > 2 ? d[2] : void 0;
    for (g && i(d[0], d[1], g) && (p = 1); ++h < p; )
      for (var v = d[h], y = o(v), x = -1, b = y.length; ++x < b; ) {
        var S = y[x], E = c[S];
        (E === void 0 || n(E, s[S]) && !u.call(c, S)) && (c[S] = v[S]);
      }
    return c;
  });
  return Fp = l, Fp;
}
var Hp, eE;
function AO() {
  if (eE) return Hp;
  eE = 1;
  var e = Jn(), n = Zn(), i = Ar();
  function o(s) {
    return function(u, l, c) {
      var d = Object(u);
      if (!n(u)) {
        var h = e(l, 3);
        u = i(u), l = function(g) {
          return h(d[g], g, d);
        };
      }
      var p = s(u, l, c);
      return p > -1 ? d[h ? u[p] : p] : void 0;
    };
  }
  return Hp = o, Hp;
}
var Bp, tE;
function jO() {
  if (tE) return Bp;
  tE = 1;
  var e = /\s/;
  function n(i) {
    for (var o = i.length; o-- && e.test(i.charAt(o)); )
      ;
    return o;
  }
  return Bp = n, Bp;
}
var Vp, nE;
function qO() {
  if (nE) return Vp;
  nE = 1;
  var e = jO(), n = /^\s+/;
  function i(o) {
    return o && o.slice(0, e(o) + 1).replace(n, "");
  }
  return Vp = i, Vp;
}
var Up, rE;
function LO() {
  if (rE) return Up;
  rE = 1;
  var e = qO(), n = rn(), i = mo(), o = NaN, s = /^[-+]0x[0-9a-f]+$/i, u = /^0b[01]+$/i, l = /^0o[0-7]+$/i, c = parseInt;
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
    var g = u.test(h);
    return g || l.test(h) ? c(h.slice(2), g ? 2 : 8) : s.test(h) ? o : +h;
  }
  return Up = d, Up;
}
var Gp, iE;
function gk() {
  if (iE) return Gp;
  iE = 1;
  var e = LO(), n = 1 / 0, i = 17976931348623157e292;
  function o(s) {
    if (!s)
      return s === 0 ? s : 0;
    if (s = e(s), s === n || s === -n) {
      var u = s < 0 ? -1 : 1;
      return u * i;
    }
    return s === s ? s : 0;
  }
  return Gp = o, Gp;
}
var Wp, oE;
function OO() {
  if (oE) return Wp;
  oE = 1;
  var e = gk();
  function n(i) {
    var o = e(i), s = o % 1;
    return o === o ? s ? o - s : o : 0;
  }
  return Wp = n, Wp;
}
var Yp, sE;
function DO() {
  if (sE) return Yp;
  sE = 1;
  var e = ak(), n = Jn(), i = OO(), o = Math.max;
  function s(u, l, c) {
    var d = u == null ? 0 : u.length;
    if (!d)
      return -1;
    var h = c == null ? 0 : i(c);
    return h < 0 && (h = o(d + h, 0)), e(u, n(l, 3), h);
  }
  return Yp = s, Yp;
}
var Xp, aE;
function zO() {
  if (aE) return Xp;
  aE = 1;
  var e = AO(), n = DO(), i = e(n);
  return Xp = i, Xp;
}
var Kp, uE;
function mk() {
  if (uE) return Kp;
  uE = 1;
  var e = ov();
  function n(i) {
    var o = i == null ? 0 : i.length;
    return o ? e(i, 1) : [];
  }
  return Kp = n, Kp;
}
var Qp, lE;
function $O() {
  if (lE) return Qp;
  lE = 1;
  var e = tv(), n = $N(), i = _i();
  function o(s, u) {
    return s == null ? s : e(s, n(u), i);
  }
  return Qp = o, Qp;
}
var Zp, cE;
function FO() {
  if (cE) return Zp;
  cE = 1;
  function e(n) {
    var i = n == null ? 0 : n.length;
    return i ? n[i - 1] : void 0;
  }
  return Zp = e, Zp;
}
var Jp, fE;
function HO() {
  if (fE) return Jp;
  fE = 1;
  var e = Nu(), n = nv(), i = Jn();
  function o(s, u) {
    var l = {};
    return u = i(u, 3), n(s, function(c, d, h) {
      e(l, d, u(c, d, h));
    }), l;
  }
  return Jp = o, Jp;
}
var eg, dE;
function av() {
  if (dE) return eg;
  dE = 1;
  var e = mo();
  function n(i, o, s) {
    for (var u = -1, l = i.length; ++u < l; ) {
      var c = i[u], d = o(c);
      if (d != null && (h === void 0 ? d === d && !e(d) : s(d, h)))
        var h = d, p = c;
    }
    return p;
  }
  return eg = n, eg;
}
var tg, hE;
function BO() {
  if (hE) return tg;
  hE = 1;
  function e(n, i) {
    return n > i;
  }
  return tg = e, tg;
}
var ng, pE;
function VO() {
  if (pE) return ng;
  pE = 1;
  var e = av(), n = BO(), i = wi();
  function o(s) {
    return s && s.length ? e(s, i, n) : void 0;
  }
  return ng = o, ng;
}
var rg, gE;
function vk() {
  if (gE) return rg;
  gE = 1;
  var e = Nu(), n = fo();
  function i(o, s, u) {
    (u !== void 0 && !n(o[s], u) || u === void 0 && !(s in o)) && e(o, s, u);
  }
  return rg = i, rg;
}
var ig, mE;
function UO() {
  if (mE) return ig;
  mE = 1;
  var e = vi(), n = Iu(), i = An(), o = "[object Object]", s = Function.prototype, u = Object.prototype, l = s.toString, c = u.hasOwnProperty, d = l.call(Object);
  function h(p) {
    if (!i(p) || e(p) != o)
      return !1;
    var g = n(p);
    if (g === null)
      return !0;
    var v = c.call(g, "constructor") && g.constructor;
    return typeof v == "function" && v instanceof v && l.call(v) == d;
  }
  return ig = h, ig;
}
var og, vE;
function yk() {
  if (vE) return og;
  vE = 1;
  function e(n, i) {
    if (!(i === "constructor" && typeof n[i] == "function") && i != "__proto__")
      return n[i];
  }
  return og = e, og;
}
var sg, yE;
function GO() {
  if (yE) return sg;
  yE = 1;
  var e = Ns(), n = _i();
  function i(o) {
    return e(o, n(o));
  }
  return sg = i, sg;
}
var ag, _E;
function WO() {
  if (_E) return ag;
  _E = 1;
  var e = vk(), n = kN(), i = LN(), o = RN(), s = DN(), u = ks(), l = dt(), c = uk(), d = po(), h = Cs(), p = rn(), g = UO(), v = Rs(), y = yk(), x = GO();
  function b(S, E, k, w, N, I, M) {
    var P = y(S, k), O = y(E, k), q = M.get(O);
    if (q) {
      e(S, k, q);
      return;
    }
    var W = I ? I(P, O, k + "", S, E, M) : void 0, H = W === void 0;
    if (H) {
      var X = l(O), V = !X && d(O), T = !X && !V && v(O);
      W = O, X || V || T ? l(P) ? W = P : c(P) ? W = o(P) : V ? (H = !1, W = n(O, !0)) : T ? (H = !1, W = i(O, !0)) : W = [] : g(O) || u(O) ? (W = P, u(P) ? W = x(P) : (!p(P) || h(P)) && (W = s(O))) : H = !1;
    }
    H && (M.set(O, W), N(W, O, w, I, M), M.delete(O)), e(S, k, W);
  }
  return ag = b, ag;
}
var ug, wE;
function YO() {
  if (wE) return ug;
  wE = 1;
  var e = Cu(), n = vk(), i = tv(), o = WO(), s = rn(), u = _i(), l = yk();
  function c(d, h, p, g, v) {
    d !== h && i(h, function(y, x) {
      if (v || (v = new e()), s(y))
        o(d, h, x, p, c, g, v);
      else {
        var b = g ? g(l(d, x), y, x + "", d, h, v) : void 0;
        b === void 0 && (b = y), n(d, x, b);
      }
    }, u);
  }
  return ug = c, ug;
}
var lg, xE;
function XO() {
  if (xE) return lg;
  xE = 1;
  var e = Lu(), n = Ou();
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
  return lg = i, lg;
}
var cg, SE;
function KO() {
  if (SE) return cg;
  SE = 1;
  var e = YO(), n = XO(), i = n(function(o, s, u) {
    e(o, s, u);
  });
  return cg = i, cg;
}
var fg, EE;
function _k() {
  if (EE) return fg;
  EE = 1;
  function e(n, i) {
    return n < i;
  }
  return fg = e, fg;
}
var dg, bE;
function QO() {
  if (bE) return dg;
  bE = 1;
  var e = av(), n = _k(), i = wi();
  function o(s) {
    return s && s.length ? e(s, i, n) : void 0;
  }
  return dg = o, dg;
}
var hg, CE;
function ZO() {
  if (CE) return hg;
  CE = 1;
  var e = av(), n = Jn(), i = _k();
  function o(s, u) {
    return s && s.length ? e(s, n(u, 2), i) : void 0;
  }
  return hg = o, hg;
}
var pg, NE;
function JO() {
  if (NE) return pg;
  NE = 1;
  var e = En(), n = function() {
    return e.Date.now();
  };
  return pg = n, pg;
}
var gg, kE;
function e3() {
  if (kE) return gg;
  kE = 1;
  var e = ku(), n = ju(), i = Ru(), o = rn(), s = Ms();
  function u(l, c, d, h) {
    if (!o(l))
      return l;
    c = n(c, l);
    for (var p = -1, g = c.length, v = g - 1, y = l; y != null && ++p < g; ) {
      var x = s(c[p]), b = d;
      if (x === "__proto__" || x === "constructor" || x === "prototype")
        return l;
      if (p != v) {
        var S = y[x];
        b = h ? h(S, x, y) : void 0, b === void 0 && (b = o(S) ? S : i(c[p + 1]) ? [] : {});
      }
      e(y, x, b), y = y[x];
    }
    return l;
  }
  return gg = u, gg;
}
var mg, RE;
function t3() {
  if (RE) return mg;
  RE = 1;
  var e = qu(), n = e3(), i = ju();
  function o(s, u, l) {
    for (var c = -1, d = u.length, h = {}; ++c < d; ) {
      var p = u[c], g = e(s, p);
      l(g, p) && n(h, i(p, s), g);
    }
    return h;
  }
  return mg = o, mg;
}
var vg, ME;
function n3() {
  if (ME) return vg;
  ME = 1;
  var e = t3(), n = QN();
  function i(o, s) {
    return e(o, s, function(u, l) {
      return n(o, l);
    });
  }
  return vg = i, vg;
}
var yg, TE;
function r3() {
  if (TE) return yg;
  TE = 1;
  var e = mk(), n = ok(), i = sk();
  function o(s) {
    return i(n(s, void 0, e), s + "");
  }
  return yg = o, yg;
}
var _g, IE;
function i3() {
  if (IE) return _g;
  IE = 1;
  var e = n3(), n = r3(), i = n(function(o, s) {
    return o == null ? {} : e(o, s);
  });
  return _g = i, _g;
}
var wg, PE;
function o3() {
  if (PE) return wg;
  PE = 1;
  var e = Math.ceil, n = Math.max;
  function i(o, s, u, l) {
    for (var c = -1, d = n(e((s - o) / (u || 1)), 0), h = Array(d); d--; )
      h[l ? d : ++c] = o, o += u;
    return h;
  }
  return wg = i, wg;
}
var xg, AE;
function s3() {
  if (AE) return xg;
  AE = 1;
  var e = o3(), n = Ou(), i = gk();
  function o(s) {
    return function(u, l, c) {
      return c && typeof c != "number" && n(u, l, c) && (l = c = void 0), u = i(u), l === void 0 ? (l = u, u = 0) : l = i(l), c = c === void 0 ? u < l ? 1 : -1 : i(c), e(u, l, c, s);
    };
  }
  return xg = o, xg;
}
var Sg, jE;
function a3() {
  if (jE) return Sg;
  jE = 1;
  var e = s3(), n = e();
  return Sg = n, Sg;
}
var Eg, qE;
function u3() {
  if (qE) return Eg;
  qE = 1;
  function e(n, i) {
    var o = n.length;
    for (n.sort(i); o--; )
      n[o] = n[o].value;
    return n;
  }
  return Eg = e, Eg;
}
var bg, LE;
function l3() {
  if (LE) return bg;
  LE = 1;
  var e = mo();
  function n(i, o) {
    if (i !== o) {
      var s = i !== void 0, u = i === null, l = i === i, c = e(i), d = o !== void 0, h = o === null, p = o === o, g = e(o);
      if (!h && !g && !c && i > o || c && d && p && !h && !g || u && d && p || !s && p || !l)
        return 1;
      if (!u && !c && !g && i < o || g && s && l && !u && !c || h && s && l || !d && l || !p)
        return -1;
    }
    return 0;
  }
  return bg = n, bg;
}
var Cg, OE;
function c3() {
  if (OE) return Cg;
  OE = 1;
  var e = l3();
  function n(i, o, s) {
    for (var u = -1, l = i.criteria, c = o.criteria, d = l.length, h = s.length; ++u < d; ) {
      var p = e(l[u], c[u]);
      if (p) {
        if (u >= h)
          return p;
        var g = s[u];
        return p * (g == "desc" ? -1 : 1);
      }
    }
    return i.index - o.index;
  }
  return Cg = n, Cg;
}
var Ng, DE;
function f3() {
  if (DE) return Ng;
  DE = 1;
  var e = Au(), n = qu(), i = Jn(), o = nk(), s = u3(), u = Mu(), l = c3(), c = wi(), d = dt();
  function h(p, g, v) {
    g.length ? g = e(g, function(b) {
      return d(b) ? function(S) {
        return n(S, b.length === 1 ? b[0] : b);
      } : b;
    }) : g = [c];
    var y = -1;
    g = e(g, u(i));
    var x = o(p, function(b, S, E) {
      var k = e(g, function(w) {
        return w(b);
      });
      return { criteria: k, index: ++y, value: b };
    });
    return s(x, function(b, S) {
      return l(b, S, v);
    });
  }
  return Ng = h, Ng;
}
var kg, zE;
function d3() {
  if (zE) return kg;
  zE = 1;
  var e = ov(), n = f3(), i = Lu(), o = Ou(), s = i(function(u, l) {
    if (u == null)
      return [];
    var c = l.length;
    return c > 1 && o(u, l[0], l[1]) ? l = [] : c > 2 && o(l[0], l[1], l[2]) && (l = [l[0]]), n(u, e(l, 1), []);
  });
  return kg = s, kg;
}
var Rg, $E;
function h3() {
  if ($E) return Rg;
  $E = 1;
  var e = XN(), n = 0;
  function i(o) {
    var s = ++n;
    return e(o) + s;
  }
  return Rg = i, Rg;
}
var Mg, FE;
function p3() {
  if (FE) return Mg;
  FE = 1;
  function e(n, i, o) {
    for (var s = -1, u = n.length, l = i.length, c = {}; ++s < u; ) {
      var d = s < l ? i[s] : void 0;
      o(c, n[s], d);
    }
    return c;
  }
  return Mg = e, Mg;
}
var Tg, HE;
function g3() {
  if (HE) return Tg;
  HE = 1;
  var e = ku(), n = p3();
  function i(o, s) {
    return n(o || [], s || [], e);
  }
  return Tg = i, Tg;
}
var Ig, BE;
function Je() {
  if (BE) return Ig;
  BE = 1;
  var e;
  if (typeof Vm == "function")
    try {
      e = {
        cloneDeep: IO(),
        constant: ev(),
        defaults: PO(),
        each: HN(),
        filter: JN(),
        find: zO(),
        flatten: mk(),
        forEach: FN(),
        forIn: $O(),
        has: ek(),
        isUndefined: tk(),
        last: FO(),
        map: rk(),
        mapValues: HO(),
        max: VO(),
        merge: KO(),
        min: QO(),
        minBy: ZO(),
        now: JO(),
        pick: i3(),
        range: a3(),
        reduce: ik(),
        sortBy: d3(),
        uniqueId: h3(),
        values: lk(),
        zipObject: g3()
      };
    } catch {
    }
  return e || (e = window._), Ig = e, Ig;
}
var Pg, VE;
function m3() {
  if (VE) return Pg;
  VE = 1, Pg = e;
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
  return Pg;
}
var Ag, UE;
function v3() {
  if (UE) return Ag;
  UE = 1;
  var e = Je(), n = wn().Graph, i = m3();
  Ag = s;
  var o = e.constant(1);
  function s(h, p) {
    if (h.nodeCount() <= 1)
      return [];
    var g = c(h, p || o), v = u(g.graph, g.buckets, g.zeroIdx);
    return e.flatten(e.map(v, function(y) {
      return h.outEdges(y.v, y.w);
    }), !0);
  }
  function u(h, p, g) {
    for (var v = [], y = p[p.length - 1], x = p[0], b; h.nodeCount(); ) {
      for (; b = x.dequeue(); )
        l(h, p, g, b);
      for (; b = y.dequeue(); )
        l(h, p, g, b);
      if (h.nodeCount()) {
        for (var S = p.length - 2; S > 0; --S)
          if (b = p[S].dequeue(), b) {
            v = v.concat(l(h, p, g, b, !0));
            break;
          }
      }
    }
    return v;
  }
  function l(h, p, g, v, y) {
    var x = y ? [] : void 0;
    return e.forEach(h.inEdges(v.v), function(b) {
      var S = h.edge(b), E = h.node(b.v);
      y && x.push({ v: b.v, w: b.w }), E.out -= S, d(p, g, E);
    }), e.forEach(h.outEdges(v.v), function(b) {
      var S = h.edge(b), E = b.w, k = h.node(E);
      k.in -= S, d(p, g, k);
    }), h.removeNode(v.v), x;
  }
  function c(h, p) {
    var g = new n(), v = 0, y = 0;
    e.forEach(h.nodes(), function(S) {
      g.setNode(S, { v: S, in: 0, out: 0 });
    }), e.forEach(h.edges(), function(S) {
      var E = g.edge(S.v, S.w) || 0, k = p(S), w = E + k;
      g.setEdge(S.v, S.w, w), y = Math.max(y, g.node(S.v).out += k), v = Math.max(v, g.node(S.w).in += k);
    });
    var x = e.range(y + v + 3).map(function() {
      return new i();
    }), b = v + 1;
    return e.forEach(g.nodes(), function(S) {
      d(x, b, g.node(S));
    }), { graph: g, buckets: x, zeroIdx: b };
  }
  function d(h, p, g) {
    g.out ? g.in ? h[g.out - g.in + p].enqueue(g) : h[h.length - 1].enqueue(g) : h[0].enqueue(g);
  }
  return Ag;
}
var jg, GE;
function y3() {
  if (GE) return jg;
  GE = 1;
  var e = Je(), n = v3();
  jg = {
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
      e.has(d, p) || (d[p] = !0, c[p] = !0, e.forEach(u.outEdges(p), function(g) {
        e.has(c, g.w) ? l.push(g) : h(g.w);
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
  return jg;
}
var qg, WE;
function $t() {
  if (WE) return qg;
  WE = 1;
  var e = Je(), n = wn().Graph;
  qg = {
    addDummyNode: i,
    simplify: o,
    asNonCompoundGraph: s,
    successorWeights: u,
    predecessorWeights: l,
    intersectRect: c,
    buildLayerMatrix: d,
    normalizeRanks: h,
    removeEmptyRanks: p,
    addBorderNode: g,
    maxRank: v,
    partition: y,
    time: x,
    notime: b
  };
  function i(S, E, k, w) {
    var N;
    do
      N = e.uniqueId(w);
    while (S.hasNode(N));
    return k.dummy = E, S.setNode(N, k), N;
  }
  function o(S) {
    var E = new n().setGraph(S.graph());
    return e.forEach(S.nodes(), function(k) {
      E.setNode(k, S.node(k));
    }), e.forEach(S.edges(), function(k) {
      var w = E.edge(k.v, k.w) || { weight: 0, minlen: 1 }, N = S.edge(k);
      E.setEdge(k.v, k.w, {
        weight: w.weight + N.weight,
        minlen: Math.max(w.minlen, N.minlen)
      });
    }), E;
  }
  function s(S) {
    var E = new n({ multigraph: S.isMultigraph() }).setGraph(S.graph());
    return e.forEach(S.nodes(), function(k) {
      S.children(k).length || E.setNode(k, S.node(k));
    }), e.forEach(S.edges(), function(k) {
      E.setEdge(k, S.edge(k));
    }), E;
  }
  function u(S) {
    var E = e.map(S.nodes(), function(k) {
      var w = {};
      return e.forEach(S.outEdges(k), function(N) {
        w[N.w] = (w[N.w] || 0) + S.edge(N).weight;
      }), w;
    });
    return e.zipObject(S.nodes(), E);
  }
  function l(S) {
    var E = e.map(S.nodes(), function(k) {
      var w = {};
      return e.forEach(S.inEdges(k), function(N) {
        w[N.v] = (w[N.v] || 0) + S.edge(N).weight;
      }), w;
    });
    return e.zipObject(S.nodes(), E);
  }
  function c(S, E) {
    var k = S.x, w = S.y, N = E.x - k, I = E.y - w, M = S.width / 2, P = S.height / 2;
    if (!N && !I)
      throw new Error("Not possible to find intersection inside of the rectangle");
    var O, q;
    return Math.abs(I) * M > Math.abs(N) * P ? (I < 0 && (P = -P), O = P * N / I, q = P) : (N < 0 && (M = -M), O = M, q = M * I / N), { x: k + O, y: w + q };
  }
  function d(S) {
    var E = e.map(e.range(v(S) + 1), function() {
      return [];
    });
    return e.forEach(S.nodes(), function(k) {
      var w = S.node(k), N = w.rank;
      e.isUndefined(N) || (E[N][w.order] = k);
    }), E;
  }
  function h(S) {
    var E = e.min(e.map(S.nodes(), function(k) {
      return S.node(k).rank;
    }));
    e.forEach(S.nodes(), function(k) {
      var w = S.node(k);
      e.has(w, "rank") && (w.rank -= E);
    });
  }
  function p(S) {
    var E = e.min(e.map(S.nodes(), function(I) {
      return S.node(I).rank;
    })), k = [];
    e.forEach(S.nodes(), function(I) {
      var M = S.node(I).rank - E;
      k[M] || (k[M] = []), k[M].push(I);
    });
    var w = 0, N = S.graph().nodeRankFactor;
    e.forEach(k, function(I, M) {
      e.isUndefined(I) && M % N !== 0 ? --w : w && e.forEach(I, function(P) {
        S.node(P).rank += w;
      });
    });
  }
  function g(S, E, k, w) {
    var N = {
      width: 0,
      height: 0
    };
    return arguments.length >= 4 && (N.rank = k, N.order = w), i(S, "border", N, E);
  }
  function v(S) {
    return e.max(e.map(S.nodes(), function(E) {
      var k = S.node(E).rank;
      if (!e.isUndefined(k))
        return k;
    }));
  }
  function y(S, E) {
    var k = { lhs: [], rhs: [] };
    return e.forEach(S, function(w) {
      E(w) ? k.lhs.push(w) : k.rhs.push(w);
    }), k;
  }
  function x(S, E) {
    var k = e.now();
    try {
      return E();
    } finally {
      console.log(S + " time: " + (e.now() - k) + "ms");
    }
  }
  function b(S, E) {
    return E();
  }
  return qg;
}
var Lg, YE;
function _3() {
  if (YE) return Lg;
  YE = 1;
  var e = Je(), n = $t();
  Lg = {
    run: i,
    undo: s
  };
  function i(u) {
    u.graph().dummyChains = [], e.forEach(u.edges(), function(l) {
      o(u, l);
    });
  }
  function o(u, l) {
    var c = l.v, d = u.node(c).rank, h = l.w, p = u.node(h).rank, g = l.name, v = u.edge(l), y = v.labelRank;
    if (p !== d + 1) {
      u.removeEdge(l);
      var x, b, S;
      for (S = 0, ++d; d < p; ++S, ++d)
        v.points = [], b = {
          width: 0,
          height: 0,
          edgeLabel: v,
          edgeObj: l,
          rank: d
        }, x = n.addDummyNode(u, "edge", b, "_d"), d === y && (b.width = v.width, b.height = v.height, b.dummy = "edge-label", b.labelpos = v.labelpos), u.setEdge(c, x, { weight: v.weight }, g), S === 0 && u.graph().dummyChains.push(x), c = x;
      u.setEdge(c, h, { weight: v.weight }, g);
    }
  }
  function s(u) {
    e.forEach(u.graph().dummyChains, function(l) {
      var c = u.node(l), d = c.edgeLabel, h;
      for (u.setEdge(c.edgeObj, d); c.dummy; )
        h = u.successors(l)[0], u.removeNode(l), d.points.push({ x: c.x, y: c.y }), c.dummy === "edge-label" && (d.x = c.x, d.y = c.y, d.width = c.width, d.height = c.height), l = h, c = u.node(l);
    });
  }
  return Lg;
}
var Og, XE;
function su() {
  if (XE) return Og;
  XE = 1;
  var e = Je();
  Og = {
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
  return Og;
}
var Dg, KE;
function wk() {
  if (KE) return Dg;
  KE = 1;
  var e = Je(), n = wn().Graph, i = su().slack;
  Dg = o;
  function o(c) {
    var d = new n({ directed: !1 }), h = c.nodes()[0], p = c.nodeCount();
    d.setNode(h, {});
    for (var g, v; s(d, c) < p; )
      g = u(d, c), v = d.hasNode(g.v) ? i(c, g) : -i(c, g), l(d, c, v);
    return d;
  }
  function s(c, d) {
    function h(p) {
      e.forEach(d.nodeEdges(p), function(g) {
        var v = g.v, y = p === v ? g.w : v;
        !c.hasNode(y) && !i(d, g) && (c.setNode(y, {}), c.setEdge(p, y, {}), h(y));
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
  return Dg;
}
var zg, QE;
function w3() {
  if (QE) return zg;
  QE = 1;
  var e = Je(), n = wk(), i = su().slack, o = su().longestPath, s = wn().alg.preorder, u = wn().alg.postorder, l = $t().simplify;
  zg = c, c.initLowLimValues = g, c.initCutValues = d, c.calcCutValue = p, c.leaveEdge = y, c.enterEdge = x, c.exchangeEdges = b;
  function c(w) {
    w = l(w), o(w);
    var N = n(w);
    g(N), d(N, w);
    for (var I, M; I = y(N); )
      M = x(N, w, I), b(N, w, I, M);
  }
  function d(w, N) {
    var I = u(w, w.nodes());
    I = I.slice(0, I.length - 1), e.forEach(I, function(M) {
      h(w, N, M);
    });
  }
  function h(w, N, I) {
    var M = w.node(I), P = M.parent;
    w.edge(I, P).cutvalue = p(w, N, I);
  }
  function p(w, N, I) {
    var M = w.node(I), P = M.parent, O = !0, q = N.edge(I, P), W = 0;
    return q || (O = !1, q = N.edge(P, I)), W = q.weight, e.forEach(N.nodeEdges(I), function(H) {
      var X = H.v === I, V = X ? H.w : H.v;
      if (V !== P) {
        var T = X === O, U = N.edge(H).weight;
        if (W += T ? U : -U, E(w, I, V)) {
          var Y = w.edge(I, V).cutvalue;
          W += T ? -Y : Y;
        }
      }
    }), W;
  }
  function g(w, N) {
    arguments.length < 2 && (N = w.nodes()[0]), v(w, {}, 1, N);
  }
  function v(w, N, I, M, P) {
    var O = I, q = w.node(M);
    return N[M] = !0, e.forEach(w.neighbors(M), function(W) {
      e.has(N, W) || (I = v(w, N, I, W, M));
    }), q.low = O, q.lim = I++, P ? q.parent = P : delete q.parent, I;
  }
  function y(w) {
    return e.find(w.edges(), function(N) {
      return w.edge(N).cutvalue < 0;
    });
  }
  function x(w, N, I) {
    var M = I.v, P = I.w;
    N.hasEdge(M, P) || (M = I.w, P = I.v);
    var O = w.node(M), q = w.node(P), W = O, H = !1;
    O.lim > q.lim && (W = q, H = !0);
    var X = e.filter(N.edges(), function(V) {
      return H === k(w, w.node(V.v), W) && H !== k(w, w.node(V.w), W);
    });
    return e.minBy(X, function(V) {
      return i(N, V);
    });
  }
  function b(w, N, I, M) {
    var P = I.v, O = I.w;
    w.removeEdge(P, O), w.setEdge(M.v, M.w, {}), g(w), d(w, N), S(w, N);
  }
  function S(w, N) {
    var I = e.find(w.nodes(), function(P) {
      return !N.node(P).parent;
    }), M = s(w, I);
    M = M.slice(1), e.forEach(M, function(P) {
      var O = w.node(P).parent, q = N.edge(P, O), W = !1;
      q || (q = N.edge(O, P), W = !0), N.node(P).rank = N.node(O).rank + (W ? q.minlen : -q.minlen);
    });
  }
  function E(w, N, I) {
    return w.hasEdge(N, I);
  }
  function k(w, N, I) {
    return I.low <= N.lim && N.lim <= I.lim;
  }
  return zg;
}
var $g, ZE;
function x3() {
  if (ZE) return $g;
  ZE = 1;
  var e = su(), n = e.longestPath, i = wk(), o = w3();
  $g = s;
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
  return $g;
}
var Fg, JE;
function S3() {
  if (JE) return Fg;
  JE = 1;
  var e = Je();
  Fg = n;
  function n(s) {
    var u = o(s);
    e.forEach(s.graph().dummyChains, function(l) {
      for (var c = s.node(l), d = c.edgeObj, h = i(s, u, d.v, d.w), p = h.path, g = h.lca, v = 0, y = p[v], x = !0; l !== d.w; ) {
        if (c = s.node(l), x) {
          for (; (y = p[v]) !== g && s.node(y).maxRank < c.rank; )
            v++;
          y === g && (x = !1);
        }
        if (!x) {
          for (; v < p.length - 1 && s.node(y = p[v + 1]).minRank <= c.rank; )
            v++;
          y = p[v];
        }
        s.setParent(l, y), l = s.successors(l)[0];
      }
    });
  }
  function i(s, u, l, c) {
    var d = [], h = [], p = Math.min(u[l].low, u[c].low), g = Math.max(u[l].lim, u[c].lim), v, y;
    v = l;
    do
      v = s.parent(v), d.push(v);
    while (v && (u[v].low > p || g > u[v].lim));
    for (y = v, v = c; (v = s.parent(v)) !== y; )
      h.push(v);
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
  return Fg;
}
var Hg, eb;
function E3() {
  if (eb) return Hg;
  eb = 1;
  var e = Je(), n = $t();
  Hg = {
    run: i,
    cleanup: l
  };
  function i(c) {
    var d = n.addDummyNode(c, "root", {}, "_root"), h = s(c), p = e.max(e.values(h)) - 1, g = 2 * p + 1;
    c.graph().nestingRoot = d, e.forEach(c.edges(), function(y) {
      c.edge(y).minlen *= g;
    });
    var v = u(c) + 1;
    e.forEach(c.children(), function(y) {
      o(c, d, g, v, p, h, y);
    }), c.graph().nodeRankFactor = g;
  }
  function o(c, d, h, p, g, v, y) {
    var x = c.children(y);
    if (!x.length) {
      y !== d && c.setEdge(d, y, { weight: 0, minlen: h });
      return;
    }
    var b = n.addBorderNode(c, "_bt"), S = n.addBorderNode(c, "_bb"), E = c.node(y);
    c.setParent(b, y), E.borderTop = b, c.setParent(S, y), E.borderBottom = S, e.forEach(x, function(k) {
      o(c, d, h, p, g, v, k);
      var w = c.node(k), N = w.borderTop ? w.borderTop : k, I = w.borderBottom ? w.borderBottom : k, M = w.borderTop ? p : 2 * p, P = N !== I ? 1 : g - v[y] + 1;
      c.setEdge(b, N, {
        weight: M,
        minlen: P,
        nestingEdge: !0
      }), c.setEdge(I, S, {
        weight: M,
        minlen: P,
        nestingEdge: !0
      });
    }), c.parent(y) || c.setEdge(d, b, { weight: 0, minlen: g + v[y] });
  }
  function s(c) {
    var d = {};
    function h(p, g) {
      var v = c.children(p);
      v && v.length && e.forEach(v, function(y) {
        h(y, g + 1);
      }), d[p] = g;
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
  return Hg;
}
var Bg, tb;
function b3() {
  if (tb) return Bg;
  tb = 1;
  var e = Je(), n = $t();
  Bg = i;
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
    var p = { width: 0, height: 0, rank: h, borderType: u }, g = d[u][h - 1], v = n.addDummyNode(s, "border", p, l);
    d[u][h] = v, s.setParent(v, c), g && s.setEdge(g, v, { weight: 1 });
  }
  return Bg;
}
var Vg, nb;
function C3() {
  if (nb) return Vg;
  nb = 1;
  var e = Je();
  Vg = {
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
      var g = h.edge(p);
      e.forEach(g.points, l), e.has(g, "y") && l(g);
    });
  }
  function l(h) {
    h.y = -h.y;
  }
  function c(h) {
    e.forEach(h.nodes(), function(p) {
      d(h.node(p));
    }), e.forEach(h.edges(), function(p) {
      var g = h.edge(p);
      e.forEach(g.points, d), e.has(g, "x") && d(g);
    });
  }
  function d(h) {
    var p = h.x;
    h.x = h.y, h.y = p;
  }
  return Vg;
}
var Ug, rb;
function N3() {
  if (rb) return Ug;
  rb = 1;
  var e = Je();
  Ug = n;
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
  return Ug;
}
var Gg, ib;
function k3() {
  if (ib) return Gg;
  ib = 1;
  var e = Je();
  Gg = n;
  function n(o, s) {
    for (var u = 0, l = 1; l < s.length; ++l)
      u += i(o, s[l - 1], s[l]);
    return u;
  }
  function i(o, s, u) {
    for (var l = e.zipObject(
      u,
      e.map(u, function(v, y) {
        return y;
      })
    ), c = e.flatten(e.map(s, function(v) {
      return e.sortBy(e.map(o.outEdges(v), function(y) {
        return { pos: l[y.w], weight: o.edge(y).weight };
      }), "pos");
    }), !0), d = 1; d < u.length; ) d <<= 1;
    var h = 2 * d - 1;
    d -= 1;
    var p = e.map(new Array(h), function() {
      return 0;
    }), g = 0;
    return e.forEach(c.forEach(function(v) {
      var y = v.pos + d;
      p[y] += v.weight;
      for (var x = 0; y > 0; )
        y % 2 && (x += p[y + 1]), y = y - 1 >> 1, p[y] += v.weight;
      g += v.weight * x;
    })), g;
  }
  return Gg;
}
var Wg, ob;
function R3() {
  if (ob) return Wg;
  ob = 1;
  var e = Je();
  Wg = n;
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
  return Wg;
}
var Yg, sb;
function M3() {
  if (sb) return Yg;
  sb = 1;
  var e = Je();
  Yg = n;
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
  return Yg;
}
var Xg, ab;
function T3() {
  if (ab) return Xg;
  ab = 1;
  var e = Je(), n = $t();
  Xg = i;
  function i(u, l) {
    var c = n.partition(u, function(b) {
      return e.has(b, "barycenter");
    }), d = c.lhs, h = e.sortBy(c.rhs, function(b) {
      return -b.i;
    }), p = [], g = 0, v = 0, y = 0;
    d.sort(s(!!l)), y = o(p, h, y), e.forEach(d, function(b) {
      y += b.vs.length, p.push(b.vs), g += b.barycenter * b.weight, v += b.weight, y = o(p, h, y);
    });
    var x = { vs: e.flatten(p, !0) };
    return v && (x.barycenter = g / v, x.weight = v), x;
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
  return Xg;
}
var Kg, ub;
function I3() {
  if (ub) return Kg;
  ub = 1;
  var e = Je(), n = R3(), i = M3(), o = T3();
  Kg = s;
  function s(c, d, h, p) {
    var g = c.children(d), v = c.node(d), y = v ? v.borderLeft : void 0, x = v ? v.borderRight : void 0, b = {};
    y && (g = e.filter(g, function(I) {
      return I !== y && I !== x;
    }));
    var S = n(c, g);
    e.forEach(S, function(I) {
      if (c.children(I.v).length) {
        var M = s(c, I.v, h, p);
        b[I.v] = M, e.has(M, "barycenter") && l(I, M);
      }
    });
    var E = i(S, h);
    u(E, b);
    var k = o(E, p);
    if (y && (k.vs = e.flatten([y, k.vs, x], !0), c.predecessors(y).length)) {
      var w = c.node(c.predecessors(y)[0]), N = c.node(c.predecessors(x)[0]);
      e.has(k, "barycenter") || (k.barycenter = 0, k.weight = 0), k.barycenter = (k.barycenter * k.weight + w.order + N.order) / (k.weight + 2), k.weight += 2;
    }
    return k;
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
  return Kg;
}
var Qg, lb;
function P3() {
  if (lb) return Qg;
  lb = 1;
  var e = Je(), n = wn().Graph;
  Qg = i;
  function i(s, u, l) {
    var c = o(s), d = new n({ compound: !0 }).setGraph({ root: c }).setDefaultNodeLabel(function(h) {
      return s.node(h);
    });
    return e.forEach(s.nodes(), function(h) {
      var p = s.node(h), g = s.parent(h);
      (p.rank === u || p.minRank <= u && u <= p.maxRank) && (d.setNode(h), d.setParent(h, g || c), e.forEach(s[l](h), function(v) {
        var y = v.v === h ? v.w : v.v, x = d.edge(y, h), b = e.isUndefined(x) ? 0 : x.weight;
        d.setEdge(y, h, { weight: s.edge(v).weight + b });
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
  return Qg;
}
var Zg, cb;
function A3() {
  if (cb) return Zg;
  cb = 1;
  var e = Je();
  Zg = n;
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
  return Zg;
}
var Jg, fb;
function j3() {
  if (fb) return Jg;
  fb = 1;
  var e = Je(), n = N3(), i = k3(), o = I3(), s = P3(), u = A3(), l = wn().Graph, c = $t();
  Jg = d;
  function d(v) {
    var y = c.maxRank(v), x = h(v, e.range(1, y + 1), "inEdges"), b = h(v, e.range(y - 1, -1, -1), "outEdges"), S = n(v);
    g(v, S);
    for (var E = Number.POSITIVE_INFINITY, k, w = 0, N = 0; N < 4; ++w, ++N) {
      p(w % 2 ? x : b, w % 4 >= 2), S = c.buildLayerMatrix(v);
      var I = i(v, S);
      I < E && (N = 0, k = e.cloneDeep(S), E = I);
    }
    g(v, k);
  }
  function h(v, y, x) {
    return e.map(y, function(b) {
      return s(v, b, x);
    });
  }
  function p(v, y) {
    var x = new l();
    e.forEach(v, function(b) {
      var S = b.graph().root, E = o(b, S, x, y);
      e.forEach(E.vs, function(k, w) {
        b.node(k).order = w;
      }), u(b, x, E.vs);
    });
  }
  function g(v, y) {
    e.forEach(y, function(x) {
      e.forEach(x, function(b, S) {
        v.node(b).order = S;
      });
    });
  }
  return Jg;
}
var em, db;
function q3() {
  if (db) return em;
  db = 1;
  var e = Je(), n = wn().Graph, i = $t();
  em = {
    positionX: x,
    findType1Conflicts: o,
    findType2Conflicts: s,
    addConflict: l,
    hasConflict: c,
    verticalAlignment: d,
    horizontalCompaction: h,
    alignCoordinates: v,
    findSmallestWidthAlignment: g,
    balance: y
  };
  function o(E, k) {
    var w = {};
    function N(I, M) {
      var P = 0, O = 0, q = I.length, W = e.last(M);
      return e.forEach(M, function(H, X) {
        var V = u(E, H), T = V ? E.node(V).order : q;
        (V || H === W) && (e.forEach(M.slice(O, X + 1), function(U) {
          e.forEach(E.predecessors(U), function(Y) {
            var Z = E.node(Y), F = Z.order;
            (F < P || T < F) && !(Z.dummy && E.node(U).dummy) && l(w, Y, U);
          });
        }), O = X + 1, P = T);
      }), M;
    }
    return e.reduce(k, N), w;
  }
  function s(E, k) {
    var w = {};
    function N(M, P, O, q, W) {
      var H;
      e.forEach(e.range(P, O), function(X) {
        H = M[X], E.node(H).dummy && e.forEach(E.predecessors(H), function(V) {
          var T = E.node(V);
          T.dummy && (T.order < q || T.order > W) && l(w, V, H);
        });
      });
    }
    function I(M, P) {
      var O = -1, q, W = 0;
      return e.forEach(P, function(H, X) {
        if (E.node(H).dummy === "border") {
          var V = E.predecessors(H);
          V.length && (q = E.node(V[0]).order, N(P, W, X, O, q), W = X, O = q);
        }
        N(P, W, P.length, q, M.length);
      }), P;
    }
    return e.reduce(k, I), w;
  }
  function u(E, k) {
    if (E.node(k).dummy)
      return e.find(E.predecessors(k), function(w) {
        return E.node(w).dummy;
      });
  }
  function l(E, k, w) {
    if (k > w) {
      var N = k;
      k = w, w = N;
    }
    var I = E[k];
    I || (E[k] = I = {}), I[w] = !0;
  }
  function c(E, k, w) {
    if (k > w) {
      var N = k;
      k = w, w = N;
    }
    return e.has(E[k], w);
  }
  function d(E, k, w, N) {
    var I = {}, M = {}, P = {};
    return e.forEach(k, function(O) {
      e.forEach(O, function(q, W) {
        I[q] = q, M[q] = q, P[q] = W;
      });
    }), e.forEach(k, function(O) {
      var q = -1;
      e.forEach(O, function(W) {
        var H = N(W);
        if (H.length) {
          H = e.sortBy(H, function(Y) {
            return P[Y];
          });
          for (var X = (H.length - 1) / 2, V = Math.floor(X), T = Math.ceil(X); V <= T; ++V) {
            var U = H[V];
            M[W] === W && q < P[U] && !c(w, W, U) && (M[U] = W, M[W] = I[W] = I[U], q = P[U]);
          }
        }
      });
    }), { root: I, align: M };
  }
  function h(E, k, w, N, I) {
    var M = {}, P = p(E, k, w, I), O = I ? "borderLeft" : "borderRight";
    function q(X, V) {
      for (var T = P.nodes(), U = T.pop(), Y = {}; U; )
        Y[U] ? X(U) : (Y[U] = !0, T.push(U), T = T.concat(V(U))), U = T.pop();
    }
    function W(X) {
      M[X] = P.inEdges(X).reduce(function(V, T) {
        return Math.max(V, M[T.v] + P.edge(T));
      }, 0);
    }
    function H(X) {
      var V = P.outEdges(X).reduce(function(U, Y) {
        return Math.min(U, M[Y.w] - P.edge(Y));
      }, Number.POSITIVE_INFINITY), T = E.node(X);
      V !== Number.POSITIVE_INFINITY && T.borderType !== O && (M[X] = Math.max(M[X], V));
    }
    return q(W, P.predecessors.bind(P)), q(H, P.successors.bind(P)), e.forEach(N, function(X) {
      M[X] = M[w[X]];
    }), M;
  }
  function p(E, k, w, N) {
    var I = new n(), M = E.graph(), P = b(M.nodesep, M.edgesep, N);
    return e.forEach(k, function(O) {
      var q;
      e.forEach(O, function(W) {
        var H = w[W];
        if (I.setNode(H), q) {
          var X = w[q], V = I.edge(X, H);
          I.setEdge(X, H, Math.max(P(E, W, q), V || 0));
        }
        q = W;
      });
    }), I;
  }
  function g(E, k) {
    return e.minBy(e.values(k), function(w) {
      var N = Number.NEGATIVE_INFINITY, I = Number.POSITIVE_INFINITY;
      return e.forIn(w, function(M, P) {
        var O = S(E, P) / 2;
        N = Math.max(M + O, N), I = Math.min(M - O, I);
      }), N - I;
    });
  }
  function v(E, k) {
    var w = e.values(k), N = e.min(w), I = e.max(w);
    e.forEach(["u", "d"], function(M) {
      e.forEach(["l", "r"], function(P) {
        var O = M + P, q = E[O], W;
        if (q !== k) {
          var H = e.values(q);
          W = P === "l" ? N - e.min(H) : I - e.max(H), W && (E[O] = e.mapValues(q, function(X) {
            return X + W;
          }));
        }
      });
    });
  }
  function y(E, k) {
    return e.mapValues(E.ul, function(w, N) {
      if (k)
        return E[k.toLowerCase()][N];
      var I = e.sortBy(e.map(E, N));
      return (I[1] + I[2]) / 2;
    });
  }
  function x(E) {
    var k = i.buildLayerMatrix(E), w = e.merge(
      o(E, k),
      s(E, k)
    ), N = {}, I;
    e.forEach(["u", "d"], function(P) {
      I = P === "u" ? k : e.values(k).reverse(), e.forEach(["l", "r"], function(O) {
        O === "r" && (I = e.map(I, function(X) {
          return e.values(X).reverse();
        }));
        var q = (P === "u" ? E.predecessors : E.successors).bind(E), W = d(E, I, w, q), H = h(
          E,
          I,
          W.root,
          W.align,
          O === "r"
        );
        O === "r" && (H = e.mapValues(H, function(X) {
          return -X;
        })), N[P + O] = H;
      });
    });
    var M = g(E, N);
    return v(N, M), y(N, E.graph().align);
  }
  function b(E, k, w) {
    return function(N, I, M) {
      var P = N.node(I), O = N.node(M), q = 0, W;
      if (q += P.width / 2, e.has(P, "labelpos"))
        switch (P.labelpos.toLowerCase()) {
          case "l":
            W = -P.width / 2;
            break;
          case "r":
            W = P.width / 2;
            break;
        }
      if (W && (q += w ? W : -W), W = 0, q += (P.dummy ? k : E) / 2, q += (O.dummy ? k : E) / 2, q += O.width / 2, e.has(O, "labelpos"))
        switch (O.labelpos.toLowerCase()) {
          case "l":
            W = O.width / 2;
            break;
          case "r":
            W = -O.width / 2;
            break;
        }
      return W && (q += w ? W : -W), W = 0, q;
    };
  }
  function S(E, k) {
    return E.node(k).width;
  }
  return em;
}
var tm, hb;
function L3() {
  if (hb) return tm;
  hb = 1;
  var e = Je(), n = $t(), i = q3().positionX;
  tm = o;
  function o(u) {
    u = n.asNonCompoundGraph(u), s(u), e.forEach(i(u), function(l, c) {
      u.node(c).x = l;
    });
  }
  function s(u) {
    var l = n.buildLayerMatrix(u), c = u.graph().ranksep, d = 0;
    e.forEach(l, function(h) {
      var p = e.max(e.map(h, function(g) {
        return u.node(g).height;
      }));
      e.forEach(h, function(g) {
        u.node(g).y = d + p / 2;
      }), d += p + c;
    });
  }
  return tm;
}
var nm, pb;
function O3() {
  if (pb) return nm;
  pb = 1;
  var e = Je(), n = y3(), i = _3(), o = x3(), s = $t().normalizeRanks, u = S3(), l = $t().removeEmptyRanks, c = E3(), d = b3(), h = C3(), p = j3(), g = L3(), v = $t(), y = wn().Graph;
  nm = x;
  function x($, Q) {
    var J = Q && Q.debugTiming ? v.time : v.notime;
    J("layout", function() {
      var ne = J("  buildLayoutGraph", function() {
        return q($);
      });
      J("  runLayout", function() {
        b(ne, J);
      }), J("  updateInputGraph", function() {
        S($, ne);
      });
    });
  }
  function b($, Q) {
    Q("    makeSpaceForEdgeLabels", function() {
      W($);
    }), Q("    removeSelfEdges", function() {
      z($);
    }), Q("    acyclic", function() {
      n.run($);
    }), Q("    nestingGraph.run", function() {
      c.run($);
    }), Q("    rank", function() {
      o(v.asNonCompoundGraph($));
    }), Q("    injectEdgeLabelProxies", function() {
      H($);
    }), Q("    removeEmptyRanks", function() {
      l($);
    }), Q("    nestingGraph.cleanup", function() {
      c.cleanup($);
    }), Q("    normalizeRanks", function() {
      s($);
    }), Q("    assignRankMinMax", function() {
      X($);
    }), Q("    removeEdgeLabelProxies", function() {
      V($);
    }), Q("    normalize.run", function() {
      i.run($);
    }), Q("    parentDummyChains", function() {
      u($);
    }), Q("    addBorderSegments", function() {
      d($);
    }), Q("    order", function() {
      p($);
    }), Q("    insertSelfEdges", function() {
      B($);
    }), Q("    adjustCoordinateSystem", function() {
      h.adjust($);
    }), Q("    position", function() {
      g($);
    }), Q("    positionSelfEdges", function() {
      A($);
    }), Q("    removeBorderNodes", function() {
      F($);
    }), Q("    normalize.undo", function() {
      i.undo($);
    }), Q("    fixupEdgeLabelCoords", function() {
      Y($);
    }), Q("    undoCoordinateSystem", function() {
      h.undo($);
    }), Q("    translateGraph", function() {
      T($);
    }), Q("    assignNodeIntersects", function() {
      U($);
    }), Q("    reversePoints", function() {
      Z($);
    }), Q("    acyclic.undo", function() {
      n.undo($);
    });
  }
  function S($, Q) {
    e.forEach($.nodes(), function(J) {
      var ne = $.node(J), j = Q.node(J);
      ne && (ne.x = j.x, ne.y = j.y, Q.children(J).length && (ne.width = j.width, ne.height = j.height));
    }), e.forEach($.edges(), function(J) {
      var ne = $.edge(J), j = Q.edge(J);
      ne.points = j.points, e.has(j, "x") && (ne.x = j.x, ne.y = j.y);
    }), $.graph().width = Q.graph().width, $.graph().height = Q.graph().height;
  }
  var E = ["nodesep", "edgesep", "ranksep", "marginx", "marginy"], k = { ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "tb" }, w = ["acyclicer", "ranker", "rankdir", "align"], N = ["width", "height"], I = { width: 0, height: 0 }, M = ["minlen", "weight", "width", "height", "labeloffset"], P = {
    minlen: 1,
    weight: 1,
    width: 0,
    height: 0,
    labeloffset: 10,
    labelpos: "r"
  }, O = ["labelpos"];
  function q($) {
    var Q = new y({ multigraph: !0, compound: !0 }), J = ue($.graph());
    return Q.setGraph(e.merge(
      {},
      k,
      D(J, E),
      e.pick(J, w)
    )), e.forEach($.nodes(), function(ne) {
      var j = ue($.node(ne));
      Q.setNode(ne, e.defaults(D(j, N), I)), Q.setParent(ne, $.parent(ne));
    }), e.forEach($.edges(), function(ne) {
      var j = ue($.edge(ne));
      Q.setEdge(ne, e.merge(
        {},
        P,
        D(j, M),
        e.pick(j, O)
      ));
    }), Q;
  }
  function W($) {
    var Q = $.graph();
    Q.ranksep /= 2, e.forEach($.edges(), function(J) {
      var ne = $.edge(J);
      ne.minlen *= 2, ne.labelpos.toLowerCase() !== "c" && (Q.rankdir === "TB" || Q.rankdir === "BT" ? ne.width += ne.labeloffset : ne.height += ne.labeloffset);
    });
  }
  function H($) {
    e.forEach($.edges(), function(Q) {
      var J = $.edge(Q);
      if (J.width && J.height) {
        var ne = $.node(Q.v), j = $.node(Q.w), te = { rank: (j.rank - ne.rank) / 2 + ne.rank, e: Q };
        v.addDummyNode($, "edge-proxy", te, "_ep");
      }
    });
  }
  function X($) {
    var Q = 0;
    e.forEach($.nodes(), function(J) {
      var ne = $.node(J);
      ne.borderTop && (ne.minRank = $.node(ne.borderTop).rank, ne.maxRank = $.node(ne.borderBottom).rank, Q = e.max(Q, ne.maxRank));
    }), $.graph().maxRank = Q;
  }
  function V($) {
    e.forEach($.nodes(), function(Q) {
      var J = $.node(Q);
      J.dummy === "edge-proxy" && ($.edge(J.e).labelRank = J.rank, $.removeNode(Q));
    });
  }
  function T($) {
    var Q = Number.POSITIVE_INFINITY, J = 0, ne = Number.POSITIVE_INFINITY, j = 0, te = $.graph(), de = te.marginx || 0, se = te.marginy || 0;
    function ve(ae) {
      var ye = ae.x, me = ae.y, Me = ae.width, _e = ae.height;
      Q = Math.min(Q, ye - Me / 2), J = Math.max(J, ye + Me / 2), ne = Math.min(ne, me - _e / 2), j = Math.max(j, me + _e / 2);
    }
    e.forEach($.nodes(), function(ae) {
      ve($.node(ae));
    }), e.forEach($.edges(), function(ae) {
      var ye = $.edge(ae);
      e.has(ye, "x") && ve(ye);
    }), Q -= de, ne -= se, e.forEach($.nodes(), function(ae) {
      var ye = $.node(ae);
      ye.x -= Q, ye.y -= ne;
    }), e.forEach($.edges(), function(ae) {
      var ye = $.edge(ae);
      e.forEach(ye.points, function(me) {
        me.x -= Q, me.y -= ne;
      }), e.has(ye, "x") && (ye.x -= Q), e.has(ye, "y") && (ye.y -= ne);
    }), te.width = J - Q + de, te.height = j - ne + se;
  }
  function U($) {
    e.forEach($.edges(), function(Q) {
      var J = $.edge(Q), ne = $.node(Q.v), j = $.node(Q.w), te, de;
      J.points ? (te = J.points[0], de = J.points[J.points.length - 1]) : (J.points = [], te = j, de = ne), J.points.unshift(v.intersectRect(ne, te)), J.points.push(v.intersectRect(j, de));
    });
  }
  function Y($) {
    e.forEach($.edges(), function(Q) {
      var J = $.edge(Q);
      if (e.has(J, "x"))
        switch ((J.labelpos === "l" || J.labelpos === "r") && (J.width -= J.labeloffset), J.labelpos) {
          case "l":
            J.x -= J.width / 2 + J.labeloffset;
            break;
          case "r":
            J.x += J.width / 2 + J.labeloffset;
            break;
        }
    });
  }
  function Z($) {
    e.forEach($.edges(), function(Q) {
      var J = $.edge(Q);
      J.reversed && J.points.reverse();
    });
  }
  function F($) {
    e.forEach($.nodes(), function(Q) {
      if ($.children(Q).length) {
        var J = $.node(Q), ne = $.node(J.borderTop), j = $.node(J.borderBottom), te = $.node(e.last(J.borderLeft)), de = $.node(e.last(J.borderRight));
        J.width = Math.abs(de.x - te.x), J.height = Math.abs(j.y - ne.y), J.x = te.x + J.width / 2, J.y = ne.y + J.height / 2;
      }
    }), e.forEach($.nodes(), function(Q) {
      $.node(Q).dummy === "border" && $.removeNode(Q);
    });
  }
  function z($) {
    e.forEach($.edges(), function(Q) {
      if (Q.v === Q.w) {
        var J = $.node(Q.v);
        J.selfEdges || (J.selfEdges = []), J.selfEdges.push({ e: Q, label: $.edge(Q) }), $.removeEdge(Q);
      }
    });
  }
  function B($) {
    var Q = v.buildLayerMatrix($);
    e.forEach(Q, function(J) {
      var ne = 0;
      e.forEach(J, function(j, te) {
        var de = $.node(j);
        de.order = te + ne, e.forEach(de.selfEdges, function(se) {
          v.addDummyNode($, "selfedge", {
            width: se.label.width,
            height: se.label.height,
            rank: de.rank,
            order: te + ++ne,
            e: se.e,
            label: se.label
          }, "_se");
        }), delete de.selfEdges;
      });
    });
  }
  function A($) {
    e.forEach($.nodes(), function(Q) {
      var J = $.node(Q);
      if (J.dummy === "selfedge") {
        var ne = $.node(J.e.v), j = ne.x + ne.width / 2, te = ne.y, de = J.x - j, se = ne.height / 2;
        $.setEdge(J.e, J.label), $.removeNode(Q), J.label.points = [
          { x: j + 2 * de / 3, y: te - se },
          { x: j + 5 * de / 6, y: te - se },
          { x: j + de, y: te },
          { x: j + 5 * de / 6, y: te + se },
          { x: j + 2 * de / 3, y: te + se }
        ], J.label.x = J.x, J.label.y = J.y;
      }
    });
  }
  function D($, Q) {
    return e.mapValues(e.pick($, Q), Number);
  }
  function ue($) {
    var Q = {};
    return e.forEach($, function(J, ne) {
      Q[ne.toLowerCase()] = J;
    }), Q;
  }
  return nm;
}
var rm, gb;
function D3() {
  if (gb) return rm;
  gb = 1;
  var e = Je(), n = $t(), i = wn().Graph;
  rm = {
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
      l.setNode(h, { rank: "same" }), e.reduce(c, function(p, g) {
        return l.setEdge(p, g, { style: "invis" }), g;
      });
    }), l;
  }
  return rm;
}
var im, mb;
function z3() {
  return mb || (mb = 1, im = "0.8.5"), im;
}
var om, vb;
function $3() {
  return vb || (vb = 1, om = {
    graphlib: wn(),
    layout: O3(),
    debug: D3(),
    util: {
      time: $t().time,
      notime: $t().notime
    },
    version: z3()
  }), om;
}
var F3 = $3();
const yb = /* @__PURE__ */ wm(F3), _b = [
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
], wb = [
  "#2563eb",
  "#0d9488",
  "#7c3aed",
  "#d97706",
  "#0284c7",
  "#db2777",
  "#059669",
  "#475569"
], H3 = {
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
}, B3 = {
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
function xk(e) {
  return e && H3[e] || "其他对象";
}
function V3({ data: e }) {
  const n = e.orientation === "TB";
  return /* @__PURE__ */ C.jsxs(
    "div",
    {
      className: `rfpm-terminal ${e.kind === "start" ? "is-start" : "is-end"}`,
      style: { opacity: e.dim ? 0.25 : 1 },
      children: [
        /* @__PURE__ */ C.jsx(
          Rt,
          {
            id: "in",
            type: "target",
            position: n ? xe.Top : xe.Left,
            className: "rfpm-handle"
          }
        ),
        /* @__PURE__ */ C.jsx("span", { className: "rfpm-terminal-dot" }),
        /* @__PURE__ */ C.jsx("span", { children: e.label }),
        /* @__PURE__ */ C.jsx(
          Rt,
          {
            id: "out",
            type: "source",
            position: n ? xe.Bottom : xe.Right,
            className: "rfpm-handle"
          }
        )
      ]
    }
  );
}
function U3({ data: e }) {
  const n = e.direction === "up";
  return /* @__PURE__ */ C.jsxs(
    "div",
    {
      className: `rfpm-portal ${n ? "is-up" : "is-down"}`,
      style: { opacity: e.dim ? 0.22 : 1 },
      title: `点击进入${n ? "上游" : "下游"}流程：${e.processName}`,
      onClick: (i) => {
        i.stopPropagation(), e.onOpenProcess(e.processId);
      },
      children: [
        !n && /* @__PURE__ */ C.jsx(Rt, { id: "in", type: "target", position: xe.Left, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-portal-head", children: [
          /* @__PURE__ */ C.jsx("span", { children: n ? "← 上游流程" : "下游流程 →" }),
          /* @__PURE__ */ C.jsx("span", { children: e.boundLabel })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-portal-body", children: [
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-portal-title", children: e.processName }),
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-portal-sub", title: e.subtitle, children: e.subtitle })
        ] }),
        n && /* @__PURE__ */ C.jsx(Rt, { id: "out", type: "source", position: xe.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function G3({ data: e, selected: n }) {
  const { index: i, proc: o, color: s, relation: u, dim: l } = e;
  return /* @__PURE__ */ C.jsxs(
    "div",
    {
      className: `rfpm-card${n ? " is-selected" : ""}`,
      style: { borderColor: s, opacity: l ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ C.jsx(Rt, { id: "in", type: "target", position: xe.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsx(Rt, { id: "back-in", type: "target", position: xe.Right, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-head", style: { background: s }, children: [
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-card-head-left", children: [
            /* @__PURE__ */ C.jsx("span", { className: "rfpm-card-pill", children: String(i + 1).padStart(2, "0") }),
            /* @__PURE__ */ C.jsx("span", { children: "业务流程" })
          ] }),
          u ? /* @__PURE__ */ C.jsx("span", { className: `rfpm-rel-tag is-${u}`, children: u === "up" ? "上游" : u === "down" ? "下游" : "上下游" }) : /* @__PURE__ */ C.jsx("span", { className: "rfpm-card-pill", children: o.version })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-body", children: [
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-card-title", title: o.name, children: o.name }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-meta", children: [
            /* @__PURE__ */ C.jsxs("span", { className: "rfpm-card-tag", children: [
              o.step_count,
              " 个活动"
            ] }),
            /* @__PURE__ */ C.jsxs("span", { children: [
              "上游 ",
              o.incoming_count,
              " · 下游 ",
              o.outgoing_count
            ] })
          ] })
        ] }),
        /* @__PURE__ */ C.jsx(Rt, { id: "out", type: "source", position: xe.Bottom, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsx(Rt, { id: "back-out", type: "source", position: xe.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function W3({ data: e, selected: n }) {
  const { step: i, color: o, handoffs: s, onOpenProcess: u, dim: l } = e;
  return /* @__PURE__ */ C.jsxs(
    "div",
    {
      className: `rfpm-card${n ? " is-selected" : ""}`,
      style: { borderColor: o, opacity: l ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ C.jsx(Rt, { id: "in", type: "target", position: xe.Left, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-head", style: { background: o }, children: [
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-card-head-left", children: [
            /* @__PURE__ */ C.jsx("span", { className: "rfpm-card-pill", children: i.code }),
            /* @__PURE__ */ C.jsx("span", { title: i.primary_role, children: i.primary_role })
          ] }),
          i.rule_ids.length > 0 && /* @__PURE__ */ C.jsxs("span", { className: "rfpm-card-pill", children: [
            i.rule_ids.length,
            "规则"
          ] })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-body", children: [
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-card-title", title: i.name, children: i.name }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-meta", children: [
            /* @__PURE__ */ C.jsxs("span", { children: [
              "输入 ",
              i.inputs.length,
              " · 输出 ",
              i.outputs.length
            ] }),
            i.co_roles.length > 0 && /* @__PURE__ */ C.jsxs("span", { title: i.co_roles.join("、"), children: [
              "协同 ",
              i.co_roles.length
            ] })
          ] }),
          s.length > 0 && /* @__PURE__ */ C.jsx("div", { className: "rfpm-card-handoffs nodrag nopan", children: s.map((c, d) => /* @__PURE__ */ C.jsxs(
            "button",
            {
              type: "button",
              className: "rfpm-handoff-chip nodrag nopan",
              title: `跳转至下游流程：${c.target_name}`,
              onClick: (h) => {
                h.stopPropagation(), u(c.target_model_id);
              },
              children: [
                "→ ",
                c.target_name
              ]
            },
            `${c.target_model_id}-${d}`
          )) })
        ] }),
        /* @__PURE__ */ C.jsx(Rt, { id: "out", type: "source", position: xe.Right, className: "rfpm-handle" })
      ]
    }
  );
}
function Y3({ data: e }) {
  return /* @__PURE__ */ C.jsx("div", { className: `rfpm-lane-band${e.alt ? " is-alt" : ""}`, children: /* @__PURE__ */ C.jsx("div", { className: "rfpm-lane-label", children: e.label }) });
}
function X3({ data: e, selected: n }) {
  const { obj: i, group: o, color: s, dim: u } = e;
  return /* @__PURE__ */ C.jsxs(
    "div",
    {
      className: `rfpm-card${n ? " is-selected" : ""}`,
      style: { borderColor: s, opacity: u ? 0.22 : 1 },
      children: [
        /* @__PURE__ */ C.jsx(Rt, { id: "in", type: "target", position: xe.Top, className: "rfpm-handle" }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-head", style: { background: s }, children: [
          /* @__PURE__ */ C.jsx("span", { className: "rfpm-card-head-left", children: o }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-card-pill", children: [
            i.fields.length,
            " 字段"
          ] })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-body", children: [
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-card-title", title: i.name, children: i.name }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-card-meta", children: [
            /* @__PURE__ */ C.jsx("span", { className: "rfpm-card-tag", children: i.primary_table || "语义对象" }),
            /* @__PURE__ */ C.jsxs("span", { children: [
              i.producers.length,
              "产 · ",
              i.consumers.length,
              "用"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ C.jsx(Rt, { id: "out", type: "source", position: xe.Bottom, className: "rfpm-handle" })
      ]
    }
  );
}
function K3(e, n, i, o, s) {
  const u = o > n ? 1 : -1, l = Math.min(10, Math.abs(o - n) / 2, Math.max(2, s - e), Math.max(2, s - i));
  return `M${e},${n} L${s - l},${n} Q${s},${n} ${s},${n + l * u} L${s},${o - l * u} Q${s},${o} ${s - l},${o} L${i},${o}`;
}
function Q3(e) {
  const { id: n, sourceX: i, sourceY: o, targetX: s, targetY: u, sourcePosition: l, targetPosition: c, data: d, selected: h, markerEnd: p } = e, g = d == null ? void 0 : d.lane, [v, y, x] = g ? [K3(i, o, s, u, g.x), g.x, g.labelY] : iu({
    sourceX: i,
    sourceY: o,
    sourcePosition: l,
    targetX: s,
    targetY: u,
    targetPosition: c,
    borderRadius: 10
  }), b = (d == null ? void 0 : d.color) || "#64748b", S = !!(d != null && d.dim), E = !!(d != null && d.label && (d != null && d.showLabel || h));
  return /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
    /* @__PURE__ */ C.jsx(
      bs,
      {
        id: n,
        path: v,
        markerEnd: p,
        style: {
          stroke: b,
          strokeWidth: h ? 3 : S ? 1.2 : 1.9,
          strokeDasharray: d != null && d.dashed ? "6 4" : void 0,
          opacity: S ? 0.16 : 1
        }
      }
    ),
    E && /* @__PURE__ */ C.jsx(Kj, { children: /* @__PURE__ */ C.jsx(
      "div",
      {
        className: `rfpm-edge-label${h ? " is-selected" : ""}${S ? " is-dim" : ""}`,
        style: {
          position: "absolute",
          transform: `translate(-50%, -50%) translate(${y}px, ${x}px)`,
          borderColor: b,
          color: h ? b : "#334155"
        },
        title: d == null ? void 0 : d.label,
        children: d == null ? void 0 : d.label
      }
    ) })
  ] });
}
const Z3 = {
  terminal: V3,
  portal: U3,
  process: G3,
  step: W3,
  lane: Y3,
  obj: X3
}, J3 = { smart: Q3 };
function xb(e, n, i = 60, o = 74) {
  const s = new yb.graphlib.Graph();
  s.setGraph({ rankdir: "TB", nodesep: i, ranksep: o, marginx: 24, marginy: 24 }), s.setDefaultEdgeLabel(() => ({}));
  const u = /* @__PURE__ */ new Map();
  return e.forEach((l) => {
    s.setNode(l.id, { width: l.width, height: l.height }), u.set(l.id, { w: l.width, h: l.height });
  }), n.forEach(([l, c]) => {
    s.hasNode(l) && s.hasNode(c) && l !== c && s.setEdge(l, c);
  }), yb.layout(s), (l) => {
    const c = s.node(l), d = u.get(l) || { w: 200, h: 80 };
    return { x: ((c == null ? void 0 : c.x) ?? 0) - d.w / 2, y: ((c == null ? void 0 : c.y) ?? 0) - d.h / 2 };
  };
}
function e4(e, n, i, o, s) {
  const u = [...new Set(e.map((p) => Math.round(n(p).y)))].sort((p, g) => p - g), l = (p) => u.indexOf(Math.round(n(p).y)), c = /* @__PURE__ */ new Map();
  i.forEach(([p, g]) => {
    const v = l(p) - l(g);
    if (Math.abs(v) > 1 || v > 0) {
      const y = `${p}|${g}`;
      c.has(y) || c.set(y, c.size);
    }
  });
  const d = (e.length ? Math.max(...e.map((p) => n(p).x)) : 0) + o + 44, h = [...c.entries()].map(([p, g]) => {
    const [v, y] = p.split("|"), x = n(v).y + s / 2, b = n(y).y + s / 2;
    return {
      key: p,
      x: d + g * 26,
      y: (x + b) / 2,
      lo: Math.min(x, b) + 12,
      hi: Math.max(x, b) - 12
    };
  }).sort((p, g) => p.y - g.y || p.x - g.x);
  return h.forEach((p, g) => {
    for (let v = 0; v < g; v++) {
      const y = h[v];
      Math.abs(p.x - y.x) >= 145 || Math.abs(p.y - y.y) >= 30 || (p.y = Math.min(p.hi, y.y + 30), Math.abs(p.y - y.y) < 30 && (p.y = Math.max(p.lo, y.y - 30)));
    }
  }), new Map(h.map((p) => [p.key, { x: p.x, labelY: p.y }]));
}
function t4(e) {
  const {
    catalog: n,
    mode: i,
    selectedProcessId: o,
    selectedHandoffIdx: s,
    selectedStepCode: u,
    selectedObjectId: l,
    showEdgeLabels: c,
    isZen: d,
    inspectorOpen: h,
    drawerOpen: p,
    onSelectProcess: g,
    onOpenProcessFlow: v,
    onSelectHandoff: y,
    onSelectStep: x,
    onSelectObject: b,
    onToggleEdgeLabels: S,
    onToggleInspector: E,
    onToggleDrawer: k,
    onToggleZen: w
  } = e, N = _u(), I = re.useRef(null), M = re.useMemo(
    () => n.processes.find((X) => X.id === o) || n.processes[0] || null,
    [n.processes, o]
  ), { nodes: P, edges: O } = re.useMemo(() => {
    if (i === "network") {
      const J = "__net_start__", ne = "__net_end__", j = n.processes.filter((ge) => ge.incoming_count === 0), te = j.length ? j : n.processes.slice(0, 1), de = n.processes.filter(
        (ge) => ge.outgoing_count === 0 || /关闭|决算/.test(ge.name)
      ), se = de.length ? de : n.processes.slice(-1), ve = [
        { id: J, width: 140, height: 40 },
        ...n.processes.map((ge) => ({ id: ge.id, width: 220, height: 92 })),
        { id: ne, width: 140, height: 40 }
      ], ae = n.handoffs.map(
        (ge) => [ge.source_model_id, ge.target_model_id]
      ), ye = [
        ...te.map((ge) => [J, ge.id]),
        ...ae,
        ...se.map((ge) => [ge.id, ne])
      ], me = xb(ve, ye, 56, 74), Me = n.processes.map((ge) => ge.id), _e = e4(Me, me, ae, 220, 92), Ae = /* @__PURE__ */ new Set(), je = /* @__PURE__ */ new Set(), He = /* @__PURE__ */ new Set(), Be = /* @__PURE__ */ new Set();
      let qe = !1;
      if (o)
        qe = !0, Ae.add(o), te.some((ge) => ge.id === o) && (Ae.add(J), je.add(`start-${o}`)), se.some((ge) => ge.id === o) && (Ae.add(ne), je.add(`end-${o}`)), n.handoffs.forEach((ge, Ve) => {
          ge.target_model_id === o && (je.add(`h-${Ve}`), Ae.add(ge.source_model_id), He.add(ge.source_model_id)), ge.source_model_id === o && (je.add(`h-${Ve}`), Ae.add(ge.target_model_id), Be.add(ge.target_model_id));
        });
      else if (s !== null && n.handoffs[s]) {
        qe = !0;
        const ge = n.handoffs[s];
        je.add(`h-${s}`), Ae.add(ge.source_model_id), Ae.add(ge.target_model_id), He.add(ge.source_model_id), Be.add(ge.target_model_id);
      }
      const Oe = [
        {
          id: J,
          type: "terminal",
          position: me(J),
          style: { width: 140, height: 40 },
          selectable: !1,
          data: {
            kind: "start",
            label: "开始 · 业务起点",
            orientation: "TB",
            dim: qe && !Ae.has(J)
          }
        },
        {
          id: ne,
          type: "terminal",
          position: me(ne),
          style: { width: 140, height: 40 },
          selectable: !1,
          data: {
            kind: "end",
            label: "结束 · 归档关闭",
            orientation: "TB",
            dim: qe && !Ae.has(ne)
          }
        }
      ], at = n.processes.map((ge, Ve) => {
        const Qe = He.has(ge.id), ht = Be.has(ge.id), Mt = ge.id === o ? null : Qe && ht ? "both" : Qe ? "up" : ht ? "down" : null;
        return {
          id: ge.id,
          type: "process",
          position: me(ge.id),
          style: { width: 220, height: 92 },
          selected: ge.id === o,
          data: {
            index: Ve,
            proc: ge,
            color: _b[Ve % _b.length],
            relation: Mt,
            dim: qe && !Ae.has(ge.id)
          }
        };
      }), Ke = te.map((ge) => {
        const Ve = `start-${ge.id}`, Qe = qe && !je.has(Ve);
        return {
          id: Ve,
          source: J,
          target: ge.id,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: Wt.ArrowClosed, color: "#059669", width: 16, height: 16 },
          data: { label: "项目启动", color: "#059669", dim: Qe, showLabel: c }
        };
      }), ut = se.map((ge) => {
        const Ve = `end-${ge.id}`, Qe = qe && !je.has(Ve);
        return {
          id: Ve,
          source: ge.id,
          target: ne,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: Wt.ArrowClosed, color: "#334155", width: 16, height: 16 },
          data: { label: "结项关闭", color: "#334155", dim: Qe, showLabel: c }
        };
      }), rt = n.handoffs.map((ge, Ve) => {
        const Qe = `h-${Ve}`, ht = _e.get(`${ge.source_model_id}|${ge.target_model_id}`), Mt = s === Ve, ot = qe && !je.has(Qe);
        let lt = ge.bound ? ge.required ? "#2563eb" : "#0d9488" : "#94a3b8";
        o && !ot && (ge.target_model_id === o ? lt = "#059669" : ge.source_model_id === o && (lt = "#7c3aed"));
        const jr = (ge.payload || []).slice(0, 2).join("、");
        return {
          id: Qe,
          source: ge.source_model_id,
          target: ge.target_model_id,
          sourceHandle: ht ? "back-out" : "out",
          targetHandle: ht ? "back-in" : "in",
          type: "smart",
          selected: Mt,
          animated: !!(o && !ot),
          markerEnd: { type: Wt.ArrowClosed, color: lt, width: 16, height: 16 },
          data: {
            label: jr || ge.kind,
            color: lt,
            dashed: !ge.bound,
            dim: ot,
            showLabel: c || qe && !ot,
            lane: ht
          }
        };
      });
      return {
        nodes: [...Oe, ...at],
        edges: [...Ke, ...rt, ...ut]
      };
    }
    if (i === "flow" && M) {
      const me = n.handoffs.filter((ce) => ce.target_model_id === M.id), Me = n.handoffs.filter((ce) => ce.source_model_id === M.id), _e = /* @__PURE__ */ new Map();
      me.forEach((ce) => {
        const Ne = _e.get(ce.source_model_id) || [];
        Ne.push(ce), _e.set(ce.source_model_id, Ne);
      });
      const Ae = /* @__PURE__ */ new Map();
      Me.forEach((ce) => {
        const Ne = Ae.get(ce.target_model_id) || [];
        Ne.push(ce), Ae.set(ce.target_model_id, Ne);
      });
      const je = /* @__PURE__ */ new Map(), He = /* @__PURE__ */ new Map();
      for (const ce of M.external_handoffs || []) {
        if (!ce.activity) continue;
        je.has(ce.activity) || je.set(ce.activity, []), je.get(ce.activity).push({
          target_model_id: ce.target_model_id,
          target_name: ce.target_name
        });
        const Ne = He.get(ce.target_model_id) || [];
        Ne.includes(ce.activity) || Ne.push(ce.activity), He.set(ce.target_model_id, Ne);
      }
      const Be = M.routes.filter((ce) => ce.kind !== "return" && ce.kind !== "withdraw"), qe = /* @__PURE__ */ new Map(), Oe = /* @__PURE__ */ new Map();
      M.nodes.forEach((ce) => {
        qe.set(ce.code, 0), Oe.set(ce.code, 0);
      }), Be.forEach((ce) => {
        qe.has(ce.target) && qe.set(ce.target, (qe.get(ce.target) || 0) + 1), Oe.has(ce.source) && Oe.set(ce.source, (Oe.get(ce.source) || 0) + 1);
      });
      const at = M.nodes.filter((ce) => (qe.get(ce.code) || 0) === 0).map((ce) => ce.code), Ke = M.nodes.filter((ce) => (Oe.get(ce.code) || 0) === 0).map((ce) => ce.code), ut = at.length ? at : M.nodes.slice(0, 1).map((ce) => ce.code), rt = Ke.length ? Ke : M.nodes.slice(-1).map((ce) => ce.code), ge = /* @__PURE__ */ new Map();
      for (const ce of M.nodes) {
        const Ne = `${ce.lane_index}:${ce.col_index}`;
        ge.has(Ne) || ge.set(Ne, []), ge.get(Ne).push(ce);
      }
      const Ve = M.lanes.map((ce, Ne) => {
        let ze = 88;
        for (let Te = 0; Te < M.column_count; Te++) {
          const wt = ge.get(`${Ne}:${Te}`) || [];
          if (!wt.length) continue;
          let Ge = 0;
          wt.forEach((xt, At) => {
            var Vr;
            const un = (((Vr = je.get(xt.code)) == null ? void 0 : Vr.length) || 0) > 0 ? 22 : 0;
            Ge += 88 + un + (At > 0 ? 14 : 0);
          }), Ge > ze && (ze = Ge);
        }
        return ze + 34;
      }), Qe = _e.size > 0, ht = 20, Mt = Qe ? ht + 192 + 64 : 20, ot = Mt + 116 + 24, lt = ot + 92 + 54, jr = M.column_count * 204 + Math.max(0, M.column_count - 1) * 64, er = lt + jr + 54, tr = er + 92 + 28 - Mt, qr = Mt + tr + 64, nr = [];
      let jn = 24;
      const bn = M.lanes.map((ce, Ne) => {
        const ze = jn;
        nr.push(ze);
        const Te = Ve[Ne];
        return jn += Te + 26, {
          id: `lane-${Ne}`,
          type: "lane",
          position: { x: Mt, y: ze },
          style: { width: tr, height: Te, zIndex: -1 },
          selectable: !1,
          draggable: !1,
          focusable: !1,
          data: { label: ce, alt: Ne % 2 === 1 }
        };
      }), rr = 24 + Math.max(120, jn - 26 - 24) / 2, Ln = /* @__PURE__ */ new Set(), Lr = /* @__PURE__ */ new Set(), Tt = !!u;
      u && (Ln.add(u), M.routes.forEach((ce, Ne) => {
        (ce.source === u || ce.target === u) && (Lr.add(`r-${Ne}`), Ln.add(ce.source), Ln.add(ce.target));
      }));
      const Or = [], ir = /* @__PURE__ */ new Map();
      for (let ce = 0; ce < M.lanes.length; ce++)
        for (let Ne = 0; Ne < M.column_count; Ne++) {
          const ze = ge.get(`${ce}:${Ne}`) || [];
          let Te = nr[ce] + 17;
          const wt = lt + Ne * 268;
          for (const Ge of ze) {
            const xt = je.get(Ge.code) || [], At = 88 + (xt.length > 0 ? 22 : 0);
            ir.set(Ge.code, Te + At / 2), Or.push({
              id: Ge.code,
              type: "step",
              position: { x: wt, y: Te },
              style: { width: 204, height: At },
              selected: Ge.code === u,
              data: {
                step: Ge,
                color: wb[ce % wb.length],
                handoffs: xt,
                onOpenProcess: v,
                dim: Tt && !Ln.has(Ge.code)
              }
            }), Te += At + 14;
          }
        }
      const Dr = (ce) => {
        const Ne = ce.map((ze) => ir.get(ze)).filter((ze) => ze !== void 0);
        return Ne.length ? Ne.reduce((ze, Te) => ze + Te, 0) / Ne.length : rr;
      }, On = Dr(ut) - 38 / 2, zr = Dr(rt) - 38 / 2, sn = "__flow_start__", $r = "__flow_end__", Dn = [
        {
          id: sn,
          type: "terminal",
          position: { x: ot, y: On },
          style: { width: 92, height: 38 },
          selectable: !1,
          data: { kind: "start", label: "开始", orientation: "LR", dim: Tt && !ut.includes(u || "") }
        },
        {
          id: $r,
          type: "terminal",
          position: { x: er, y: zr },
          style: { width: 92, height: 38 },
          selectable: !1,
          data: { kind: "end", label: "结束", orientation: "LR", dim: Tt && !rt.includes(u || "") }
        }
      ], an = [..._e.entries()], or = an.length * 74 + Math.max(0, an.length - 1) * 16, Fr = Math.max(24, rr - or / 2), vo = an.map(([ce, Ne], ze) => {
        const Te = [...new Set(Ne.flatMap((xt) => xt.payload || []))].slice(0, 2).join("、"), wt = Ne.some((xt) => xt.bound), Ge = Ne.some((xt) => xt.required);
        return {
          id: `up-${ce}`,
          type: "portal",
          position: { x: ht, y: Fr + ze * 90 },
          style: { width: 192, height: 74 },
          selectable: !1,
          data: {
            direction: "up",
            processId: ce,
            processName: Ne[0].source_name,
            subtitle: Te ? `输入：${Te}` : Ne[0].condition || "触发本流程",
            boundLabel: wt ? Ge ? "强制卡控" : "已绑定" : "数据流",
            onOpenProcess: v,
            dim: Tt
          }
        };
      }), sr = [...Ae.entries()], yo = sr.length * 74 + Math.max(0, sr.length - 1) * 16, Kt = Math.max(24, rr - yo / 2), Hr = sr.map(([ce, Ne], ze) => {
        const Te = [...new Set(Ne.flatMap((un) => un.payload || []))].slice(0, 2).join("、"), wt = Ne.some((un) => un.bound), Ge = Ne.some((un) => un.required), xt = He.get(ce) || [], At = !!(u && xt.includes(u));
        return {
          id: `down-${ce}`,
          type: "portal",
          position: { x: qr, y: Kt + ze * 90 },
          style: { width: 192, height: 74 },
          selectable: !1,
          data: {
            direction: "down",
            processId: ce,
            processName: Ne[0].target_name,
            subtitle: Te ? `交付：${Te}` : Ne[0].condition || "流转至下游",
            boundLabel: wt ? Ge ? "强制卡控" : "已绑定" : "数据流",
            onOpenProcess: v,
            dim: Tt && !At
          }
        };
      }), Br = an.map(([ce, Ne]) => {
        const ze = [...new Set(Ne.flatMap((Te) => Te.payload || []))].slice(0, 2).join("、");
        return {
          id: `e-up-${ce}`,
          source: `up-${ce}`,
          target: sn,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: Wt.ArrowClosed, color: "#059669", width: 15, height: 15 },
          data: {
            label: ze || "",
            color: "#059669",
            dashed: !0,
            dim: Tt,
            showLabel: !!(ze && c)
          }
        };
      }), _o = ut.map((ce) => ({
        id: `e-start-${ce}`,
        source: sn,
        target: ce,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: Wt.ArrowClosed, color: "#059669", width: 15, height: 15 },
        data: {
          color: "#059669",
          dim: Tt && u !== ce
        }
      })), xi = M.routes.map((ce, Ne) => {
        const ze = `r-${Ne}`, Te = ce.kind === "return" || ce.kind === "withdraw", wt = Te ? "#d97706" : "#2563eb", Ge = Tt && !Lr.has(ze);
        return {
          id: ze,
          source: ce.source,
          target: ce.target,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: Wt.ArrowClosed, color: wt, width: 16, height: 16 },
          data: {
            label: ce.condition || "",
            color: wt,
            dashed: Te,
            dim: Ge,
            showLabel: !!(ce.condition && (c || !Ge))
          }
        };
      }), Si = rt.map((ce) => ({
        id: `e-end-${ce}`,
        source: ce,
        target: $r,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: Wt.ArrowClosed, color: "#334155", width: 15, height: 15 },
        data: {
          color: "#334155",
          dim: Tt && u !== ce
        }
      })), Ei = sr.map(([ce, Ne]) => {
        const ze = [...new Set(Ne.flatMap((Ge) => Ge.payload || []))].slice(0, 2).join("、"), Te = He.get(ce) || [], wt = !!(u && Te.includes(u));
        return {
          id: `e-down-${ce}`,
          source: $r,
          target: `down-${ce}`,
          sourceHandle: "out",
          targetHandle: "in",
          type: "smart",
          markerEnd: { type: Wt.ArrowClosed, color: "#7c3aed", width: 15, height: 15 },
          data: {
            label: ze || "",
            color: "#7c3aed",
            dashed: !0,
            dim: Tt && !wt,
            showLabel: !!(ze && c)
          }
        };
      });
      return {
        nodes: [...bn, ...vo, ...Dn, ...Or, ...Hr],
        edges: [...Br, ..._o, ...xi, ...Si, ...Ei]
      };
    }
    const X = 200, V = 84, T = n.objects.map((D) => ({ id: D.id, width: X, height: V })), U = n.relationships.map((D) => [D.source, D.target]), Y = xb(T, U, 42, 74), Z = /* @__PURE__ */ new Set(), F = /* @__PURE__ */ new Set(), z = !!l;
    l && (Z.add(l), n.relationships.forEach((D, ue) => {
      (D.source === l || D.target === l) && (F.add(`rel-${ue}`), Z.add(D.source), Z.add(D.target));
    }));
    const B = n.objects.map((D) => {
      const ue = xk(D.primary_table);
      return {
        id: D.id,
        type: "obj",
        position: Y(D.id),
        style: { width: X, height: V },
        selected: D.id === l,
        data: {
          obj: D,
          group: ue,
          color: B3[ue] || "#475569",
          dim: z && !Z.has(D.id)
        }
      };
    }), A = n.relationships.map((D, ue) => {
      const $ = `rel-${ue}`, Q = z && !F.has($), J = z && !Q ? "#2563eb" : "#94a3b8";
      return {
        id: $,
        source: D.source,
        target: D.target,
        sourceHandle: "out",
        targetHandle: "in",
        type: "smart",
        markerEnd: { type: Wt.ArrowClosed, color: J, width: 15, height: 15 },
        data: {
          label: D.type,
          color: J,
          dim: Q,
          showLabel: c || z && !Q
        }
      };
    });
    return { nodes: B, edges: A };
  }, [
    n,
    i,
    M,
    o,
    s,
    u,
    l,
    c,
    v
  ]), q = re.useCallback(() => {
    N.fitView({ padding: 0.14, duration: 280 });
  }, [N]);
  re.useEffect(() => {
    const X = window.setTimeout(q, 60);
    return () => window.clearTimeout(X);
  }, [i, M == null ? void 0 : M.id, d, h, p, q]), re.useEffect(() => {
    const X = I.current;
    if (!X) return;
    let V = 0;
    const T = new ResizeObserver(() => {
      window.clearTimeout(V), V = window.setTimeout(q, 200);
    });
    return T.observe(X), () => {
      window.clearTimeout(V), T.disconnect();
    };
  }, [q]);
  const W = re.useMemo(() => {
    var X, V;
    if (i === "network") {
      if (o) return ((X = n.processes.find((T) => T.id === o)) == null ? void 0 : X.name) || null;
      if (s !== null && n.handoffs[s]) {
        const T = n.handoffs[s];
        return `${T.source_name} → ${T.target_name}`;
      }
    } else if (i === "flow" && M && u) {
      const T = M.nodes.find((U) => U.code === u);
      return T ? `${T.code} ${T.name}` : null;
    } else if (i === "objects" && l)
      return ((V = n.objects.find((T) => T.id === l)) == null ? void 0 : V.name) || null;
    return null;
  }, [i, n, M, o, s, u, l]), H = () => {
    i === "network" ? (g(null), y(null)) : i === "flow" ? x(null) : b(null);
  };
  return /* @__PURE__ */ C.jsx("div", { className: "rfpm-canvas-wrap", ref: I, children: /* @__PURE__ */ C.jsxs(
    Yj,
    {
      nodes: P,
      edges: O,
      nodeTypes: Z3,
      edgeTypes: J3,
      onNodeClick: (X, V) => {
        V.type === "lane" || V.type === "terminal" || V.type === "portal" || (i === "network" ? (y(null), g(o === V.id ? null : V.id)) : i === "flow" ? x(u === V.id ? null : V.id) : b(l === V.id ? null : V.id));
      },
      onNodeDoubleClick: (X, V) => {
        i === "network" && V.type === "process" && v(V.id);
      },
      onEdgeClick: (X, V) => {
        if (i === "network" && V.id.startsWith("h-")) {
          const T = Number(V.id.slice(2));
          g(null), y(s === T ? null : T);
        }
      },
      onPaneClick: H,
      nodesDraggable: !0,
      nodesConnectable: !1,
      elementsSelectable: !0,
      fitView: !0,
      minZoom: 0.14,
      maxZoom: 1.8,
      deleteKeyCode: null,
      proOptions: { hideAttribution: !0 },
      children: [
        /* @__PURE__ */ C.jsx(tq, { gap: 22, size: 1, color: "#dfe3ec" }),
        /* @__PURE__ */ C.jsx(uq, { showInteractive: !1 }),
        /* @__PURE__ */ C.jsx(
          Sq,
          {
            pannable: !0,
            zoomable: !0,
            nodeStrokeWidth: 2,
            style: { width: 148, height: 96, border: "1px solid #e2e8f0", borderRadius: 6 }
          }
        ),
        /* @__PURE__ */ C.jsx(Tr, { position: "top-left", children: /* @__PURE__ */ C.jsxs("div", { className: "rfpm-canvas-hint", children: [
          i === "network" && "单击流程卡按绿(上游)/紫(下游)高亮关联 · 双击进入角色泳道图",
          i === "flow" && `${(M == null ? void 0 : M.name) || ""} · 含「开始/结束」与左右「上游/下游流程」直达卡片`,
          i === "objects" && "25 个领域对象与 22 条语义关系 · 点击节点高亮相邻对象与关联流程"
        ] }) }),
        /* @__PURE__ */ C.jsx(Tr, { position: "top-right", children: /* @__PURE__ */ C.jsxs("div", { className: "rfpm-chrome", children: [
          W && /* @__PURE__ */ C.jsxs("span", { className: "rfpm-focus-pill", title: W, children: [
            /* @__PURE__ */ C.jsx("span", { children: W }),
            /* @__PURE__ */ C.jsx("button", { type: "button", onClick: H, title: "清除聚焦", children: "✕" })
          ] }),
          /* @__PURE__ */ C.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: q, title: "适配画布", children: "适配画布" }),
          /* @__PURE__ */ C.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${c ? " is-active" : " is-ghost"}`,
              onClick: S,
              children: "边标签"
            }
          ),
          i === "network" && /* @__PURE__ */ C.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${p ? " is-active" : " is-ghost"}`,
              onClick: k,
              children: "交接表"
            }
          ),
          /* @__PURE__ */ C.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${h ? " is-active" : " is-ghost"}`,
              onClick: E,
              children: "详情"
            }
          ),
          /* @__PURE__ */ C.jsx(
            "button",
            {
              type: "button",
              className: `rfpm-btn${d ? " is-primary" : ""}`,
              onClick: w,
              children: d ? "退出全屏" : "全屏"
            }
          )
        ] }) }),
        i === "network" && /* @__PURE__ */ C.jsx(Tr, { position: "bottom-center", children: /* @__PURE__ */ C.jsxs("div", { className: "rfpm-legend", children: [
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line", style: { background: "#059669" } }),
            "上游流入 / 起点"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line", style: { background: "#2563eb" } }),
            "强制卡控交接"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line", style: { background: "#7c3aed" } }),
            "下游流出"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line is-dashed" }),
            "扩展数据流"
          ] })
        ] }) }),
        i === "flow" && /* @__PURE__ */ C.jsx(Tr, { position: "bottom-center", children: /* @__PURE__ */ C.jsxs("div", { className: "rfpm-legend", children: [
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line", style: { background: "#059669" } }),
            "上游触发 / 开始"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line", style: { background: "#2563eb" } }),
            "正向流转"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line is-dashed", style: { borderTopColor: "#d97706" } }),
            "退回 / 撤回"
          ] }),
          /* @__PURE__ */ C.jsxs("span", { className: "rfpm-legend-item", children: [
            /* @__PURE__ */ C.jsx("i", { className: "rfpm-legend-line is-dashed", style: { borderTopColor: "#7c3aed" } }),
            "下游交接"
          ] })
        ] }) })
      ]
    }
  ) });
}
function n4({ catalog: e }) {
  const [n, i] = re.useState("network"), [o, s] = re.useState(!0), [u, l] = re.useState(!1), [c, d] = re.useState(!1), [h, p] = re.useState(!1), [g, v] = re.useState(!1), [y, x] = re.useState(!1), [b, S] = re.useState(""), [E, k] = re.useState("all"), [w, N] = re.useState(null), [I, M] = re.useState(null), [P, O] = re.useState(null), [q, W] = re.useState(null), H = re.useMemo(() => new Map(e.rules.map((j) => [j.id, j])), [e.rules]);
  re.useEffect(() => {
    const j = (te) => {
      te.key === "Escape" && h && p(!1);
    };
    return window.addEventListener("keydown", j), () => window.removeEventListener("keydown", j);
  }, [h]);
  const X = re.useCallback((j, te) => {
    N(j), O(te || null), M(null), i("flow"), l(!!te);
  }, []), V = re.useCallback((j) => {
    W(j), i("objects"), l(!0);
  }, []), T = b.trim().toLowerCase(), U = re.useMemo(
    () => e.processes.filter((j) => !T || j.name.toLowerCase().includes(T) ? !0 : j.nodes.some(
      (te) => te.code.toLowerCase().includes(T) || te.name.toLowerCase().includes(T) || (te.primary_role || "").toLowerCase().includes(T)
    )),
    [e.processes, T]
  ), Y = re.useMemo(
    () => e.objects.filter(
      (j) => !T || j.name.toLowerCase().includes(T) || (j.primary_table || "").toLowerCase().includes(T) || j.fields.some((te) => te.key.toLowerCase().includes(T))
    ),
    [e.objects, T]
  ), Z = re.useMemo(
    () => e.handoffs.filter((j) => !(E === "bound" && !j.bound || E === "unbound" && j.bound || w && j.source_model_id !== w && j.target_model_id !== w)),
    [e.handoffs, E, w]
  ), F = e.processes.find((j) => j.id === w) || null, z = F || e.processes[0] || null, B = (z == null ? void 0 : z.nodes.find((j) => j.code === P)) || null, A = I !== null && e.handoffs[I] || null, D = e.objects.find((j) => j.id === q) || null, ue = re.useMemo(() => {
    if (!z) return [];
    const j = /* @__PURE__ */ new Map();
    return e.handoffs.forEach((te) => {
      te.target_model_id === z.id && !j.has(te.source_model_id) && j.set(te.source_model_id, te.source_name);
    }), [...j.entries()];
  }, [e.handoffs, z]), $ = re.useMemo(() => {
    if (!z) return [];
    const j = /* @__PURE__ */ new Map();
    return e.handoffs.forEach((te) => {
      te.source_model_id === z.id && !j.has(te.target_model_id) && j.set(te.target_model_id, te.target_name);
    }), [...j.entries()];
  }, [e.handoffs, z]), J = (() => {
    if (n === "network") {
      if (A)
        return {
          title: "跨流程交接详情",
          badge: A.bound ? A.required ? "强制卡控" : "已绑定" : "数据流",
          content: /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-kv", children: [
              /* @__PURE__ */ C.jsx("strong", { children: "上游来源流程：" }),
              /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-link-btn",
                  onClick: () => X(A.source_model_id),
                  children: A.source_name
                }
              ),
              /* @__PURE__ */ C.jsx("br", {}),
              /* @__PURE__ */ C.jsx("strong", { children: "下游目标流程：" }),
              /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-link-btn",
                  onClick: () => X(A.target_model_id),
                  children: A.target_name
                }
              ),
              /* @__PURE__ */ C.jsx("br", {}),
              /* @__PURE__ */ C.jsx("strong", { children: "交接类型：" }),
              /* @__PURE__ */ C.jsx("code", { children: A.kind })
            ] }),
            A.payload && A.payload.length > 0 && /* @__PURE__ */ C.jsxs("div", { children: [
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-sec-title", children: "交付物 / 数据载荷" }),
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-chip-row", children: A.payload.map((se) => /* @__PURE__ */ C.jsx("span", { className: "rfpm-badge is-blue", children: se }, se)) })
            ] }),
            A.condition && /* @__PURE__ */ C.jsxs("div", { children: [
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-sec-title", children: "触发条件" }),
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-kv", children: A.condition })
            ] }),
            A.bound && /* @__PURE__ */ C.jsxs("div", { className: "rfpm-subcard", children: [
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-sec-title", children: "本地卡控绑定" }),
              /* @__PURE__ */ C.jsxs("div", { className: "rfpm-kv", children: [
                /* @__PURE__ */ C.jsx("code", { children: A.binding_source }),
                " → ",
                /* @__PURE__ */ C.jsx("code", { children: A.binding_target })
              ] })
            ] })
          ] })
        };
      if (F) {
        const se = e.handoffs.filter((ae) => ae.source_model_id === F.id), ve = e.handoffs.filter((ae) => ae.target_model_id === F.id);
        return {
          title: F.name,
          badge: `${F.step_count} 步`,
          content: /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
            /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", gap: 8 }, children: [
              /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-btn is-primary",
                  onClick: () => X(F.id),
                  children: "进入角色泳道图 →"
                }
              ),
              /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-btn",
                  onClick: () => {
                    N(null), l(!1);
                  },
                  children: "取消聚焦"
                }
              )
            ] }),
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-kv", children: [
              /* @__PURE__ */ C.jsxs("strong", { children: [
                "参与角色（",
                F.lanes.length,
                "）："
              ] }),
              F.lanes.join("、"),
              /* @__PURE__ */ C.jsx("br", {}),
              /* @__PURE__ */ C.jsx("strong", { children: "内部路由：" }),
              F.route_count,
              " 条 · ",
              /* @__PURE__ */ C.jsx("strong", { children: "上下游交接：" }),
              "上游 ",
              ve.length,
              " / 下游 ",
              se.length
            ] }),
            /* @__PURE__ */ C.jsxs("div", { children: [
              /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
                "上游输入流程（",
                ve.length,
                "）"
              ] }),
              /* @__PURE__ */ C.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: ve.length ? ve.map((ae, ye) => /* @__PURE__ */ C.jsxs("div", { className: "rfpm-subcard", children: [
                /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                  /* @__PURE__ */ C.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-link-btn",
                      onClick: () => X(ae.source_model_id),
                      children: [
                        "← ",
                        ae.source_name
                      ]
                    }
                  ),
                  /* @__PURE__ */ C.jsx("span", { className: `rfpm-badge ${ae.bound ? ae.required ? "is-amber" : "is-green" : ""}`, children: ae.bound ? ae.required ? "强制卡控" : "已绑定" : "数据流" })
                ] }),
                ae.payload && ae.payload.length > 0 && /* @__PURE__ */ C.jsxs("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3 }, children: [
                  "输入：",
                  ae.payload.join("、")
                ] })
              ] }, ye)) : /* @__PURE__ */ C.jsx("div", { style: { fontSize: 12, color: "#059669" }, children: "源头流程（直接由「开始 · 业务起点」启动）。" }) })
            ] }),
            /* @__PURE__ */ C.jsxs("div", { children: [
              /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
                "下游去向流程（",
                se.length,
                "）"
              ] }),
              /* @__PURE__ */ C.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: se.length ? se.map((ae, ye) => /* @__PURE__ */ C.jsxs("div", { className: "rfpm-subcard", children: [
                /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                  /* @__PURE__ */ C.jsxs(
                    "button",
                    {
                      type: "button",
                      className: "rfpm-link-btn",
                      onClick: () => X(ae.target_model_id),
                      children: [
                        "→ ",
                        ae.target_name
                      ]
                    }
                  ),
                  /* @__PURE__ */ C.jsx("span", { className: `rfpm-badge ${ae.bound ? ae.required ? "is-amber" : "is-green" : ""}`, children: ae.bound ? ae.required ? "强制卡控" : "已绑定" : "数据流" })
                ] }),
                ae.payload && ae.payload.length > 0 && /* @__PURE__ */ C.jsxs("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3 }, children: [
                  "交付物：",
                  ae.payload.join("、")
                ] })
              ] }, ye)) : /* @__PURE__ */ C.jsx("div", { style: { fontSize: 12, color: "#64748b" }, children: "终点收口流程。" }) })
            ] }),
            /* @__PURE__ */ C.jsxs("div", { children: [
              /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
                "活动清单（",
                F.nodes.length,
                "）"
              ] }),
              /* @__PURE__ */ C.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: F.nodes.map((ae) => /* @__PURE__ */ C.jsxs(
                "button",
                {
                  type: "button",
                  className: "rfpm-nav-item",
                  style: { border: "1px solid #f1f5f9" },
                  onClick: () => X(F.id, ae.code),
                  children: [
                    /* @__PURE__ */ C.jsxs("span", { className: "rfpm-nav-name", children: [
                      /* @__PURE__ */ C.jsx("code", { children: ae.code }),
                      " ",
                      ae.name
                    ] }),
                    /* @__PURE__ */ C.jsx("span", { className: "rfpm-nav-meta", children: ae.primary_role })
                  ]
                },
                ae.code
              )) })
            ] })
          ] })
        };
      }
      return {
        title: "项目管理全景概览",
        badge: `${e.summary.process_count} 流程`,
        content: /* @__PURE__ */ C.jsx("div", { className: "rfpm-kv", children: "点击画布中任意流程卡片或交接连线查看详细上下游与活动清单；双击流程卡片直接进入角色泳道图。" })
      };
    }
    if (n === "flow") {
      if (!B || !z)
        return {
          title: (z == null ? void 0 : z.name) || "流程活动详情",
          badge: `${(z == null ? void 0 : z.step_count) || 0} 步`,
          content: /* @__PURE__ */ C.jsx("div", { className: "rfpm-kv", children: "点击画布中任意活动节点，查看主责/协同角色、输入输出对象与制度规则。" })
        };
      const se = B.rule_ids.map((ae) => H.get(ae)).filter(Boolean), ve = (z.external_handoffs || []).filter((ae) => ae.activity === B.code);
      return {
        title: `${B.code} · ${B.name}`,
        badge: B.primary_role,
        content: /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-kv", children: [
            /* @__PURE__ */ C.jsx("strong", { children: "主责角色：" }),
            B.primary_role,
            B.co_roles.length > 0 && /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
              /* @__PURE__ */ C.jsx("br", {}),
              /* @__PURE__ */ C.jsx("strong", { children: "协同角色：" }),
              B.co_roles.join("、")
            ] }),
            /* @__PURE__ */ C.jsx("br", {}),
            /* @__PURE__ */ C.jsx("strong", { children: "触发条件：" }),
            B.trigger || "前序活动完成或业务事件触发",
            /* @__PURE__ */ C.jsx("br", {}),
            /* @__PURE__ */ C.jsx("strong", { children: "产出成果：" }),
            B.outcome || "形成本环节标准业务记录"
          ] }),
          ve.length > 0 && /* @__PURE__ */ C.jsxs("div", { children: [
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
              "本步骤触发的下游交接（",
              ve.length,
              "）"
            ] }),
            /* @__PURE__ */ C.jsx("div", { className: "rfpm-chip-row", children: ve.map((ae, ye) => /* @__PURE__ */ C.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn is-active",
                onClick: () => X(ae.target_model_id),
                children: [
                  "→ ",
                  ae.target_name
                ]
              },
              ye
            )) })
          ] }),
          /* @__PURE__ */ C.jsxs("div", { children: [
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
              "输入对象（",
              B.inputs.length,
              "）"
            ] }),
            /* @__PURE__ */ C.jsx("div", { className: "rfpm-chip-row", children: B.inputs.length ? B.inputs.map((ae) => /* @__PURE__ */ C.jsx("button", { type: "button", className: "rfpm-btn", onClick: () => V(ae.id), children: ae.name }, ae.id)) : /* @__PURE__ */ C.jsx("span", { style: { fontSize: 12, color: "#64748b" }, children: "无显式输入对象" }) })
          ] }),
          /* @__PURE__ */ C.jsxs("div", { children: [
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
              "输出对象（",
              B.outputs.length,
              "）"
            ] }),
            /* @__PURE__ */ C.jsx("div", { className: "rfpm-chip-row", children: B.outputs.length ? B.outputs.map((ae) => /* @__PURE__ */ C.jsx("button", { type: "button", className: "rfpm-btn is-active", onClick: () => V(ae.id), children: ae.name }, ae.id)) : /* @__PURE__ */ C.jsx("span", { style: { fontSize: 12, color: "#64748b" }, children: "无显式输出对象" }) })
          ] }),
          /* @__PURE__ */ C.jsxs("div", { children: [
            /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
              "适用制度规则（",
              se.length,
              "）"
            ] }),
            se.length ? /* @__PURE__ */ C.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: se.map((ae) => /* @__PURE__ */ C.jsxs("div", { className: "rfpm-subcard", children: [
              /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", justifyContent: "space-between", gap: 6 }, children: [
                /* @__PURE__ */ C.jsx("strong", { style: { fontSize: 12 }, children: ae.name }),
                /* @__PURE__ */ C.jsx("span", { className: `rfpm-badge ${ae.executable ? "is-blue" : ""}`, children: ae.executable ? "原生可执行" : "文本条款" })
              ] }),
              /* @__PURE__ */ C.jsx("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 3, lineHeight: 1.5 }, children: ae.expression || "—" })
            ] }, ae.id)) }) : /* @__PURE__ */ C.jsx("div", { style: { fontSize: 12, color: "#64748b" }, children: "未直接绑定校验规则。" })
          ] })
        ] })
      };
    }
    if (!D)
      return {
        title: "领域对象详情",
        badge: `${e.summary.object_count} 对象`,
        content: /* @__PURE__ */ C.jsx("div", { className: "rfpm-kv", children: "点击图谱中任意对象节点查看字段定义、关联关系与关联流程活动。" })
      };
    const j = D.rule_ids.map((se) => H.get(se)).filter(Boolean), te = e.relationships.filter((se) => se.source === D.id), de = e.relationships.filter((se) => se.target === D.id);
    return {
      title: D.name,
      badge: `${D.fields.length} 字段`,
      content: /* @__PURE__ */ C.jsxs(C.Fragment, { children: [
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-kv", children: [
          /* @__PURE__ */ C.jsx("strong", { children: "业务分组：" }),
          xk(D.primary_table),
          /* @__PURE__ */ C.jsx("br", {}),
          /* @__PURE__ */ C.jsx("strong", { children: "本地映射表：" }),
          D.tables.length ? D.tables.map((se) => se.table).join("、") : "未映射"
        ] }),
        /* @__PURE__ */ C.jsxs("div", { children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
            "属性字段（",
            D.fields.length,
            "）"
          ] }),
          /* @__PURE__ */ C.jsx("div", { style: { maxHeight: 200, overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: 6 }, children: /* @__PURE__ */ C.jsxs("table", { className: "rfpm-table", children: [
            /* @__PURE__ */ C.jsx("thead", { children: /* @__PURE__ */ C.jsxs("tr", { children: [
              /* @__PURE__ */ C.jsx("th", { children: "字段" }),
              /* @__PURE__ */ C.jsx("th", { children: "类型" }),
              /* @__PURE__ */ C.jsx("th", { children: "必填" })
            ] }) }),
            /* @__PURE__ */ C.jsx("tbody", { children: D.fields.map((se) => /* @__PURE__ */ C.jsxs("tr", { children: [
              /* @__PURE__ */ C.jsx("td", { children: /* @__PURE__ */ C.jsx("code", { children: se.key }) }),
              /* @__PURE__ */ C.jsx("td", { children: se.type || "string" }),
              /* @__PURE__ */ C.jsx("td", { children: se.required ? /* @__PURE__ */ C.jsx("span", { className: "rfpm-badge is-amber", children: "必填" }) : "可选" })
            ] }, se.key)) })
          ] }) })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
            "对象关系（",
            te.length + de.length,
            "）"
          ] }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-chip-row", children: [
            te.map((se, ve) => /* @__PURE__ */ C.jsxs("button", { type: "button", className: "rfpm-btn", onClick: () => V(se.target), children: [
              "→ ",
              se.type,
              " · ",
              se.target_name
            ] }, `o-${ve}`)),
            de.map((se, ve) => /* @__PURE__ */ C.jsxs("button", { type: "button", className: "rfpm-btn", onClick: () => V(se.source), children: [
              "← ",
              se.source_name,
              " · ",
              se.type
            ] }, `i-${ve}`))
          ] })
        ] }),
        /* @__PURE__ */ C.jsxs("div", { children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
            "关联流程活动（产出 ",
            D.producers.length,
            " · 使用 ",
            D.consumers.length,
            "）"
          ] }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-chip-row", children: [
            D.producers.map((se) => /* @__PURE__ */ C.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn is-active",
                onClick: () => X(se.process_id, se.code),
                children: [
                  "产出 · ",
                  se.code,
                  " ",
                  se.name
                ]
              },
              `p-${se.process_id}-${se.code}`
            )),
            D.consumers.map((se) => /* @__PURE__ */ C.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-btn",
                onClick: () => X(se.process_id, se.code),
                children: [
                  "使用 · ",
                  se.code,
                  " ",
                  se.name
                ]
              },
              `c-${se.process_id}-${se.code}`
            ))
          ] })
        ] }),
        j.length > 0 && /* @__PURE__ */ C.jsxs("div", { children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-sec-title", children: [
            "适用规则（",
            j.length,
            "）"
          ] }),
          /* @__PURE__ */ C.jsx("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: j.map((se) => /* @__PURE__ */ C.jsxs("div", { className: "rfpm-subcard", children: [
            /* @__PURE__ */ C.jsx("strong", { style: { fontSize: 12 }, children: se.name }),
            /* @__PURE__ */ C.jsx("div", { style: { fontSize: 11.5, color: "#64748b", marginTop: 2 }, children: se.expression || "—" })
          ] }, se.id)) })
        ] })
      ] })
    };
  })(), ne = y || !!T || n === "objects";
  return /* @__PURE__ */ C.jsxs("div", { className: `rfpm-shell${h ? " is-zen" : ""}`, children: [
    /* @__PURE__ */ C.jsxs("div", { className: "rfpm-topbar", children: [
      /* @__PURE__ */ C.jsxs("div", { className: "rfpm-topbar-group", children: [
        /* @__PURE__ */ C.jsx(
          "button",
          {
            type: "button",
            className: `rfpm-btn${o ? " is-active" : ""}`,
            onClick: () => s((j) => !j),
            children: o ? "◧ 目录" : "☰ 目录"
          }
        ),
        /* @__PURE__ */ C.jsx("div", { className: "rfpm-tabs", role: "tablist", children: [
          ["network", "流程交互网络"],
          ["flow", "单流程泳道图"],
          ["objects", "领域对象图谱"]
        ].map(([j, te]) => /* @__PURE__ */ C.jsx(
          "button",
          {
            type: "button",
            className: `rfpm-tab${n === j ? " is-active" : ""}`,
            onClick: () => {
              i(j), j === "flow" && !w && e.processes[0] && N(e.processes[0].id);
            },
            children: te
          },
          j
        )) }),
        /* @__PURE__ */ C.jsxs("span", { className: "rfpm-kpi-pill", children: [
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
      /* @__PURE__ */ C.jsx("div", { className: "rfpm-topbar-group", children: /* @__PURE__ */ C.jsxs("span", { style: { fontSize: 12, color: "#64748b" }, children: [
        e.summary.domain_name,
        "（",
        e.summary.version,
        " · 本地自包含）"
      ] }) })
    ] }),
    /* @__PURE__ */ C.jsxs("div", { className: "rfpm-body", children: [
      o && /* @__PURE__ */ C.jsxs("aside", { className: "rfpm-left", "aria-label": "流程与对象目录", children: [
        /* @__PURE__ */ C.jsx("div", { className: "rfpm-left-search", children: /* @__PURE__ */ C.jsx(
          "input",
          {
            type: "search",
            value: b,
            onChange: (j) => S(j.target.value),
            placeholder: "搜索流程 / 活动编号 / 角色 / 对象..."
          }
        ) }),
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-left-scroll", children: [
          /* @__PURE__ */ C.jsxs(
            "button",
            {
              type: "button",
              className: `rfpm-nav-item${n === "network" && !w ? " is-active" : ""}`,
              onClick: () => {
                i("network"), N(null), M(null), l(!1);
              },
              children: [
                /* @__PURE__ */ C.jsx("span", { className: "rfpm-nav-name", children: "全景交互网络" }),
                /* @__PURE__ */ C.jsxs("span", { className: "rfpm-nav-meta", children: [
                  e.summary.process_count,
                  "流·",
                  e.summary.handoff_count,
                  "交接"
                ] })
              ]
            }
          ),
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-group-label", children: /* @__PURE__ */ C.jsxs("span", { children: [
            "项目管理 · ",
            U.length,
            " 条流程"
          ] }) }),
          U.map((j) => {
            const te = e.processes.findIndex((se) => se.id === j.id) + 1, de = (n === "network" || n === "flow") && w === j.id;
            return /* @__PURE__ */ C.jsxs("div", { className: "rfpm-nav-row", children: [
              /* @__PURE__ */ C.jsxs(
                "button",
                {
                  type: "button",
                  className: `rfpm-nav-item${de ? " is-active" : ""}`,
                  title: `${j.name}（双击进入泳道图）`,
                  onClick: () => {
                    if (n === "flow")
                      N(j.id), O(null);
                    else {
                      i("network");
                      const se = w === j.id ? null : j.id;
                      N(se), M(null), l(!!se);
                    }
                  },
                  onDoubleClick: () => X(j.id),
                  children: [
                    /* @__PURE__ */ C.jsxs("span", { className: "rfpm-nav-name", children: [
                      te,
                      ". ",
                      j.name
                    ] }),
                    /* @__PURE__ */ C.jsxs("span", { className: "rfpm-nav-meta", children: [
                      j.step_count,
                      "步"
                    ] })
                  ]
                }
              ),
              /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: "rfpm-nav-lane-btn",
                  title: "打开角色泳道图",
                  onClick: () => X(j.id),
                  children: "泳道"
                }
              )
            ] }, j.id);
          }),
          /* @__PURE__ */ C.jsxs(
            "button",
            {
              type: "button",
              className: "rfpm-group-label is-clickable",
              onClick: () => x((j) => !j),
              children: [
                /* @__PURE__ */ C.jsxs("span", { children: [
                  "核心业务对象 (",
                  Y.length,
                  ")"
                ] }),
                /* @__PURE__ */ C.jsx("span", { children: ne ? "▾" : "▸" })
              ]
            }
          ),
          ne && Y.map((j) => /* @__PURE__ */ C.jsxs(
            "button",
            {
              type: "button",
              className: `rfpm-nav-item${n === "objects" && q === j.id ? " is-active" : ""}`,
              onClick: () => V(j.id),
              children: [
                /* @__PURE__ */ C.jsx("span", { className: "rfpm-nav-name", children: j.name }),
                /* @__PURE__ */ C.jsxs("span", { className: "rfpm-nav-meta", children: [
                  j.fields.length,
                  "字段"
                ] })
              ]
            },
            j.id
          ))
        ] })
      ] }),
      /* @__PURE__ */ C.jsxs("div", { className: "rfpm-stage", children: [
        n === "flow" && z && /* @__PURE__ */ C.jsxs("div", { className: "rfpm-flow-bar", children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-flow-bar-group", children: [
            /* @__PURE__ */ C.jsxs("span", { style: { color: "#047857", fontWeight: 600 }, children: [
              "上游 (",
              ue.length,
              ")："
            ] }),
            ue.length ? ue.map(([j, te]) => /* @__PURE__ */ C.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-flow-pill is-up",
                onClick: () => X(j),
                children: [
                  "← ",
                  te
                ]
              },
              j
            )) : /* @__PURE__ */ C.jsx("span", { style: { color: "#64748b" }, children: "业务起点" })
          ] }),
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-flow-bar-group", children: [
            /* @__PURE__ */ C.jsxs("span", { style: { color: "#6d28d9", fontWeight: 600 }, children: [
              "下游 (",
              $.length,
              ")："
            ] }),
            $.length ? $.map(([j, te]) => /* @__PURE__ */ C.jsxs(
              "button",
              {
                type: "button",
                className: "rfpm-flow-pill is-down",
                onClick: () => X(j),
                children: [
                  te,
                  " →"
                ]
              },
              j
            )) : /* @__PURE__ */ C.jsx("span", { style: { color: "#64748b" }, children: "终点收口" })
          ] })
        ] }),
        /* @__PURE__ */ C.jsx(yN, { children: /* @__PURE__ */ C.jsx(
          t4,
          {
            catalog: e,
            mode: n,
            selectedProcessId: w,
            selectedHandoffIdx: I,
            selectedStepCode: P,
            selectedObjectId: q,
            showEdgeLabels: g,
            isZen: h,
            inspectorOpen: u,
            drawerOpen: c,
            onSelectProcess: (j) => {
              N(j), l(!!j);
            },
            onOpenProcessFlow: (j) => X(j),
            onSelectHandoff: (j) => {
              M(j), l(j !== null);
            },
            onSelectStep: (j) => {
              O(j), l(!!j);
            },
            onSelectObject: (j) => {
              W(j), l(!!j);
            },
            onToggleEdgeLabels: () => v((j) => !j),
            onToggleInspector: () => l((j) => !j),
            onToggleDrawer: () => d((j) => !j),
            onToggleZen: () => p((j) => !j)
          }
        ) }),
        n === "network" && c && /* @__PURE__ */ C.jsxs("div", { className: "rfpm-drawer", children: [
          /* @__PURE__ */ C.jsxs("div", { className: "rfpm-drawer-head", children: [
            /* @__PURE__ */ C.jsxs("strong", { style: { fontSize: 12.5 }, children: [
              "跨流程交接明细（",
              Z.length,
              " 条",
              w ? " · 已按聚焦流程过滤" : "",
              "）"
            ] }),
            /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6 }, children: [
              /* @__PURE__ */ C.jsx("div", { className: "rfpm-tabs", children: [
                ["all", `全部 (${e.handoffs.length})`],
                ["bound", `已卡控 (${e.summary.bound_handoff_count})`],
                ["unbound", `未卡控 (${e.handoffs.length - e.summary.bound_handoff_count})`]
              ].map(([j, te]) => /* @__PURE__ */ C.jsx(
                "button",
                {
                  type: "button",
                  className: `rfpm-tab${E === j ? " is-active" : ""}`,
                  onClick: () => k(j),
                  children: te
                },
                j
              )) }),
              /* @__PURE__ */ C.jsx("button", { type: "button", className: "rfpm-btn is-ghost", onClick: () => d(!1), children: "收起" })
            ] })
          ] }),
          /* @__PURE__ */ C.jsx("div", { className: "rfpm-drawer-body", children: /* @__PURE__ */ C.jsxs("table", { className: "rfpm-table", children: [
            /* @__PURE__ */ C.jsx("thead", { children: /* @__PURE__ */ C.jsxs("tr", { children: [
              /* @__PURE__ */ C.jsx("th", { children: "上游流程" }),
              /* @__PURE__ */ C.jsx("th", { children: "下游流程" }),
              /* @__PURE__ */ C.jsx("th", { children: "类型" }),
              /* @__PURE__ */ C.jsx("th", { children: "交付物 / 载荷" }),
              /* @__PURE__ */ C.jsx("th", { children: "触发条件" }),
              /* @__PURE__ */ C.jsx("th", { children: "本地卡控" })
            ] }) }),
            /* @__PURE__ */ C.jsx("tbody", { children: Z.map((j, te) => {
              var de;
              return /* @__PURE__ */ C.jsxs("tr", { children: [
                /* @__PURE__ */ C.jsx("td", { children: /* @__PURE__ */ C.jsx(
                  "button",
                  {
                    type: "button",
                    className: "rfpm-link-btn",
                    onClick: () => X(j.source_model_id),
                    children: j.source_name
                  }
                ) }),
                /* @__PURE__ */ C.jsx("td", { children: /* @__PURE__ */ C.jsx(
                  "button",
                  {
                    type: "button",
                    className: "rfpm-link-btn",
                    onClick: () => X(j.target_model_id),
                    children: j.target_name
                  }
                ) }),
                /* @__PURE__ */ C.jsx("td", { children: /* @__PURE__ */ C.jsx("code", { children: j.kind }) }),
                /* @__PURE__ */ C.jsx("td", { children: (de = j.payload) != null && de.length ? j.payload.join("、") : "—" }),
                /* @__PURE__ */ C.jsx("td", { style: { color: "#64748b" }, children: j.condition || "—" }),
                /* @__PURE__ */ C.jsx("td", { children: /* @__PURE__ */ C.jsx("span", { className: `rfpm-badge ${j.bound ? j.required ? "is-amber" : "is-green" : ""}`, children: j.bound ? j.required ? "强制卡控" : "已绑定" : "仅同步" }) })
              ] }, te);
            }) })
          ] }) })
        ] })
      ] }),
      u && /* @__PURE__ */ C.jsxs("aside", { className: "rfpm-right", "aria-label": "检视器详情", children: [
        /* @__PURE__ */ C.jsxs("div", { className: "rfpm-inspector-head", children: [
          /* @__PURE__ */ C.jsx("span", { className: "rfpm-inspector-title", title: J.title, children: J.title }),
          /* @__PURE__ */ C.jsxs("div", { style: { display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }, children: [
            /* @__PURE__ */ C.jsx("span", { className: "rfpm-badge is-blue", children: J.badge }),
            /* @__PURE__ */ C.jsx(
              "button",
              {
                type: "button",
                className: "rfpm-btn is-ghost",
                style: { padding: "2px 6px" },
                onClick: () => l(!1),
                title: "收起详情",
                children: "✕"
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ C.jsx("div", { className: "rfpm-inspector-body", children: J.content })
      ] })
    ] })
  ] });
}
const au = /* @__PURE__ */ new WeakMap();
function r4(e, n) {
  let i = au.get(e);
  i || (i = oR.createRoot(e), au.set(e, i)), i.render(Sb.createElement(n4, { catalog: n }));
}
function i4(e) {
  const n = au.get(e);
  n && (n.unmount(), au.delete(e));
}
export {
  r4 as mountProcessMap,
  i4 as unmountProcessMap
};
