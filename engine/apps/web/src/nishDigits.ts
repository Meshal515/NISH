// Arabic phones default to Eastern digits and the Hijri calendar; NISH shows 0-9 and Gregorian dates everywhere.
// A call that names its locale keeps it. Imported first, because formatters are made while modules load.
if (typeof navigator !== "undefined" && /^ar\b/i.test(navigator.language)) {
  const base = `${navigator.language.split("-u-")[0]}-u-ca-gregory-nu-latn`;
  for (const name of ["NumberFormat", "DateTimeFormat", "RelativeTimeFormat"] as const) {
    const withDefault = (args: ReadonlyArray<unknown>) => [args[0] ?? base, ...args.slice(1)];
    Object.defineProperty(Intl, name, {
      configurable: true,
      writable: true,
      value: new Proxy(Intl[name], {
        construct: (target, args, self) => Reflect.construct(target, withDefault(args), self),
        apply: (target, self, args) => Reflect.apply(target as never, self, withDefault(args)),
      }),
    });
  }
  const patch = (prototype: object, names: ReadonlyArray<string>) => {
    for (const name of names) {
      const original = Reflect.get(prototype, name) as (...args: unknown[]) => string;
      Object.defineProperty(prototype, name, {
        configurable: true,
        writable: true,
        value: function (this: unknown, locale?: unknown, options?: unknown) {
          return original.call(this, locale ?? base, options);
        },
      });
    }
  };
  patch(Number.prototype, ["toLocaleString"]);
  patch(Date.prototype, ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]);
}

export {};
