export type UserRole = 'GUEST' | 'HOST' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
export type PropertyType = 'APARTMENT' | 'HOUSE' | 'VILLA' | 'CONDO' | 'ROOM';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}
