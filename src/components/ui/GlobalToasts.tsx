import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ToastContainer } from './ToastContainer';
import { Toast } from '../../types';
import { toastEvent } from '../../lib/toast';

export const GlobalToasts = ({
  isLocked = false,
  hideUpdatePrompt = false,
}: {
  isLocked?: boolean;
  hideUpdatePrompt?: boolean;
} = {}) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;

    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent;
      const detail = customEvent.detail;
      const id = detail.id;

      const existingTimer = timers.get(id);
      if (existingTimer) {
        clearTimeout(existingTimer);
        timers.delete(id);
      }

      setToasts(prev => {
        const existing = prev.find(t => t.id === id);
        if (existing) {
          return prev.map(t => t.id === id ? { ...t, ...detail } : t);
        }
        return [...prev, { ...detail }];
      });

      if (detail.duration !== Infinity && detail.type !== 'loading') {
        const timer = setTimeout(() => {
          timers.delete(id);
          setToasts(prev => prev.filter(t => t.id !== id));
        }, detail.duration || 3000);
        timers.set(id, timer);
      }
    };

    toastEvent.addEventListener('add_toast', handleToast);
    return () => {
      toastEvent.removeEventListener('add_toast', handleToast);
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <ToastContainer
      toasts={toasts}
      removeToast={removeToast}
      isLocked={isLocked}
      hideUpdatePrompt={hideUpdatePrompt}
    />
  );
};
