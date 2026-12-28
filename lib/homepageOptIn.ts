type OptIn = {
  inquiry_id: string;
  full_name: string;
  phone: string;
  email: string;
  company_name: string;
};

// The HighLevel workflow owns the internal SMS recipient and sender.
export async function notifyHomepageOptIn(lead: OptIn) {
  const webhook = process.env.GHL_OPT_IN_WEBHOOK_URL?.trim();
  if (!webhook) return;

  try {
    const url = new URL(webhook);
    if (url.protocol !== "https:") throw new Error();
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        ...lead,
        event: "quotetree.homepage_opt_in",
        alert_message: [
          "New QuoteTree opt-in",
          lead.full_name,
          lead.company_name,
          lead.phone,
          lead.email,
        ].filter(Boolean).join("\n"),
      }),
    });
    if (!response.ok) {
      console.error("HighLevel rejected opt-in", lead.inquiry_id, response.status);
    }
  } catch {
    // Never log the private webhook URL or submitted contact details.
    console.error("HighLevel opt-in notification failed", lead.inquiry_id);
  }
}
