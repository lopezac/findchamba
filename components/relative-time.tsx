'use client'

import { useEffect, useReducer } from 'react'
import { age, dateTime } from './client'

export function RelativeTime({ time }: { time: number }) {
  const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const timer = setInterval(tick, 60_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <time dateTime={new Date(time).toISOString()} tabIndex={0} data-tooltip={dateTime(time)}>
      {age(time).toLowerCase()}
    </time>
  )
}
