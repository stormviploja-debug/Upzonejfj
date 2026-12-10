import { useEffect } from 'react';
import { useContent } from '../context/ContentContext.jsx';

export default function usePageTitle(title) {
  const { content } = useContent();
  const { siteName, tagline } = content.settings;
  useEffect(() => {
    document.title = title ? `${title} | ${siteName}` : `${siteName} | ${tagline}`;
  }, [title, siteName, tagline]);
}
