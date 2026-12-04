import axios from 'axios';
import dotenv from 'dotenv';
import { ApiError } from '../utils/ApiError.js';

dotenv.config();

const getApiKey = (): string | undefined => {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  return key ? key : undefined;
};

const stripSensitiveText = (value?: string): string => {
  if (!value) return 'Unknown external service error';
  return value
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]');
};

export const isValidCoordinate = (lat: unknown, lng: unknown): boolean => {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (nLat === 0 && nLng === 0) return false;
  return true;
};

export const sanitizePlaceId = (placeId: unknown): string => {
  if (typeof placeId !== 'string') {
    throw new ApiError(400, 'placeId must be a string');
  }
  const trimmed = placeId.trim();
  if (!/^[A-Za-z0-9_:-]{3,256}$/.test(trimmed)) {
    throw new ApiError(400, 'Invalid placeId format');
  }
  return trimmed;
};

export interface LocationCoordinates {
  placeId?: string;
  address: string;
  formattedAddress?: string;
  name?: string;
  area?: string;
  city?: string;
  lat: number;
  lng: number;
}

export interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface RouteDetails {
  distance: number; // in kilometers
  duration: number; // traffic-aware duration in minutes
  staticDuration?: number; // free-flow duration without traffic in minutes
  trafficDelayMinutes?: number; // extra delay caused by road traffic
  trafficRatio?: number; // duration / staticDuration
  polyline: string; // encoded polyline
  coordinates: RouteCoordinate[]; // decoded road coordinates
}

export interface AutocompleteSuggestion {
  placeId: string;
  name: string;
  mainText: string;
  secondaryText: string;
  formattedAddress: string;
  fullText: string;
  area?: string;
  city?: string;
  types?: string[];
}

const extractAreaAndCity = (
  mainText: string,
  secondaryText: string,
  addressComponents?: any[]
): { area?: string; city?: string } => {
  if (Array.isArray(addressComponents) && addressComponents.length > 0) {
    let area: string | undefined;
    let city: string | undefined;

    for (const comp of addressComponents) {
      const types: string[] = Array.isArray(comp.types) ? comp.types : [];
      const text = comp.longText || comp.shortText || '';
      if (!text) continue;

      if (
        !area &&
        (types.includes('sublocality_level_1') ||
          types.includes('sublocality_level_2') ||
          types.includes('sublocality') ||
          types.includes('neighborhood'))
      ) {
        area = text;
      }
      if (
        !city &&
        (types.includes('locality') ||
          types.includes('administrative_area_level_3') ||
          types.includes('administrative_area_level_2'))
      ) {
        city = text;
      }
    }

    if (area || city) return { area, city };
  }

  const rawParts = secondaryText
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  // Drop trailing Country / PIN segments when extracting Area & City
  const cleanParts = rawParts.filter((p) => !/^(India|IN|\d{5,6})$/i.test(p));

  if (cleanParts.length >= 3) {
    return { area: cleanParts[0], city: cleanParts[1] };
  }
  if (cleanParts.length === 2) {
    return { area: mainText || undefined, city: cleanParts[0] };
  }
  if (cleanParts.length === 1) {
    return { city: cleanParts[0] };
  }
  return {};
};

// ---------------------------------------------------------------------------
// In-Memory Cache — avoids redundant API calls & reduces network latency
// ---------------------------------------------------------------------------
const cache = new Map<string, { value: any; ts: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const getCached = <T = any>(key: string): T | null => {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.ts < CACHE_TTL_MS) return entry.value;
  cache.delete(key);
  return null;
};

const setCache = (key: string, value: any) => cache.set(key, { value, ts: Date.now() });

// ---------------------------------------------------------------------------
// Polyline Decoder Helper
// ---------------------------------------------------------------------------
export const decodePolyline = (encoded: string): RouteCoordinate[] => {
  if (!encoded || encoded === 'encoded_polyline_placeholder') return [];
  const points: RouteCoordinate[] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }

  return points;
};

// ---------------------------------------------------------------------------
// Haversine Distance (km)
// ---------------------------------------------------------------------------
export const deg2rad = (deg: number): number => deg * (Math.PI / 180);

export const getDistanceFromLatLonInKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371; // Earth radius in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// ---------------------------------------------------------------------------
// 1. Places Autocomplete (Google Places API New)
// ---------------------------------------------------------------------------
export const getPlaceAutocomplete = async (
  input: string,
  bias?: { lat: number; lng: number; radius?: number },
  sessionToken?: string
): Promise<AutocompleteSuggestion[]> => {
  if (!input || !input.trim()) return [];

  const trimmed = input.trim();
  const safeBias =
    bias && isValidCoordinate(bias.lat, bias.lng)
      ? {
          lat: bias.lat,
          lng: bias.lng,
          radius: Math.min(50000, Math.max(500, bias.radius || 25000)),
        }
      : undefined;

  const cacheKey = `autocomplete:${trimmed.toLowerCase()}:${
    safeBias ? `${safeBias.lat.toFixed(2)}:${safeBias.lng.toFixed(2)}:${safeBias.radius}` : 'nobias'
  }`;
  const cached = getCached<AutocompleteSuggestion[]>(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();
  let googleFailure: { status?: number; code?: string; message: string } | null = null;

  // Primary: Google Places API (New)
  if (apiKey) {
    try {
      const payload: any = {
        input: trimmed,
        includedRegionCodes: ['in'],
        languageCode: 'en',
      };

      if (safeBias) {
        payload.locationBias = {
          circle: {
            center: { latitude: safeBias.lat, longitude: safeBias.lng },
            radius: safeBias.radius,
          },
        };
      }

      if (sessionToken && sessionToken.trim().length <= 128) {
        payload.sessionToken = sessionToken.trim();
      }

      const res = await axios.post(
        'https://places.googleapis.com/v1/places:autocomplete',
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types',
          },
          timeout: 4500,
        }
      );

      const rawSuggestions = Array.isArray(res.data?.suggestions) ? res.data.suggestions : [];
      const results: AutocompleteSuggestion[] = rawSuggestions
        .filter((s: any) => s.placePrediction?.placeId)
        .map((s: any) => {
          const pred = s.placePrediction;
          const mainText = pred.structuredFormat?.mainText?.text || pred.text?.text || trimmed;
          const secondaryText = pred.structuredFormat?.secondaryText?.text || '';
          const fullText = pred.text?.text || [mainText, secondaryText].filter(Boolean).join(', ');
          const { area, city } = extractAreaAndCity(mainText, secondaryText);

          return {
            placeId: pred.placeId,
            name: mainText,
            mainText,
            secondaryText,
            formattedAddress: fullText,
            fullText,
            area,
            city,
            types: Array.isArray(pred.types) ? pred.types : undefined,
          };
        });

      setCache(cacheKey, results);
      return results;
    } catch (err: any) {
      const httpStatus = err?.response?.status;
      const apiStatus = err?.response?.data?.error?.status;
      const safeMsg = stripSensitiveText(err?.response?.data?.error?.message || err?.message);
      googleFailure = { status: httpStatus, code: apiStatus, message: safeMsg };
      console.warn(`Google Places API (New) autocomplete failed (${httpStatus || err?.code || 'ERR'}): ${safeMsg}`);

      // Surface explicit quota / rate-limit errors cleanly
      if (httpStatus === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
        throw new ApiError(429, 'Location search quota exceeded. Please retry shortly.');
      }
      if (httpStatus === 400) {
        throw new ApiError(400, 'Invalid location search query.');
      }
    }
  }

  // Fallback: OpenStreetMap Nominatim when Google API is unconfigured or unavailable
  try {
    const res = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: trimmed,
        format: 'json',
        addressdetails: 1,
        countrycodes: 'in',
        limit: 8,
      },
      headers: {
        'User-Agent': 'DriveMate/1.0 (contact@drivemate.app)',
      },
      timeout: 4500,
    });

    const dataArr = Array.isArray(res.data) ? res.data : [];
    const results: AutocompleteSuggestion[] = dataArr.map((item: any) => {
      const parts = (item.display_name || '').split(', ');
      const mainText = item.name || parts[0] || trimmed;
      const secondaryText = parts.slice(1).join(', ');
      const addr = item.address || {};
      const area = addr.suburb || addr.neighbourhood || addr.city_district || addr.town;
      const city = addr.city || addr.state_district || addr.county;

      return {
        placeId: `osm_${item.osm_type || 'node'}_${item.osm_id}`,
        name: mainText,
        mainText,
        secondaryText,
        formattedAddress: item.display_name,
        fullText: item.display_name,
        area,
        city,
      };
    });

    setCache(cacheKey, results);
    return results;
  } catch (err: any) {
    const fallbackMsg = stripSensitiveText(err?.message);
    console.error('Nominatim autocomplete fallback error:', fallbackMsg);
    if (err?.code === 'ECONNABORTED' || googleFailure?.message?.includes('timeout')) {
      throw new ApiError(504, 'Location search timed out. Please retry.');
    }
    throw new ApiError(502, 'Unable to fetch location suggestions right now. Please retry.');
  }
};

// ---------------------------------------------------------------------------
// 2. Place Details (Resolve Place ID to Lat/Lng Coordinates & Address)
// ---------------------------------------------------------------------------
export const getPlaceDetails = async (
  placeId: string,
  sessionToken?: string
): Promise<LocationCoordinates | null> => {
  const cleanPlaceId = sanitizePlaceId(placeId);

  const cacheKey = `place_details:${cleanPlaceId}`;
  const cached = getCached<LocationCoordinates>(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();

  // Primary: Google Places API (New)
  if (apiKey && !cleanPlaceId.startsWith('osm_')) {
    try {
      const params: Record<string, string> = {};
      if (sessionToken && sessionToken.trim().length <= 128) {
        params.sessionToken = sessionToken.trim();
      }

      const res = await axios.get(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanPlaceId)}`,
        {
          params,
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'id,displayName,formattedAddress,shortFormattedAddress,location,addressComponents',
          },
          timeout: 4500,
        }
      );

      const loc = res.data?.location;
      if (loc && isValidCoordinate(loc.latitude, loc.longitude)) {
        const displayName = res.data.displayName?.text || '';
        const formattedAddress = res.data.formattedAddress || displayName || 'Selected Place';
        const { area, city } = extractAreaAndCity(
          displayName,
          res.data.shortFormattedAddress || formattedAddress,
          res.data.addressComponents
        );

        const data: LocationCoordinates = {
          placeId: res.data.id || cleanPlaceId,
          name: displayName || area || formattedAddress.split(',')[0],
          address: formattedAddress,
          formattedAddress,
          area,
          city,
          lat: Number(loc.latitude),
          lng: Number(loc.longitude),
        };
        setCache(cacheKey, data);
        return data;
      }
      return null;
    } catch (err: any) {
      const httpStatus = err?.response?.status;
      const safeMsg = stripSensitiveText(err?.response?.data?.error?.message || err?.message);
      console.warn(`Google Place Details error (${httpStatus || err?.code || 'ERR'}): ${safeMsg}`);

      if (httpStatus === 429) {
        throw new ApiError(429, 'Place lookup rate limit exceeded. Please try again.');
      }
      if (httpStatus === 404 || httpStatus === 400) {
        throw new ApiError(404, 'Selected place could not be found.');
      }
      if (err?.code === 'ECONNABORTED') {
        throw new ApiError(504, 'Place details request timed out.');
      }
      throw new ApiError(502, 'Could not fetch selected place coordinates. Please retry.');
    }
  }

  // Fallback: OpenStreetMap Lookup for osm_ place IDs
  if (cleanPlaceId.startsWith('osm_')) {
    try {
      const parts = cleanPlaceId.split('_');
      const osmType = (parts[1] || 'node').charAt(0).toUpperCase();
      const osmId = parts[2];
      const res = await axios.get('https://nominatim.openstreetmap.org/lookup', {
        params: {
          osm_ids: `${osmType}${osmId}`,
          format: 'json',
          addressdetails: 1,
        },
        headers: {
          'User-Agent': 'DriveMate/1.0 (contact@drivemate.app)',
        },
        timeout: 4500,
      });

      if (Array.isArray(res.data) && res.data[0]) {
        const item = res.data[0];
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        if (!isValidCoordinate(lat, lng)) return null;

        const addr = item.address || {};
        const data: LocationCoordinates = {
          placeId: cleanPlaceId,
          name: item.name || item.display_name.split(',')[0],
          address: item.display_name,
          formattedAddress: item.display_name,
          area: addr.suburb || addr.neighbourhood || addr.city_district,
          city: addr.city || addr.state_district,
          lat,
          lng,
        };
        setCache(cacheKey, data);
        return data;
      }
    } catch (err: any) {
      console.error('OSM Place Lookup error:', stripSensitiveText(err?.message));
      throw new ApiError(502, 'Failed to resolve place details. Please retry.');
    }
  }

  return null;
};

// ---------------------------------------------------------------------------
// 3. Forward Geocoding — Address/Text → Coordinates
// ---------------------------------------------------------------------------
export const getCoordsFromAddress = async (query: any): Promise<LocationCoordinates> => {
  if (typeof query === 'object' && query && query.lat != null && query.lng != null) {
    return {
      address: query.address || 'Pinned Location',
      name: query.name || query.address || 'Pinned Location',
      lat: parseFloat(query.lat),
      lng: parseFloat(query.lng),
    };
  }

  const queryStr = String(query).trim();
  const cacheKey = `geocode:${queryStr}`;
  const cached = getCached<LocationCoordinates>(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();

  // Try Google Places (New) autocomplete + details
  if (apiKey) {
    try {
      const suggestions = await getPlaceAutocomplete(queryStr);
      if (suggestions.length > 0) {
        const details = await getPlaceDetails(suggestions[0].placeId);
        if (details) {
          setCache(cacheKey, details);
          return details;
        }
      }
    } catch (_) {}
  }

  // Fallback: Nominatim Forward Geocoding
  try {
    const res = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: { q: queryStr, format: 'json', limit: 1 },
      headers: { 'User-Agent': 'DriveMate/1.0 (contact@drivemate.app)' },
      timeout: 4000,
    });

    if (Array.isArray(res.data) && res.data.length > 0) {
      const item = res.data[0];
      const data: LocationCoordinates = {
        name: item.display_name.split(',')[0],
        address: item.display_name,
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
      };
      setCache(cacheKey, data);
      return data;
    }
  } catch (err: any) {
    console.error('Nominatim Geocoding fallback error:', stripSensitiveText(err?.message));
  }

  // Default coordinate if resolution is impossible (Hyderabad center)
  return { address: queryStr, name: queryStr, lat: 17.385, lng: 78.4867 };
};

// ---------------------------------------------------------------------------
// 4. Reverse Geocoding — Coordinates → Formatted Address
// ---------------------------------------------------------------------------
export const getAddressFromCoords = async (lat: number, lng: number): Promise<string> => {
  if (!isValidCoordinate(lat, lng)) {
    throw new ApiError(400, 'Invalid coordinates for reverse geocoding');
  }

  const cacheKey = `reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached<string>(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();

  // Primary: Google Geocoding API
  if (apiKey) {
    try {
      const res = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
        params: { latlng: `${lat},${lng}`, key: apiKey },
        timeout: 4000,
      });

      if (res.data?.status === 'OK' && res.data.results?.length) {
        const address = res.data.results[0].formatted_address;
        setCache(cacheKey, address);
        return address;
      }
    } catch (err: any) {
      // Ignored if billing not enabled or quota exceeded
    }
  }

  // Fallback: OpenStreetMap Nominatim Reverse Geocoding
  try {
    const res = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: { format: 'json', lat, lon: lng },
      headers: { 'User-Agent': 'DriveMate/1.0 (contact@drivemate.app)' },
      timeout: 4000,
    });

    if (res.data?.display_name) {
      const address = res.data.display_name;
      setCache(cacheKey, address);
      return address;
    }
  } catch (err: any) {
    console.error('Reverse Geocoding fallback failed:', stripSensitiveText(err?.message));
  }

  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
};

// ---------------------------------------------------------------------------
// 5. Route Details — Real Driving Road Network Route via Routes API (New) / OSRM
// ---------------------------------------------------------------------------
export const getRouteDetails = async (
  start: { lat: number; lng: number },
  end: { lat: number; lng: number }
): Promise<RouteDetails> => {
  const cacheKey = `route:${start.lat.toFixed(4)},${start.lng.toFixed(4)}:${end.lat.toFixed(4)},${end.lng.toFixed(4)}`;
  const cached = getCached<RouteDetails>(cacheKey);
  if (cached) return cached;

  const apiKey = getApiKey();

  // Primary: Google Routes API (New)
  if (apiKey) {
    try {
      const res = await axios.post(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          origin: { location: { latLng: { latitude: start.lat, longitude: start.lng } } },
          destination: { location: { latLng: { latitude: end.lat, longitude: end.lng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline',
          },
          timeout: 5000,
        }
      );

      const route = res.data?.routes?.[0];
      if (route && route.polyline?.encodedPolyline) {
        const distanceMeters = route.distanceMeters || 0;
        // duration & staticDuration are returned in format "3600s"
        const durationSec = route.duration ? parseInt(route.duration.replace('s', ''), 10) : 0;
        const staticDurationSec = route.staticDuration
          ? parseInt(route.staticDuration.replace('s', ''), 10)
          : durationSec;
        const durationMin = Math.max(1, Math.round(durationSec / 60));
        const staticDurationMin = Math.max(1, Math.round(staticDurationSec / 60));
        const trafficDelayMinutes = Math.max(0, durationMin - staticDurationMin);
        const trafficRatio = staticDurationSec > 0 ? Number((durationSec / staticDurationSec).toFixed(2)) : 1.0;
        const polyline = route.polyline.encodedPolyline;
        const coordinates = decodePolyline(polyline);

        const data: RouteDetails = {
          distance: distanceMeters / 1000, // in km
          duration: durationMin,
          staticDuration: staticDurationMin,
          trafficDelayMinutes,
          trafficRatio,
          polyline,
          coordinates,
        };

        setCache(cacheKey, data);
        return data;
      }
    } catch (err: any) {
      console.warn('Google Routes API (New) error (falling back to OSRM road routing):', err?.response?.data?.error?.message || err?.message);
    }
  }

  // Fallback: OSRM Driving Engine (Real road network polyline, distance and duration)
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=polyline`;
    const res = await axios.get(osrmUrl, { timeout: 6000 });

    if (res.data?.code === 'Ok' && res.data.routes?.length) {
      const route = res.data.routes[0];
      const distance = route.distance / 1000; // in km
      const duration = Math.max(1, Math.round(route.duration / 60)); // in minutes
      const polyline = route.geometry;
      const coordinates = decodePolyline(polyline);

      const data: RouteDetails = {
        distance,
        duration,
        staticDuration: duration,
        trafficDelayMinutes: 0,
        trafficRatio: 1.0,
        polyline,
        coordinates,
      };

      setCache(cacheKey, data);
      return data;
    }
  } catch (err: any) {
    console.warn('OSRM road routing fallback error:', err?.message);
  }

  // Final fallback: Haversine distance with estimated road detour factor 1.25x
  const directDist = getDistanceFromLatLonInKm(start.lat, start.lng, end.lat, end.lng);
  const roadDist = directDist * 1.25;
  const estDuration = Math.max(1, Math.round((roadDist / 25) * 60));
  const coordinates: RouteCoordinate[] = [
    { latitude: start.lat, longitude: start.lng },
    { latitude: end.lat, longitude: end.lng },
  ];

  return {
    distance: roadDist,
    duration: estDuration,
    staticDuration: estDuration,
    trafficDelayMinutes: 0,
    trafficRatio: 1.0,
    polyline: '',
    coordinates,
  };
};
