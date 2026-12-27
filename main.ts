// Whitespace Squeezer: collapse space/tab runs to one space, trim each line.
// Only 0x20 (space), 0x09 (tab) and 0x0A (LF) are special. Every other byte,
// including NBSP, U+2028/2029, NEL, VT, FF and a BOM, is ordinary content and is
// copied through untouched, so raw UTF-8 stays byte-for-byte identical.
//
// The pass works in place on the input Buffer: `i` reads, `w` writes, and w <= i
// always holds, so a byte is never overwritten before it is read. No decode, no
// allocation per line, no regex engine: one linear scan over bytes.
import fs from 'node:fs';

const SP = 0x20;
const TAB = 0x09;
const LF = 0x0a;

// Compacts the processed bytes to the front of `buf` and returns the write count.
// Invariant: w <= i at every step, so the byte at `i` is always still original
// data and can never be clobbered by an earlier write. The caller writes only
// buf[0..w), which avoids allocating a subarray view per run.
function squeeze(buf: Buffer): number {
  const n = buf.length;
  let i = 0;
  let w = 0;
  // True while nothing but whitespace has been seen since the last LF (or the
  // start of the file). Such leading whitespace is dropped instead of collapsed.
  let lineStart = true;

  while (i < n) {
    const c = buf[i];

    if (c === SP || c === TAB) {
      // Skip the whole run, then decide once whether it deserves a space:
      // never at line start, never at end of file or right before an LF.
      let j = i + 1;
      while (j < n) {
        const d = buf[j];
        if (d !== SP && d !== TAB) break;
        j++;
      }
      if (!lineStart && j < n && buf[j] !== LF) buf[w++] = SP;
      i = j;
      continue;
    }

    if (c === LF) {
      buf[w++] = LF;
      lineStart = true;
      i++;
      continue;
    }

    buf[w++] = c;
    lineStart = false;
    i++;
  }

  return w;
}

// Directory mode helpers: no node:path, to keep startup cost at one module.
function stem(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

const arg = process.argv[2];

if (arg !== undefined) {
  // Single file mode: normalized bytes to stdout, nothing else.
  const buf = fs.readFileSync(arg);
  fs.writeSync(1, buf, 0, squeeze(buf));
} else {
  const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  let files: string[] = fs.readdirSync(inDir).filter((f: string) => f.endsWith('.in')).sort();
  if (files.length === 0) {
    // Fallback: a single non-.in file in the input dir is processed the same way.
    const all = fs.readdirSync(inDir);
    if (all.length === 1) files = all;
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const name of files) {
    const buf = fs.readFileSync(inDir + '/' + name);
    const w = squeeze(buf);
    fs.writeFileSync(outDir + '/' + stem(name) + '.out', buf.subarray(0, w));
  }
}
