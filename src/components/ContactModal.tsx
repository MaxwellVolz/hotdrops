'use client';

import { useEffect, useRef } from 'react';

const CONTACTS = [
  { name: 'Instagram', handle: '@maxwellwhatever', href: 'https://www.instagram.com/maxwellwhatever' },
  { name: 'X', handle: '@maxxxvolz', href: 'https://x.com/maxxxvolz' },
  { name: 'LinkedIn', handle: 'maxwellvolz', href: 'https://www.linkedin.com/in/maxwellvolz' },
];

export default function ContactModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-title"
        className="relative bg-slate-900/85 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/20 p-6 md:p-8 max-w-md w-full mx-4"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 w-10 h-10 text-2xl leading-none text-white/70 hover:text-white transition-colors"
        >
          ×
        </button>
        <h2 id="contact-title" className="text-xl md:text-2xl font-bold text-white mb-4 md:mb-2 pr-8">Contact me for more information</h2>
        <p className="hidden md:block text-white/75 mb-6">Send me a message and tell me which tower you’re after.</p>
        <ul className="grid gap-3">
          {CONTACTS.map(({ name, handle, href }) => (
            <li key={name}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-3 text-white font-semibold transition-colors"
              >
                <span>{name}</span>
                <span className="text-white/65 font-normal">{handle}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
