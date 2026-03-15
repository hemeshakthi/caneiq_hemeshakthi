interface MetricCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon?: React.ReactNode;
  loading?: boolean;
}

export default function MetricCard({ title, value, subtitle, icon, loading }: MetricCardProps) {
  return (
    <div className="metric-card">
      <div className="flex items-start justify-between mb-3">
        <span className="text-sm font-medium text-gray-400">{title}</span>
        {icon && <div className="p-1.5 rounded-lg bg-gray-800">{icon}</div>}
      </div>
      {loading ? (
        <div className="h-8 w-24 rounded-md bg-gray-800 animate-pulse" />
      ) : (
        <div className="text-2xl font-bold text-white">{value}</div>
      )}
      {subtitle && (
        <p className="text-xs text-gray-500 mt-1">{subtitle}</p>
      )}
    </div>
  );
}
