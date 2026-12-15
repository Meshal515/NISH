// Lab stand-in: atoms here are plain values.
export const useAtomValue = (atom: { __value: unknown }) => atom.__value;
export const Atom = { make: <T,>(value: T) => ({ __value: value }) };
