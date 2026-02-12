export const ROLES = {
  GUEST: 'GUEST',
  HOST: 'HOST',
  ADMIN: 'ADMIN',
} as const;

export const BOOKING_STATUS = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;

export const PROPERTY_TYPES = {
  APARTMENT: 'APARTMENT',
  HOUSE: 'HOUSE',
  VILLA: 'VILLA',
  CONDO: 'CONDO',
  ROOM: 'ROOM',
} as const;