export interface AvailabilityCheck {
  propertyId: string;
  checkIn: Date;
  checkOut: Date;
  isAvailable: boolean;
  conflictingBookings: any[];
  totalNights: number;
  totalPrice: number;
  priceBreakdown: {
    nightlyRate: number;
    nights: number;
    subtotal: number;
    cleaningFee?: number;
    serviceFee?: number;
    taxes?: number;
    total: number;
  };
}

export interface BookingStats {
  totalBookings: number;
  completedBookings: number;
  pendingBookings: number;
  cancelledBookings: number;
  totalRevenue: number;
  averageStayLength: number;
}

export interface BookingCalendar {
  date: Date;
  isAvailable: boolean;
  price: number;
  bookingId?: string;
}