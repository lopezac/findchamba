import { Job } from '@/components/job'
import { notFound } from 'next/navigation'
export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ board?: string }>
}) {
  const { id } = await params
  if (!/^\d+$/.test(id)) notFound()
  return <Job key={id} id={Number(id)} board={(await searchParams).board} />
}
