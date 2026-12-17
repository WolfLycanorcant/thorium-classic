// Node.js 26 compatibility shim for fd-slicer@1.1.0 (via yauzl@2 -> extract-zip@2 -> @electron/packager).
// fd-slicer sets `this.destroyed = true` before `this.push(null)`, which suppresses the
// Readable 'end' event in Node 26 and causes zip extraction to stall and exit 0 silently.
const fs = require("fs");
const Module = require("module");

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  const exported = origLoad.apply(this, arguments);
  if (
    request === "fd-slicer" &&
    exported &&
    exported.FdSlicer &&
    !exported.__node26Patched
  ) {
    exported.__node26Patched = true;
    const origCreate = exported.FdSlicer.prototype.createReadStream;
    exported.FdSlicer.prototype.createReadStream = function (options) {
      const rs = origCreate.call(this, options);
      const proto = Object.getPrototypeOf(rs);
      if (!proto.__node26Patched) {
        proto.__node26Patched = true;
        proto.destroy = function (err) {
          if (this.destroyed || this._fdEnded) {
            this.destroyed = true;
            return this;
          }
          err = err || new Error("stream destroyed");
          this.destroyed = true;
          this.emit("error", err);
          this.context.unref();
          return this;
        };
        proto._read = function (n) {
          const self = this;
          if (self.destroyed || self._fdEnded) return;
          let toRead = Math.min(self._readableState.highWaterMark, n);
          if (self.endOffset != null) {
            toRead = Math.min(toRead, self.endOffset - self.pos);
          }
          if (toRead <= 0) {
            self._fdEnded = true;
            self.push(null);
            self.context.unref();
            return;
          }
          self.context.pend.go(function (cb) {
            if (self.destroyed || self._fdEnded) return cb();
            const buffer = Buffer.allocUnsafe(toRead);
            fs.read(
              self.context.fd,
              buffer,
              0,
              toRead,
              self.pos,
              function (err, bytesRead) {
                if (err) {
                  self.destroy(err);
                } else if (bytesRead === 0) {
                  self._fdEnded = true;
                  self.push(null);
                  self.context.unref();
                } else {
                  self.pos += bytesRead;
                  self.push(buffer.subarray(0, bytesRead));
                }
                cb();
              },
            );
          });
        };
      }
      return rs;
    };
  }
  return exported;
};
