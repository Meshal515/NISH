const COMMAND = /^\s*\/nishgo(?:\s+|$)/iu;

/** `/nishgo` with nothing after it. */
export const isBareNishGo = (text: string) => /^\s*\/nishgo\s*$/iu.test(text);

/** What comes after `/nishgo`; null for any other text. */
export const nishGoOrder = (text: string) =>
  COMMAND.test(text) ? text.replace(COMMAND, "").trim() : null;

type Native = { orb?: () => boolean; go?: (order: string) => string };
const native = () => (window as unknown as { NishNative?: Native }).NishNative;

/** Opens the phone's floating circle. False on a computer, or where the app is older than the circle. */
export const openPhoneOrb = (): boolean => {
  try {
    const phone = native();
    return phone?.go ? phone.go("") === "open" : phone?.orb?.() === true;
  } catch {
    return false;
  }
};

/**
 * Hands an order to the phone. True: it was plain ("open WhatsApp") and the phone did it, so no model is needed.
 * Otherwise the agent takes it, on the person's own screen and with the circle beside it.
 */
export const doneByPhone = (order: string): boolean => {
  try {
    return native()?.go?.(order) === "done";
  } catch {
    return false;
  }
};
