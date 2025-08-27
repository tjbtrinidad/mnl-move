#!/usr/bin/env tsx

import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import { config } from 'dotenv';

config();

const client = new Client({
  connectionString: process.env.DATABASE_URL,
});

// San Miguel, Bulacan boundary (simplified polygon)
// In a real app, you'd fetch this from OpenStreetMap Nominatim API
const SAN_MIGUEL_POLYGON = [
  [120.9658, 14.7797], // Southwest
  [120.9658, 14.8097], // Northwest  
  [121.0058, 14.8097], // Northeast
  [121.0058, 14.7797], // Southeast
  [120.9658, 14.7797]  // Close polygon
];

const SAN_MIGUEL_BARANGAYS = [
  'Bagbaguin',
  'Balasing',
  'Biak-na-Bato',
  'Buliran',
  'Camias',
  'Lias',
  'Manggang Marikit',
  'Partida',
  'Poblacion',
  'Pulong Buhangin',
  'San Agustin',
  'San Jose',
  'San Roque',
  'Santa Clara',
  'Santa Cruz',
  'Santa Rita',
  'Santo Cristo',
  'Santo Niño',
  'Sibul',
  'Tartaro'
];

async function seedDatabase() {
  try {
    await client.connect();
    console.log('Connected to database');

    // Read and execute schema
    const schemaPath = path.join(__dirname, '../../db.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    
    console.log('Creating schema...');
    await client.query(schema);

    // Create service area for San Miguel, Bulacan
    console.log('Creating service area...');
    const polygonWKT = `POLYGON((${SAN_MIGUEL_POLYGON.map(p => `${p[0]} ${p[1]}`).join(', ')}))`;
    
    await client.query(`
      INSERT INTO service_area (name, polygon, barangays) 
      VALUES ($1, ST_GeogFromText($2), $3)
      ON CONFLICT DO NOTHING
    `, [
      'San Miguel, Bulacan',
      polygonWKT,
      JSON.stringify(SAN_MIGUEL_BARANGAYS)
    ]);

    // Create admin user
    console.log('Creating admin user...');
    const adminResult = await client.query(`
      INSERT INTO users (role, name, phone, email)
      VALUES ('admin', 'System Admin', '+639171234567', 'admin@mnlmove.com')
      ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `);

    // Create sender users
    console.log('Creating sender users...');
    const sendersData = [
      { name: 'Juan dela Cruz', phone: '+639171111111', email: 'juan@example.com' },
      { name: 'Maria Santos', phone: '+639172222222', email: 'maria@example.com' }
    ];

    const senderIds: string[] = [];
    for (const sender of sendersData) {
      const result = await client.query(`
        INSERT INTO users (role, name, phone, email)
        VALUES ('sender', $1, $2, $3)
        ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `, [sender.name, sender.phone, sender.email]);
      senderIds.push(result.rows[0].id);
    }

    // Create driver users and drivers
    console.log('Creating drivers...');
    const driversData = [
      {
        name: 'Miguel Rodriguez',
        phone: '+639173333333',
        email: 'miguel@example.com',
        vehicle_type: 'motorcycle',
        plate_no: 'ABC-1234',
        location: [120.9758, 14.7897] // Central San Miguel
      },
      {
        name: 'Carlos Reyes',
        phone: '+639174444444',
        email: 'carlos@example.com',
        vehicle_type: 'tricycle',
        plate_no: 'XYZ-5678',
        location: [120.9858, 14.7947]
      },
      {
        name: 'Roberto Villanueva',
        phone: '+639175555555',
        email: 'roberto@example.com',
        vehicle_type: 'sedan',
        plate_no: 'DEF-9012',
        location: [120.9958, 14.7997]
      }
    ];

    for (const driverData of driversData) {
      const userResult = await client.query(`
        INSERT INTO users (role, name, phone, email)
        VALUES ('driver', $1, $2, $3)
        ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `, [driverData.name, driverData.phone, driverData.email]);

      await client.query(`
        INSERT INTO drivers (user_id, vehicle_type, plate_no, is_online, location)
        VALUES ($1, $2, $3, true, ST_GeogFromText($4))
        ON CONFLICT DO NOTHING
      `, [
        userResult.rows[0].id,
        driverData.vehicle_type,
        driverData.plate_no,
        `POINT(${driverData.location[0]} ${driverData.location[1]})`
      ]);
    }

    // Create sample bookings
    console.log('Creating sample bookings...');
    await client.query(`
      INSERT INTO bookings (
        sender_id, 
        pickup_point, 
        dropoff_point,
        pickup_address,
        dropoff_address,
        distance_km,
        price,
        status,
        vehicle_type,
        notes
      ) VALUES (
        $1,
        ST_GeogFromText('POINT(120.9758 14.7897)'),
        ST_GeogFromText('POINT(120.9858 14.7947)'),
        'Poblacion, San Miguel, Bulacan',
        'Bagbaguin, San Miguel, Bulacan',
        1.5,
        72.50,
        'delivered',
        'motorcycle',
        'Sample completed delivery'
      )
    `, [senderIds[0]]);

    console.log('Database seeded successfully!');
    console.log('\nSeed data created:');
    console.log('- Service area: San Miguel, Bulacan');
    console.log('- 1 Admin user');
    console.log('- 2 Sender users');
    console.log('- 3 Driver users');
    console.log('- 1 Sample booking');
    console.log('\nLogin credentials (use OTP "123456"):');
    console.log('- Admin: +639171234567');
    console.log('- Senders: +639171111111, +639172222222');
    console.log('- Drivers: +639173333333, +639174444444, +639175555555');

  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  } finally {
    await client.end();
  }
}

// OSM Boundary Import (commented out - would require internet access)
async function importOSMBoundary(placeName: string): Promise<number[][]> {
  // In a real implementation, you'd use this:
  /*
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(placeName)}&format=json&polygon_geojson=1&limit=1`
  );
  const data = await response.json();
  
  if (data.length > 0 && data[0].geojson) {
    const coordinates = data[0].geojson.coordinates[0];
    return coordinates.map((coord: number[]) => [coord[0], coord[1]]);
  }
  */
  
  // For now, return simplified polygon
  return SAN_MIGUEL_POLYGON;
}

if (require.main === module) {
  seedDatabase();
}