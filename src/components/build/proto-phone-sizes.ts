export type PhoneSizeId = 'iphone-se' | 'iphone-15' | 'iphone-max' | 'android' | 'android-lg'

export type PhoneSize = {
  id: PhoneSizeId
  label: string
  width: number
  height: number
}

export const PHONE_SIZES: PhoneSize[] = [
  { id: 'iphone-se', label: 'iPhone SE', width: 375, height: 667 },
  { id: 'iphone-15', label: 'iPhone 15', width: 390, height: 844 },
  { id: 'iphone-max', label: 'iPhone Max', width: 430, height: 932 },
  { id: 'android', label: 'Android', width: 360, height: 800 },
  { id: 'android-lg', label: 'Android 大屏', width: 412, height: 915 }
]

export const DEFAULT_PHONE_SIZE_ID: PhoneSizeId = 'iphone-15'

export function getPhoneSize(id: PhoneSizeId): PhoneSize {
  return PHONE_SIZES.find((s) => s.id === id) ?? PHONE_SIZES[1]
}
