import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import { pickReadableAddress } from "@/lib/place/placeAddressLabel";

/**
 * Event Location Utilities
 * Helper functions for processing location data in Event context
 */

type AddressComponent = {
  types: string[];
  long_name: string;
  short_name: string;
};

type GeoOption = { id: string; name: string };

const CITY_NAME_TO_SLUG: Record<string, string> = {
  "Минск": "minsk",
  Minsk: "minsk",
  минск: "minsk",
};

const districtsCache = new Map<string, Promise<GeoOption[]>>();
const metroStationsCache = new Map<string, Promise<GeoOption[]>>();

function normalizeCityLookup(cityIdOrSlug: string): { cacheKey: string; query: string } {
  const trimmed = cityIdOrSlug.trim();
  const resolvedInput = CITY_NAME_TO_SLUG[trimmed] ?? trimmed;
  const isCuid = /^c[a-z0-9]{24}$/i.test(resolvedInput);
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      resolvedInput,
    );
  const query = isCuid || isUuid
    ? `cityId=${encodeURIComponent(resolvedInput)}`
    : `citySlug=${encodeURIComponent(resolvedInput)}`;

  return {
    cacheKey: query,
    query,
  };
}

async function fetchGeoOptions(
  endpoint: string,
  query: string,
  field: "districts" | "metroStations",
): Promise<GeoOption[]> {
  const response = await fetch(`${endpoint}?${query}`);
  if (!response.ok) {
    throw new Error(`Geo request failed: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as Partial<Record<"districts" | "metroStations", GeoOption[]>>;
  return Array.isArray(data[field]) ? data[field] ?? [] : [];
}

function getCachedGeoOptions(
  cache: Map<string, Promise<GeoOption[]>>,
  endpoint: string,
  cityIdOrSlug: string,
  field: "districts" | "metroStations",
): Promise<GeoOption[]> {
  const { cacheKey, query } = normalizeCityLookup(cityIdOrSlug);
  const existing = cache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const request = fetchGeoOptions(endpoint, query, field).catch((error) => {
    cache.delete(cacheKey);
    console.error(`[${field}] Error:`, error);
    return [];
  });

  cache.set(cacheKey, request);
  return request;
}

/**
 * Extract city information from Google Places address components
 */
export function extractCityFromAddressComponents(addressComponents: AddressComponent[]): {
  cityId: string | null;
  district: string | null;
} {
  let cityId: string | null = null;
  let district: string | null = null;

  for (const component of addressComponents) {
    const types = component.types || [];
    
    // Look for city/locality — ONLY locality is allowed, NOT administrative_area_level_2
    // administrative_area_level_2 can be a district/rayon, not a city
    if (types.includes('locality')) {
      cityId = component.long_name;
    }
    
    // Look for district/sublocality
    if (types.includes('sublocality') || types.includes('sublocality_level_1')) {
      district = component.long_name;
    }
  }

  return { cityId, district };
}

/**
 * Format address for display
 */
export function formatEventLocationAddress(data: {
  venueName?: string;
  address?: string;
  city?: string;
}): string {
  const parts: string[] = [];
  
  if (data.venueName) {
    parts.push(data.venueName);
  }
  
  const address = publicAddress(pickReadableAddress(data.address), data.city);
  if (address) parts.push(address);
  
  return parts.join(' • ');
}

/**
 * Determine venue name from Google Places data
 */
export function extractVenueNameFromPlace(place: {
  name?: string;
  formatted_address?: string;
}): string {
  // Use place name if available, otherwise extract from formatted address
  if (place.name && place.name !== place.formatted_address) {
    return place.name;
  }
  
  // Extract first part of formatted address as venue name
  if (place.formatted_address) {
    const parts = place.formatted_address.split(',');
    return parts[0].trim();
  }
  
  return '';
}

/**
 * Load districts for a city
 */
export async function loadDistricts(cityIdOrSlug: string): Promise<Array<{ id: string; name: string }>> {
  return getCachedGeoOptions(
    districtsCache,
    "/api/geo/districts",
    cityIdOrSlug,
    "districts",
  );
}

/**
 * Load metro stations for a city
 */
export async function loadMetroStations(cityIdOrSlug: string): Promise<Array<{ id: string; name: string }>> {
  return getCachedGeoOptions(
    metroStationsCache,
    "/api/geo/metro-stations",
    cityIdOrSlug,
    "metroStations",
  );
}

/**
 * Enrich location with district and metro data
 */
export async function enrichEventLocation(data: {
  lat: number;
  lng: number;
  cityId?: string;
  formattedAddr?: string;
  addressJson?: unknown[];
}): Promise<{
  cityId?: string;
  districtAutoId?: string | null;
  metroAutoId?: string | null;
  metroAutoDistanceM?: number | null;
  districtName?: string | null;
  metroName?: string | null;
} | null> {
  try {
    const response = await fetch('/api/geo/enrich-location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: data.lat,
        lng: data.lng,
        cityId: data.cityId,
        formattedAddr: data.formattedAddr,
        addressJson: data.addressJson || [],
      }),
    });

    if (!response.ok) {
      console.error('[enrichEventLocation] API error:', response.status, response.statusText);
      
      // Try to get error details
      try {
        const errorData = await response.text();
        console.error('[enrichEventLocation] Error details:', errorData);
      } catch {
        // Ignore error parsing error
      }
      
      return null;
    }

    const result = await response.json();
    return {
      cityId: result.cityId,
      districtAutoId: result.districtAutoId,
      metroAutoId: result.metroAutoId,
      metroAutoDistanceM: result.metroAutoDistanceM,
      districtName: result.districtName,
      metroName: result.metroName,
    };
  } catch (err) {
    console.error('[enrichEventLocation] Error:', err);
    
    return null;
  }
}

/**
 * Format distance for display
 */
export function formatDistance(distanceM: number): string {
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} м`;
  } else {
    return `${(distanceM / 1000).toFixed(1)} км`;
  }
}
