// Plain-language help for Meta's "Add Number" window (Embedded Signup).
// Meta's own error list: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/errors
// Codes missing from that list (3441038, 3441062, 3441067, 3441077, 3441110, 3441112, 2655093) come from other WhatsApp providers' help pages.

export type SignupHelp = { title: string; steps: string[] };

export const SIGNUP_TEXT = {
  helpLink: "Number in another business portfolio?",
  close: "Close",
  retry: "Add number",
  metaSaid: "Meta said",
  code: "code",
  stoppedAt: "The Meta window was closed at step",
  settings: "Open Meta Business settings",
  cancelled: "The Meta window was closed before the number was connected.",
  noDetails: "Meta finished without sending the WhatsApp account details. Please try again.",
  sdkLoading: "Facebook is still loading. Try again in a few seconds.",
  network: "Could not reach the hub. Check your connection and try again.",
  continueInMeta: "Complete the steps in the Meta window.",
};

const OTHER_PORTFOLIO: SignupHelp = {
  title: "Adding a number from another business portfolio",
  steps: [
    "You do not need to move the number. The hub can connect numbers from any portfolio.",
    "In this browser, log in to Facebook with an account that has full control of the portfolio that owns the number. If that is someone else, ask them to add you under Business settings > Users > People with full control.",
    "Click Add number. When Meta asks for a business portfolio, choose the one that already owns the number, not your main one.",
    "Enter the number and confirm the connection in the WhatsApp Business app on that phone.",
  ],
};

const NOT_ADMIN: SignupHelp = {
  title: "This Facebook login does not control the number's portfolio",
  steps: [
    "Find which portfolio has the number: in Business settings, switch between your portfolios and look under Accounts > WhatsApp accounts. Check any other Facebook login you have used too.",
    "Log in to Facebook with an account that has full control of that portfolio, or ask its admin to add you under Users > People with full control.",
    "Click Add number again and choose that same portfolio.",
    "If an old agency or provider holds the number, ask them to remove it from their portfolio. Do not delete the WhatsApp account on the phone, because that deletes its chats.",
  ],
};

const WRONG_PORTFOLIO: SignupHelp = {
  title: "The number belongs to a different portfolio than the one you chose",
  steps: [
    "Click Add number again and choose the portfolio that already owns the number.",
    "If that portfolio is not in Meta's list, this Facebook login has no access to it. Log in with an account that has full control of it, or ask its admin to add you under Business settings > Users > People.",
  ],
};

const OTHER_PLATFORM: SignupHelp = {
  title: "The number is still connected to another service",
  steps: [
    "On the phone, open the WhatsApp Business app and go to Settings > Account > Business Platform.",
    "Disconnect the service shown there. Messages will stop arriving in that service.",
    "Wait 15 minutes, then click Add number again.",
  ],
};

const NOT_ELIGIBLE: SignupHelp = {
  title: "Meta does not allow this number yet",
  steps: [
    "Meta wants to see more normal activity on the number in the WhatsApp Business app first.",
    "Update the app, keep using the number for customer chats, and try again in a few days.",
    "Do not delete and recreate the WhatsApp account, because that deletes its chats.",
  ],
};

const LIMIT: SignupHelp = {
  title: "This portfolio has reached Meta's limit",
  steps: [
    "In WhatsApp Manager, check for numbers or WhatsApp accounts in this portfolio that you no longer use.",
    "Completing Business Verification for the portfolio can raise the number limit.",
  ],
};

const BY_CODE: Record<string, SignupHelp> = {
  "3441038": NOT_ADMIN,
  "3441067": NOT_ADMIN,
  "3441112": NOT_ADMIN,
  "3441041": WRONG_PORTFOLIO,
  "3441062": WRONG_PORTFOLIO,
  "3441049": OTHER_PLATFORM,
  "2655093": OTHER_PLATFORM,
  "2655094": OTHER_PLATFORM,
  "3441045": NOT_ELIGIBLE,
  "3441077": NOT_ELIGIBLE,
  "3441110": LIMIT,
  "2494067": LIMIT,
};

/** Help for a Meta error code. Unknown codes get the general portfolio guide. */
export function signupHelp(code?: string): SignupHelp {
  return (code && BY_CODE[code]) || OTHER_PORTFOLIO;
}
