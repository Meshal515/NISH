import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";

import { connectionAtomRuntime } from "../../connection/runtime";
import { useAtomCommand } from "../../state/use-atom-command";
import { useNishText } from "./text";
import { ThreadExperienceRoute, type ThreadExperienceProps } from "./ThreadExperienceRoute";

const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "nish:thread-experience",
  tag: WS_METHODS.nishThreadExperience,
  concurrency: {
    mode: "serial",
    key: ({ environmentId, input }) => `${environmentId}:${input.threadId}`,
  },
});

export function ThreadExperienceSurface(props: ThreadExperienceProps) {
  const { isArabic, dir } = useNishText();
  const run = useAtomCommand(command, { reportFailure: false });
  return (
    <ThreadExperienceRoute
      {...props}
      isArabic={isArabic}
      dir={dir}
      requestExperience={async (target, signal) => {
        const result = await run(target, { signal });
        return result._tag === "Success" ? result.value : null;
      }}
    />
  );
}
