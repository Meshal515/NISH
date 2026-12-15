const lab = () => (window as unknown as { __lab: { servers: unknown } }).__lab;
export const useEnvironmentQuery = () => ({ data: lab().servers, error: null, isPending: false, refresh: () => {} });
export const formatEnvironmentQueryError = () => "error";
