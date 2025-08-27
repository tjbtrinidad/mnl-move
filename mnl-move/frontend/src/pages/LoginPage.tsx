import React, { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Truck, Phone, Lock, ArrowRight } from 'lucide-react'
import { useAuthStore } from '../stores/authStore'
import { LoadingSpinner } from '../components/ui/LoadingSpinner'

interface OTPForm {
  phone: string
}

interface LoginForm {
  otp: string
}

const LoginPage: React.FC = () => {
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [phoneNumber, setPhoneNumber] = useState('')
  const { sendOTP, login, isLoading } = useAuthStore()

  const otpForm = useForm<OTPForm>()
  const loginForm = useForm<LoginForm>()

  const handleSendOTP = async (data: OTPForm) => {
    try {
      await sendOTP(data.phone)
      setPhoneNumber(data.phone)
      setStep('otp')
    } catch (error) {
      // Error is handled in the store
    }
  }

  const handleLogin = async (data: LoginForm) => {
    try {
      await login(phoneNumber, data.otp)
    } catch (error) {
      // Error is handled in the store
    }
  }

  const formatPhoneNumber = (value: string) => {
    // Remove all non-digits
    const digits = value.replace(/\D/g, '')
    
    // Ensure it starts with 639
    if (digits.length === 0) return '+63'
    if (digits.length <= 2) return '+63'
    if (digits.startsWith('63')) {
      return `+${digits}`
    }
    if (digits.startsWith('9')) {
      return `+63${digits}`
    }
    return `+639${digits.slice(1)}`
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-blue-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-500 rounded-2xl mb-4">
            <Truck className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">MNL Move</h1>
          <p className="text-gray-600">Fast delivery in San Miguel, Bulacan</p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-xl p-8">
          {step === 'phone' ? (
            <form onSubmit={otpForm.handleSubmit(handleSendOTP)} className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-gray-900 mb-2">Welcome back</h2>
                <p className="text-gray-600 text-sm">Enter your phone number to continue</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Phone Number
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    {...otpForm.register('phone', {
                      required: 'Phone number is required',
                      pattern: {
                        value: /^\+639\d{9}$/,
                        message: 'Please enter a valid Philippine mobile number'
                      }
                    })}
                    type="tel"
                    placeholder="+639171234567"
                    className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors"
                    onChange={(e) => {
                      const formatted = formatPhoneNumber(e.target.value)
                      e.target.value = formatted
                      otpForm.setValue('phone', formatted)
                    }}
                  />
                </div>
                {otpForm.formState.errors.phone && (
                  <p className="mt-1 text-sm text-red-600">{otpForm.formState.errors.phone.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-primary-500 text-white py-3 px-4 rounded-lg hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2 btn-ripple"
              >
                {isLoading ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  <>
                    <span>Send OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="text-center">
                <p className="text-xs text-gray-500">
                  Demo: Use any PH mobile number, OTP is always <strong>123456</strong>
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-gray-900 mb-2">Enter OTP</h2>
                <p className="text-gray-600 text-sm">
                  We sent a code to {phoneNumber}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  6-digit code
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    {...loginForm.register('otp', {
                      required: 'OTP is required',
                      pattern: {
                        value: /^\d{6}$/,
                        message: 'OTP must be 6 digits'
                      }
                    })}
                    type="text"
                    placeholder="123456"
                    maxLength={6}
                    className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors text-center text-lg tracking-widest"
                    onChange={(e) => {
                      e.target.value = e.target.value.replace(/\D/g, '')
                    }}
                  />
                </div>
                {loginForm.formState.errors.otp && (
                  <p className="mt-1 text-sm text-red-600">{loginForm.formState.errors.otp.message}</p>
                )}
              </div>

              <div className="space-y-3">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-primary-500 text-white py-3 px-4 rounded-lg hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2 btn-ripple"
                >
                  {isLoading ? (
                    <LoadingSpinner size="sm" />
                  ) : (
                    <>
                      <span>Verify & Login</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setStep('phone')}
                  className="w-full text-gray-600 py-2 hover:text-gray-800 transition-colors"
                >
                  Change phone number
                </button>
              </div>

              <div className="text-center">
                <p className="text-xs text-gray-500">
                  Demo OTP: <strong>123456</strong>
                </p>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="text-center mt-8">
          <p className="text-sm text-gray-500">
            Serving San Miguel, Bulacan with ❤️
          </p>
        </div>
      </div>
    </div>
  )
}

export default LoginPage