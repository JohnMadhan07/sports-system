// OTP delivery. No SMS provider is chosen yet, so the default "log" provider writes the code
// to the server log (Vercel runtime logs). Add a real provider here once keys exist,
// selected with SMS_PROVIDER.

export interface SmsProvider {
  name: string;
  sendOtp(phone: string, code: string): Promise<void>;
}

const logProvider: SmsProvider = {
  name: "log",
  async sendOtp(phone, code) {
    console.log(`[otp] ${phone.slice(0, -4)}xxxx code ${code}`);
  },
};

export function smsProvider(): SmsProvider {
  const name = process.env.SMS_PROVIDER ?? "log";
  switch (name) {
    case "log":
      return logProvider;
    default:
      throw new Error(`Unknown SMS_PROVIDER "${name}"`);
  }
}

/** Test mode: no real SMS, so the API returns the code to the client to show on screen. */
export function otpTestMode(): boolean {
  return process.env.OTP_TEST_MODE === "1" || smsProvider().name === "log";
}
