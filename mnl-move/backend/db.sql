-- Create database extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role VARCHAR(10) NOT NULL CHECK (role IN ('sender', 'driver', 'admin')),
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(15) UNIQUE NOT NULL,
    email VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Drivers table
CREATE TABLE drivers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vehicle_type VARCHAR(20) NOT NULL CHECK (vehicle_type IN ('motorcycle', 'tricycle', 'sedan', 'van')),
    plate_no VARCHAR(10) NOT NULL,
    is_online BOOLEAN DEFAULT FALSE,
    location GEOGRAPHY(POINT, 4326),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bookings table
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sender_id UUID NOT NULL REFERENCES users(id),
    driver_id UUID REFERENCES drivers(id),
    pickup_point GEOGRAPHY(POINT, 4326) NOT NULL,
    dropoff_point GEOGRAPHY(POINT, 4326) NOT NULL,
    pickup_address TEXT NOT NULL,
    dropoff_address TEXT NOT NULL,
    distance_km DECIMAL(10, 2) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' 
        CHECK (status IN ('pending', 'assigned', 'driver_arrived', 'picked_up', 'in_transit', 'delivered', 'cancelled')),
    vehicle_type VARCHAR(20) NOT NULL CHECK (vehicle_type IN ('motorcycle', 'tricycle', 'sedan', 'van')),
    scheduled_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    proof_photo_url TEXT,
    signature_svg TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

-- Pricing table
CREATE TABLE pricing (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    base_fare DECIMAL(10, 2) NOT NULL DEFAULT 50.00,
    per_km DECIMAL(10, 2) NOT NULL DEFAULT 15.00,
    min_fare DECIMAL(10, 2) NOT NULL DEFAULT 80.00,
    peak_rules JSONB DEFAULT '[]'::jsonb,
    cap DECIMAL(10, 2) NOT NULL DEFAULT 500.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Service area table
CREATE TABLE service_area (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    polygon GEOGRAPHY(POLYGON, 4326) NOT NULL,
    barangays JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking status history (for tracking)
CREATE TABLE booking_status_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL,
    location GEOGRAPHY(POINT, 4326),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Chat messages
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id),
    message TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_drivers_location ON drivers USING GIST(location);
CREATE INDEX idx_drivers_online ON drivers(is_online) WHERE is_online = true;
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_sender ON bookings(sender_id);
CREATE INDEX idx_bookings_driver ON bookings(driver_id);
CREATE INDEX idx_bookings_created ON bookings(created_at);
CREATE INDEX idx_service_area_polygon ON service_area USING GIST(polygon);
CREATE INDEX idx_booking_status_history ON booking_status_history(booking_id, created_at);

-- Insert default pricing
INSERT INTO pricing (base_fare, per_km, min_fare, peak_rules, cap) VALUES (
    50.00,
    15.00,
    80.00,
    '[
        {
            "name": "Rush Hour Morning",
            "multiplier": 1.3,
            "start_time": "07:00",
            "end_time": "09:00",
            "days": [1, 2, 3, 4, 5]
        },
        {
            "name": "Rush Hour Evening",
            "multiplier": 1.3,
            "start_time": "17:00",
            "end_time": "19:00",
            "days": [1, 2, 3, 4, 5]
        },
        {
            "name": "Late Night",
            "multiplier": 1.5,
            "start_time": "22:00",
            "end_time": "06:00",
            "days": [0, 1, 2, 3, 4, 5, 6]
        }
    ]'::jsonb,
    500.00
);

-- Functions for distance calculation
CREATE OR REPLACE FUNCTION calculate_distance_km(point1 GEOGRAPHY, point2 GEOGRAPHY)
RETURNS DECIMAL(10, 2) AS $$
BEGIN
    RETURN ROUND(ST_DistanceSphere(point1, point2) / 1000.0, 2);
END;
$$ LANGUAGE plpgsql;

-- Function to check if point is in service area
CREATE OR REPLACE FUNCTION point_in_service_area(point GEOGRAPHY)
RETURNS BOOLEAN AS $$
DECLARE
    area_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO area_count
    FROM service_area
    WHERE ST_Contains(polygon, point);
    
    RETURN area_count > 0;
END;
$$ LANGUAGE plpgsql;

-- Function to find nearby drivers
CREATE OR REPLACE FUNCTION find_nearby_drivers(
    pickup_location GEOGRAPHY,
    vehicle_type_filter VARCHAR,
    radius_km INTEGER DEFAULT 10
)
RETURNS TABLE(
    driver_id UUID,
    user_id UUID,
    name VARCHAR,
    vehicle_type VARCHAR,
    plate_no VARCHAR,
    distance_km DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        d.id as driver_id,
        d.user_id,
        u.name,
        d.vehicle_type,
        d.plate_no,
        calculate_distance_km(d.location, pickup_location) as distance_km
    FROM drivers d
    JOIN users u ON d.user_id = u.id
    WHERE d.is_online = true
        AND d.location IS NOT NULL
        AND d.vehicle_type = vehicle_type_filter
        AND ST_DWithin(d.location, pickup_location, radius_km * 1000)
    ORDER BY d.location <-> pickup_location
    LIMIT 10;
END;
$$ LANGUAGE plpgsql;