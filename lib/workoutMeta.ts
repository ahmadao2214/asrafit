/**
 * The short meta line in the warmup row.
 */

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * "~8 min · 9 exercises", dropping any part that is zero.
 */
export function warmupSummary({
  durationMin,
  exerciseCount,
}: {
  durationMin: number
  exerciseCount: number
}): string {
  const parts: string[] = []
  if (durationMin > 0) parts.push(`~${durationMin} min`)
  if (exerciseCount > 0) parts.push(plural(exerciseCount, 'exercise', 'exercises'))
  return parts.join(' · ')
}
