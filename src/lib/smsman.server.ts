export async function smsman(path: string, parameters: Record<string, string> = {}) {
  const token = process.env["SMS_MAN_API_KEY"];
  if (!token) throw new Error("SMS-MAN is not configured.");
  const response = await fetch(`https://api.sms-man.com/control/${path}`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, ...parameters }),
  });
  if (!response.ok) throw new Error("SMS-MAN is temporarily unavailable.");
  return await response.json() as Record<string, unknown>;
}