import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { ArrowLeft, MapPin, Package, Clock, CreditCard } from 'lucide-react'
import mapboxgl from 'mapbox-gl'
import { CreateBookingRequest, QuoteResponse, VehicleType } from '@shared/types'
import { api } from '../../services/api'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import toast from 'react-hot-toast'

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || ''

interface BookingForm {
  pickup_address: string
  dropoff_address: string
  vehicle_type: VehicleType
  scheduled_at?: string
  notes?: string
}

const CreateBooking: React.FC = () => {
  const navigate = useNavigate()
  const mapContainer = useRef<HTMLDivElement>(null)
  const map = useRef<mapboxgl.Map | null>(null)
  const [pickupMarker, setPickupMarker] = useState<mapboxgl.Marker | null>(null)
  const [dropoffMarker, setDropoffMarker] = useState<mapboxgl.Marker | null>(null)
  const [pickupCoords, setPickupCoords] = useState<{lat: number, lng: number} | null>(null)
  const [dropoffCoords, setDropoffCoords] = useState<{lat: number, lng: number} | null>(null)
  const [quote, setQuote] = useState<QuoteResponse | null>(null)
  const [isLoadingQuote, setIsLoadingQuote] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [step, setStep] = useState<'location' | 'details' | 'review'>('location')

  const { register, handleSubmit, watch, formState: { errors } } = useForm<BookingForm>({
    defaultValues: {
      vehicle_type: 'motorcycle'
    }
  })

  const watchedVehicleType = watch('vehicle_type')

  useEffect(() => {
    if (!mapContainer.current) return

    // Initialize map centered on San Miguel, Bulacan
    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [120.9758, 14.7897], // San Miguel center
      zoom: 13
    })

    map.current.on('click', handleMapClick)

    return () => {
      map.current?.remove()
    }
  }, [])

  useEffect(() => {
    // Get quote when both locations and vehicle type are set
    if (pickupCoords && dropoffCoords && watchedVehicleType) {
      getQuote()
    }
  }, [pickupCoords, dropoffCoords, watchedVehicleType])

  const handleMapClick = (e: mapboxgl.MapMouseEvent) => {
    const { lng, lat } = e.lngLat

    if (!pickupCoords) {
      // Set pickup location
      setPickupCoords({ lat, lng })
      
      // Add pickup marker
      const marker = new mapboxgl.Marker({ color: '#22c55e' })
        .setLngLat([lng, lat])
        .addTo(map.current!)
      setPickupMarker(marker)

      // Reverse geocode to get address
      reverseGeocode(lat, lng, 'pickup')
      
    } else if (!dropoffCoords) {
      // Set dropoff location
      setDropoffCoords({ lat, lng })
      
      // Add dropoff marker
      const marker = new mapboxgl.Marker({ color: '#ef4444' })
        .setLngLat([lng, lat])
        .addTo(map.current!)
      setDropoffMarker(marker)

      // Reverse geocode to get address
      reverseGeocode(lat, lng, 'dropoff')
    }
  }

  const reverseGeocode = async (lat: number, lng: number, type: 'pickup' | 'dropoff') => {
    try {
      const response = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${mapboxgl.accessToken}&country=PH&limit=1`
      )
      const data = await response.json()
      
      if (data.features && data.features.length > 0) {
        const address = data.features[0].place_name
        // Update form field
        if (type === 'pickup') {
          document.getElementById('pickup_address')?.setAttribute('value', address)
        } else {
          document.getElementById('dropoff_address')?.setAttribute('value', address)
        }
      }
    } catch (error) {
      console.error('Reverse geocoding failed:', error)
    }
  }

  const getQuote = async () => {
    if (!pickupCoords || !dropoffCoords) return

    try {
      setIsLoadingQuote(true)
      const response = await api.get<QuoteResponse>('/pricing/quote', {
        params: {
          pickup: `${pickupCoords.lat},${pickupCoords.lng}`,
          dropoff: `${dropoffCoords.lat},${dropoffCoords.lng}`,
          vehicle_type: watchedVehicleType
        }
      })
      setQuote(response.data)
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to get quote')
      setQuote(null)
    } finally {
      setIsLoadingQuote(false)
    }
  }

  const resetLocations = () => {
    pickupMarker?.remove()
    dropoffMarker?.remove()
    setPickupMarker(null)
    setDropoffMarker(null)
    setPickupCoords(null)
    setDropoffCoords(null)
    setQuote(null)
    setStep('location')
  }

  const onSubmit = async (data: BookingForm) => {
    if (!pickupCoords || !dropoffCoords || !quote) {
      toast.error('Please select pickup and dropoff locations')
      return
    }

    try {
      setIsSubmitting(true)
      
      const bookingData: CreateBookingRequest = {
        pickup_point: pickupCoords,
        dropoff_point: dropoffCoords,
        pickup_address: data.pickup_address,
        dropoff_address: data.dropoff_address,
        vehicle_type: data.vehicle_type,
        scheduled_at: data.scheduled_at ? new Date(data.scheduled_at) : undefined,
        notes: data.notes
      }

      const response = await api.post('/bookings', bookingData)
      
      toast.success('Booking created successfully!')
      navigate(`/bookings/${response.data.id}`)
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to create booking')
    } finally {
      setIsSubmitting(false)
    }
  }

  const vehicleOptions = [
    { value: 'motorcycle', label: 'Motorcycle', description: 'Small packages, fast delivery' },
    { value: 'tricycle', label: 'Tricycle', description: 'Medium packages, local delivery' },
    { value: 'sedan', label: 'Sedan', description: 'Large packages, secure transport' },
    { value: 'van', label: 'Van', description: 'Bulk items, long distance' }
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center h-16 space-x-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-xl font-semibold text-gray-900">Book Delivery</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Map Section */}
          <div className="bg-white rounded-xl shadow-sm border p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Select Locations</h3>
            
            <div className="space-y-3 mb-4">
              <div className="flex items-center space-x-2 text-sm">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                <span>Pickup Location {pickupCoords ? '✓' : '(Click on map)'}</span>
              </div>
              <div className="flex items-center space-x-2 text-sm">
                <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                <span>Dropoff Location {dropoffCoords ? '✓' : '(Click on map)'}</span>
              </div>
            </div>

            <div ref={mapContainer} className="w-full h-80 rounded-lg" />
            
            {(pickupCoords || dropoffCoords) && (
              <button
                onClick={resetLocations}
                className="mt-4 text-sm text-red-600 hover:text-red-700"
              >
                Reset Locations
              </button>
            )}
          </div>

          {/* Form Section */}
          <div className="space-y-6">
            {/* Quote Display */}
            {quote && (
              <div className="bg-white rounded-xl shadow-sm border p-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Price Quote</h3>
                
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Distance</span>
                    <span className="font-medium">{quote.distance_km} km</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Base fare</span>
                    <span className="font-medium">₱{quote.base_fare.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Distance fare</span>
                    <span className="font-medium">₱{quote.distance_fare.toFixed(2)}</span>
                  </div>
                  {quote.peak_multiplier > 1 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Peak surcharge ({quote.peak_multiplier}x)</span>
                      <span className="font-medium text-orange-600">+₱{((quote.total_price / quote.peak_multiplier) * (quote.peak_multiplier - 1)).toFixed(2)}</span>
                    </div>
                  )}
                  <hr />
                  <div className="flex justify-between">
                    <span className="font-semibold">Total</span>
                    <span className="font-bold text-lg">₱{quote.total_price.toFixed(2)}</span>
                  </div>
                  <div className="text-sm text-gray-500">
                    Estimated delivery: {quote.estimated_duration} minutes
                  </div>
                </div>
              </div>
            )}

            {isLoadingQuote && (
              <div className="bg-white rounded-xl shadow-sm border p-6">
                <div className="flex items-center justify-center">
                  <LoadingSpinner size="lg" />
                  <span className="ml-2">Calculating price...</span>
                </div>
              </div>
            )}

            {/* Booking Form */}
            <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-xl shadow-sm border p-6 space-y-6">
              <h3 className="text-lg font-semibold text-gray-900">Booking Details</h3>

              {/* Addresses */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <MapPin className="w-4 h-4 inline mr-1 text-green-500" />
                    Pickup Address
                  </label>
                  <input
                    {...register('pickup_address', { required: 'Pickup address is required' })}
                    id="pickup_address"
                    type="text"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder="Enter pickup address"
                  />
                  {errors.pickup_address && (
                    <p className="mt-1 text-sm text-red-600">{errors.pickup_address.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <MapPin className="w-4 h-4 inline mr-1 text-red-500" />
                    Dropoff Address
                  </label>
                  <input
                    {...register('dropoff_address', { required: 'Dropoff address is required' })}
                    id="dropoff_address"
                    type="text"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder="Enter dropoff address"
                  />
                  {errors.dropoff_address && (
                    <p className="mt-1 text-sm text-red-600">{errors.dropoff_address.message}</p>
                  )}
                </div>
              </div>

              {/* Vehicle Type */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  <Package className="w-4 h-4 inline mr-1" />
                  Vehicle Type
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {vehicleOptions.map((option) => (
                    <label key={option.value} className="cursor-pointer">
                      <input
                        {...register('vehicle_type')}
                        type="radio"
                        value={option.value}
                        className="sr-only"
                      />
                      <div className={`p-3 border-2 rounded-lg transition-colors ${
                        watchedVehicleType === option.value
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-gray-300 hover:border-gray-400'
                      }`}>
                        <div className="font-medium text-sm">{option.label}</div>
                        <div className="text-xs text-gray-500">{option.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Schedule */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <Clock className="w-4 h-4 inline mr-1" />
                  Schedule (Optional)
                </label>
                <input
                  {...register('scheduled_at')}
                  type="datetime-local"
                  min={new Date().toISOString().slice(0, 16)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
                <p className="mt-1 text-xs text-gray-500">Leave empty for immediate pickup</p>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Notes (Optional)
                </label>
                <textarea
                  {...register('notes')}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  placeholder="Special instructions, package details, etc."
                />
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  <CreditCard className="w-4 h-4 inline mr-1" />
                  Payment Method
                </label>
                <div className="space-y-2">
                  <label className="flex items-center space-x-3 p-3 border rounded-lg cursor-pointer">
                    <input type="radio" name="payment" value="cod" defaultChecked className="text-primary-500" />
                    <div>
                      <div className="font-medium">Cash on Delivery</div>
                      <div className="text-sm text-gray-500">Pay when your package is delivered</div>
                    </div>
                  </label>
                  <label className="flex items-center space-x-3 p-3 border rounded-lg cursor-pointer opacity-50">
                    <input type="radio" name="payment" value="gcash" disabled className="text-primary-500" />
                    <div>
                      <div className="font-medium">GCash (Coming Soon)</div>
                      <div className="text-sm text-gray-500">Digital payment via GCash</div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={!quote || isSubmitting}
                className="w-full bg-primary-500 text-white py-3 px-4 rounded-lg hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2"
              >
                {isSubmitting ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  <>
                    <Package className="w-5 h-5" />
                    <span>Book Delivery - ₱{quote?.total_price.toFixed(2) || '0.00'}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CreateBooking