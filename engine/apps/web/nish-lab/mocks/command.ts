// Interactive command stand-in for the design lab (handles settings, readSkill, saveSkill, deleteSkill).
export const useAtomCommand = (cmd?: unknown) => async (payload?: { input?: Record<string, unknown> }) => {
  const lab = (window as unknown as {
    __lab?: {
      settings?: { disabledSkills?: string[] };
      skillContents?: Record<string, string>;
      onMutate?: () => void;
    };
  }).__lab;
  const input = payload?.input ?? {};
  if (typeof input.path === "string" && !("slug" in input)) {
    const content = lab?.skillContents?.[input.path];
    if (content !== undefined) {
      const isUser = input.path.includes("/.claude/skills/");
      return {
        _tag: "Success" as const,
        value: {
          path: input.path,
          slug: input.path.split("/").slice(-2, -1)[0] ?? "skill",
          scope: isUser ? ("user" as const) : ("builtin" as const),
          editable: isUser,
          deletable: isUser,
          content,
        },
      };
    }
    return { _tag: "Success" as const, value: { deleted: true, slug: "skill" } };
  }
  if (input.patch && typeof input.patch === "object" && lab?.settings) {
    Object.assign(lab.settings, input.patch);
    lab.onMutate?.();
  }
  void cmd;
  return { _tag: "Success" as const, value: {} };
};
