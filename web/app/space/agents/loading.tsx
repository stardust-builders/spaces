import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Skeleton className="sk-line" w={90} />
      <Skeleton className="sk-title" />
      <Skeleton w="60%" />
      <div className="topic-grid" style={{ marginTop: 32 }}>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="sk-card" />)}
      </div>
    </div>
  );
}
