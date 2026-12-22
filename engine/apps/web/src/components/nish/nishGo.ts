/** `/nishgo` with nothing after it. */
export const isBareNishGo = (text: string) => /^\s*\/nishgo\s*$/iu.test(text);

/** Opens the phone's floating circle. False on a computer, or where the app is older than the circle. */
export const openPhoneOrb = (): boolean => {
  try {
    return (
      (window as unknown as { NishNative?: { orb?: () => boolean } }).NishNative?.orb?.() === true
    );
  } catch {
    return false;
  }
};
