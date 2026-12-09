import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="simple-page" aria-busy="true" aria-label="Loading">
      <Skeleton className="sk-title" />
      <Skeleton className="sk-line" w="45%" />
    </div>
  );
}
