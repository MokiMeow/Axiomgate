import { randomUUID } from "node:crypto";
import { closeSync, fsyncSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";

const pause = new Int32Array(new SharedArrayBuffer(4));

export function publishJsonFile(destination: string, value: unknown): void {
  publishTextFile(destination, `${JSON.stringify(value, null, 2)}\n`);
}

export function publishTextFile(destination: string, contents: string): void {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  let created = false;
  try {
    const fd = openSync(temporary, "wx", 0o600);
    created = true;
    try {
      writeFileSync(fd, contents, "utf8");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    for (let delay = 4; ; delay *= 2) {
      try {
        renameSync(temporary, destination);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (process.platform !== "win32" || delay > 32 ||
            (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY")) throw error;
        Atomics.wait(pause, 0, 0, delay);
      }
    }
  } catch (error) {
    if (created) {
      try { rmSync(temporary, { force: true }); } catch { /* Preserve the replacement error. */ }
    }
    throw error;
  }
}

export function withExclusiveFileLock<T>(
  lockPath: string,
  operation: () => T,
  options: { readonly waitForWriter?: boolean } = {},
): T {
  let descriptor: number;
  for (let delay = 4; ; delay *= 2) {
    try {
      descriptor = openSync(lockPath, "wx", 0o600);
      break;
    } catch (error) {
      if (!options.waitForWriter || delay > 128 || (error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      Atomics.wait(pause, 0, 0, delay);
    }
  }
  try {
    return operation();
  } finally {
    closeSync(descriptor);
    rmSync(lockPath, { force: true });
  }
}
