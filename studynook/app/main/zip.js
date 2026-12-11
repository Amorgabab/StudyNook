'use strict';
/* A small .zip writer and reader for backups (no dependency, Node's zlib only). It covers what backups need:
   files stored as they are or deflated, no ZIP64 (a backup over 4 GB is refused), no encryption.
   The reader never turns an entry name into a path: callers ask for names they built themselves. */
const fs = require('fs');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}
const LIMIT = 0xFFFFFFFF;

/** Write `entries` ([{name, data: Buffer, deflate?: bool}]) to `file`. Entries are written one at a time,
    so only one file's bytes are in memory. Throws when the archive would need ZIP64. */
function writeZip(file, entries) {
  const fd = fs.openSync(file, 'w');
  const central = [];
  let offset = 0;
  const put = (b) => { fs.writeSync(fd, b); offset += b.length; };
  try {
    const { time, date } = dosTime(new Date());
    for (const e of entries) {
      const name = Buffer.from(e.name, 'utf8');
      const raw = typeof e.data === 'function' ? e.data() : e.data;
      const body = e.deflate ? zlib.deflateRawSync(raw) : raw;
      const method = e.deflate ? 8 : 0;
      const crc = crc32(raw);
      if (raw.length >= LIMIT || offset + body.length + 200 >= LIMIT) throw new Error('backup-too-big');
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(method, 8);
      h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14);
      h.writeUInt32LE(body.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
      central.push({ name, method, crc, csize: body.length, usize: raw.length, offset });
      put(h); put(name); put(body);
    }
    const cdStart = offset;
    for (const c of central) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(c.method, 10);
      h.writeUInt16LE(time, 12); h.writeUInt16LE(date, 14); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.csize, 20); h.writeUInt32LE(c.usize, 24);
      h.writeUInt16LE(c.name.length, 28); h.writeUInt32LE(c.offset, 42);
      put(h); put(c.name);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10);
    end.writeUInt32LE(offset - cdStart, 12); end.writeUInt32LE(cdStart, 16);
    put(end);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}

const readAt = (fd, pos, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, pos); return n === len ? b : null; };

/** Open a zip for reading. Returns { names, size(name), read(name, maxBytes) -> Buffer|null, close() }, or null
    when the file is not a zip. read() checks the CRC and refuses entries larger than maxBytes. */
function openZip(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    const tailLen = Math.min(total, 22 + 0xFFFF);
    const tail = readAt(fd, total - tailLen, tailLen);
    let eocd = -1;
    for (let i = tail ? tail.length - 22 : -1; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) { fs.closeSync(fd); return null; }
    const count = tail.readUInt16LE(eocd + 10), cdSize = tail.readUInt32LE(eocd + 12), cdStart = tail.readUInt32LE(eocd + 16);
    const cd = cdStart + cdSize <= total ? readAt(fd, cdStart, cdSize) : null;
    if (!cd) { fs.closeSync(fd); return null; }
    const map = new Map();
    for (let p = 0, i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
      const name = cd.toString('utf8', p + 46, p + 46 + nameLen);
      map.set(name, { method: cd.readUInt16LE(p + 10), crc: cd.readUInt32LE(p + 16), csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42) });
      p += 46 + nameLen + extraLen + commentLen;
    }
    let open = true;
    return {
      names: [...map.keys()],
      size: (name) => (map.has(name) ? map.get(name).usize : -1),
      read(name, maxBytes) {
        const e = map.get(name);
        if (!open || !e || e.usize > maxBytes || e.csize > maxBytes + 1024 * 1024) return null;
        const h = readAt(fd, e.offset, 30);
        if (!h || h.readUInt32LE(0) !== 0x04034b50) return null;
        const body = readAt(fd, e.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), e.csize);
        if (!body) return null;
        let raw;
        try {
          if (e.method === 0) raw = body;
          else if (e.method === 8) raw = zlib.inflateRawSync(body, { maxOutputLength: Math.max(1, maxBytes) });
          else return null;
        } catch (err) { return null; }
        return raw.length === e.usize && crc32(raw) === e.crc ? raw : null;
      },
      close() { if (open) { open = false; fs.closeSync(fd); } }
    };
  } catch (e) { try { fs.closeSync(fd); } catch (e2) { /* closed */ } return null; }
}

/** True when the file starts like a zip (PK\x03\x04 or an empty archive). */
function looksLikeZip(file) {
  try {
    const fd = fs.openSync(file, 'r');
    try { const b = readAt(fd, 0, 4); return !!b && (b.readUInt32LE(0) === 0x04034b50 || b.readUInt32LE(0) === 0x06054b50); } finally { fs.closeSync(fd); }
  } catch (e) { return false; }
}

module.exports = { writeZip, openZip, looksLikeZip, crc32 };
