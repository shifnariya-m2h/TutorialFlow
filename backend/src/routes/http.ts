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

const CONTENT_TYPES: Record<string, string> = { ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav" };

/** Streams a media file with HTTP Range support (needed for video seeking). */
export function sendMedia(req: Request, res: Response, filePath: string, downloadName?: string) {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "File is missing" });
    return;
  }
  const stat = fs.statSync(filePath);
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
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  const [startText, endText] = range.replace(/bytes=/, "").split("-");
  const start = Number(startText);
  const end = endText ? Number(endText) : stat.size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || end >= stat.size) {
    res.status(416).end();
    return;
  }
  res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
  fs.createReadStream(filePath, { start, end }).pipe(res);
}
