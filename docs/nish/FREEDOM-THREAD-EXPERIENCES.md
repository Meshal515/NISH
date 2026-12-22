# Freedom thread experiences

The selected in-chat model composes the thread view as a native document. The new path is bound to the provider thread, does not restart the engine, and leaves existing HTML and the personal-engine Freedom tools intact. No model caller can point it at an arbitrary thread, environment, project, or app.

A surface uses arbitrary compositions of headings, text, local notes, toggles and choices. No scripts, links, network or tools run from the content. Inputs persist on the hosting environment using stable identities, separately from immutable layout revisions. The tool reads the layout and revision, not the answers. Independent full-filesystem access remains outside this data boundary. Restore creates a new revision, with up to 20 prior snapshots.

Project/app promotion, device handoff, deletion retention, and runtime action capabilities must be reviewed separately. No new grant is implied by this slice.

Validate with `vp test run src/nishFreedom/ThreadExperienceStore.test.ts src/nishFreedom/ThreadExperienceRpc.test.ts src/nishFreedom/Freedom.test.ts` from the server. The web component has a 390 × 844 Arabic fixture. These fixtures are not live model/physical phone evidence.

Native thread actions add reusable behavior: an action can prepare a prompt using named local inputs. Users preview the exact text, opt in to include each saved response, and choose to append it to this thread's existing composer. That does not send anything. The user can edit it, choose a model, or discard it before the app's usual Send path. The command layer does not provide provider execution, scheduling, shell access, or an environment-wide mutation.


The model-facing tool is kept compact: read supplies the current thread layout and the precise definition schema generated from the same contract the server uses. Revise takes bounded definition JSON; the server rejects unknown keys, invalid shapes, unsupported actions, cross-scope IDs, and stale revisions. The full schema is not repeated in every agent's tool list.

In Plan mode the model can inspect but not persist a revision. Transport links and non-adopted linked work do not reach either model operation.
