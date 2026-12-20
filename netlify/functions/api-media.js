// GET /api/media/:key — serves an ad image saved in the "ad-media" blob store.
import { getStore } from '@netlify/blobs';

export const config = { path: '/api/media/:key', method: 'GET' };

export default async (req, context) => {
  const key = context.params.key;
  const entry = await getStore('ad-media').getWithMetadata(key, { type: 'arrayBuffer' });
  if (!entry) return new Response('Not found', { status: 404 });
  return new Response(entry.data, {
    headers: {
      'content-type': entry.metadata?.type || 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
};
