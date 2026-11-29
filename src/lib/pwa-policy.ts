export function isPreviewHostname(hostname: string, delegatedHostname?: string): boolean {
  const host = hostname.toLowerCase();
  if (delegatedHostname && host === delegatedHostname.toLowerCase()) return true;
  if (['lovableproject.com', 'lovableproject-dev.com', 'beta.lovable.dev'].some((domain) => host === domain || host.endsWith(`.${domain}`))) return true;
  const lovableHost = ['lovable.app', 'gpt-eng.com', 'gptengineer.run'].some((domain) => host.endsWith(`.${domain}`));
  if (!lovableHost) return false;
  const label = host.split('.')[0] ?? '';
  return /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label);
}

export function canRegisterOfflineWorker({ production, framed, url, delegatedHostname }: {
  production: boolean; framed: boolean; url: string; delegatedHostname?: string;
}): boolean {
  const location = new URL(url);
  return production && !framed && !isPreviewHostname(location.hostname, delegatedHostname) && location.searchParams.get('sw') !== 'off';
}

export function isOfflineNavigation(url: URL, mode: string, origin: string): boolean {
  return mode === 'navigate' && url.origin === origin && !/^\/(?:~oauth|api)(?:\/|$)/.test(url.pathname) && !url.pathname.includes('_serverFn');
}