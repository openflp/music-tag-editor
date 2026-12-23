// Кнопки «Копировать»: общий значок со сменой на галочку и общий срок, на который галочка остаётся.
import { useCallback, useEffect, useState } from 'react'
import { CheckIcon, CopyIcon } from '@/shared/ui/icons'

export function useCopied(): [boolean, () => void] {
  // каждое копирование даёт новую отметку: срок отсчитывается заново
  const [stamp, setStamp] = useState(0)
  useEffect(() => {
    if (!stamp) return
    const timer = window.setTimeout(() => setStamp(0), 1600)
    return () => window.clearTimeout(timer)
  }, [stamp])
  const flash = useCallback(() => setStamp((value) => value + 1), [])
  return [stamp > 0, flash]
}

export function CopySwapIcons() {
  return (
    <>
      <span className="copy-swap-icon copy">
        <CopyIcon />
      </span>
      <span className="copy-swap-icon check">
        <CheckIcon />
      </span>
    </>
  )
}
