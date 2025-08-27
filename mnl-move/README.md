# MNL Move - Delivery Service MVP

A complete delivery service platform for San Miguel, Bulacan, built with modern web technologies. Features real-time tracking, geospatial pricing, and role-based dashboards for senders, drivers, and admins.

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- PostgreSQL 14+ with PostGIS extension
- Mapbox account (free tier works)

### 1. Clone and Setup
```bash
git clone <repository-url>
cd mnl-move
npm install
```

### 2. Database Setup
```bash
# Install PostgreSQL with PostGIS
createdb mnlmove
psql mnlmove -c "CREATE EXTENSION postgis;"

# Copy environment files
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### 3. Configure Environment
Edit `backend/.env`:
```bash
DATABASE_URL=postgresql://postgres:password@localhost:5432/mnlmove
JWT_SECRET=your-super-secret-jwt-key-here
MAPBOX_ACCESS_TOKEN=pk.your-mapbox-token-here
```

Edit `frontend/.env`:
```bash
VITE_MAPBOX_ACCESS_TOKEN=pk.your-mapbox-token-here
```

### 4. Seed Database
```bash
cd backend
npm run seed
```

### 5. Run Development
```bash
# Root directory - runs both frontend and backend
npm run dev

# Or separately:
npm run dev:backend  # Runs on :3001
npm run dev:frontend # Runs on :3000
```

## 🎯 Demo Credentials

All accounts use OTP `123456` for login:

**Senders:**
- `+639171111111` (Juan dela Cruz)
- `+639172222222` (Maria Santos)

**Drivers:**
- `+639173333333` (Miguel Rodriguez - Motorcycle)
- `+639174444444` (Carlos Reyes - Tricycle)  
- `+639175555555` (Roberto Villanueva - Sedan)

**Admin:**
- `+639171234567` (System Admin)

## 🏗️ Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   React Web     │    │   Node.js/Express│    │   PostgreSQL    │
│   (Vite + TS)   │◄──►│   + Socket.IO    │◄──►│   + PostGIS     │
│   + Mapbox GL   │    │   + JWT Auth     │    │   Extensions    │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

### Tech Stack
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript + Socket.IO
- **Database**: PostgreSQL + PostGIS for geospatial queries
- **Maps**: Mapbox GL JS for interactive maps
- **Auth**: JWT with OTP mock authentication
- **State**: Zustand for client state management

### Key Features
- 📍 **Geospatial Service Area**: PostGIS polygon validation for San Miguel, Bulacan
- 💰 **Dynamic Pricing**: Distance-based + peak time multipliers + fare caps
- 🚗 **Real-time Tracking**: WebSocket updates for driver location and booking status
- 🎯 **Auto-assignment**: Nearest available driver matching vehicle type
- 💳 **Payment Methods**: COD (GCash integration ready)
- 📱 **Mobile-first**: Responsive design optimized for mobile devices

## 📁 Project Structure

```
mnl-move/
├── backend/                 # Node.js API server
│   ├── src/
│   │   ├── routes/         # API route handlers
│   │   ├── services/       # Business logic & WebSocket
│   │   ├── middleware/     # Auth, validation, logging
│   │   ├── config/         # Database configuration
│   │   └── scripts/        # Database seeding
│   ├── db.sql              # Database schema
│   ├── Dockerfile          # Container configuration
│   └── railway.json        # Railway deployment config
├── frontend/               # React web application
│   ├── src/
│   │   ├── pages/         # Route components (sender/driver/admin)
│   │   ├── components/    # Reusable UI components
│   │   ├── stores/        # Zustand state management
│   │   └── services/      # API client & utilities
│   └── dist/              # Production build output
├── shared/                # Shared TypeScript types
└── ops/                   # API documentation & testing
```

## 🔧 API Endpoints

### Authentication
- `POST /api/auth/otp` - Send OTP (mock)
- `POST /api/auth/login` - Login with phone + OTP

### Pricing & Quotes
- `GET /api/pricing/quote` - Calculate delivery price
- `GET /api/pricing` - Get pricing configuration

### Bookings
- `POST /api/bookings` - Create new booking
- `GET /api/bookings` - List user's bookings
- `GET /api/bookings/:id` - Get booking details
- `POST /api/bookings/:id/cancel` - Cancel booking

### Driver Operations
- `POST /api/drivers/status` - Toggle online/offline
- `POST /api/drivers/location` - Update location
- `GET /api/drivers/nearby-bookings` - Get available jobs
- `POST /api/drivers/accept` - Accept booking
- `POST /api/drivers/complete` - Complete delivery

### Service Area
- `GET /api/service-area` - Get service boundaries
- `GET /api/service-area/check` - Validate coordinates

## 🧪 Testing

### Unit Tests
```bash
cd backend
npm test
```

### API Testing
```bash
# Import ops/postman_collection.json into Postman
# Or use curl examples:

# Get quote
curl "http://localhost:3001/api/pricing/quote?pickup=14.7897,120.9758&dropoff=14.7947,120.9858&vehicle_type=motorcycle"

# Send OTP
curl -X POST http://localhost:3001/api/auth/otp \
  -H "Content-Type: application/json" \
  -d '{"phone":"+639171234567"}'

# Login
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phone":"+639171234567","otp":"123456"}'
```

### E2E Test Flow
1. Login as sender → Create booking → Track status
2. Login as driver → Go online → Accept booking → Complete delivery
3. Login as admin → Monitor operations

## 🚢 Deployment

### Railway (Recommended)
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and deploy
railway login
railway link
railway up

# Set environment variables in Railway dashboard
```

### Manual Docker
```bash
# Backend
cd backend
docker build -t mnl-move-backend .
docker run -p 3001:3001 --env-file .env mnl-move-backend

# Frontend  
cd frontend
npm run build
# Serve dist/ with nginx or static file server
```

### Environment Variables for Production
```bash
# Backend
DATABASE_URL=postgresql://user:pass@host:5432/db
JWT_SECRET=production-secret-key
MAPBOX_ACCESS_TOKEN=pk.your-production-token
NODE_ENV=production

# Frontend  
VITE_API_BASE_URL=https://your-api-domain.com/api
VITE_MAPBOX_ACCESS_TOKEN=pk.your-production-token
```

## 📊 Business Logic

### Pricing Calculation
```typescript
// Base pricing formula
total = baseFare + (distance * perKmRate)
total = Math.max(total, minimumFare) 
total = total * peakMultiplier
total = Math.min(total, fareCap)
```

### Service Area Validation
- Uses PostGIS `ST_Contains()` for geometric point-in-polygon testing
- Rejects bookings outside San Miguel, Bulacan boundaries
- OSM boundary data import script included

### Driver Assignment
- Finds nearest online drivers within 10km radius
- Filters by requested vehicle type
- Auto-assigns to closest available driver
- WebSocket notifications for real-time updates

## 🌐 Internationalization

Basic English/Tagalog support:
- Key UI labels translated
- Error messages in both languages
- Currency formatted for Philippines (₱)

## 🔒 Security & Privacy

- JWT authentication with secure token storage
- Rate limiting (100 requests/15min per IP)
- Input validation with Joi schemas
- CORS configured for frontend domain
- Basic compliance with Philippine Data Privacy Act
- Prepared for minimal PII collection

## 🔧 Development

### Code Quality
```bash
# Linting
npm run lint

# Formatting  
npm run format

# Pre-commit hooks
npx husky install
```

### Performance
- Frontend bundle: ~200KB gzipped
- API response times: <200ms (local)
- Database queries optimized with indexes
- Lazy loading for route components

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📝 License

MIT License - see LICENSE file for details

## 🎯 MVP Scope Complete

✅ **Core Features Implemented:**
- Multi-role authentication (Sender/Driver/Admin)
- Geospatial service area restrictions
- Dynamic pricing with peak multipliers
- Real-time booking tracking
- Driver assignment and management
- Mobile-responsive interface
- PostgreSQL + PostGIS integration
- WebSocket real-time updates

**Next Phase Ideas:**
- Payment integration (GCash API)
- Push notifications
- Advanced analytics dashboard
- Multi-city expansion
- Mobile app (React Native)
- Driver rating system