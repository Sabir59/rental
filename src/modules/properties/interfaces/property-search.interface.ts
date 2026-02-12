import { PropertyType } from "@/shared/types";

export interface PropertySearchParams {
  query?: string;
  type?: PropertyType;
  minPrice?: number;
  maxPrice?: number;
  bedrooms?: number;
  bathrooms?: number;
  minGuests?: number;
  lat?: number;
  lng?: number;
  radius?: number;
  amenities?: string[];
  isAvailable?: boolean;
  hostId?: string; // Make sure this is here
  page: number;
  limit: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

export interface PropertySearchResult {
  properties: any[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface LocationRange {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}