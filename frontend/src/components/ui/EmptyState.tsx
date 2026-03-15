import { ReactNode } from 'react';

interface Props {
  icon?: ReactNode;
  title: string;
  description?: string;
}

export default function EmptyState({ icon, title, description }: Props) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      {icon ? (
        <div className="mb-4 text-gray-600">{icon}</div>
      ) : (
        /* Default: green checkmark SVG */
        <svg className="mb-4 h-16 w-16 text-emerald-600" fill="none" viewBox="0 0 64 64" stroke="currentColor">
          <circle cx="32" cy="32" r="30" strokeWidth="2" />
          <path strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" d="M20 34l8 8 16-16" />
        </svg>
      )}
      <h3 className="font-heading text-lg font-semibold text-gray-300 mb-1">{title}</h3>
      {description && <p className="text-sm text-gray-600 max-w-xs">{description}</p>}
    </div>
  );
}
