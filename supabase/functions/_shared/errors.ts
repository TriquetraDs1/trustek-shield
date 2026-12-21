/** A problem with what the person sent, safe to show them word for word. Any other error is shown as a generic message. */
export class UserError extends Error {
  override name = "UserError";
}
