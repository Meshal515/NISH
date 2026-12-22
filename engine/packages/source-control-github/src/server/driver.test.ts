import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { makeIsRepositoryStarred, makeOwnRepositories, makeStarRepository } from "./driver.ts";
import * as GitHubCredentials from "./GitHubCredentials.ts";
import * as GitHubRequestPolicy from "./GitHubRequestPolicy.ts";
import * as GitHubRest from "./GitHubRest.ts";

describe("starred", () => {
  it.effect("checks and stars only a valid repository, true only on 204", () => {
    const paths: Array<string> = [];
    const starred = new Set(["user/starred/pingdotgg/t3code"]);
    const api = Layer.mock(GitHubRest.GitHubRest)({
      rest: (input) => {
        paths.push(`${input.method ?? "GET"} ${input.path}`);
        return starred.has(input.path)
          ? Effect.succeed({
              status: 204,
              headers: {},
              body: "",
              truncated: false,
              invalidUtf8: false,
            })
          : Effect.fail(
              new GitHubRequestPolicy.GitHubApiNotFoundError({
                host: input.host,
                operation: input.operation,
              }),
            );
      },
    });
    return Effect.gen(function* () {
      const isStarred = yield* makeIsRepositoryStarred;
      const star = yield* makeStarRepository;
      assert.isTrue(yield* isStarred("github.com", "pingdotgg/t3code"));
      assert.isFalse(yield* isStarred("github.com", "pingdotgg/uploadthing"));
      assert.isFalse(yield* isStarred("github.com", "pingdotgg/t3code/../../user"));
      assert.isFalse(yield* isStarred("github.com", "../repos"));
      assert.isTrue(yield* star("github.com", "pingdotgg/t3code"));
      assert.isFalse(yield* star("github.com", "pingdotgg/uploadthing"));
      assert.isFalse(yield* star("github.com", "pingdotgg/t3code/../../user"));
      assert.isFalse(yield* star("github.com", "../repos"));
      assert.deepStrictEqual(paths, [
        "GET user/starred/pingdotgg/t3code",
        "GET user/starred/pingdotgg/uploadthing",
        "PUT user/starred/pingdotgg/t3code",
        "PUT user/starred/pingdotgg/uploadthing",
      ]);
    }).pipe(Effect.provide(api));
  });
});

describe("own repositories", () => {
  const answer = (body: unknown) => ({
    status: 200,
    headers: {},
    body: JSON.stringify(body),
    truncated: false,
    invalidUtf8: false,
  });
  const repository = (name: string, extra: object = {}) => ({
    full_name: name,
    clone_url: `https://github.com/${name}.git`,
    description: null,
    private: true,
    default_branch: "main",
    pushed_at: "2026-12-20T10:00:00Z",
    permissions: { admin: false, push: true, pull: true },
    ...extra,
  });

  it.effect("reads every page and leaves archived repositories out", () => {
    const pages: Array<string> = [];
    const first = Array.from({ length: 100 }, (_, index) => repository(`me/app-${index}`));
    const api = Layer.mock(GitHubRest.GitHubRest)({
      rest: (input) => {
        pages.push(/[?&]page=(\d+)/.exec(input.path)?.[1] ?? "");
        return Effect.succeed(
          answer(
            pages.length === 1
              ? first
              : [
                  repository("me/old", { archived: true }),
                  repository("team/game", { private: false, description: "  ", permissions: {} }),
                ],
          ),
        );
      },
    });
    return Effect.gen(function* () {
      const list = yield* (yield* makeOwnRepositories)("github.com");
      assert.strictEqual(list.status, "ready");
      assert.isFalse(list.truncated);
      assert.deepStrictEqual(pages, ["1", "2"]);
      assert.strictEqual(list.repositories.length, 101);
      assert.deepStrictEqual(list.repositories.at(-1), {
        nameWithOwner: "team/game",
        url: "https://github.com/team/game.git",
        description: null,
        visibility: "public",
        defaultBranch: "main",
        pushedAt: "2026-12-20T10:00:00Z",
        canPush: false,
      });
    }).pipe(Effect.provide(api));
  });

  it.effect("tells a missing sign-in from GitHub not answering", () =>
    Effect.gen(function* () {
      const statusAfter = (failure: GitHubRequestPolicy.GitHubApiError | null) =>
        makeOwnRepositories.pipe(
          Effect.flatMap((list) => list("github.com")),
          Effect.map((list) => list.status),
          Effect.provide(
            Layer.mock(GitHubRest.GitHubRest)({
              rest: () =>
                failure === null ? Effect.succeed(answer({ odd: true })) : Effect.fail(failure),
            }),
          ),
        );
      const where = { host: "github.com", operation: "ownRepositories" };
      assert.strictEqual(
        yield* statusAfter(new GitHubRequestPolicy.GitHubApiAuthenticationError(where)),
        "signed-out",
      );
      assert.strictEqual(
        yield* statusAfter(new GitHubCredentials.GitHubNotSignedInError({ host: "github.com" })),
        "signed-out",
      );
      assert.strictEqual(
        yield* statusAfter(new GitHubRequestPolicy.GitHubApiNotFoundError(where)),
        "unavailable",
      );
      assert.strictEqual(yield* statusAfter(null), "unavailable");
    }),
  );
});
