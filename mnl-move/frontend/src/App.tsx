import React, { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './stores/authStore'
import { LoadingSpinner } from './components/ui/LoadingSpinner'

// Lazy load pages for better performance
const LoginPage = React.lazy(() => import('./pages/LoginPage'))
const SenderDashboard = React.lazy(() => import('./pages/sender/Dashboard'))
const CreateBooking = React.lazy(() => import('./pages/sender/CreateBooking'))
const BookingDetails = React.lazy(() => import('./pages/sender/BookingDetails'))
const DriverDashboard = React.lazy(() => import('./pages/driver/Dashboard'))
const AdminDashboard = React.lazy(() => import('./pages/admin/Dashboard'))

function App() {
  const { user, isLoading, initializeAuth } = useAuthStore()

  useEffect(() => {
    initializeAuth()
  }, [initializeAuth])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (!user) {
    return (
      <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-gray-50"><LoadingSpinner size="lg" /></div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </React.Suspense>
    )
  }

  return (
    <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-gray-50"><LoadingSpinner size="lg" /></div>}>
      <Routes>
        {/* Sender Routes */}
        {user.role === 'sender' && (
          <>
            <Route path="/" element={<SenderDashboard />} />
            <Route path="/book" element={<CreateBooking />} />
            <Route path="/bookings/:id" element={<BookingDetails />} />
          </>
        )}

        {/* Driver Routes */}
        {user.role === 'driver' && (
          <>
            <Route path="/" element={<DriverDashboard />} />
          </>
        )}

        {/* Admin Routes */}
        {user.role === 'admin' && (
          <>
            <Route path="/" element={<AdminDashboard />} />
          </>
        )}

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </React.Suspense>
  )
}

export default App