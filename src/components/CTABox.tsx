'use client';

import { useCallback, useState, useEffect } from 'react';
import { useLoading } from '@/contexts/LoadingContext';
import ContactModal from './ContactModal';

export default function CTABox() {
  const [isVisible, setIsVisible] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { isLoaded } = useLoading();

  useEffect(() => {
    if (isLoaded) {
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 5000);

      return () => clearTimeout(timer);
    }
  }, [isLoaded]);

  const closeContact = useCallback(() => setIsModalOpen(false), []);

  const openContact = () => {
    setIsModalOpen(true);
  };

  return (
    <>
      <div className={`fixed bottom-4 right-0 z-20 transition-all duration-700 ease-out ${isVisible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'
        }`}>
        <div className="md:backdrop-blur-xl md:bg-gradient-to-br from-white/15 to-white/5 md:p-4 rounded-l-xl shadow-2xl pointer-events-auto md:border border-r-0 border-white/10">
          <button
            type="button"
            onClick={openContact}
            aria-label="Contact me for more information"
            className="bg-gradient-to-r from-green-500 to-emerald-600 text-white p-3 md:py-4 md:px-6 rounded-l-xl md:rounded-xl hover:from-green-600 hover:to-emerald-700 transition-all duration-300 font-bold md:text-lg shadow-2xl shadow-green-500/30 transform md:hover:scale-[1.02] active:scale-[0.98] md:ring-2 ring-green-400/50 tracking-wide"
            style={{ textShadow: '0 1px 4px rgba(0,0,0,0.2)' }}
          >
            <svg className="md:hidden w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-8 8H4l2-3.5A8 8 0 1 1 21 12Z" />
              <path d="M9 12h.01M13 12h.01M17 12h.01" />
            </svg>
            <span className="hidden md:inline">Contact me for more information</span>
          </button>
        </div>
      </div>

      <ContactModal
        isOpen={isModalOpen}
        onClose={closeContact}
      />
    </>
  );
}
