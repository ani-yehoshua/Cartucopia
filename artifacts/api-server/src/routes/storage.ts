import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Router, type IRouter, type Request, type Response } from 'express';
import { ObjectStorageService } from '../lib/objectStorage';

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

/**
 * GET /storage/public-objects/*
 *
 * Serves app assets (such as starter recipe photos) from PUBLIC_OBJECT_SEARCH_PATHS.
 * These are unconditionally public — no authentication or ACL checks.
 */
router.get('/storage/public-objects/*filePath', async (req: Request, res: Response) => {
  const raw = req.params.filePath;
  const filePath = Array.isArray(raw) ? raw.join('/') : raw;
  const segments = typeof filePath === 'string' ? filePath.split('/') : [];
  if (!filePath || segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    res.status(400).json({ error: 'Invalid file path' });
    return;
  }
  try {
    const file = await objectStorageService.searchPublicObject(filePath);
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const response = await objectStorageService.downloadObject(file, 86_400);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (response.body) {
      await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), res);
    } else {
      res.end();
    }
  } catch (error) {
    req.log.error({ err: error }, 'Error serving public object');
    if (!res.headersSent) res.status(500).json({ error: 'Failed to serve public object' });
    else res.destroy();
  }
});

export default router;
