import React, { useState, useEffect } from 'react'
import { Power, MapPin, Package, Clock, CheckCircle, Navigation, User, LogOut } from 'lucide-react'
import { useAuthStore } from '../../stores/authStore'
import { Booking } from '@shared/types'
import { api } from '../../services/api'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'

const DriverDashboard: React.FC = () => {
  const { user, driver, logout } = useAuthStore()
  const [isOnline, setIsOnline] = useState(driver?.is_online || false)
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number} | null>(null)
  const [nearbyBookings, setNearbyBookings] = useState<Booking[]>([])
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)

  useEffect(() => {
    if (isOnline) {
      getCurrentLocation()
      fetchNearbyBookings()
      fetchActiveBooking()
    }
  }, [isOnline])

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation not supported')
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        }
        setCurrentLocation(location)
        updateDriverLocation(location)
      },
      (error) => {
        toast.error('Failed to get location')
        console.error('Location error:', error)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    )
  }

  const updateDriverLocation = async (location: {lat: number, lng: number}) => {
    try {
      await api.post('/drivers/location', { location })
    } catch (error) {
      console.error('Failed to update location:', error)
    }
  }

  const toggleOnlineStatus = async () => {
    try {
      setIsUpdatingStatus(true)
      const newStatus = !isOnline
      
      if (newStatus && !currentLocation) {
        getCurrentLocation()
      }

      await api.post('/drivers/status', {
        is_online: newStatus,
        location: newStatus ? currentLocation : undefined
      })

      setIsOnline(newStatus)
      
      if (newStatus) {
        toast.success('You are now online!')
        fetchNearbyBookings()
      } else {
        toast.success('You are now offline')
        setNearbyBookings([])
      }
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to update status')
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  const fetchNearbyBookings = async () => {
    try {
      setIsLoading(true)
      const response = await api.get<Booking[]>('/drivers/nearby-bookings')
      setNearbyBookings(response.data)
    } catch (error) {
      console.error('Failed to fetch nearby bookings:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const fetchActiveBooking = async () => {
    try {
      const response = await api.get<Booking[]>('/bookings', {
        params: { status: 'assigned' }
      })
      if (response.data.length > 0) {
        setActiveBooking(response.data[0])
      }
    } catch (error) {
      console.error('Failed to fetch active booking:', error)
    }
  }

  const acceptBooking = async (bookingId: string) => {
    try {
      await api.post('/drivers/accept', { booking_id: bookingId })
      toast.success('Booking accepted!')
      
      // Move booking from nearby to active
      const booking = nearbyBookings.find(b => b.id === bookingId)
      if (booking) {
        setActiveBooking(booking)
        setNearbyBookings(prev => prev.filter(b => b.id !== bookingId))
      }
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to accept booking')
    }
  }

  const updateBookingStatus = async (status: string) => {
    if (!activeBooking) return

    try {
      await api.post('/drivers/update-booking-status', {
        booking_id: activeBooking.id,
        status,
        location: currentLocation
      })

      toast.success(`Status updated to ${status.replace('_', ' ')}`)
      
      if (status === 'delivered') {
        setActiveBooking(null)
        fetchNearbyBookings()
      } else {
        setActiveBooking(prev => prev ? { ...prev, status: status as any } : null)
      }
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to update status')
    }
  }

  const openNavigation = (lat: number, lng: number) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    window.open(url, '_blank')
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'assigned': return 'bg-blue-100 text-blue-800'
      case 'driver_arrived': return 'bg-purple-100 text-purple-800'
      case 'picked_up': return 'bg-indigo-100 text-indigo-800'
      case 'in_transit': return 'bg-orange-100 text-orange-800'
      default: return 'bg-gray-100 text-gray-800'
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center">
                <Package className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">Driver Dashboard</h1>
                <div className="flex items-center space-x-2">
                  <div className={`w-2 h-2 rounded-full ${isOnline ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                  <span className="text-sm text-gray-600">
                    {isOnline ? 'Online' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>
            
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <User className="w-4 h-4 text-gray-500" />
                <span className="text-sm text-gray-700">{user?.name}</span>
              </div>
              <button
                onClick={logout}
                className="p-2 text-gray-500 hover:text-gray-700 transition-colors"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Online Status Toggle */}
        <div className="bg-white rounded-xl shadow-sm border p-6 mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">Driver Status</h3>
              <p className="text-gray-600">
                {isOnline ? 'You are online and available for bookings' : 'Go online to receive booking requests'}
              </p>
            </div>
            <button
              onClick={toggleOnlineStatus}
              disabled={isUpdatingStatus}
              className={`flex items-center space-x-2 px-6 py-3 rounded-lg transition-colors ${
                isOnline
                  ? 'bg-red-500 hover:bg-red-600 text-white'
                  : 'bg-green-500 hover:bg-green-600 text-white'
              } disabled:opacity-50`}
            >
              {isUpdatingStatus ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <Power className="w-5 h-5" />
                  <span>{isOnline ? 'Go Offline' : 'Go Online'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active Booking */}
        {activeBooking && (
          <div className="bg-white rounded-xl shadow-sm border p-6 mb-8">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Active Booking</h3>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(activeBooking.status)}`}>
                  {activeBooking.status.replace('_', ' ').toUpperCase()}
                </span>
                <span className="text-lg font-semibold">₱{activeBooking.price.toFixed(2)}</span>
              </div>

              <div className="space-y-3">
                <div className="flex items-start space-x-3">
                  <MapPin className="w-5 h-5 text-green-500 mt-1" />
                  <div className="flex-1">
                    <p className="font-medium">Pickup</p>
                    <p className="text-gray-600">{activeBooking.pickup_address}</p>
                  </div>
                  <button
                    onClick={() => openNavigation(activeBooking.pickup_point.lat, activeBooking.pickup_point.lng)}
                    className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg"
                  >
                    <Navigation className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-start space-x-3">
                  <MapPin className="w-5 h-5 text-red-500 mt-1" />
                  <div className="flex-1">
                    <p className="font-medium">Dropoff</p>
                    <p className="text-gray-600">{activeBooking.dropoff_address}</p>
                  </div>
                  <button
                    onClick={() => openNavigation(activeBooking.dropoff_point.lat, activeBooking.dropoff_point.lng)}
                    className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg"
                  >
                    <Navigation className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {activeBooking.notes && (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <p className="text-sm font-medium text-gray-700">Notes:</p>
                  <p className="text-sm text-gray-600">{activeBooking.notes}</p>
                </div>
              )}

              {/* Status Update Buttons */}
              <div className="flex space-x-2">
                {activeBooking.status === 'assigned' && (
                  <button
                    onClick={() => updateBookingStatus('driver_arrived')}
                    className="flex-1 bg-purple-500 text-white py-2 px-4 rounded-lg hover:bg-purple-600 transition-colors"
                  >
                    Mark as Arrived
                  </button>
                )}
                {activeBooking.status === 'driver_arrived' && (
                  <button
                    onClick={() => updateBookingStatus('picked_up')}
                    className="flex-1 bg-indigo-500 text-white py-2 px-4 rounded-lg hover:bg-indigo-600 transition-colors"
                  >
                    Mark as Picked Up
                  </button>
                )}
                {activeBooking.status === 'picked_up' && (
                  <button
                    onClick={() => updateBookingStatus('in_transit')}
                    className="flex-1 bg-orange-500 text-white py-2 px-4 rounded-lg hover:bg-orange-600 transition-colors"
                  >
                    Mark as In Transit
                  </button>
                )}
                {activeBooking.status === 'in_transit' && (
                  <button
                    onClick={() => updateBookingStatus('delivered')}
                    className="flex-1 bg-green-500 text-white py-2 px-4 rounded-lg hover:bg-green-600 transition-colors"
                  >
                    Mark as Delivered
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Nearby Bookings */}
        {isOnline && !activeBooking && (
          <div className="bg-white rounded-xl shadow-sm border">
            <div className="p-6 border-b">
              <h3 className="text-lg font-semibold text-gray-900">Nearby Bookings</h3>
              <p className="text-gray-600">Available delivery requests in your area</p>
            </div>

            <div className="divide-y">
              {isLoading ? (
                <div className="p-8 text-center">
                  <LoadingSpinner size="lg" />
                </div>
              ) : nearbyBookings.length === 0 ? (
                <div className="p-8 text-center">
                  <Package className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                  <h4 className="text-lg font-medium text-gray-900 mb-2">No nearby bookings</h4>
                  <p className="text-gray-600">Check back soon for new delivery requests</p>
                </div>
              ) : (
                nearbyBookings.map((booking) => (
                  <div key={booking.id} className="p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center space-x-3">
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-yellow-100 text-yellow-800">
                          PENDING
                        </span>
                        <span className="text-sm text-gray-500">
                          {formatDistanceToNow(new Date(booking.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      <span className="text-lg font-semibold">₱{booking.price.toFixed(2)}</span>
                    </div>

                    <div className="space-y-3 mb-4">
                      <div className="flex items-start space-x-3">
                        <MapPin className="w-5 h-5 text-green-500 mt-1" />
                        <div>
                          <p className="font-medium">Pickup</p>
                          <p className="text-gray-600">{booking.pickup_address}</p>
                        </div>
                      </div>
                      <div className="flex items-start space-x-3">
                        <MapPin className="w-5 h-5 text-red-500 mt-1" />
                        <div>
                          <p className="font-medium">Dropoff</p>
                          <p className="text-gray-600">{booking.dropoff_address}</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-4 text-sm text-gray-500">
                        <span>{booking.distance_km} km</span>
                        <span>•</span>
                        <span className="capitalize">{booking.vehicle_type}</span>
                        {(booking as any).distance_to_pickup && (
                          <>
                            <span>•</span>
                            <span>{(booking as any).distance_to_pickup.toFixed(1)} km away</span>
                          </>
                        )}
                      </div>
                      <button
                        onClick={() => acceptBooking(booking.id)}
                        className="bg-primary-500 text-white px-4 py-2 rounded-lg hover:bg-primary-600 transition-colors"
                      >
                        Accept
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default DriverDashboard