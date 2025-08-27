import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api'

export const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Request interceptor for loading states
api.interceptors.request.use(
  (config) => {
    console.log(`🚀 ${config.method?.toUpperCase()} ${config.url}`)
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => {
    console.log(`✅ ${response.config.method?.toUpperCase()} ${response.config.url} - ${response.status}`)
    return response
  },
  (error) => {
    const { response } = error
    
    if (response) {
      console.error(`❌ ${response.config.method?.toUpperCase()} ${response.config.url} - ${response.status}`)
      
      // Handle specific error codes
      if (response.status === 401) {
        // Token expired or invalid
        localStorage.removeItem('mnl-move-auth')
        window.location.href = '/login'
      } else if (response.status === 429) {
        // Rate limited
        console.warn('Rate limited - too many requests')
      }
    } else if (error.request) {
      console.error('❌ Network error - no response received')
    } else {
      console.error('❌ Request setup error:', error.message)
    }
    
    return Promise.reject(error)
  }
)