import { Request, Response } from 'express';
import {
  getPlaceAutocomplete,
  getPlaceDetails,
  getAddressFromCoords,
  isValidCoordinate,
  sanitizePlaceId,
} from '../services/locationService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { AuthenticatedRequest } from '../middleware/auth.js';

type TileProvider = 'voyager' | 'osm' | 'arcgis';

const TILE_CACHE_MAX = 500;
const tileCache = new Map<string, { buf: Buffer; contentType: string; cachedAt: number }>();
const TILE_TTL_MS = 24 * 60 * 60 * 1000;

const buildUpstreamTileUrls = (provider: TileProvider, z: number, x: number, y: number): string[] => {
  const sub = ['a', 'b', 'c'][(x + y) % 3];
  const map: Record<TileProvider, string[]> = {
    voyager: [
      `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,
      `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    ],
    osm: [
      `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
      `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
    ],
    arcgis: [
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,
      `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
    ],
  };
  return map[provider];
};

const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 120;

const parseOptionalSessionToken = (raw: unknown): string | undefined => {
  if (raw == null || raw === '') return undefined;
  if (typeof raw !== 'string') {
    throw new ApiError(400, 'Invalid sessionToken format');
  }
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(trimmed)) {
    throw new ApiError(400, 'Invalid sessionToken format');
  }
  return trimmed;
};

/**
 * GET /api/locations/autocomplete?input=...&lat=...&lng=...&radius=...&sessionToken=...
 */
export const autocompleteLocations = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { input, lat, lng, radius, sessionToken } = req.query;

  if (typeof input !== 'string' || !input.trim()) {
    throw new ApiError(400, 'Search query input is required');
  }

  const trimmed = input.trim();
  if (trimmed.length < MIN_QUERY_LENGTH) {
    throw new ApiError(400, `Search query must be at least ${MIN_QUERY_LENGTH} characters`);
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw new ApiError(400, `Search query cannot exceed ${MAX_QUERY_LENGTH} characters`);
  }

  let bias: { lat: number; lng: number; radius?: number } | undefined;
  if (lat != null || lng != null) {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!isValidCoordinate(parsedLat, parsedLng)) {
      throw new ApiError(400, 'Invalid bias latitude/longitude coordinates');
    }
    const parsedRadius = radius != null ? Number(radius) : undefined;
    if (parsedRadius != null && (!Number.isFinite(parsedRadius) || parsedRadius < 100 || parsedRadius > 50000)) {
      throw new ApiError(400, 'Bias radius must be between 100 and 50000 meters');
    }
    bias = { lat: parsedLat, lng: parsedLng, radius: parsedRadius };
  }

  const cleanSessionToken = parseOptionalSessionToken(sessionToken);
  const suggestions = await getPlaceAutocomplete(trimmed, bias, cleanSessionToken);

  res.status(200).json(
    new ApiResponse(
      200,
      suggestions,
      suggestions.length > 0 ? 'Autocomplete suggestions fetched' : 'No matching locations found'
    )
  );
});

/**
 * GET /api/locations/details/:placeId?sessionToken=...
 * Also supports GET /api/locations/details?placeId=... and legacy GET /api/ride/place-details?placeId=...
 */
export const getLocationDetails = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const rawPlaceId = req.params.placeId || req.query.placeId;
  const cleanPlaceId = sanitizePlaceId(rawPlaceId);
  const cleanSessionToken = parseOptionalSessionToken(req.query.sessionToken);

  const details = await getPlaceDetails(cleanPlaceId, cleanSessionToken);
  if (!details) {
    throw new ApiError(404, 'Could not resolve place details');
  }

  res.status(200).json(new ApiResponse(200, details, 'Place details fetched'));
});

/**
 * GET /api/locations/reverse-geocode?lat=...&lng=...
 */
export const reverseGeocodeLocation = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsedLat = Number(req.query.lat);
  const parsedLng = Number(req.query.lng);

  if (req.query.lat == null || req.query.lng == null || !isValidCoordinate(parsedLat, parsedLng)) {
    throw new ApiError(400, 'Valid lat and lng coordinates are required');
  }

  const address = await getAddressFromCoords(parsedLat, parsedLng);
  res.status(200).json(new ApiResponse(200, { address, lat: parsedLat, lng: parsedLng }, 'Address resolved'));
});

/**
 * GET /api/locations/tile/:provider/:z/:x/:y
 * Proxies and caches public map tiles with clean server User-Agent when direct mobile WebView CDNs are restricted.
 */
export const proxyMapTile = async (req: Request, res: Response): Promise<void> => {
  const rawProvider = String(req.params.provider || '').toLowerCase() as TileProvider;
  if (rawProvider !== 'voyager' && rawProvider !== 'osm' && rawProvider !== 'arcgis') {
    res.status(400).send('Invalid tile provider');
    return;
  }

  const z = Number.parseInt(String(req.params.z || ''), 10);
  const x = Number.parseInt(String(req.params.x || ''), 10);
  const y = Number.parseInt(String(req.params.y || ''), 10);
  const maxCoord = z >= 0 && z <= 20 ? 1 << z : 0;

  if (
    !Number.isInteger(z) ||
    z < 0 ||
    z > 20 ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= maxCoord ||
    y >= maxCoord
  ) {
    res.status(400).send('Invalid tile coordinates');
    return;
  }

  const cacheKey = `${rawProvider}:${z}:${x}:${y}`;
  const cached = tileCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < TILE_TTL_MS) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.status(200).send(cached.buf);
    return;
  }

  const urls = buildUpstreamTileUrls(rawProvider, z, x, y);
  for (const url of urls) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'DriveMate-MapTileProxy/1.0 (+https://drivemate.app)',
          Accept: 'image/png,image/jpeg,image/*;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) continue;

      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) continue;

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength === 0) continue;

      if (tileCache.size >= TILE_CACHE_MAX) {
        const oldestKey = tileCache.keys().next().value;
        if (oldestKey) tileCache.delete(oldestKey);
      }
      tileCache.set(cacheKey, { buf, contentType, cachedAt: Date.now() });

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.status(200).send(buf);
      return;
    } catch {
      // Try next upstream provider
    }
  }

  res.status(502).send('Map tile unavailable');
};
