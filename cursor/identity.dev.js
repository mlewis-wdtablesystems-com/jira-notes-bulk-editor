// Cursor app identity: the simulated viewer for local development.
// The TypeScript helper imports this file by its .js name. Keep it in step with identity.dev.ts.
// The viewer is invented. Never write a real person's identity here.

export const DEV_VIEWER = {
  sub: "user:dev",
  email: "dev@example.com",
  name: "Dev Viewer",
  teamId: 1,
  teamRole: "admin",
};
