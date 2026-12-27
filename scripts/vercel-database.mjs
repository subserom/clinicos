// Build and API must choose the same database. Never run OS migrations in
// Neon's default database, which is only used to provision the isolated demo.
export function demoDatabase(connection) {
  const db = URL.parse(connection || '');
  if (
    !db ||
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    !db.hostname ||
    [...db.searchParams.keys()].some((key) => !['sslmode', 'channel_binding'].includes(key)) ||
    db.searchParams.getAll('sslmode').length !== 1 ||
    !['require', 'verify-full'].includes(db.searchParams.get('sslmode'))
  ) {
    throw new Error('Configure DATABASE_URL for a dedicated os_demo database with TLS.');
  }
  const neon = /^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/i.test(db.hostname);
  const direct = new URL(db);
  if (neon) direct.hostname = db.hostname.replace(/-pooler\./, '.');
  const provision = neon && db.pathname === '/neondb';
  if (!provision && db.pathname !== '/os_demo') {
    throw new Error('Use a new Neon project or a dedicated os_demo database.');
  }
  const bootstrap = provision ? direct.href : undefined;
  db.pathname = direct.pathname = '/os_demo';
  return { bootstrap, migration: direct.href, runtime: db.href };
}
