// Lab stand-in for the environment's settings and MCP gateway (see connected.tsx for the data).
const lab = () => (window as unknown as { __lab: { settings: unknown } }).__lab;
const command = { permissionAtom: () => ({ __value: true }) };
export const serverEnvironment = {
  settingsValueAtom: () => ({ get __value() { return lab().settings; } }),
  mcpGatewayServers: () => ({}),
  mcpGatewaySignInStart: command,
  mcpGatewaySignInComplete: command,
  mcpGatewaySignOut: command,
  updateSettings: command,
};
