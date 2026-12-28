import type { NextFunction, Request, Response } from "express";
import fs from "node:fs";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Wraps async handlers so thrown errors become JSON responses (400 unless an HttpError). */
export function handle(fn: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, _next: NextFunction) => {
    fn(req, res).catch((err: unknown) => {
      if (res.headersSent) return;
      const status = err instanceof HttpError ? err.status : 400;
      res.status(status).json({ error: err instanceof Error ? err.message : "Unexpected error" });
    });
  };
}

/** Tutorial ids become folder names, so only allow plain ids (no dots or slashes). */
export function checkId(_req: Request, res: Response, next: NextFunction, id: string) {
  if (/^[\w-]{1,64}$/.test(id)) next();
  else res.status(404).json({ error: "Tutorial not found" });
}

const CONTENT_TYPES: Record<string, string> = { ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav" };

function stream(res: Response, filePath: string, options?: { start: number; end: number }) {
  const file = fs.createReadStream(filePath, options);
  file.on("error", () => res.destroy());
  res.on("close", () => file.destroy());
  file.pipe(res);
}

/** Streams a media file with HTTP Range support (needed for video seeking). */
export async function sendMedia(req: Request, res: Response, filePath: string, downloadName?: string) {
  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat?.isFile()) {
    res.status(404).json({ error: "File is missing" });
    return;
  }
  const extension = filePath.slice(filePath.lastIndexOf("."));
  const headers: Record<string, string | number> = {
    "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
  };
  if (downloadName) headers["Content-Disposition"] = `attachment; filename="${downloadName.replace(/[^\w.\- ]+/g, "_")}"`;

  const range = req.headers.range;
  if (!range) {
    res.writeHead(200, { ...headers, "Content-Length": stat.size });
    stream(res, filePath);
    return;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = match?.[1] ? Number(match[1]) : NaN;
  let end = match?.[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
  if (match && !match[1] && match[2]) {
    start = Math.max(0, stat.size - Number(match[2]));
    end = stat.size - 1;
  }
  if (!Number.isFinite(start) || start > end || start >= stat.size) {
    res.writeHead(416, { "Content-Range": `bytes */${stat.size}` }).end();
    return;
  }
  res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
  stream(res, filePath, { start, end });
}
