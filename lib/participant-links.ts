export const ACCOUNT = '/mis-actividades';
export const loginUrl = (site: string, token: string) => `${site}${ACCOUNT}/entrar/${token}`;
