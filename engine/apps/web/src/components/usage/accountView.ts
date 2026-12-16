import * as Schema from "effect/Schema";
export const AccountView = Schema.Struct({
  full: Schema.Boolean,
  exceptions: Schema.Array(Schema.String),
});
export type AccountView = typeof AccountView.Type;
export function grouped(view: AccountView, driver: string) {
  return view.full !== view.exceptions.includes(driver);
}
export function toggleProvider(view: AccountView, driver: string): AccountView {
  return {
    ...view,
    exceptions: view.exceptions.includes(driver)
      ? view.exceptions.filter((id) => id !== driver)
      : [...view.exceptions, driver],
  };
}
