import request from 'supertest';
import app from '../server';

describe('Pricing API', () => {
  describe('GET /api/pricing/quote', () => {
    it('should calculate quote for valid coordinates within service area', async () => {
      const response = await request(app)
        .get('/api/pricing/quote')
        .query({
          pickup: '14.7897,120.9758', // Central San Miguel
          dropoff: '14.7947,120.9858', // Nearby location
          vehicle_type: 'motorcycle'
        });

      expect(response.status).toBe(200);
      expect(response.body.total_price).toBeGreaterThanOrEqual(80); // Minimum fare
    });

    it('should return 400 for invalid coordinates', async () => {
      const response = await request(app)
        .get('/api/pricing/quote')
        .query({
          pickup: 'invalid',
          dropoff: '14.7947,120.9858',
          vehicle_type: 'motorcycle'
        });

      expect(response.status).toBe(400);
    });
  });
});
      expect(response.body).toHaveProperty('distance_km');
      expect(response.body).toHaveProperty('total_price');
      expect(response.body).toHaveProperty('base_fare');
      expect(response.body).toHaveProperty('distance_fare');
      expect(response.body).toHaveProperty('peak_multiplier');
      expect(response.body.total_price).toBeGreaterThan(0);
    });

    it('should reject quote for coordinates outside service area', async () => {
      const response = await request(app)
        .get('/api/pricing/quote')
        .query({
          pickup: '14.5000,121.0000', // Outside San Miguel
          dropoff: '14.7947,120.9858',
          vehicle_type: 'motorcycle'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Service not available');
    });

    it('should apply minimum fare', async () => {
      const response = await request(app)
        .get('/api/pricing/quote')
        .query({
          pickup: '14.7897,120.9758',
          dropoff: '14.7898,120.9759', // Very short distance
          vehicle_type: 'motorcycle'
        });

      expect(response.status).toBe(200);