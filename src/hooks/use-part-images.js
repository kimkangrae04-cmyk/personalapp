import { useQuery } from '@tanstack/react-query';
import { loadPartImages, PART_IMAGES_QUERY } from '@/lib/part-images';

const EMPTY = new Map();

export function usePartImages() {
  const query = useQuery({ queryKey: PART_IMAGES_QUERY, queryFn: loadPartImages, staleTime: 60_000 });
  return { images: query.data || EMPTY, loading: query.isLoading, refetch: query.refetch };
}
