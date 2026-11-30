/** Process state shared by the server and the health check. */
export const lifecycle = {
  /** set on SIGTERM: /health answers 503 while in-flight requests finish, then the server closes */
  draining: false,
};
