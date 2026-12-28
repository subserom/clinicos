import { ClinicService } from './service';

export { createApp } from './app';

// Share the connection pool, never the result of a user's session lookup.
let service: ClinicService | undefined;
export function hostedIdentity(token: string) {
  service ??= new ClinicService();
  return service.me({
    cookies: { clinicos_session: token },
    path: '/api/auth/me',
    url: '/api/auth/me',
  });
}
