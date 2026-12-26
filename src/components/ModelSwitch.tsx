'use client';

import type { TowerModel } from '@/types';

const OPTIONS: { id: TowerModel; label: string }[] = [
  { id: 'cache', label: 'Cache' },
  { id: 'ornament', label: '💡 Ornament' },
];

export default function ModelSwitch({ model, onChange }: { model: TowerModel; onChange: (m: TowerModel) => void }) {
  return (
    <div role="group" aria-label="Choose a Coit Tower model" className="md:mt-3 inline-flex shrink-0 rounded-lg bg-black/25 p-1 border border-white/10">
      {OPTIONS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={model === id}
          onClick={() => onChange(id)}
          className={`px-3 py-2 rounded-md text-xs md:text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-white ${
            model === id ? 'bg-white text-slate-900 shadow' : 'text-white/80 hover:text-white'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
