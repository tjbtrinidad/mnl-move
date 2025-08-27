import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { User, Driver, AuthResponse, OTPRequest, LoginRequest } from '@shared/types'
import { api } from '../services/api'
import toast from 'react-hot-toast'

interface AuthStore {
  user: User | null
  driver: Driver | null
  token: string | null
  isLoading: boolean
  
  // Actions
  sendOTP: (phone: string) => Promise<void>
  login: (phone: string, otp: string) => Promise<void>
  logout: () => void
  updateProfile: (data: Partial<User>) => Promise<void>
  initializeAuth: () => void
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      user: null,
      driver: null,
      token: null,
      isLoading: false,

      sendOTP: async (phone: string) => {
        try {
          set({ isLoading: true })
          
          const request: OTPRequest = { phone }
          await api.post('/auth/otp', request)
          
          toast.success('OTP sent successfully!')
        } catch (error: any) {
          const message = error.response?.data?.error || 'Failed to send OTP'
          toast.error(message)
          throw error
        } finally {
          set({ isLoading: false })
        }
      },

      login: async (phone: string, otp: string) => {
        try {
          set({ isLoading: true })
          
          const request: LoginRequest = { phone, otp }
          const response = await api.post<AuthResponse>('/auth/login', request)
          
          const { user, driver, token } = response.data
          
          // Set authorization header for future requests
          api.defaults.headers.common['Authorization'] = `Bearer ${token}`
          
          set({ 
            user, 
            driver, 
            token,
            isLoading: false 
          })
          
          toast.success(`Welcome back, ${user.name}!`)
        } catch (error: any) {
          const message = error.response?.data?.error || 'Login failed'
          toast.error(message)
          set({ isLoading: false })
          throw error
        }
      },

      logout: () => {
        // Clear authorization header
        delete api.defaults.headers.common['Authorization']
        
        set({ 
          user: null, 
          driver: null, 
          token: null 
        })
        
        toast.success('Logged out successfully')
      },

      updateProfile: async (data: Partial<User>) => {
        try {
          const currentUser = get().user
          if (!currentUser) throw new Error('No user logged in')

          // TODO: Implement profile update API
          // const response = await api.put(`/users/${currentUser.id}`, data)
          
          set({ 
            user: { ...currentUser, ...data }
          })
          
          toast.success('Profile updated successfully')
        } catch (error: any) {
          const message = error.response?.data?.error || 'Failed to update profile'
          toast.error(message)
          throw error
        }
      },

      initializeAuth: () => {
        const { token } = get()
        
        if (token) {
          // Set authorization header for API requests
          api.defaults.headers.common['Authorization'] = `Bearer ${token}`
        }
      }
    }),
    {
      name: 'mnl-move-auth',
      partialize: (state) => ({
        user: state.user,
        driver: state.driver,
        token: state.token
      })
    }
  )
)