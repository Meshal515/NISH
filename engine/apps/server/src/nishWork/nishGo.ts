/** `/nishgo open the store…`: the agent takes the phone itself. NISH's own command, so no provider ever sees it. */
const COMMAND = /^\s*\/nishgo(?:\s+|$)/iu;

export const isNishGo = (text: string) => COMMAND.test(text);

/** What the person wants done, without the command. */
export const nishGoOrder = (text: string) =>
  text.replace(COMMAND, "").trim() ||
  "Ask me in one short sentence, in Arabic unless I wrote in another language, what to do on the phone.";

/** Told before the order. Every line here saves a round trip: that is where a phone task loses its time. */
export const PHONE_GUIDE = [
  "The user handed you their phone: do this on it now with NISH's phone tools, fast and without a plan first.",
  "Call nish_go first when you have it: it puts you on the user's own screen, with NISH's circle beside you.",
  "If those tools load late, fetch them all in one search: nish_go, open_app, open_url, read_screen, do_steps, tap, type_text, wait_for, find, press, screenshot, install_apk, confirm.",
  "Send calls that follow from each other together, in one answer: open_app, wait_for, read_screen. Put known steps in one do_steps with `until`, never a fixed wait.",
  "Go straight there: a store page is open_url market://details?id=<package>, or market://search?q=<name>&c=apps; settings, maps and links have their own addresses.",
  "Write long text once, straight into the field.",
  "Say one short line at the start and one at the end. Check the result on the screen before you call it done.",
  "Still ask before paying, sending to other people, or deleting what the user did not name.",
].join("\n");
