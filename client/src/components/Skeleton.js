export default function Skeleton({ className = '', count = 1 }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={`animate-pulse bg-gradient-to-r from-white/[0.02] via-white/[0.06] to-white/[0.02] rounded-lg ${className}`}
        />
      ))}
    </>
  );
}