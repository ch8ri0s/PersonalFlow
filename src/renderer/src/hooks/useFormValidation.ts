/**
 * Form Validation Hook
 * Provides form validation with custom rules and error handling
 *
 * @example
 * const ContactForm = () => {
 *   const { values, errors, touched, handleChange, handleBlur, handleSubmit, isValid } = useFormValidation(
 *     {
 *       firstName: '',
 *       lastName: '',
 *       email: ''
 *     },
 *     {
 *       firstName: [(value) => value.length > 0, 'First name is required'],
 *       lastName: [(value) => value.length > 0, 'Last name is required'],
 *       email: [
 *         (value) => value.length > 0, 'Email is required',
 *         (value) => /\S+@\S+\.\S+/.test(value), 'Email is invalid'
 *       ]
 *     },
 *     async (values) => {
 *       await createContact(values)
 *     }
 *   )
 *
 *   return (
 *     <form onSubmit={handleSubmit}>
 *       <input
 *         name="firstName"
 *         value={values.firstName}
 *         onChange={handleChange}
 *         onBlur={handleBlur}
 *       />
 *       {touched.firstName && errors.firstName && <span>{errors.firstName}</span>}
 *     </form>
 *   )
 * }
 */

import { useState, useCallback, FormEvent, ChangeEvent, FocusEvent } from 'react'

export type ValidationRule<T> = [(value: T) => boolean, string]

export type ValidationRules<T> = {
  [K in keyof T]?: ValidationRule<T[K]>[]
}

export interface UseFormValidationReturn<T> {
  values: T
  errors: Partial<Record<keyof T, string>>
  touched: Partial<Record<keyof T, boolean>>
  isValid: boolean
  isSubmitting: boolean
  handleChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  handleBlur: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  handleSubmit: (e: FormEvent) => Promise<void>
  setFieldValue: (field: keyof T, value: T[keyof T]) => void
  setFieldError: (field: keyof T, error: string) => void
  reset: () => void
  validateField: (field: keyof T) => boolean
  validateForm: () => boolean
}

export function useFormValidation<T extends Record<string, any>>(
  initialValues: T,
  validationRules: ValidationRules<T>,
  onSubmit: (values: T) => Promise<void> | void
): UseFormValidationReturn<T> {
  const [values, setValues] = useState<T>(initialValues)
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({})
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const validateField = useCallback(
    (field: keyof T): boolean => {
      const rules = validationRules[field]
      if (!rules) return true

      for (const [validator, errorMessage] of rules) {
        if (!validator(values[field])) {
          setErrors((prev) => ({ ...prev, [field]: errorMessage }))
          return false
        }
      }

      setErrors((prev) => {
        const newErrors = { ...prev }
        delete newErrors[field]
        return newErrors
      })
      return true
    },
    [values, validationRules]
  )

  const validateForm = useCallback((): boolean => {
    let isFormValid = true
    const newErrors: Partial<Record<keyof T, string>> = {}

    for (const field in validationRules) {
      const rules = validationRules[field]
      if (!rules) continue

      for (const [validator, errorMessage] of rules) {
        if (!validator(values[field])) {
          newErrors[field] = errorMessage
          isFormValid = false
          break
        }
      }
    }

    setErrors(newErrors)
    return isFormValid
  }, [values, validationRules])

  const handleChange = useCallback((e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setValues((prev) => ({ ...prev, [name]: value }))
  }, [])

  const handleBlur = useCallback(
    (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name } = e.target
      setTouched((prev) => ({ ...prev, [name]: true }))
      validateField(name as keyof T)
    },
    [validateField]
  )

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault()
      setTouched(
        Object.keys(values).reduce(
          (acc, key) => ({ ...acc, [key]: true }),
          {}
        )
      )

      if (!validateForm()) {
        return
      }

      setIsSubmitting(true)
      try {
        await onSubmit(values)
      } finally {
        setIsSubmitting(false)
      }
    },
    [values, validateForm, onSubmit]
  )

  const setFieldValue = useCallback((field: keyof T, value: T[keyof T]) => {
    setValues((prev) => ({ ...prev, [field]: value }))
  }, [])

  const setFieldError = useCallback((field: keyof T, error: string) => {
    setErrors((prev) => ({ ...prev, [field]: error }))
  }, [])

  const reset = useCallback(() => {
    setValues(initialValues)
    setErrors({})
    setTouched({})
    setIsSubmitting(false)
  }, [initialValues])

  const isValid = Object.keys(errors).length === 0

  return {
    values,
    errors,
    touched,
    isValid,
    isSubmitting,
    handleChange,
    handleBlur,
    handleSubmit,
    setFieldValue,
    setFieldError,
    reset,
    validateField,
    validateForm
  }
}

export default useFormValidation
