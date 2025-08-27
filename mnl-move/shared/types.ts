export interface User {
  id: string;
  role: 'sender' | 'driver' | 'admin';
  name: string;
  phone: string;
  email: string;
  created_at: Date;
}

export interface Driver {
  id: string;
  user_id: string;
  vehicle_type: VehicleType;
  plate_no: string;
  is_online: boolean;
  location?: Location;
  user?: User;
}

export interface Location {
  lat: number;
  lng: number;
}

export interface Booking {
  id: string;
  sender_id: string;
  driver_id?: string;
  pickup_point: Location;
  dropoff_point: Location;
  pickup_address: string;
  dropoff_address: string;
  distance_km: number;
  price: number;
  status: BookingStatus;
  vehicle_type: VehicleType;
  scheduled_at?: Date;
  notes?: string;
  proof_photo_url?: string;
  signature_svg?: string;
  created_at: Date;
  sender?: User;
  driver?: Driver;
}

export interface Pricing {
  id: string;
  base_fare: number;
  per_km: number;
  min_fare: number;
  peak_rules: PeakRule[];
  cap: number;
}

export interface PeakRule {
  name: string;
  multiplier: number;
  start_time: string; // HH:mm format
  end_time: string;   // HH:mm format
  days: number[];     // 0-6, Sunday = 0
}

export interface ServiceArea {
  id: string;
  name: string;
  polygon: number[][]; // [lng, lat] coordinates
  barangays: string[];
}

export type BookingStatus = 
  | 'pending'
  | 'assigned'
  | 'driver_arrived'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export type VehicleType = 'motorcycle' | 'tricycle' | 'sedan' | 'van';

export interface QuoteRequest {
  pickup: Location;
  dropoff: Location;
  vehicle_type: VehicleType;
  scheduled_at?: Date;
}

export interface QuoteResponse {
  distance_km: number;
  base_fare: number;
  distance_fare: number;
  peak_multiplier: number;
  total_price: number;
  estimated_duration: number; // minutes
}

export interface CreateBookingRequest {
  pickup_point: Location;
  dropoff_point: Location;
  pickup_address: string;
  dropoff_address: string;
  vehicle_type: VehicleType;
  scheduled_at?: Date;
  notes?: string;
}

export interface WebSocketEvents {
  // Driver events
  'driver:location_update': { driver_id: string; location: Location };
  'driver:status_update': { driver_id: string; is_online: boolean };
  
  // Booking events
  'booking:created': Booking;
  'booking:assigned': Booking;
  'booking:status_update': { booking_id: string; status: BookingStatus; location?: Location };
  'booking:cancelled': { booking_id: string; reason: string };
  
  // Chat events
  'message:new': { booking_id: string; sender_id: string; message: string; timestamp: Date };
}

export interface AuthResponse {
  user: User;
  driver?: Driver;
  token: string;
}

export interface OTPRequest {
  phone: string;
}

export interface LoginRequest {
  phone: string;
  otp: string;
}