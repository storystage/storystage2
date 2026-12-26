/** How the kit starts Edge or Chrome: unseen, on its own, and asking the internet for nothing extra. */
export const UNSEEN = [
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-sync',
  '--disable-background-networking',
] as const;
