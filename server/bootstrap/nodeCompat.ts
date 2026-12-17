// Node.js 25+ removed buffer.SlowBuffer; legacy transitive deps
// (e.g. buffer-equal-constant-time via jwa) still read SlowBuffer.prototype.equal.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const buffer = require("buffer");

if (!buffer.SlowBuffer) {
  function SlowBuffer(size: number) {
    return Buffer.allocUnsafeSlow(size);
  }
  SlowBuffer.prototype = Buffer.prototype;
  buffer.SlowBuffer = SlowBuffer;
}

export {};
