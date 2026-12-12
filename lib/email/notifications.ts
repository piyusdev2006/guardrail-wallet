/**
 * Email notifications using Resend.
 * Sends approval requests, budget alerts, and security notifications.
 */

import { Resend } from "resend";

let resend: Resend | null = null;

function getResend(): Resend | null {
  if (!resend && process.env.RESEND_API_KEY) {
    resend = new Resend(process.env.RESEND_API_KEY);
  }
  return resend;
}

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendEmail(options: EmailOptions) {
  const rs = getResend();
  if (!rs) {
    console.warn("RESEND_API_KEY not configured - email skipped");
    return { error: "Email not configured" };
  }

  try {
    const result = await rs.emails.send({
      from: "Guardrail Wallet <notifications@yourdomain.com>",
      ...options,
    });
    return result;
  } catch (err) {
    console.error("Email send error:", err);
    throw err;
  }
}

/**
 * Send approval required notification to founder
 */
export async function sendApprovalNotification({
  to,
  agentName,
  amountMinor,
  merchant,
  approvalUrl,
}: {
  to: string;
  agentName: string;
  amountMinor: number;
  merchant: string;
  approvalUrl: string;
}) {
  return sendEmail({
    to,
    subject: `⚠️ Approval Required: ${agentName} wants to spend $${(amountMinor / 100).toFixed(2)}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #635bff;">Guardrail Wallet - Approval Required</h2>
            <p>An autonomous agent is requesting spend approval:</p>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Agent:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${agentName}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Amount:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">$${(amountMinor / 100).toFixed(2)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Merchant:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${merchant}</td></tr>
            </table>
            <a href="${approvalUrl}" style="display: inline-block; background: #635bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">Review & Approve</a>
            <p style="margin-top: 20px; font-size: 14px; color: #666;">If you didn't expect this request, please review immediately.</p>
          </div>
        </body>
      </html>
    `,
    text: `Guardrail Wallet - Approval Required\n\nAgent: ${agentName}\nAmount: $${(amountMinor / 100).toFixed(2)}\nMerchant: ${merchant}\n\nReview: ${approvalUrl}`,
  });
}

/**
 * Send budget breach alert
 */
export async function sendBudgetAlert({
  to,
  agentName,
  spent,
  budget,
  percentage,
}: {
  to: string;
  agentName: string;
  spent: number;
  budget: number;
  percentage: number;
}) {
  return sendEmail({
    to,
    subject: `🚨 Budget Alert: ${agentName} at ${percentage}% of monthly budget`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #f04b4b;">Budget Alert - ${agentName}</h2>
            <p>Agent <strong>${agentName}</strong> has used <strong>${percentage}%</strong> of its monthly budget.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Spent:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">$${(spent / 100).toFixed(2)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Budget:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">$${(budget / 100).toFixed(2)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Usage:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${percentage}%</td></tr>
            </table>
            <p>Review agent activity in the Guardrail Wallet dashboard.</p>
          </div>
        </body>
      </html>
    `,
  });
}

/**
 * Send prompt injection blocked alert
 */
export async function sendInjectionAlert({
  to,
  agentName,
  amountMinor,
  merchant,
  codes,
}: {
  to: string;
  agentName: string;
  amountMinor: number;
  merchant: string;
  codes: string[];
}) {
  return sendEmail({
    to,
    subject: `🛡️ Prompt Injection Blocked: ${agentName}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #f04b4b;">Prompt Injection Detected & Blocked</h2>
            <p>A purchase attempt by <strong>${agentName}</strong> was blocked due to suspected prompt injection.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Agent:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${agentName}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Amount:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">$${(amountMinor / 100).toFixed(2)}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Merchant:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${merchant}</td></tr>
              <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Reason:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${codes.join(", ")}</td></tr>
            </table>
            <p>No funds were moved. Review agent logs in the dashboard.</p>
          </div>
        </body>
      </html>
    `,
  });
}
