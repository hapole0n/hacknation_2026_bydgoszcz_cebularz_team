const trimmed = (url: string) => url.replace(/\/$/, '');

/** Where the API reaches the synthetic mini-internet (fixtures/sandbox-web). */
export const sandboxBase = () => trimmed(process.env.SANDBOX_BASE_URL ?? 'http://localhost:8088');

/**
 * The same page as the analyst's browser reaches it. In Docker the API talks to `http://sandbox-web`, a name that exists only inside the
 * compose network: without this step every link to a piece of evidence was dead in the browser. Other URLs are returned as they are.
 */
export function publicUrl<T extends string | undefined>(url: T): T {
  const base = sandboxBase();
  const shown = process.env.SANDBOX_PUBLIC_URL;
  return (url && shown && (url === base || url.startsWith(`${base}/`)) ? `${trimmed(shown)}${url.slice(base.length)}` : url) as T;
}
