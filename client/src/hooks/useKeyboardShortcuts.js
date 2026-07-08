import { useEffect } from 'react';

export default function useKeyboardShortcuts(shortcuts) {
  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        if (e.key === 'Escape') {
          const esc = shortcuts.find(s => s.key === 'Escape' && !s.ctrl && !s.shift);
          if (esc) esc.action();
          return;
        }
        return;
      }

      const match = shortcuts.find(s =>
        s.key === e.key &&
        !!s.ctrl === e.ctrlKey &&
        !!s.shift === e.shiftKey
      );
      if (match) {
        e.preventDefault();
        match.action();
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [shortcuts]);
}