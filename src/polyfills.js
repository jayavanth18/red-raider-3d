// Tiny polyfills for APIs that MapLibre 6 uses but Safari < 15.4 (older iPads/iPhones) lacks.
// Plain JS so it can also be prepended to the MapLibre worker (scripts/copy-maplibre-worker.mjs).
(function () {
  function at(n) {
    n = Math.trunc(n) || 0;
    if (n < 0) n += this.length;
    if (n < 0 || n >= this.length) return undefined;
    return this[n];
  }
  var targets = [Array.prototype, String.prototype];
  if (typeof Int8Array !== 'undefined') targets.push(Object.getPrototypeOf(Int8Array.prototype));
  for (var i = 0; i < targets.length; i++) {
    if (!targets[i].at) Object.defineProperty(targets[i], 'at', { value: at, writable: true, configurable: true });
  }
  if (!Object.hasOwn) {
    Object.defineProperty(Object, 'hasOwn', {
      value: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); }, writable: true, configurable: true,
    });
  }
  if (!Array.prototype.findLast) {
    Object.defineProperty(Array.prototype, 'findLast', {
      value: function (fn, thisArg) { for (var j = this.length - 1; j >= 0; j--) if (fn.call(thisArg, this[j], j, this)) return this[j]; return undefined; },
      writable: true, configurable: true,
    });
  }
})();
