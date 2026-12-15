// Lab stand-in for the environment's settings, providers, skills, and MCP gateway.
const lab = () =>
  (window as unknown as { __lab: { settings: unknown; providers?: unknown; skillContents?: Record<string, string> } })
    .__lab;
const command = { permissionAtom: () => ({ __value: true }) };
export const EMPTY_SERVER_PROVIDERS: ReadonlyArray<never> = [];
export const primaryServerProvidersAtom = {
  get __value() {
    return lab().providers ?? [];
  },
};
export const serverEnvironment = {
  settingsValueAtom: () => ({
    get __value() {
      return lab().settings;
    },
  }),
  providersValueAtom: () => ({
    get __value() {
      return lab().providers ?? [];
    },
  }),
  mcpGatewayServers: () => ({}),
  mcpGatewaySignInStart: command,
  mcpGatewaySignInComplete: command,
  mcpGatewaySignOut: command,
  updateSettings: command,
  readSkill: command,
  saveSkill: command,
  deleteSkill: command,
};
