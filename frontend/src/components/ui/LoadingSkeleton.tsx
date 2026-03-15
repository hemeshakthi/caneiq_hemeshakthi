interface Props {
  width?: string | number;
  height?: string | number;
  className?: string;
}

export default function LoadingSkeleton({ width, height = 16, className = '' }: Props) {
  return (
    <div
      className={`skeleton rounded ${className}`}
      style={{ width, height }}
    />
  );
}
