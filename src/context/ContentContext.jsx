import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { defaultContent } from '../data/defaultContent.js';
import * as api from '../lib/api.js';

const ContentContext = createContext(null);

function merge(remote) {
  const list = (key) => (Array.isArray(remote?.[key]) ? remote[key] : defaultContent[key]);
  return {
    settings: { ...defaultContent.settings, ...(remote?.settings || {}) },
    products: list('products'),
    news: list('news'),
    team: list('team'),
    images: list('images'),
  };
}

export function ContentProvider({ children }) {
  const [content, setContent] = useState(() => merge(null));
  const [loaded, setLoaded] = useState(!api.apiEnabled);

  useEffect(() => {
    if (!api.apiEnabled) return undefined;
    let cancelled = false;
    api
      .getContent()
      .then((data) => !cancelled && setContent(merge(data)))
      .catch(() => {})
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const saveContent = useCallback(async (key, value) => {
    await api.saveContent(key, value);
    setContent((current) => ({ ...current, [key]: value }));
  }, []);

  const value = useMemo(() => ({ content, loaded, saveContent }), [content, loaded, saveContent]);
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export function useContent() {
  const ctx = useContext(ContentContext);
  if (!ctx) throw new Error('useContent deve ser usado dentro de ContentProvider');
  return ctx;
}
