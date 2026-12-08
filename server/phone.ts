import { HttpError } from "./http.js";

/** Normalises an Indian mobile number to E.164 (+91XXXXXXXXXX). Other countries must include "+". */
export function normalizePhone(input: string): string {
  const raw = input.replace(/[\s()-]/g, "");
  let phone: string;
  if (/^\+[1-9]\d{7,14}$/.test(raw)) phone = raw;
  else if (/^0?[6-9]\d{9}$/.test(raw)) phone = `+91${raw.slice(-10)}`;
  else if (/^91[6-9]\d{9}$/.test(raw)) phone = `+${raw}`;
  else throw new HttpError(400, "Enter a valid mobile number", "invalid_phone");
  if (phone.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(phone)) {
    throw new HttpError(400, "Enter a valid mobile number", "invalid_phone");
  }
  return phone;
}
